"use client";

import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Info,
  Loader2,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import { updateDuenoComplejo } from "@/webapp/api/duenoConfig";
import { getDuenoRecepcionistas } from "@/webapp/api/duenoOperacionConfig";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import { TerminosLegalesCard } from "@/webapp/features/dueno/config/TerminosLegalesCard";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import { formatSoles } from "@/webapp/lib/peruFormat";
import {
  formatPeruPhoneWithPrefix,
  normalizePeruPhone,
  resolvePhoneForPayload,
  validatePeruPhoneField,
} from "@/webapp/lib/peruPhone";
import {
  countTerminosRunes,
  MAX_TERMINOS_RESERVA_RUNES,
  type ModalidadCobroUI,
} from "@/webapp/lib/terminosComplejoTemplate";
import {
  ApiClientError,
  isAbortError,
  type RequisitoPublicacion,
} from "@/webapp/types/api";
import type {
  DuenoComplejoPerfil,
  UpdateDuenoComplejoPayload,
} from "@/webapp/types/dueno";

const BASE_ANTICIPACION_OPTIONS = [30, 60, 90, 120] as const;
const PERCENT_PRESETS = [30, 50, 70] as const;
const FIXED_SOLES_PRESETS = [20, 30, 50] as const;
const HOLD_MIN_OPTIONS = [10, 15, 20, 30] as const;
const HORAS_REPROG_OPTIONS = [0, 12, 24, 48] as const;
const MAX_MONTO_FIJO = 99_999_999.99;

interface ConfigPerfilReglasTabProps {
  complejo: DuenoComplejoPerfil;
}

const PAYMENT_OPTIONS: readonly {
  value: ModalidadCobroUI;
  label: string;
  badge: string | null;
  description: string;
}[] = [
  {
    value: "parcial",
    label: "Pedir adelanto para separar",
    badge: "Recomendado",
    description:
      "El jugador asegura su horario abonando un porcentaje (ej. 50%) o monto fijo y cancela el resto en puerta.",
  },
  {
    value: "total",
    label: "Cobrar 100% por adelantado",
    badge: null,
    description:
      "El jugador abona el turno completo antes de asistir; en recepción solo validas su pase QR.",
  },
  {
    value: "recinto",
    label: "Cobro 100% al llegar a la cancha",
    badge: null,
    description:
      "El jugador separa sin abono previo y paga todo el turno en recepción antes de ingresar.",
  },
];

/**
 * Detecta si la sede está recién creada y nunca guardó su configuración inicial
 * (publicado = false, sin términos guardados y con los valores por defecto de migración).
 */
function isInitialUnconfiguredComplejo(complejo: DuenoComplejoPerfil): boolean {
  return (
    !complejo.publicado &&
    !complejo.terminos_reserva?.trim() &&
    complejo.modalidad_pago === "SIN_ADELANTO" &&
    !complejo.exigir_adelanto_si_4_faltas
  );
}

function deriveServerPaymentMode(complejo: DuenoComplejoPerfil): ModalidadCobroUI {
  if (complejo.modalidad_pago === "SIN_ADELANTO") {
    return "recinto";
  }
  if (complejo.tipo_adelanto === "PORCENTAJE" && complejo.valor_adelanto === 100) {
    return "total";
  }
  return "parcial";
}

function buildFormFields(
  complejo: DuenoComplejoPerfil,
  applySuggestedDefaults: boolean
) {
  const initialSuggestion =
    applySuggestedDefaults && isInitialUnconfiguredComplejo(complejo);
  const payment = initialSuggestion
    ? "parcial"
    : deriveServerPaymentMode(complejo);
  const defaultAdvanceVal =
    Number.isFinite(complejo.valor_adelanto) && complejo.valor_adelanto > 0
      ? complejo.valor_adelanto
      : 50;

  return {
    nombre: complejo.nombre,
    telefono: complejo.telefono_contacto ?? "",
    contactoId: complejo.contacto_recepcionista_id ?? null,
    descripcion: complejo.descripcion ?? "",
    terminos: complejo.terminos_reserva?.trim() ?? "",
    payment,
    tipoAdelanto: initialSuggestion ? ("PORCENTAJE" as const) : complejo.tipo_adelanto,
    valorAdelantoStr: String(
      initialSuggestion && defaultAdvanceVal === 100 ? 50 : defaultAdvanceVal
    ),
    margenMin: complejo.margen_anticipacion_min,
    exigir4Faltas: complejo.exigir_adelanto_si_4_faltas,
    holdDuracionMin: complejo.hold_duracion_min,
    horasMinCancelacion: complejo.horas_min_cancelacion,
    unidadReservaMin: complejo.unidad_reserva_min === 30 ? 30 : 60,
  };
}

type ProfileFields = ReturnType<typeof buildFormFields>;

function parseAdvance(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return NaN;
  return Math.round(Number(clean) * 100) / 100;
}

