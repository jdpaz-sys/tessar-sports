"use client";

import { Building2, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createDuenoSede, getMisComplejos } from "@/webapp/api/dueno";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import { normalizePeruPhone, validatePeruPhoneField } from "@/webapp/lib/peruPhone";
import { isAbortError } from "@/webapp/types/api";
import type { NuevaSede, SedeDueno } from "@/webapp/types/duenoPlan";
import { describeError, DuenoDialog, Field, inputClass, IssueMessage, primaryButton, secondaryButton, type FormIssue } from "../components/DuenoForms";
import { useSedeActiva } from "./SedeActivaContext";

const fields = [
  { name: "nombre", label: "Nombre de la sede", required: true, max: 150 },
  { name: "departamento", label: "Departamento", required: true, max: 60 },
  { name: "provincia", label: "Provincia", required: true, max: 60 },
  { name: "distrito", label: "Distrito", required: true, max: 80 },
  { name: "slug", label: "Identificador en la URL", max: 120, hint: "Se genera automáticamente si lo dejas vacío." },
  { name: "telefono_contacto", label: "Teléfono de contacto", type: "tel", max: 20, hint: "Si lo dejas vacío, se usa el teléfono del dueño." },
  { name: "descripcion", label: "Descripción", max: 1000 },
] as const;

function NewSedeDialog({ blocked, onClose, onCreated }: {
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
        const { plan_actual, uso_actual } = await getMisComplejos(signal, source.id);
        const limit = plan_actual?.max_complejos;
        if (limit != null && uso_actual.complejos_total >= limit) {
          setIssue({ code: "LIMITE_PLAN_COMPLEJOS", message: "Tu plan ya alcanzó el límite de sedes.", details: {} });
          return;
        }
      }
      const created = await createDuenoSede(body, signal);
      onCreated(created.id);
    } catch (error) {
      if (!isAbortError(error)) setIssue(describeError(error, "No se pudo crear la sede. Vuelve a intentarlo."));
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const block = blocked ?? (issue?.code === "LIMITE_PLAN_COMPLEJOS" || issue?.code === "SUSCRIPCION_NO_VIGENTE" ? issue.message : null);

  return (
    <DuenoDialog title="Nueva sede" onClose={onClose} busy={busy}>
      {block ? (
        <div className="space-y-4">
          <p role="status" className="rounded-xl border border-[#F59E0B] bg-amber-50 p-4 text-sm text-amber-950">{block}</p>
          <Link href="/dueno/plan" onClick={onClose} className={primaryButton}>Ir a Mi Plan</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
            La nueva sede hereda tu plan y vigencia activa. Su estado inicial será En configuración.
          </p>
          {issue && <IssueMessage issue={issue} fields={fields.map(({ name }) => name)} />}
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            {fields.map(({ name, label, max, ...options }) => (
              <div key={name} className={name === "nombre" || name === "descripcion" ? "sm:col-span-2" : undefined}>
                {name === "telefono_contacto" ? (
                  <div className="space-y-1">
                    <label htmlFor="sede-telefono-contacto" className="block text-sm font-semibold text-[#0B2239]">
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
                  <Field name={name} label={label} hint={"hint" in options ? options.hint : undefined} issue={issue}>
                    {name === "descripcion"
                      ? <textarea name={name} maxLength={max} rows={2} className={inputClass} aria-invalid={Boolean(issue?.details[name])} />
                      : <input name={name} required={"required" in options} minLength={name === "nombre" ? 2 : undefined}
                          maxLength={max} type={"type" in options ? options.type : "text"} className={inputClass} aria-invalid={Boolean(issue?.details[name])} />}
                  </Field>
                )}
              </div>
            ))}
          </fieldset>
          <button className={primaryButton} type="submit" disabled={busy}>{busy ? "Creando sede…" : "Crear sede"}</button>
        </form>
      )}
    </DuenoDialog>
  );
}

function fuenteVigente(sedes: SedeDueno[], now: number): SedeDueno | undefined {
  let source: SedeDueno | undefined;
  let latest = now;
  for (const sede of sedes) {
    const end = sede.suscripcion_vence_at ? Date.parse(sede.suscripcion_vence_at) : 0;
    if (end > latest && ["PRUEBA", "ACTIVA"].includes(sede.estado_suscripcion)) {
      source = sede;
      latest = end;
    }
  }
  return source;
}

export function SedeSelector({ perfil }: { perfil?: Pick<SedeDueno, "id" | "nombre" | "publicado"> }) {
  const pathname = usePathname();
  const { sedeActiva, resumen, actualizadoEn, error, cargando, seleccionarSede, actualizarResumen } = useSedeActiva();
  const [dialog, setDialog] = useState(false);
  const [createdId, setCreatedId] = useState<string>();
  const source = resumen && fuenteVigente(resumen.complejos, actualizadoEn);
  const limit = resumen?.plan_actual?.max_complejos;
  const blocked = !source ? "Tu suscripción debe estar vigente para crear una sede."
    : source.id === sedeActiva?.id && limit != null && resumen && resumen.uso_actual.complejos_total >= limit
      ? "Tu plan ya alcanzó el límite de sedes." : null;

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void actualizarResumen(); });
    return () => { mounted = false; };
  }, [pathname, actualizarResumen]);

  const sedes = resumen?.complejos ?? [];
  const active = perfil?.id === sedeActiva?.id && perfil ? perfil : sedeActiva;
  const ready = createdId === sedeActiva?.id;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 sm:gap-4">
        <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#124696] sm:flex"><Building2 size={20} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1 sm:flex-none">
          {sedes.length > 1 ? (
            <select aria-label="Sede activa" value={sedeActiva?.id ?? ""} disabled={cargando || Boolean(createdId && !ready)}
              onChange={(event) => { setCreatedId(undefined); void seleccionarSede(event.currentTarget.value); }}
              className="min-h-11 w-full max-w-xs truncate rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-[#0B2239]">
              {sedes.map((sede) => <option key={sede.id} value={sede.id}>{sede.id === active?.id ? active.nombre : sede.nombre}</option>)}
            </select>
          ) : <p className="truncate text-sm font-semibold text-[#0B2239]">{active?.nombre ?? "Sede activa"}</p>}
          {active && <p className={active.publicado ? "text-xs text-green-800" : "text-xs text-slate-600"}>
            {active.publicado ? "Publicado" : "En configuración"}
          </p>}
        </div>
        <button type="button" onClick={() => setDialog(true)} disabled={!resumen || cargando || Boolean(createdId && !ready)} className={`${secondaryButton} shrink-0`}>
          <Plus size={16} aria-hidden="true" /> Nueva sede
        </button>
      </div>
      {error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-800">
        <p>{error.message}</p>
        <button type="button" className={secondaryButton} onClick={() => void (createdId ? seleccionarSede(createdId) : actualizarResumen())}>Reintentar</button>
      </div>}
      {createdId && <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900">
        <p>{ready ? "Sede creada y seleccionada." : "Sede creada. Estamos activándola."}</p>
        {ready && <>
          <Link href="/dueno/config" onClick={() => setCreatedId(undefined)} className={secondaryButton}>Configurar sede</Link>
          <button type="button" onClick={() => setCreatedId(undefined)} className={secondaryButton}>Permanecer aquí</button>
        </>}
      </div>}
      {dialog && <NewSedeDialog blocked={blocked} onClose={() => setDialog(false)} onCreated={(id) => {
        setDialog(false);
        setCreatedId(id);
        void seleccionarSede(id);
      }} />}
    </div>
  );
}
