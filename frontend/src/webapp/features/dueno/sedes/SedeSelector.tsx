"use client";

import { Building2, Check, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createDuenoSede, getMisComplejos } from "@/webapp/api/dueno";
import { MobileSheet } from "@/webapp/components/MobileSheet";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import {
  normalizePeruPhone,
  validatePeruPhoneField,
} from "@/webapp/lib/peruPhone";
import { isAbortError } from "@/webapp/types/api";
import type { NuevaSede, SedeDueno } from "@/webapp/types/duenoPlan";
import {
  describeError,
  DuenoDialog,
  Field,
  inputClass,
  IssueMessage,
  primaryButton,
  secondaryButton,
  type FormIssue,
} from "../components/DuenoForms";
import { useSedeActiva } from "./SedeActivaContext";

const fields = [
  { name: "nombre", label: "Nombre de la sede", required: true, max: 150 },
  { name: "departamento", label: "Departamento", required: true, max: 60 },
  { name: "provincia", label: "Provincia", required: true, max: 60 },
  { name: "distrito", label: "Distrito", required: true, max: 80 },
  {
    name: "slug",
    label: "Identificador en la URL",
    max: 120,
    hint: "Se genera automáticamente si lo dejas vacío.",
  },
  {
    name: "telefono_contacto",
    label: "Teléfono de contacto",
    type: "tel",
    max: 20,
    hint: "Si lo dejas vacío, se usa el teléfono del dueño.",
  },
  { name: "descripcion", label: "Descripción", max: 1000 },
] as const;

function fuenteVigente(sedes: SedeDueno[], now: number): SedeDueno | undefined {
  let source: SedeDueno | undefined;
  let latest = now;
  for (const sede of sedes) {
    const end = sede.suscripcion_vence_at
      ? Date.parse(sede.suscripcion_vence_at)
      : 0;
    if (
      end > latest &&
      ["PRUEBA", "ACTIVA"].includes(sede.estado_suscripcion)
    ) {
      source = sede;
      latest = end;
    }
  }
  return source;
}

