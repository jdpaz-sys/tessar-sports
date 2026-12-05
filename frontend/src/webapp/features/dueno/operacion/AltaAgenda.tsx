"use client";

import { useState, type FormEvent } from "react";
import { crearBloqueoAgenda, crearReservaExterna } from "@/webapp/api/reservasOperacion";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import { ApiClientError } from "@/webapp/types/api";
import { getTodayIsoDateLima, toCentimos } from "@/webapp/lib/peruFormat";
import { normalizePeruPhone, validatePeruPhoneField } from "@/webapp/lib/peruPhone";
import type { CanchaAgenda } from "@/webapp/types/reservasOperacion";
import { moverFechaAgenda, useMutacionAgenda } from "./agendaUI";
import { campo, DialogoOperativo, primario, secundario } from "./reservasUI";

const motivos = ["Mantenimiento", "Torneo interno", "Lluvia / clima"];
const montoMaximo = 99_999_999.99;

export function AltaAgenda({ tipo, canchas, cancha, fecha, cerrar, completar, actualizar }: {
  tipo: "externa" | "bloqueo";
  canchas: CanchaAgenda[];
  cancha: string;
  fecha: string;
  cerrar: () => void;
  completar: (fecha: string, cancha: string, mensaje: string) => void;
  actualizar: () => void;
}) {
  const externa = tipo === "externa";
  const [motivo, setMotivo] = useState("");
  const [medianoche, setMedianoche] = useState(false);
  const { ejecutar, ocupado, error, setError } = useMutacionAgenda();

  function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const datos = new FormData(event.currentTarget);
    const leer = (nombre: string) => String(datos.get(nombre) ?? "").trim();
    const dia = leer("fecha");
    const inicio = leer("inicio");
    const fin = medianoche ? "00:00" : leer("fin");
    const canchaId = leer("cancha");
    const nombre = leer("nombre");
    const total = leer("total") === "" ? undefined : Number(leer("total"));
    const adelanto = leer("adelanto") === "" ? undefined : Number(leer("adelanto"));
    const montoInvalido = [total, adelanto].some((monto) => monto !== undefined &&
      (!Number.isFinite(monto) || monto < 0 || monto > montoMaximo || Math.abs(monto * 100 - toCentimos(monto)) > 1e-6));

    if (!canchas.some(({ id }) => id === canchaId) || !dia || !inicio || !fin || (!medianoche && fin <= inicio)) {
      return setError("Elige una cancha activa y una hora de fin posterior al inicio.");
    }
    if (externa && !nombre) return setError("Ingresa el nombre del cliente.");
    if (!externa && !motivo.trim()) return setError("Ingresa el motivo del bloqueo.");
    if (externa && (montoInvalido || (total !== undefined && adelanto !== undefined && toCentimos(adelanto) > toCentimos(total)))) {
      return setError("Ingresa montos válidos de hasta dos decimales. El monto recibido debe ser menor o igual al total.");
    }

    const cleanTelefono = normalizePeruPhone(leer("telefono"));
    const telefonoErr = externa ? validatePeruPhoneField(cleanTelefono) : null;
    if (telefonoErr) {
      return setError(telefonoErr);
    }

    const rango = {
      cancha_id: canchaId,
      inicio: `${dia}T${inicio}:00-05:00`,
      fin: `${medianoche ? moverFechaAgenda(dia, 1) : dia}T${fin}:00-05:00`,
    };
    void ejecutar(
      (signal) => externa
        ? crearReservaExterna({
          ...rango,
          cliente_externo_nombre: nombre,
          cliente_externo_telefono: cleanTelefono || undefined,
          monto_total: total,
          monto_adelanto: adelanto,
          notas: leer("notas") || undefined,
        }, signal)
        : crearBloqueoAgenda({ ...rango, motivo_bloqueo: motivo.trim() }, signal),
      (reserva) => completar(getTodayIsoDateLima(new Date(reserva.inicio)), reserva.cancha.id, externa ? "Reserva externa registrada." : "Horario bloqueado."),
      (err) => { if (err instanceof ApiClientError && (err.status === 409 || err.status === 404)) actualizar(); },
    );
  }

  return (
    <DialogoOperativo lateral titulo={externa ? "Nueva reserva externa" : "Bloquear horario"} cerrar={cerrar} ocupado={ocupado}>
      <form onSubmit={guardar} className="space-y-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
        {canchas.length === 0 ? (
          <p className="text-sm text-slate-700">Necesitas una cancha activa para registrar un turno.</p>
        ) : (
          <fieldset disabled={ocupado} className="min-w-0 space-y-4">
            <label className="block space-y-1 text-sm font-bold">
              <span>Cancha</span>
              <select name="cancha" className={campo} defaultValue={canchas.some(({ id }) => id === cancha) ? cancha : canchas.length === 1 ? canchas[0].id : ""} required>
                <option value="" disabled>Selecciona una cancha</option>
                {canchas.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-sm font-bold">
              <span>Fecha</span>
              <input name="fecha" type="date" min="0001-01-01" max="9999-12-30" defaultValue={fecha} required className={`${campo} tabular-nums`} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0 space-y-1 text-sm font-bold">
                <span>Inicio (Lima)</span>
                <input name="inicio" type="time" required className={`${campo} tabular-nums`} />
              </label>
              <label className="block min-w-0 space-y-1 text-sm font-bold">
                <span>Fin (Lima)</span>
                <input name="fin" type="time" required={!medianoche} disabled={medianoche}
                  aria-describedby="fin-medianoche" className={`${campo} tabular-nums disabled:bg-slate-100`} />
              </label>
            </div>
            <label id="fin-medianoche" className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-[#124696]" checked={medianoche}
                onChange={(event) => setMedianoche(event.target.checked)} />
              Termina a medianoche (24:00)
            </label>
            {externa ? (
              <>
                <label className="block space-y-1 text-sm font-bold">
                  <span>Nombre del cliente</span>
                  <input name="nombre" required maxLength={150} className={campo} />
                </label>
                <div className="space-y-1">
                  <label htmlFor="alta-agenda-telefono" className="block text-sm font-bold">
                    Teléfono celular (opcional)
                  </label>
                  <PeruPhoneInput
                    id="alta-agenda-telefono"
                    name="telefono"
                    disabled={ocupado}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block min-w-0 space-y-1 text-sm font-bold">
                    <span>Total (S/)</span>
                    <input name="total" type="number" min="0" max={montoMaximo} step="0.01" inputMode="decimal"
                      placeholder="Según tarifa" className={`${campo} tabular-nums`} />
                  </label>
                  <label className="block min-w-0 space-y-1 text-sm font-bold">
                    <span>Recibido (S/)</span>
                    <input name="adelanto" type="number" min="0" max={montoMaximo} step="0.01" inputMode="decimal"
                      placeholder="0.00" className={`${campo} tabular-nums`} />
                  </label>
                </div>
                <p className="text-sm text-slate-700">Si ya cobraste todo, ingresa el mismo monto en ambos campos. El total vacío usa la tarifa de la cancha.</p>
                <label className="block space-y-1 text-sm font-bold">
                  <span>Notas (opcional)</span>
                  <textarea name="notas" maxLength={1000} rows={2} className={campo} />
                </label>
              </>
            ) : (
              <>
                <label className="block space-y-1 text-sm font-bold">
                  <span>Motivo del bloqueo</span>
                  <textarea required rows={2} maxLength={255} className={campo} value={motivo}
                    onChange={(event) => setMotivo(event.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2">
                  {motivos.map((opcion) => (
                    <button key={opcion} type="button" className={secundario} onClick={() => setMotivo(opcion)}>{opcion}</button>
                  ))}
                </div>
              </>
            )}
          </fieldset>
        )}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
        <button type="submit" className={`${primario} w-full`} disabled={ocupado || canchas.length === 0}>
          {ocupado ? "Guardando…" : externa ? "Registrar reserva" : "Confirmar bloqueo"}
        </button>
      </form>
    </DialogoOperativo>
  );
}
