import { esUuidValido } from "@/webapp/api/jugador";

/**
 * Recordatorio mínimo de una reserva con bloqueo temporal (PENDIENTE_PAGO) para que el jugador
 * pueda retomar el pago si cierra la ventana o el navegador.
 *
 * Seguridad: solo se guarda un UUID, el slug y el id del jugador. No se guardan montos, datos de
 * pago, comprobantes ni datos personales. La fuente de verdad es siempre el servidor: al retomar,
 * se vuelve a consultar el detalle autenticado, que valida pertenencia, estado y vigencia.
 */
const STORAGE_KEY = "fdp_reserva_pendiente_v1";

interface ReservaPendientePersistida {
  reserva_id: string;
  slug: string;
  jugador_id: string;
  expira_at: number;
}

function leer(): ReservaPendientePersistida | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<ReservaPendientePersistida>;
    if (
      !esUuidValido(data.reserva_id) ||
      !esUuidValido(data.jugador_id) ||
      typeof data.slug !== "string" ||
      typeof data.expira_at !== "number" ||
      data.expira_at <= Date.now()
    ) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return data as ReservaPendientePersistida;
  } catch {
    return null;
  }
}

export function guardarReservaPendiente(entrada: {
  reservaId: string;
  slug: string;
  jugadorId: string;
  expiraAtMs: number;
}): void {
  if (!esUuidValido(entrada.reservaId) || !esUuidValido(entrada.jugadorId)) return;
  if (!Number.isFinite(entrada.expiraAtMs) || entrada.expiraAtMs <= Date.now()) return;
  try {
    const valor: ReservaPendientePersistida = {
      reserva_id: entrada.reservaId.trim(),
      slug: entrada.slug,
      jugador_id: entrada.jugadorId.trim(),
      expira_at: entrada.expiraAtMs,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(valor));
  } catch {
    // Almacenamiento no disponible: el servidor y "Mis reservas" siguen siendo el respaldo.
  }
}

export function leerReservaPendiente(slug: string, jugadorId: string): string | null {
  const data = leer();
  if (!data || data.slug !== slug || data.jugador_id !== jugadorId) return null;
  return data.reserva_id;
}

export function limpiarReservaPendiente(reservaId: string, jugadorId: string): void {
  try {
    const actual = leer();
    if (actual?.reserva_id === reservaId && actual.jugador_id === jugadorId) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Sin acceso a almacenamiento: nada que limpiar.
  }
}
