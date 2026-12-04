"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { DUENO_CACHE_KEYS } from "@/webapp/api/dueno";
import { getDuenoRecepcionistas } from "@/webapp/api/duenoOperacionConfig";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { useSedeActiva } from "@/webapp/features/dueno/sedes/SedeActivaContext";
import { updateDuenoComplejo } from "@/webapp/api/duenoConfig";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import { useTransientBanner } from "@/webapp/hooks/useTransientBanner";
import {
  ApiClientError,
  isAbortError,
  type RequisitoPublicacion,
} from "@/webapp/types/api";
import { formatSoles } from "@/webapp/lib/peruFormat";
import type {
  DuenoComplejoPerfil,
} from "@/webapp/types/dueno";

const DEFAULT_TERMINOS_SUGERIDOS =
  "Presentarse 10 minutos antes del turno con zapatillas para grass sintético. Los adelantos validados reservan el horario en firme y no generan devoluciones automáticas.";

const BASE_ANTICIPACION_OPTIONS = [30, 60, 90, 120] as const;

interface ConfigPerfilReglasTabProps {
  complejo: DuenoComplejoPerfil;
}

const MAX_MONTO_FIJO = 99_999_999.99;
const PAYMENT_OPTIONS = [
  { value: "parcial", label: "Pedir adelanto para separar", badge: "Recomendado", description: "El jugador separa su turno con un porcentaje o un monto fijo." },
  { value: "total", label: "Cobrar 100% por adelantado", badge: null, description: "El jugador paga el turno completo antes de asistir." },
  { value: "recinto", label: "Cobro 100% al llegar a la cancha", badge: null, description: "El jugador paga el turno en el complejo." },
] as const;

function profileFields(complejo: DuenoComplejoPerfil) {
  const tipoAdelanto = complejo.tipo_adelanto;
  const valor = complejo.valor_adelanto;
  const isFull = tipoAdelanto === "PORCENTAJE" && valor === 100;
  const payment: (typeof PAYMENT_OPTIONS)[number]["value"] = complejo.modalidad_pago === "SIN_ADELANTO"
    ? "recinto" : isFull ? "total" : "parcial";

  return {
    nombre: complejo.nombre,
    telefono: complejo.telefono_contacto ?? "",
    contactoId: complejo.contacto_recepcionista_id ?? null,
    descripcion: complejo.descripcion ?? "",
    terminos: complejo.terminos_reserva?.trim() || DEFAULT_TERMINOS_SUGERIDOS,
    payment,
    tipoAdelanto,
    valorAdelantoStr: String(valor),
    margenMin: complejo.margen_anticipacion_min,
    exigir4Faltas: complejo.exigir_adelanto_si_4_faltas,
  };
}

type ProfileFields = ReturnType<typeof profileFields>;

function parseAdvance(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return NaN;
  return Math.round(Number(clean) * 100) / 100;
}