function renderSimuladorEnVivo({
  payment,
  tipoAdelanto,
  valorAdelanto,
  advanceIsValid,
  exigir4Faltas,
}: {
  payment: ModalidadCobroUI;
  tipoAdelanto: "PORCENTAJE" | "MONTO_FIJO";
  valorAdelanto: number;
  advanceIsValid: boolean;
  exigir4Faltas: boolean;
}) {
  const baseTurno = 100;

  if (payment === "total") {
    return (
      <span>
        Ejemplo en una cancha de{" "}
        <strong className="font-bold text-[#0B2239]">{formatSoles(baseTurno)}</strong>: el jugador yapea{" "}
        <strong className="font-bold text-[#16A34A]">{formatSoles(baseTurno)}</strong> para separar y paga{" "}
        <strong className="font-bold text-[#0B2239]">{formatSoles(0)}</strong> en puerta.
      </span>
    );
  }

  if (payment === "recinto") {
    return (
      <span>
        Ejemplo en una cancha de{" "}
        <strong className="font-bold text-[#0B2239]">{formatSoles(baseTurno)}</strong>: el jugador separa con{" "}
        <strong className="font-bold text-[#0B2239]">{formatSoles(0)}</strong> y paga{" "}
        <strong className="font-bold text-[#16A34A]">{formatSoles(baseTurno)}</strong> en puerta
        {exigir4Faltas ? " (salvo clientes con 4+ faltas, que sí adelantan)." : "."}
      </span>
    );
  }

  if (!advanceIsValid) {
    return (
      <span className="text-slate-600">
        Ingresa un porcentaje o monto válido para simular el cobro sobre una cancha de {formatSoles(baseTurno)}.
      </span>
    );
  }

  const adelantoEnSoles =
    tipoAdelanto === "PORCENTAJE"
      ? Math.round(baseTurno * valorAdelanto) / 100
      : Math.min(baseTurno, valorAdelanto);
  const saldoPuerta = Math.max(0, Math.round((baseTurno - adelantoEnSoles) * 100) / 100);

  return (
    <span>
      Ejemplo en una cancha de{" "}
      <strong className="font-bold text-[#0B2239]">{formatSoles(baseTurno)}</strong>: el jugador yapea{" "}
      <strong className="font-bold text-[#124696]">{formatSoles(adelantoEnSoles)}</strong> para separar y paga{" "}
      <strong className="font-bold text-[#0B2239]">{formatSoles(saldoPuerta)}</strong> en puerta.
    </span>
  );
}

