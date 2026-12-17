"use client";

import { ChevronDown } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatDateLima, getTodayIsoDateLima } from "@/webapp/lib/peruFormat";
import type { DashboardPeriodoInfo, DuenoDashboardQuery, PeriodoDashboardClave } from "@/webapp/types/dueno";

const DIAS_MAXIMOS = 3660;
const OPCIONES: Record<PeriodoDashboardClave, string> = {
  hoy: "Hoy",
  "7d": "Últimos 7 días",
  mes: "Este mes",
  mes_anterior: "Mes anterior",
  historico: "Histórico",
  personalizado: "Personalizado",
};

function fechaLima(fecha: string) {
  return formatDateLima(`${fecha}T00:00:00-05:00`);
}

export function describirRangoActivo(periodo: DashboardPeriodoInfo | undefined, query: DuenoDashboardQuery) {
  if (periodo?.es_historico || query.periodo === "historico") return "Desde el primer cobro";
  const desde = periodo?.desde ?? query.desde;
  const hasta = periodo?.hasta ?? query.hasta;
  if (!desde || !hasta) return "Hora de Lima";
  return desde === hasta ? fechaLima(desde) : `${fechaLima(desde)} – ${fechaLima(hasta)}`;
}

export function DashboardPeriodoBar({ query, periodo, onChange }: {
  query: DuenoDashboardQuery;
  periodo?: DashboardPeriodoInfo;
  onChange: (query: DuenoDashboardQuery) => void;
}) {
  const [editingFor, setEditingFor] = useState<DuenoDashboardQuery>();
  const hoy = getTodayIsoDateLima();
  const [desde, setDesde] = useState(query.desde ?? `${hoy.slice(0, 7)}-01`);
  const [hasta, setHasta] = useState(query.hasta ?? hoy);
  const [error, setError] = useState("");
  const editing = editingFor === query;

  function selectPeriod(value: PeriodoDashboardClave) {
    setError("");
    if (value === "personalizado") {
      setDesde(periodo?.desde ?? query.desde ?? `${hoy.slice(0, 7)}-01`);
      setHasta(periodo?.hasta ?? query.hasta ?? hoy);
      setEditingFor(query);
      return;
    }
    setEditingFor(undefined);
    if (value !== query.periodo) onChange({ periodo: value });
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (desde > hasta) {
      setError("La fecha final debe ser igual o posterior a la inicial.");
      return;
    }
    if ((Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1 > DIAS_MAXIMOS) {
      setError(`El período admite hasta ${DIAS_MAXIMOS} días.`);
      return;
    }
    setEditingFor(undefined);
    setError("");
    if (query.periodo !== "personalizado" || desde !== query.desde || hasta !== query.hasta) {
      onChange({ periodo: "personalizado", desde, hasta });
    }
  }

  const inputClass = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-base text-[#0B2239] focus-visible:outline-2 focus-visible:outline-[#124696]";

  return (
    <div className="w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:justify-start">
        <div className="relative">
          <select aria-label="Período económico" className="min-h-11 appearance-none rounded-lg border border-[#D2DFED] bg-white py-2 pr-9 pl-3 text-base font-semibold text-[#124696] hover:bg-[#F6F9FD] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696] sm:text-sm"
            value={editing ? "personalizado" : query.periodo} onChange={(event) => selectPeriod(event.target.value as PeriodoDashboardClave)}>
            {Object.entries(OPCIONES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" aria-hidden="true" />
        </div>
        {query.periodo === "personalizado" && !editing && (
          <button type="button" className="min-h-11 text-sm font-semibold text-[#124696] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => selectPeriod("personalizado")}>Editar fechas</button>
        )}
      </div>
      {editing && (
        <form className="mt-3 max-w-lg border-t border-slate-200 pt-3" onSubmit={apply}>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="min-w-0 text-xs font-semibold text-slate-700">Desde
              <input required type="date" min="0001-01-01" max="9999-12-31" className={inputClass} value={desde}
                aria-invalid={Boolean(error)} aria-describedby={error ? "periodo-economico-error" : undefined}
                onChange={(event) => { setDesde(event.target.value); setError(""); }} />
            </label>
            <label className="min-w-0 text-xs font-semibold text-slate-700">Hasta
              <input required type="date" min="0001-01-01" max="9999-12-31" className={inputClass} value={hasta}
                aria-invalid={Boolean(error)} aria-describedby={error ? "periodo-economico-error" : undefined}
                onChange={(event) => { setHasta(event.target.value); setError(""); }} />
            </label>
          </div>
          {error && <p id="periodo-economico-error" role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
          <div className="mt-2 flex flex-wrap gap-3">
            <button type="submit" className="min-h-11 rounded-lg bg-[#124696] px-4 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]">Aplicar fechas</button>
            <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold text-[#124696] focus-visible:outline-2 focus-visible:outline-[#124696]"
              onClick={() => { setEditingFor(undefined); setError(""); }}>Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}