export function ConfigPerfilReglasTab({ complejo }: ConfigPerfilReglasTabProps) {
  const { actualizarResumen } = useSedeActiva();
  const recepcionistas = useSwrResource(DUENO_CACHE_KEYS.recepcionistas, getDuenoRecepcionistas);
  const [server, setServer] = useState(complejo);
  const [fields, setFields] = useState<ProfileFields>(() => profileFields(complejo));
  const { nombre, telefono, contactoId, descripcion, terminos, payment, tipoAdelanto, valorAdelantoStr, margenMin, exigir4Faltas } = fields;

  const baseline = profileFields(server);
  const hasEdits = Object.keys(baseline).some((key) => {
    const field = key as keyof ProfileFields;
    return fields[field] !== baseline[field];
  });
  const contactChanged = contactoId !== baseline.contactoId;
  const eligibleContacts = recepcionistas.data?.filter((person) => person.activo && person.telefono.trim()) ?? [];
  const selectedContact = eligibleContacts.find((person) => person.id === contactoId);
  const previewChanged = contactChanged || (!contactoId && telefono.trim() !== baseline.telefono.trim());
  const previewPhone = previewChanged
    ? (selectedContact?.telefono ?? telefono.trim())
    : complejo.telefono_contacto_efectivo;
  const isDirty = hasEdits || !server.terminos_reserva?.trim();

  if (server !== complejo) {
    setServer(complejo);
    const incoming = profileFields(complejo);
    setFields(hasEdits
      ? { ...fields, contactoId: contactChanged ? contactoId : incoming.contactoId }
      : incoming);
  }

  function editField<K extends keyof ProfileFields>(key: K, value: ProfileFields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  const editingAdvance = payment === "parcial" || (payment === "recinto" && exigir4Faltas);
  const valorAdelanto = parseAdvance(valorAdelantoStr);
  const maxPercent = payment === "parcial" ? 99.99 : 100;
  const advanceIsValid = Number.isFinite(valorAdelanto) && (tipoAdelanto === "PORCENTAJE"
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
    if (Number.isInteger(complejo.margen_anticipacion_min) && complejo.margen_anticipacion_min >= 0) {
      set.add(complejo.margen_anticipacion_min);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [complejo.margen_anticipacion_min]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextFieldErrors: Record<string, string> = {};
    if (contactChanged && contactoId && !selectedContact) {
      nextFieldErrors.contacto_recepcionista_id = "Elige un recepcionista activo con teléfono o usa el número principal.";
    }
    const cleanNombre = nombre.trim();
    const cleanTelefono = telefono.trim();
    const cleanDescripcion = descripcion.trim();
    const cleanTerminos = terminos.trim();

    if (cleanNombre.length < 2 || cleanNombre.length > 150) {
      nextFieldErrors.nombre = "El nombre debe tener entre 2 y 150 caracteres.";
    }
    if (cleanTelefono.length > 20) {
      nextFieldErrors.telefono_contacto =
        "El teléfono no puede superar los 20 caracteres.";
    }
    if (cleanDescripcion.length > 4000) {
      nextFieldErrors.descripcion =
        "La descripción no puede exceder los 4000 caracteres.";
    }
    if (!cleanTerminos || cleanTerminos.length > 10000) {
      nextFieldErrors.terminos_reserva =
        "Ingresa las reglas o términos básicos de reserva (máx. 10000 caracteres).";
    }

    if (editingAdvance && !advanceIsValid) {
      nextFieldErrors.valor_adelanto = tipoAdelanto === "PORCENTAJE"
        ? `Ingresa un porcentaje entre 1% y ${maxPercent}%.`
        : "Ingresa un monto entre S/ 0.01 y S/ 99,999,999.99.";
    }

    const storedAdvanceIsValid = Number.isFinite(complejo.valor_adelanto) &&
      (complejo.tipo_adelanto === "PORCENTAJE"
        ? complejo.valor_adelanto >= 1 && complejo.valor_adelanto <= 100
        : complejo.tipo_adelanto === "MONTO_FIJO" &&
          complejo.valor_adelanto >= 0.01 && complejo.valor_adelanto <= MAX_MONTO_FIJO);
    const advance = payment === "total"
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

    try {
      const saved = await updateDuenoComplejo(
        {
          nombre: cleanNombre,
          telefono_contacto: cleanTelefono,
          ...(contactChanged ? { contacto_recepcionista_id: contactoId } : {}),
          descripcion: cleanDescripcion,
          terminos_reserva: cleanTerminos,
          modalidad_pago: payment === "recinto" ? "SIN_ADELANTO" : "CON_ADELANTO",
          ...advance,
          margen_anticipacion_min: margenMin,
          exigir_adelanto_si_4_faltas: exigir4Faltas,
        }
      );
      void actualizarResumen();
      if (controller.signal.aborted) {
        return;
      }
      setFields(profileFields(saved));
      showTransientBanner("Perfil y reglas de cobro guardados correctamente.");
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        if (err.code === "RECEPCIONISTA_CONTACTO_INVALIDO") {
          void recepcionistas.revalidate();
          setErrorMsg("Ese recepcionista ya no está disponible. Elige otro contacto o usa el teléfono principal.");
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
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {feedbackBanner && (
        <output className="flex items-center gap-2.5 rounded-2xl border border-[#16A34A]/30 bg-[#DCFCE7] px-4 py-3 text-sm font-semibold text-[#16A34A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedbackBanner}</span>
        </output>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 text-sm text-[#DC2626]"
        >
          <div className="flex items-start gap-2.5 font-semibold">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {missingReqs.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-7 text-xs text-[#991B1B]">
              {missingReqs.map((r) => (
                <li key={r.codigo}>{r.mensaje}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* Columna izquierda: Datos del complejo */}
        <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6">
          <h2 className="text-base font-bold text-[#111827] sm:text-lg">
            Datos del complejo
          </h2>

          <div>
            <label
              htmlFor="cfg-nombre"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Nombre
            </label>
            <input
              id="cfg-nombre"
              type="text"
              maxLength={150}
              required
              value={nombre}
              onChange={(e) => editField("nombre", e.target.value)}
              disabled={saving}
              placeholder="Ej. Complejo El Golazo"
              className="min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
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
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Teléfono principal del complejo
            </label>
            <input
              id="cfg-telefono"
              type="tel"
              inputMode="tel"
              maxLength={20}
              value={telefono}
              onChange={(e) => editField("telefono", e.target.value)}
              disabled={saving}
              placeholder="Ej. 987 654 321"
              className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.telefono_contacto && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.telefono_contacto}
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
            <label htmlFor="cfg-contacto-publico" className="block text-sm font-bold text-[#0B2239]">
              Teléfono visible para jugadores (WhatsApp / En ruta)
            </label>
            <select
              id="cfg-contacto-publico"
              value={contactoId ?? ""}
              onChange={(event) => editField("contactoId", event.target.value || null)}
              disabled={saving}
              aria-invalid={Boolean(fieldErrors.contacto_recepcionista_id)}
              aria-describedby="cfg-contacto-ayuda"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-[#0B2239]"
            >
              <option value="">Teléfono principal del complejo</option>
              {contactoId && !selectedContact && (
                <option value={contactoId} disabled>Recepcionista asignado</option>
              )}
              {eligibleContacts.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.nombre_completo} · {person.telefono}
                </option>
              ))}
            </select>
            {fieldErrors.contacto_recepcionista_id && (
              <p className="text-xs font-medium text-[#DC2626]">{fieldErrors.contacto_recepcionista_id}</p>
            )}
            <p id="cfg-contacto-ayuda" className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
              {recepcionistas.isLoading
                ? "Cargando el equipo de recepción…"
                : recepcionistas.error
                  ? "No se pudo actualizar la lista de recepcionistas."
                  : "Solo puedes elegir recepcionistas activos con teléfono."}
              <Link href="/dueno/config?tab=recepcionistas" className="inline-flex min-h-11 items-center font-semibold text-[#124696] underline">
                Gestionar recepcionistas
              </Link>
            </p>
            <output aria-live="polite" className="block rounded-lg bg-slate-50 px-3 py-2 text-sm text-[#0B2239]">
              <span className="block text-xs text-slate-600">
                {previewChanged ? "Vista previa al guardar" : "Número visible actualmente"}
              </span>
              <strong className="tabular-nums">
                {contactChanged && contactoId && !selectedContact
                  ? "Elige un contacto disponible"
                  : previewPhone || "Sin teléfono público"}
              </strong>
            </output>
          </div>

          <div>
            <label
              htmlFor="cfg-descripcion"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Descripción breve
            </label>
            <textarea
              id="cfg-descripcion"
              rows={3}
              maxLength={4000}
              value={descripcion}
              onChange={(e) => editField("descripcion", e.target.value)}
              disabled={saving}
              placeholder="Ej. 3 canchas de grass sintético con iluminación LED y estacionamiento."
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            {fieldErrors.descripcion && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.descripcion}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="cfg-terminos"
              className="mb-1.5 block text-xs font-semibold text-[#111827]"
            >
              Términos y reglas para el jugador
            </label>
            <textarea
              id="cfg-terminos"
              rows={3}
              maxLength={10000}
              value={terminos}
              onChange={(e) => editField("terminos", e.target.value)}
              disabled={saving}
              placeholder="Indica las normas de ingreso, puntualidad y calzado permitido."
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-sm text-[#111827] focus:border-[#124696] focus:bg-white focus:ring-2 focus:ring-[#124696]/15 focus:outline-none disabled:opacity-60"
            />
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Visible antes de confirmar una reserva (obligatorio para publicar).
            </p>
            {fieldErrors.terminos_reserva && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.terminos_reserva}
              </p>
            )}
          </div>
        </section>

        {/* Columna derecha: Reglas de reserva y cobro */}
        <section className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_3px_rgba(11,34,57,0.04)] sm:p-6">
          <header className="space-y-2">
            <h2 className="text-base font-bold text-[#111827] sm:text-lg">
              Reglas de reserva y cobro
            </h2>
            <p className="text-sm text-[#6B7280]">
              Aquí defines cómo el jugador separa su turno. El precio por hora de cada cancha se configura aparte en la pestaña Tarifas.
            </p>
          </header>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs font-semibold text-[#111827]">Modalidad de cobro</legend>
            {PAYMENT_OPTIONS.map((option) => (
              <label
                key={option.value}
                className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-[#111827] ${payment === option.value ? "border-[#124696] ring-1 ring-[#124696]" : "border-[#6B7280]/35"}`}
              >
                <input
                  type="radio"
                  name="modalidad-cobro"
                  checked={payment === option.value}
                  onChange={() => {
                    if (option.value === "parcial" && tipoAdelanto === "PORCENTAJE" && valorAdelanto === 100) {
                      setFields((prev) => ({ ...prev, payment: option.value, valorAdelantoStr: "50" }));
                    } else {
                      editField("payment", option.value);
                    }
                  }}
                  disabled={saving}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#124696]"
                />
                <span>
                  <span className="flex flex-wrap items-center gap-2 text-sm font-bold">
                    {option.label}
                    {option.badge && (
                      <span className={`rounded-full px-2 py-0.5 text-xs ${option.value === "parcial" ? "bg-[#DCFCE7] text-[#16A34A]" : "text-[#6B7280]"}`}>
                        {option.badge}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs text-[#6B7280]">{option.description}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {editingAdvance && (
            <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 transition-all">
              {payment === "recinto" && (
                <p className="text-sm font-semibold text-[#111827]">Adelanto para jugadores con 4 o más faltas</p>
              )}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: "PORCENTAJE", label: "Porcentaje del turno (%)" },
                    { value: "MONTO_FIJO", label: "Monto fijo de separación (S/)" },
                  ] as const
                ).map((item) => {
                  const active = tipoAdelanto === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => editField("tipoAdelanto", item.value)}
                      disabled={saving}
                      aria-pressed={active}
                      className={`min-h-11 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                        active
                          ? "border-[#124696] bg-[#124696] text-white"
                          : "border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="cfg-valor-adelanto"
                  className="mb-1.5 block text-xs font-semibold text-[#111827]"
                >
                  {tipoAdelanto === "PORCENTAJE"
                    ? `Porcentaje a cobrar por adelantado (1% a ${maxPercent}%)`
                    : "Monto fijo a cobrar por adelantado (S/)"}
                </label>
                <div className="relative">
                  <input
                    id="cfg-valor-adelanto"
                    type="text"
                    inputMode="decimal"
                    value={valorAdelantoStr}
                    onChange={(e) => editField("valorAdelantoStr", e.target.value)}
                    disabled={saving}
                    className="tabular-nums min-h-11 w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 pr-12 text-sm font-semibold text-[#111827] focus:border-[#124696] focus:ring-2 focus:ring-[#124696]/15 focus:outline-none"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-xs font-bold text-[#6B7280]">
                    {tipoAdelanto === "PORCENTAJE" ? "%" : "S/"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#6B7280]">Es solo el adelanto para separar el turno, no el precio total de la cancha.</p>
                {fieldErrors.valor_adelanto && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.valor_adelanto}
                  </p>
                )}
              </div>
              {payment === "parcial" && (
                <output className="tabular-nums block rounded-xl border border-[#124696]/25 bg-white px-3 py-2.5 text-sm text-[#111827]">
                  {!advanceIsValid
                    ? "Ingresa un adelanto válido para ver el ejemplo con un turno de S/ 100.00."
                    : valorAdelanto >= 100
                      ? `En un turno de S/ 100.00, el jugador adelanta S/ 100.00. El cobro se limita al precio del turno.`
                      : `Ejemplo en un turno de S/ 100.00: el jugador adelanta ${formatSoles(valorAdelanto)} ${tipoAdelanto === "PORCENTAJE" ? "por Yape/Plin" : "para separar"} y paga ${formatSoles(100 - valorAdelanto)} al llegar.`}
                </output>
              )}
            </div>
          )}

          <div>
            <span className="mb-2 block text-xs font-semibold text-[#111827]">
              Anticipación mínima para reservar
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
                    className={`tabular-nums min-h-11 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                      selected
                        ? "border-[#124696] bg-[#EFF6FF] text-[#124696]"
                        : "border-[#E5E7EB] bg-[#F8FAFC] text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-[#6B7280]">
              {margenMin === 0
                ? "Con 0 min, se puede reservar hasta la hora de inicio del turno."
                : `Con ${margenMin} min, nadie podrá reservar un turno que empiece en menos de ${margenMin === 60 ? "1 hora" : margenMin === 120 ? "2 horas" : `${margenMin} minutos`}.`}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
            <span
              id="label-exigir-faltas"
              className="text-xs leading-snug font-semibold text-[#111827] sm:text-sm"
            >
              Exigir adelanto a jugadores con 4 o más faltas (No-Show)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={exigir4Faltas}
              aria-labelledby="label-exigir-faltas"
              disabled={saving}
              onClick={() => editField("exigir4Faltas", !exigir4Faltas)}
              className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-end"
            >
              <span
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                  exigir4Faltas ? "bg-[#16A34A]" : "bg-[#E5E7EB]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    exigir4Faltas ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] p-3.5 text-xs leading-relaxed font-medium text-[#92400E]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>
              Política de plataforma: los adelantos validados no generan
              devoluciones automáticas.
            </span>
          </div>

          <button
            type="submit"
            disabled={!isDirty || saving}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#124696] px-5 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0E3A7D] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{saving ? "Guardando cambios..." : "Guardar cambios"}</span>
          </button>
        </section>
      </div>
    </form>
  );
}