export function NewSedeDialog({
  blocked,
  onClose,
  onCreated,
}: {
  blocked: string | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { sedeActiva, resumen } = useSedeActiva();
  const [issue, setIssue] = useState<FormIssue | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || blocked) return;

    const form = new FormData(event.currentTarget);
    const read = (key: keyof NuevaSede) => String(form.get(key) ?? "").trim();
    const rawTel = read("telefono_contacto");
    const cleanTel = normalizePeruPhone(rawTel);
    const telError = validatePeruPhoneField(cleanTel);
    if (telError) {
      setIssue({
        code: "VALIDATION_ERROR",
        message: "Revisa los datos de la sede antes de continuar.",
        details: { telefono_contacto: telError },
      });
      return;
    }

    const body: NuevaSede = {
      nombre: read("nombre"),
      departamento: read("departamento"),
      provincia: read("provincia"),
      distrito: read("distrito"),
    };
    if (read("slug")) body.slug = read("slug");
    if (cleanTel) body.telefono_contacto = cleanTel;
    if (read("descripcion")) body.descripcion = read("descripcion");
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    setIssue(null);
    try {
      // Las sedes antiguas pueden tener planes distintos. B4 toma la vigencia más larga.
      const source = resumen && fuenteVigente(resumen.complejos, Date.now());
      if (source && source.id !== sedeActiva?.id) {
        const { plan_actual, uso_actual } = await getMisComplejos(
          signal,
          source.id
        );
        const limit = plan_actual?.max_complejos;
        if (limit != null && uso_actual.complejos_total >= limit) {
          setIssue({
            code: "LIMITE_PLAN_COMPLEJOS",
            message: "Tu plan ya alcanzó el límite de sedes.",
            details: {},
          });
          return;
        }
      }
      const created = await createDuenoSede(body, signal);
      onCreated(created.id);
    } catch (error) {
      if (!isAbortError(error)) {
        setIssue(
          describeError(error, "No se pudo crear la sede. Vuelve a intentarlo.")
        );
      }
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const block =
    blocked ??
    (issue?.code === "LIMITE_PLAN_COMPLEJOS" ||
    issue?.code === "SUSCRIPCION_NO_VIGENTE"
      ? issue.message
      : null);

  return (
    <DuenoDialog title="Nueva sede" onClose={onClose} busy={busy}>
      {block ? (
        <div className="space-y-4">
          <p
            role="status"
            className="rounded-xl border border-[#F59E0B] bg-amber-50 p-4 text-sm text-amber-950"
          >
            {block}
          </p>
          <Link href="/dueno/plan" onClick={onClose} className={primaryButton}>
            Ir a Mi Plan
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
            La nueva sede hereda tu plan y vigencia activa. Su estado inicial
            será En configuración.
          </p>
          {issue && (
            <IssueMessage
              issue={issue}
              fields={fields.map(({ name }) => name)}
            />
          )}
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            {fields.map(({ name, label, max, ...options }) => (
              <div
                key={name}
                className={
                  name === "nombre" || name === "descripcion"
                    ? "sm:col-span-2"
                    : undefined
                }
              >
                {name === "telefono_contacto" ? (
                  <div className="space-y-1">
                    <label
                      htmlFor="sede-telefono-contacto"
                      className="block text-sm font-semibold text-[#0B2239]"
                    >
                      {label}
                    </label>
                    <PeruPhoneInput
                      id="sede-telefono-contacto"
                      name={name}
                      disabled={busy}
                      error={issue?.details[name]}
                      hint={"hint" in options ? options.hint : undefined}
                    />
                  </div>
                ) : (
                  <Field
                    name={name}
                    label={label}
                    hint={"hint" in options ? options.hint : undefined}
                    issue={issue}
                  >
                    {name === "descripcion" ? (
                      <textarea
                        name={name}
                        maxLength={max}
                        rows={2}
                        className={inputClass}
                        aria-invalid={Boolean(issue?.details[name])}
                      />
                    ) : (
                      <input
                        name={name}
                        required={"required" in options}
                        minLength={name === "nombre" ? 2 : undefined}
                        maxLength={max}
                        type={"type" in options ? options.type : "text"}
                        className={inputClass}
                        aria-invalid={Boolean(issue?.details[name])}
                      />
                    )}
                  </Field>
                )}
              </div>
            ))}
          </fieldset>
          <button className={`${primaryButton} w-full sm:w-auto`} type="submit" disabled={busy}>
            {busy ? "Creando sede…" : "Crear sede"}
          </button>
        </form>
      )}
    </DuenoDialog>
  );
}

/**
 * Bottom Sheet nativo en móvil para cambiar de sede activa o abrir el alta de `+ Nueva sede`.
 * Renderizado exclusivamente cuando `user.rol === "DUENO"` (CIA).
 */
export function SedeBottomSheet({
  open,
  onClose,
  perfil,
}: {
  open: boolean;
  onClose: () => void;
  perfil?: Pick<SedeDueno, "id" | "nombre" | "publicado">;
}) {
  const {
    sedeActiva,
    resumen,
    actualizadoEn,
    error,
    cargando,
    seleccionarSede,
    actualizarResumen,
  } = useSedeActiva();
  const [newDialogOpen, setNewDialogOpen] = useState(false);

  const source = resumen && fuenteVigente(resumen.complejos, actualizadoEn);
  const limit = resumen?.plan_actual?.max_complejos;
  const blocked = !source
    ? "Tu suscripción debe estar vigente para crear una sede."
    : source.id === sedeActiva?.id &&
        limit != null &&
        resumen &&
        resumen.uso_actual.complejos_total >= limit
      ? "Tu plan ya alcanzó el límite de sedes."
      : null;

  const sedes = resumen?.complejos ?? [];
  const active =
    perfil?.id === sedeActiva?.id && perfil ? perfil : sedeActiva;

  return (
    <>
      <MobileSheet
        open={open}
        onClose={onClose}
        title="Tus sedes"
        subtitle={
          resumen?.plan_actual
            ? `${resumen.uso_actual.complejos_total}${
                limit != null ? ` de ${limit}` : ""
              } sedes en ${resumen.plan_actual.nombre}`
            : "Selecciona la sede con la que vas a operar"
        }
        variant="bottom-only"
        desktopMaxWidthClass="md:max-w-md"
        footer={
          <button
            type="button"
            disabled={!resumen || cargando}
            onClick={() => {
              onClose();
              setNewDialogOpen(true);
            }}
            className="inline-flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#0B2239] px-4 py-3 text-sm font-bold text-white transition-[background-color,transform] duration-150 ease-out select-none hover:bg-[#124696] active:scale-[0.97] disabled:opacity-50 motion-reduce:transform-none"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            <span>Nueva sede</span>
          </button>
        }
      >
        <div className="space-y-3 p-4">
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              <span>{error.message}</span>
              <button
                type="button"
                className="min-h-9 rounded-lg bg-white px-2.5 font-bold text-[#0B2239] ring-1 ring-red-200"
                onClick={() => void actualizarResumen()}
              >
                Reintentar
              </button>
            </div>
          )}

          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-[#F8FAFC]/70">
            {sedes.map((sede) => {
              const isSelected = sede.id === sedeActiva?.id;
              const displayNombre =
                isSelected && active ? active.nombre : sede.nombre;
              const isPublicado =
                isSelected && active ? active.publicado : sede.publicado;

              return (
                <li key={sede.id}>
                  <button
                    type="button"
                    disabled={cargando}
                    onClick={() => {
                      onClose();
                      if (!isSelected) {
                        void seleccionarSede(sede.id);
                      }
                    }}
                    className={`flex min-h-14 w-full touch-manipulation items-center justify-between gap-3 px-4 py-3 text-left transition-[background-color,transform] duration-150 ease-out select-none active:scale-[0.99] disabled:opacity-60 motion-reduce:transform-none ${
                      isSelected ? "bg-white" : "hover:bg-white/80"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                          isSelected
                            ? "border-[#124696]/25 bg-[#EFF6FF] text-[#124696]"
                            : "border-slate-200/80 bg-white text-slate-600"
                        }`}
                      >
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-[#0B2239]">
                          {displayNombre}
                        </span>
                        <span className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full ${
                              isPublicado ? "bg-[#16A34A]" : "bg-[#F59E0B]"
                            }`}
                          />
                          <span>
                            {isPublicado ? "Publicado" : "En configuración"}
                          </span>
                        </span>
                      </span>
                    </span>

                    {isSelected && (
                      <span
                        aria-label="Sede activa"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#16A34A] text-white"
                      >
                        <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </MobileSheet>

      {newDialogOpen && (
        <NewSedeDialog
          blocked={blocked}
          onClose={() => setNewDialogOpen(false)}
          onCreated={(id) => {
            setNewDialogOpen(false);
            void seleccionarSede(id);
          }}
        />
      )}
    </>
  );
}

export function SedeSelector({
  perfil,
}: {
  perfil?: Pick<SedeDueno, "id" | "nombre" | "publicado">;
}) {
  const pathname = usePathname();
  const {
    sedeActiva,
    resumen,
    actualizadoEn,
    error,
    cargando,
    seleccionarSede,
    actualizarResumen,
  } = useSedeActiva();
  const [dialog, setDialog] = useState(false);
  const [createdId, setCreatedId] = useState<string>();
  const source = resumen && fuenteVigente(resumen.complejos, actualizadoEn);
  const limit = resumen?.plan_actual?.max_complejos;
  const blocked = !source
    ? "Tu suscripción debe estar vigente para crear una sede."
    : source.id === sedeActiva?.id &&
        limit != null &&
        resumen &&
        resumen.uso_actual.complejos_total >= limit
      ? "Tu plan ya alcanzó el límite de sedes."
      : null;

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void actualizarResumen();
    });
    return () => {
      mounted = false;
    };
  }, [pathname, actualizarResumen]);

  const sedes = resumen?.complejos ?? [];
  const active = perfil?.id === sedeActiva?.id && perfil ? perfil : sedeActiva;
  const ready = createdId === sedeActiva?.id;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 sm:gap-4">
        <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#124696] sm:flex">
          <Building2 size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 sm:flex-none">
          {sedes.length > 1 ? (
            <select
              aria-label="Sede activa"
              value={sedeActiva?.id ?? ""}
              disabled={cargando || Boolean(createdId && !ready)}
              onChange={(event) => {
                setCreatedId(undefined);
                void seleccionarSede(event.currentTarget.value);
              }}
              className="min-h-11 w-full max-w-xs truncate rounded-lg border border-slate-300 bg-white px-2 text-base font-semibold text-[#0B2239] md:text-sm"
            >
              {sedes.map((sede) => (
                <option key={sede.id} value={sede.id}>
                  {sede.id === active?.id ? active.nombre : sede.nombre}
                </option>
              ))}
            </select>
          ) : (
            <p className="truncate text-sm font-semibold text-[#0B2239]">
              {active?.nombre ?? "Sede activa"}
            </p>
          )}
          {active && (
            <p
              className={
                active.publicado
                  ? "text-xs text-green-800"
                  : "text-xs text-slate-600"
              }
            >
              {active.publicado ? "Publicado" : "En configuración"}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDialog(true)}
          disabled={!resumen || cargando || Boolean(createdId && !ready)}
          className={`${secondaryButton} shrink-0`}
        >
          <Plus size={16} aria-hidden="true" /> Nueva sede
        </button>
      </div>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-red-800"
        >
          <p>{error.message}</p>
          <button
            type="button"
            className={secondaryButton}
            onClick={() =>
              void (createdId
                ? seleccionarSede(createdId)
                : actualizarResumen())
            }
          >
            Reintentar
          </button>
        </div>
      )}
      {createdId && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900"
        >
          <p>
            {ready
              ? "Sede creada y seleccionada."
              : "Sede creada. Estamos activándola."}
          </p>
          {ready && (
            <>
              <Link
                href="/dueno/config"
                onClick={() => setCreatedId(undefined)}
                className={secondaryButton}
              >
                Configurar sede
              </Link>
              <button
                type="button"
                onClick={() => setCreatedId(undefined)}
                className={secondaryButton}
              >
                Permanecer aquí
              </button>
            </>
          )}
        </div>
      )}
      {dialog && (
        <NewSedeDialog
          blocked={blocked}
          onClose={() => setDialog(false)}
          onCreated={(id) => {
            setDialog(false);
            setCreatedId(id);
            void seleccionarSede(id);
          }}
        />
      )}
    </div>
  );
}
