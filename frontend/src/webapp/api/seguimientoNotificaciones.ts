import { getCachedData, setCachedData } from "@/webapp/api/cache";
import { consultarResumenNotificaciones } from "@/webapp/api/notificaciones";
import { getSessionScope } from "@/webapp/api/storage";
import { sonarAvisos } from "@/webapp/lib/sonidoNotificaciones";
import { ApiClientError } from "@/webapp/types/api";

export type EstadoBandeja = { revision: string; corte: string };
export type ContadorBandeja = { total: number; corte: string };
const INTERVALO = 15_000;
const ESPERA_MAXIMA = 120_000;
const SOLAPAMIENTO = 120_000;
const seguimientos = new Map<string, { referencias: number; detener: () => void }>();

export function seguirNotificaciones(baseKey: string, scope: number, cuentaId: string, complejoId?: string) {
  let seguimiento = seguimientos.get(baseKey);
  if (!seguimiento) {
    seguimiento = { referencias: 0, detener: iniciar() };
    seguimientos.set(baseKey, seguimiento);
  }
  seguimiento.referencias++;
  const activo = seguimiento;
  return () => {
    activo.referencias--;
    if (activo.referencias === 0) {
      activo.detener();
      seguimientos.delete(baseKey);
    }
  };

  function iniciar() {
    const controller = new AbortController();
    const { signal } = controller;
    const contadorKey = `${baseKey}contador`;
    const estadoKey = `${baseKey}estado`;
    let inicial: string | undefined;
    let corte: string | undefined;
    let vistos = new Set<string>();
    let espera = INTERVALO;
    let proxima = 0;
    let consultando = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function programar() {
      clearTimeout(timer);
      if (signal.aborted || consultando || document.hidden || !navigator.onLine || scope !== getSessionScope()) return;
      timer = setTimeout(() => void consultar(), Math.max(0, proxima - Date.now()));
    }

    async function consultar() {
      if (signal.aborted || document.hidden || !navigator.onLine || scope !== getSessionScope()) return;
      consultando = true;
      let demora = INTERVALO;
      try {
        // Repite una ventana breve para incluir transacciones que se confirman
        // después de que otro sondeo ya observó un aviso con fecha más reciente.
        const desde = corte && inicial && Date.parse(corte) - SOLAPAMIENTO > Date.parse(inicial)
          ? new Date(Date.parse(corte) - SOLAPAMIENTO).toISOString() : inicial;
        const resumen = await consultarResumenNotificaciones(complejoId, desde, signal);
        if (signal.aborted || scope !== getSessionScope()) return;
        const nuevas = inicial ? resumen.nuevas.filter((id) => !vistos.has(id)) : [];
        vistos = new Set([...vistos, ...nuevas].slice(-512));
        inicial ??= resumen.corte;
        corte = resumen.corte;
        espera = INTERVALO;
        const contador = getCachedData<ContadorBandeja>(contadorKey);
        if (!contador || Date.parse(corte) >= Date.parse(contador.corte)) {
          setCachedData(contadorKey, { total: resumen.total_no_leidas, corte });
        }
        if (getCachedData<EstadoBandeja>(estadoKey)?.revision !== resumen.revision) {
          setCachedData(estadoKey, { revision: resumen.revision, corte });
        }
        void sonarAvisos(cuentaId, nuevas, scope, signal);
      } catch (error) {
        espera = Math.min(espera * 2, ESPERA_MAXIMA);
        const retryAfter = error instanceof ApiClientError ? (error.retryAfterSeconds ?? 0) * 1000 : 0;
        demora = Math.max(espera, retryAfter);
      } finally {
        consultando = false;
        proxima = Date.now() + demora;
        programar();
      }
    }

    function alVolverEnLinea() {
      proxima = 0;
      programar();
    }

    document.addEventListener("visibilitychange", programar);
    window.addEventListener("online", alVolverEnLinea);
    window.addEventListener("offline", programar);
    programar();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", programar);
      window.removeEventListener("online", alVolverEnLinea);
      window.removeEventListener("offline", programar);
    };
  }
}