export function ConfigPerfilReglasTab({ complejo }: ConfigPerfilReglasTabProps) {
  const { actualizarResumen } = useSedeActiva();
  const advancedPanelId = useId();
  const recepcionistas = useSwrResource(
    DUENO_CACHE_KEYS.recepcionistas,
    getDuenoRecepcionistas
  );

  const [server, setServer] = useState(complejo);
  const [fields, setFields] = useState<ProfileFields>(() =>
    buildFormFields(complejo, true)
  );
  const [openAdvanced, setOpenAdvanced] = useState(false);

  const {
    nombre,
    telefono,
    contactoId,
    descripcion,
    terminos,
    payment,
    tipoAdelanto,
    valorAdelantoStr,
    margenMin,
    exigir4Faltas,
    holdDuracionMin,
    horasMinCancelacion,
    unidadReservaMin,
  } = fields;

  const serverBaseline = buildFormFields(server, false);
  const suggestedBaseline = buildFormFields(server, true);

  const hasEditsFromServer = (Object.keys(serverBaseline) as (keyof ProfileFields)[]).some(
    (key) => {
      if (key === "telefono") {
        return (
          resolvePhoneForPayload(fields.telefono, server.telefono_contacto) !==
          (server.telefono_contacto ?? "").trim()
        );
      }
      return fields[key] !== serverBaseline[key];
    }
  );

  const hasUserEditsFromInitial = (
    Object.keys(suggestedBaseline) as (keyof ProfileFields)[]
  ).some((key) => {
    if (key === "telefono") {
      return (
        normalizePeruPhone(fields.telefono) !==
        normalizePeruPhone(suggestedBaseline.telefono)
      );
    }
    return fields[key] !== suggestedBaseline[key];
  });

  const contactChanged = contactoId !== serverBaseline.contactoId;
  const eligibleContacts =
    recepcionistas.data?.filter(
      (person) => person.activo && person.telefono.trim()
    ) ?? [];
  const selectedContact = eligibleContacts.find(
    (person) => person.id === contactoId
  );

  const resolvedOwnPhone = resolvePhoneForPayload(
    telefono,
    server.telefono_contacto
  );
  const previewChanged =
    contactChanged ||
    (!contactoId &&
      resolvedOwnPhone !== (server.telefono_contacto ?? "").trim());
  const previewPhone = previewChanged
    ? selectedContact?.telefono ?? resolvedOwnPhone
    : complejo.telefono_contacto_efectivo;

  const isInitialSetup = isInitialUnconfiguredComplejo(server);
  const isDirty = hasEditsFromServer || !server.terminos_reserva?.trim();

  if (server !== complejo) {
    setServer(complejo);
    const nextSuggested = buildFormFields(complejo, true);
    setFields(
      hasUserEditsFromInitial
        ? {
            ...fields,
            contactoId: contactChanged ? contactoId : nextSuggested.contactoId,
          }
        : nextSuggested
    );
  }

  function editField<K extends keyof ProfileFields>(
    key: K,
    value: ProfileFields[K]
  ) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  const editingAdvance =
    payment === "parcial" || (payment === "recinto" && exigir4Faltas);
  const valorAdelanto = parseAdvance(valorAdelantoStr);
  const maxPercent = payment === "parcial" ? 99.99 : 100;
  const advanceIsValid =
    Number.isFinite(valorAdelanto) &&
    (tipoAdelanto === "PORCENTAJE"
      ? valorAdelanto >= 1 && valorAdelanto <= maxPercent
      : valorAdelanto >= 0.01 && valorAdelanto <= MAX_MONTO_FIJO);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [missingReqs, setMissingReqs] = useState<RequisitoPublicacion[]>([]);

  const { feedbackBanner, showTransientBanner } = useTransientBanner(5_000);
  const acquireLock = useSubmitLock();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const anticipacionChips = useMemo(() => {
    const set = new Set<number>(BASE_ANTICIPACION_OPTIONS);
    if (
      Number.isInteger(complejo.margen_anticipacion_min) &&
      complejo.margen_anticipacion_min >= 0
    ) {
      set.add(complejo.margen_anticipacion_min);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [complejo.margen_anticipacion_min]);

  const holdChips = useMemo(() => {
    const set = new Set<number>(HOLD_MIN_OPTIONS);
    if (
      Number.isInteger(complejo.hold_duracion_min) &&
      complejo.hold_duracion_min >= 5 &&
      complejo.hold_duracion_min <= 30
    ) {
      set.add(complejo.hold_duracion_min);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [complejo.hold_duracion_min]);

  const horasReprogChips = useMemo(() => {
    const set = new Set<number>(HORAS_REPROG_OPTIONS);
    if (
      Number.isInteger(complejo.horas_min_cancelacion) &&
      complejo.horas_min_cancelacion >= 0 &&
      complejo.horas_min_cancelacion <= 168
    ) {
      set.add(complejo.horas_min_cancelacion);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [complejo.horas_min_cancelacion]);

  const needsMetodoCobroNotice =
    (payment !== "recinto" || exigir4Faltas) &&
    complejo.checklist_publicacion.metodos_pago_activos === 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextFieldErrors: Record<string, string> = {};

    if (contactChanged && contactoId && !selectedContact) {
      nextFieldErrors.contacto_recepcionista_id =
        "Elige un recepcionista activo con teléfono o usa el número principal.";
    }

    const cleanNombre = nombre.trim();
    const cleanTelefono = resolvePhoneForPayload(
      telefono,
      server.telefono_contacto
    );
    const cleanDescripcion = descripcion.trim();
    const cleanTerminos = terminos.trim();
    const terminosRunes = countTerminosRunes(cleanTerminos);

    if (Array.from(cleanNombre).length < 2 || Array.from(cleanNombre).length > 150) {
      nextFieldErrors.nombre =
        "El nombre debe tener entre 2 y 150 caracteres.";
    }

    const phoneError = validatePeruPhoneField(telefono, {
      required: false,
      legacyOriginal: server.telefono_contacto,
    });
    if (phoneError) {
      nextFieldErrors.telefono_contacto = phoneError;
    }

    if (Array.from(cleanDescripcion).length > 4_000) {
      nextFieldErrors.descripcion =
        "La descripción no puede exceder los 4,000 caracteres.";
    }

    if (!cleanTerminos) {
      nextFieldErrors.terminos_reserva =
        "Carga la plantilla legal recomendada en 1 toque o redacta tus reglas antes de guardar.";
    } else if (terminosRunes > MAX_TERMINOS_RESERVA_RUNES) {
      nextFieldErrors.terminos_reserva =
        "Los términos no pueden exceder los 10,000 caracteres.";
    }

    if (editingAdvance && !advanceIsValid) {
      nextFieldErrors.valor_adelanto =
        tipoAdelanto === "PORCENTAJE"
          ? `Ingresa un porcentaje entre 1% y ${maxPercent}%.`
          : "Ingresa un monto entre S/ 0.01 y S/ 99,999,999.99.";
    }

    const storedAdvanceIsValid =
      Number.isFinite(complejo.valor_adelanto) &&
      (complejo.tipo_adelanto === "PORCENTAJE"
        ? complejo.valor_adelanto >= 1 && complejo.valor_adelanto <= 100
        : complejo.tipo_adelanto === "MONTO_FIJO" &&
          complejo.valor_adelanto >= 0.01 &&
          complejo.valor_adelanto <= MAX_MONTO_FIJO);

    const advance =
      payment === "total"
        ? { tipo_adelanto: "PORCENTAJE" as const, valor_adelanto: 100 }
        : editingAdvance
          ? { tipo_adelanto: tipoAdelanto, valor_adelanto: valorAdelanto }
          : storedAdvanceIsValid
            ? {}
            : { tipo_adelanto: "PORCENTAJE" as const, valor_adelanto: 50 };

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorMsg("Revisa los campos marcados antes de guardar.");
      return;
    }

    const release = acquireLock();
    if (!release) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSaving(true);
    setErrorMsg(null);
    setFieldErrors({});
    setMissingReqs([]);

    const payload: UpdateDuenoComplejoPayload = {
      nombre: cleanNombre,
      telefono_contacto: cleanTelefono,
      ...(contactChanged ? { contacto_recepcionista_id: contactoId } : {}),
      descripcion: cleanDescripcion,
      terminos_reserva: cleanTerminos,
      modalidad_pago: payment === "recinto" ? "SIN_ADELANTO" : "CON_ADELANTO",
      ...advance,
      margen_anticipacion_min: margenMin,
      exigir_adelanto_si_4_faltas: exigir4Faltas,
      ...(holdDuracionMin !== server.hold_duracion_min
        ? { hold_duracion_min: holdDuracionMin }
        : {}),
      ...(horasMinCancelacion !== server.horas_min_cancelacion
        ? { horas_min_cancelacion: horasMinCancelacion }
        : {}),
      ...(unidadReservaMin !== server.unidad_reserva_min
        ? { unidad_reserva_min: unidadReservaMin }
        : {}),
    };

    try {
      const saved = await updateDuenoComplejo(payload, controller.signal);
      void actualizarResumen();
      if (controller.signal.aborted) {
        return;
      }
      setServer(saved);
      setFields(buildFormFields(saved, false));
      showTransientBanner("Perfil, términos y reglas de cobro guardados correctamente.");
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        if (err.code === "RECEPCIONISTA_CONTACTO_INVALIDO") {
          void recepcionistas.revalidate();
          setErrorMsg(
            "Ese recepcionista ya no está disponible. Elige otro contacto o usa el teléfono principal."
          );
        } else {
          setErrorMsg(err.message);
        }
        setFieldErrors(err.details);
        setMissingReqs(err.requisitosFaltantes);
      } else {
        setErrorMsg("No se pudo guardar los cambios. Inténtalo nuevamente.");
      }
    } finally {
      release();
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-[#DC2626]"
        >
          <div className="flex items-start gap-2.5 font-semibold">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {missingReqs.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-7 text-xs text-red-900">
              {missingReqs.map((r) => (
                <li key={r.codigo}>{r.mensaje}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Columna izquierda: Identidad, Contacto y Términos Jurídicos */}
        <div className="space-y-5 lg:col-span-6">
          <section className="space-y-4 rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_1px_2px_rgba(11,34,57,0.04)] sm:p-6">
            <header>
              <h2 className="text-base font-bold text-[#0B2239] sm:text-lg">
                Identidad y contacto del complejo
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                Cómo te encuentran y se comunican contigo los jugadores.
              </p>
            </header>

            <div>
              <label
                htmlFor="cfg-nombre"
                className="mb-1.5 block text-xs font-semibold text-[#0B2239]"
              >
                Nombre comercial del complejo
              </label>
              <input
                id="cfg-nombre"
                type="text"
                maxLength={150}
                required
                value={nombre}
                onChange={(e) => {
                  editField("nombre", e.target.value);
                  if (fieldErrors.nombre) {
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next.nombre;
                      return next;
                    });
                  }
                }}
                disabled={saving}
                placeholder="Ej. Complejo El Golazo"
                className="min-h-11 w-full rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-3.5 text-base font-medium text-[#0B2239] transition-[border-color,box-shadow,background-color] duration-150 focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/25 focus:outline-none disabled:opacity-60 motion-reduce:transition-none md:text-sm"
              />
              {fieldErrors.nombre && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.nombre}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cfg-telefono"
                className="mb-1.5 block text-xs font-semibold text-[#0B2239]"
              >
                Celular / WhatsApp principal del complejo
              </label>
              <PeruPhoneInput
                id="cfg-telefono"
                value={telefono}
                legacyOriginal={server.telefono_contacto}
                disabled={saving}
                onChange={(cleanDigits) => {
                  editField("telefono", cleanDigits);
                  if (fieldErrors.telefono_contacto) {
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next.telefono_contacto;
                      return next;
                    });
                  }
                }}
                error={fieldErrors.telefono_contacto}
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-[#F8FAFC]/70 p-3.5">
              <label
                htmlFor="cfg-contacto-publico"
                className="block text-xs font-bold text-[#0B2239] sm:text-sm"
              >
                Número público de atención al jugador
              </label>
              <select
                id="cfg-contacto-publico"
                value={contactoId ?? ""}
                onChange={(event) =>
                  editField("contactoId", event.target.value || null)
                }
                disabled={saving}
                aria-invalid={Boolean(fieldErrors.contacto_recepcionista_id)}
                aria-describedby="cfg-contacto-ayuda"
                className="min-h-11 w-full rounded-xl border border-slate-200/90 bg-white px-3 text-base font-medium text-[#0B2239] focus:border-[#124696] focus:ring-2 focus:ring-[#124696]/25 focus:outline-none md:text-sm"
              >
                <option value="">Usar celular principal del complejo</option>
                {contactoId && !selectedContact && (
                  <option value={contactoId} disabled>
                    Recepcionista asignado
                  </option>
                )}
                {eligibleContacts.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.nombre_completo} · {formatPeruPhoneWithPrefix(person.telefono)}
                  </option>
                ))}
              </select>
              {fieldErrors.contacto_recepcionista_id && (
                <p className="text-xs font-medium text-[#DC2626]">
                  {fieldErrors.contacto_recepcionista_id}
                </p>
              )}
              <p
                id="cfg-contacto-ayuda"
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
              >
                <span>
                  {recepcionistas.isLoading
                    ? "Cargando equipo de recepción…"
                    : recepcionistas.error
                      ? "No se pudo actualizar la lista de recepción."
                      : "Puedes delegar el WhatsApp público a recepción."}
                </span>
                <Link
                  href="/dueno/config?tab=recepcionistas"
                  className="inline-flex min-h-9 items-center font-semibold text-[#124696] hover:underline"
                >
                  Gestionar recepción →
                </Link>
              </p>
              <output
                aria-live="polite"
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs text-[#0B2239]"
              >
                <span className="text-slate-600">
                  {previewChanged ? "Se mostrará al guardar:" : "Visible hoy para jugadores:"}
                </span>
                <strong className="tabular-nums font-bold">
                  {contactChanged && contactoId && !selectedContact
                    ? "Elige un contacto disponible"
                    : previewPhone
                      ? formatPeruPhoneWithPrefix(previewPhone)
                      : "Sin teléfono público"}
                </strong>
              </output>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="cfg-descripcion"
                  className="text-xs font-semibold text-[#0B2239]"
                >
                  Descripción breve{" "}
                  <span className="font-normal text-slate-500">(opcional)</span>
                </label>
                <span className="tabular-nums text-[11px] text-slate-500">
                  {Array.from(descripcion).length} / 4000
                </span>
              </div>
              <textarea
                id="cfg-descripcion"
                rows={3}
                maxLength={4000}
                value={descripcion}
                onChange={(e) => editField("descripcion", e.target.value)}
                disabled={saving}
                placeholder="Ej. Canchas de grass sintético con iluminación LED, estacionamiento vigilado y cafetería."
                className="w-full rounded-xl border border-slate-200/90 bg-[#F8FAFC] p-3.5 text-base leading-relaxed text-[#0B2239] transition-[border-color,box-shadow,background-color] duration-150 focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/25 focus:outline-none disabled:opacity-60 motion-reduce:transition-none md:text-sm"
              />
              {fieldErrors.descripcion && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.descripcion}
                </p>
              )}
            </div>
          </section>

          <TerminosLegalesCard
            terminos={terminos}
            onChange={(next) => {
              editField("terminos", next);
              if (fieldErrors.terminos_reserva) {
                setFieldErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.terminos_reserva;
                  return copy;
                });
              }
            }}
            disabled={saving}
            error={fieldErrors.terminos_reserva}
            nombreComplejo={nombre}
            modalidadCobro={payment}
            tipoAdelanto={tipoAdelanto}
            valorAdelanto={Number.isFinite(valorAdelanto) ? valorAdelanto : 50}
            holdDuracionMin={holdDuracionMin}
            horasMinCancelacion={horasMinCancelacion}
            exigirAdelantoSi4Faltas={exigir4Faltas}
          />
        </div>

        {/* Columna derecha: Reglas de reserva, cobro y protección No-Show */}
        <div className="space-y-5 lg:col-span-6">
          <section className="space-y-5 rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_1px_2px_rgba(11,34,57,0.04)] sm:p-6">
            <header className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0B2239] sm:text-lg">
                  Reglas de reserva y cobro
                </h2>
                {isInitialSetup && (
                  <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#124696]">
                    Sugerido para Perú
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Elige cómo aseguran su cancha los jugadores. El precio por hora se define en{" "}
                <Link
                  href="/dueno/config?tab=tarifas"
                  className="font-semibold text-[#124696] hover:underline"
                >
                  Tarifas
                </Link>
                .
              </p>
            </header>

            <fieldset className="space-y-2.5">
              <legend className="mb-2 text-xs font-semibold text-[#0B2239]">
                Modalidad de separación
              </legend>
              {PAYMENT_OPTIONS.map((option) => {
                const selected = payment === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3.5 transition-[border-color,background-color,box-shadow] duration-150 motion-reduce:transition-none ${
                      selected
                        ? "border-[#124696] bg-[#EFF6FF]/45 shadow-[0_1px_2px_rgba(18,70,150,0.08)] ring-1 ring-[#124696]"
                        : "border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="modalidad-cobro"
                      checked={selected}
                      onChange={() => {
                        if (
                          option.value === "parcial" &&
                          tipoAdelanto === "PORCENTAJE" &&
                          valorAdelanto === 100
                        ) {
                          setFields((prev) => ({
                            ...prev,
                            payment: option.value,
                            valorAdelantoStr: "50",
                          }));
                        } else {
                          editField("payment", option.value);
                        }
                      }}
                      disabled={saving}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#124696]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#0B2239]">
                        <span>{option.label}</span>
                        {option.badge && (
                          <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#16A34A]">
                            {option.badge}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                        {option.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            {editingAdvance && (
              <div className="space-y-3.5 rounded-2xl border border-slate-200/85 bg-[#F8FAFC] p-4">
                {payment === "recinto" && (
                  <p className="text-xs font-bold text-[#0B2239] sm:text-sm">
                    Adelanto exigido a jugadores con 4 o más faltas
                  </p>
                )}

                <div
                  role="group"
                  aria-label="Tipo de adelanto"
                  className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/80 bg-white p-1"
                >
                  {(
                    [
                      { value: "PORCENTAJE", label: "Porcentaje (%)" },
                      { value: "MONTO_FIJO", label: "Monto fijo (S/)" },
                    ] as const
                  ).map((item) => {
                    const active = tipoAdelanto === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => {
                          editField("tipoAdelanto", item.value);
                          if (
                            item.value === "PORCENTAJE" &&
                            (!Number.isFinite(valorAdelanto) ||
                              valorAdelanto > maxPercent ||
                              valorAdelanto < 1)
                          ) {
                            editField("valorAdelantoStr", "50");
                          }
                        }}
                        disabled={saving}
                        aria-pressed={active}
                        className={`min-h-10 rounded-lg px-3 text-xs font-bold transition-colors ${
                          active
                            ? "bg-[#0B2239] text-white shadow-2xs"
                            : "text-slate-600 hover:text-[#0B2239]"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {/* Presets rápidos de 1 toque */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-600">
                    Selección rápida en 1 toque
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {tipoAdelanto === "PORCENTAJE" ? (
                      <>
                        {PERCENT_PRESETS.map((pct) => {
                          const isSelected = valorAdelanto === pct;
                          return (
                            <button
                              key={pct}
                              type="button"
                              disabled={saving}
                              aria-pressed={isSelected}
                              onClick={() =>
                                editField("valorAdelantoStr", String(pct))
                              }
                              className={`tabular-nums min-h-10 rounded-xl border px-3 text-xs font-bold transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transform-none ${
                                isSelected
                                  ? "border-[#124696] bg-[#124696] text-white shadow-2xs"
                                  : "border-slate-200/90 bg-white text-[#0B2239] hover:border-[#124696]/40"
                              }`}
                            >
                              {pct === 50 ? "50% · Más usado" : `${pct}%`}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (payment === "parcial") {
                              editField("payment", "total");
                            } else {
                              editField("valorAdelantoStr", "100");
                            }
                          }}
                          className={`tabular-nums min-h-10 rounded-xl border px-3 text-xs font-bold transition-colors ${
                            payment === "recinto" && valorAdelanto === 100
                              ? "border-[#124696] bg-[#124696] text-white shadow-2xs"
                              : "border-slate-200/90 bg-white text-slate-700 hover:border-[#124696]/40 hover:text-[#0B2239]"
                          }`}
                        >
                          100% Pago total
                        </button>
                      </>
                    ) : (
                      FIXED_SOLES_PRESETS.map((monto) => {
                        const isSelected = valorAdelanto === monto;
                        return (
                          <button
                            key={monto}
                            type="button"
                            disabled={saving}
                            aria-pressed={isSelected}
                            onClick={() =>
                              editField("valorAdelantoStr", String(monto))
                            }
                            className={`tabular-nums min-h-10 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                              isSelected
                                ? "border-[#124696] bg-[#124696] text-white shadow-2xs"
                                : "border-slate-200/90 bg-white text-[#0B2239] hover:border-[#124696]/40"
                            }`}
                          >
                            S/ {monto}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cfg-valor-adelanto"
                    className="mb-1.5 block text-xs font-semibold text-[#0B2239]"
                  >
                    {tipoAdelanto === "PORCENTAJE"
                      ? `O escribe un porcentaje personalizado (1% a ${maxPercent}%)`
                      : "O escribe un monto fijo personalizado (S/)"}
                  </label>
                  <div className="relative">
                    <input
                      id="cfg-valor-adelanto"
                      type="text"
                      inputMode="decimal"
                      value={valorAdelantoStr}
                      onChange={(e) => {
                        editField("valorAdelantoStr", e.target.value);
                        if (fieldErrors.valor_adelanto) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.valor_adelanto;
                            return next;
                          });
                        }
                      }}
                      disabled={saving}
                      className="tabular-nums min-h-11 w-full rounded-xl border border-slate-200/90 bg-white px-3.5 pr-12 text-base font-bold text-[#0B2239] focus:border-[#124696] focus:ring-2 focus:ring-[#124696]/25 focus:outline-none md:text-sm"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-xs font-bold text-slate-500">
                      {tipoAdelanto === "PORCENTAJE" ? "%" : "S/"}
                    </span>
                  </div>
                  {fieldErrors.valor_adelanto && (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]">
                      {fieldErrors.valor_adelanto}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Simulador en vivo de 1 línea */}
            <output
              aria-live="polite"
              className="tabular-nums block rounded-xl border border-[#124696]/20 bg-[#EFF6FF]/55 px-3.5 py-3 text-xs leading-relaxed text-slate-700 sm:text-sm"
            >
              {renderSimuladorEnVivo({
                payment,
                tipoAdelanto,
                valorAdelanto,
                advanceIsValid,
                exigir4Faltas,
              })}
            </output>

            {needsMetodoCobroNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-slate-700">
                <span className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 shrink-0 text-[#124696]" aria-hidden="true" />
                  <span>
                    Recuerda registrar tu Yape, Plin o cuenta antes de publicar la sede.
                  </span>
                </span>
                <Link
                  href="/dueno/config?tab=cobros"
                  className="font-bold text-[#124696] hover:underline"
                >
                  Ir a Cobros →
                </Link>
              </div>
            )}

            {/* Regla persuasiva y humana de 4+ inasistencias (No-Shows) */}
            <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldAlert
                      className="h-4 w-4 shrink-0 text-[#0B2239]"
                      aria-hidden="true"
                    />
                    <span
                      id="label-exigir-faltas"
                      className="text-sm font-bold text-[#0B2239]"
                    >
                      Proteger horarios ante jugadores con 4 o más faltas
                    </span>
                    <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#16A34A]">
                      Recomendado
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Protege tus horarios pico contra clientes que reservan y no llegan: si un jugador acumula 4 o más inasistencias (No-Shows) en la plataforma, el sistema le exigirá automáticamente abonar por adelantado para poder separar cancha.
                  </p>
                  <p className="text-xs font-medium text-[#0B2239]">
                    Así aseguras tus ingresos sin poner trabas a tus clientes cumplidos de siempre.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={exigir4Faltas}
                  aria-labelledby="label-exigir-faltas"
                  disabled={saving}
                  onClick={() => editField("exigir4Faltas", !exigir4Faltas)}
                  className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-end focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none"
                >
                  <span
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-150 motion-reduce:transition-none ${
                      exigir4Faltas ? "bg-[#16A34A]" : "bg-slate-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-150 motion-reduce:transition-none ${
                        exigir4Faltas ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>

            {/* Anticipación mínima para reservar */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-[#0B2239] sm:text-sm">
                Anticipación mínima para reservar por la app
              </span>
              <div className="flex flex-wrap gap-2">
                {anticipacionChips.map((mins) => {
                  const selected = margenMin === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => editField("margenMin", mins)}
                      disabled={saving}
                      aria-pressed={selected}
                      className={`tabular-nums min-h-11 rounded-xl border px-3.5 text-xs font-bold transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transform-none ${
                        selected
                          ? "border-[#124696] bg-[#EFF6FF] text-[#124696]"
                          : "border-slate-200/90 bg-[#F8FAFC] text-slate-700 hover:border-slate-300 hover:text-[#0B2239]"
                      }`}
                    >
                      {mins === 60
                        ? "60 min (1 h)"
                        : mins === 120
                          ? "120 min (2 h)"
                          : `${mins} min`}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {margenMin === 0
                  ? "Los jugadores podrán separar incluso minutos antes de que empiece el turno."
                  : `Evita reservas sorpresa de último minuto: nadie podrá separar por internet cuando falten menos de ${
                      margenMin === 60
                        ? "1 hora"
                        : margenMin === 120
                          ? "2 horas"
                          : `${margenMin} minutos`
                    } para el partido (en recepción sí podrás registrarlas manualmente).`}
              </p>
            </div>

            {/* Progressive disclosure: Ajustes avanzados de tiempo y reprogramación */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white">
              <button
                type="button"
                aria-expanded={openAdvanced}
                aria-controls={advancedPanelId}
                onClick={() => setOpenAdvanced((prev) => !prev)}
                className="flex min-h-13 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50/80 focus-visible:ring-2 focus-visible:ring-[#124696]/30 focus-visible:outline-none"
              >
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-[#0B2239] sm:text-sm">
                    Tiempos de espera de pago, bloques y reprogramación
                  </span>
                  {!openAdvanced && (
                    <span className="tabular-nums mt-0.5 block truncate text-xs text-slate-500">
                      Espera de pago: {holdDuracionMin} min · Reprogramación: mín. {horasMinCancelacion} h · Turnos de {unidadReservaMin} min
                    </span>
                  )}
                </div>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4.5 w-4.5 shrink-0 text-slate-500 transition-transform duration-150 motion-reduce:transition-none ${
                    openAdvanced ? "rotate-180 text-[#124696]" : ""
                  }`}
                />
              </button>

              {openAdvanced && (
                <div
                  id={advancedPanelId}
                  className="space-y-4 border-t border-slate-200/80 bg-[#F8FAFC]/65 p-4"
                >
                  <div>
                    <span className="mb-1.5 block text-xs font-bold text-[#0B2239]">
                      Tiempo máximo para enviar captura de pago
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {holdChips.map((mins) => {
                        const active = holdDuracionMin === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            disabled={saving}
                            aria-pressed={active}
                            onClick={() => editField("holdDuracionMin", mins)}
                            className={`tabular-nums min-h-10 rounded-xl border px-3 text-xs font-bold transition-colors ${
                              active
                                ? "border-[#124696] bg-[#124696] text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:text-[#0B2239]"
                            }`}
                          >
                            {mins} min
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">
                      Si el jugador no sube su comprobante en {holdDuracionMin} minutos, el horario vuelve a liberarse solo.
                    </p>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-bold text-[#0B2239]">
                      Anticipación mínima para evaluar una reprogramación
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {horasReprogChips.map((hrs) => {
                        const active = horasMinCancelacion === hrs;
                        return (
                          <button
                            key={hrs}
                            type="button"
                            disabled={saving}
                            aria-pressed={active}
                            onClick={() =>
                              editField("horasMinCancelacion", hrs)
                            }
                            className={`tabular-nums min-h-10 rounded-xl border px-3 text-xs font-bold transition-colors ${
                              active
                                ? "border-[#124696] bg-[#124696] text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:text-[#0B2239]"
                            }`}
                          >
                            {hrs === 0 ? "Sin mínimo (0 h)" : `${hrs} horas`}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">
                      Referencia operativa cuando un cliente solicita mover su turno (siempre sujeto a aprobación de tu sede).
                    </p>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-bold text-[#0B2239]">
                      Duración mínima de los bloques de alquiler
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { value: 60, label: "60 min (Horas exactas)" },
                          { value: 30, label: "30 min (Medias horas)" },
                        ] as const
                      ).map((opt) => {
                        const active = unidadReservaMin === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={saving}
                            aria-pressed={active}
                            onClick={() =>
                              editField("unidadReservaMin", opt.value)
                            }
                            className={`tabular-nums min-h-10 rounded-xl border px-3 text-xs font-bold transition-colors ${
                              active
                                ? "border-[#124696] bg-[#124696] text-white"
                                : "border-slate-200 bg-white text-slate-700 hover:text-[#0B2239]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/70 bg-amber-50/90 p-3.5 text-xs leading-relaxed font-medium text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                Política operativa: los pagos se reciben directamente en tus cuentas y los adelantos validados no generan devoluciones automáticas.
              </span>
            </div>
          </section>
        </div>
      </div>

      {/* Barra inferior limpia y fija en móvil para estado de guardado sin incertidumbre */}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-[0_8px_24px_rgba(11,34,57,0.08)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-5 lg:bottom-4">
        <div className="flex items-center gap-2 text-xs font-semibold">
          {isDirty ? (
            <>
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#F59E0B]"
              />
              <span className="text-amber-950">
                {isInitialSetup && !hasUserEditsFromInitial
                  ? "Configuración inicial sugerida · Carga los términos y guarda"
                  : "Tienes cambios pendientes de guardar"}
              </span>
            </>
          ) : (
            <>
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#16A34A]"
                aria-hidden="true"
              />
              <span className="text-slate-700">
                Todos tus cambios están guardados
              </span>
            </>
          )}
        </div>

        <button
          type="submit"
          disabled={!isDirty || saving}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-6 py-3 text-sm font-bold text-white shadow-xs transition-[background-color,transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0E3A7D] active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#124696]/35 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none sm:w-auto"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? "Guardando cambios…" : "Guardar cambios"}</span>
        </button>
      </div>
    </form>
  );
}
