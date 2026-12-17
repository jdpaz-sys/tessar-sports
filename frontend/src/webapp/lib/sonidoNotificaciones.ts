import { getSessionScope } from "@/webapp/api/storage";

type Preferencia = "silenciado" | "pendiente" | "activado" | "no-disponible";
type AudioCuenta = {
  habilitado: boolean;
  coordinacion: boolean;
  contexto?: AudioContext;
  listeners: Set<() => void>;
  desconectar: () => void;
};

const cuentas = new Map<string, AudioCuenta>();
const clave = (id: string) => `tessar:notificaciones:sonido:${id}`;

export function estadoSonido(id: string): Preferencia {
  const cuenta = cuentas.get(id);
  if (!cuenta?.habilitado) return "silenciado";
  if (!cuenta.coordinacion || typeof AudioContext === "undefined") return "no-disponible";
  return cuenta.contexto?.state === "running" ? "activado" : "pendiente";
}

function avisar(cuenta: AudioCuenta) {
  for (const listener of cuenta.listeners) listener();
}

function leerPreferencia(id: string) {
  try {
    return localStorage.getItem(clave(id)) === "on";
  } catch {
    return false;
  }
}

export function suscribirSonido(id: string, listener: () => void) {
  let cuenta = cuentas.get(id);
  if (!cuenta) {
    const nueva: AudioCuenta = {
      habilitado: leerPreferencia(id), coordinacion: Boolean(navigator.locks), listeners: new Set(),
      desconectar: () => {
        window.removeEventListener("storage", sincronizar);
        document.removeEventListener("click", desbloquear, true);
        document.removeEventListener("keydown", desbloquear, true);
      },
    };
    const sincronizar = (event: StorageEvent) => {
      if (event.key !== null && event.key !== clave(id)) return;
      nueva.habilitado = leerPreferencia(id);
      avisar(nueva);
    };
    const desbloquear = (event: Event) => {
      if (event.isTrusted && nueva.habilitado && nueva.contexto?.state !== "running") {
        void prepararAudio(nueva);
      }
    };
    window.addEventListener("storage", sincronizar);
    document.addEventListener("click", desbloquear, true);
    document.addEventListener("keydown", desbloquear, true);
    cuenta = nueva;
    cuentas.set(id, nueva);
  }
  const activa = cuenta;
  activa.listeners.add(listener);
  return () => {
    activa.listeners.delete(listener);
    queueMicrotask(() => {
      if (activa.listeners.size || cuentas.get(id) !== activa) return;
      cuentas.delete(id);
      activa.desconectar();
      if (activa.contexto) {
        activa.contexto.onstatechange = null;
        void activa.contexto.close().catch(() => undefined);
      }
    });
  };
}

async function prepararAudio(cuenta: AudioCuenta) {
  try {
    const contexto = cuenta.contexto ??= new AudioContext();
    contexto.onstatechange = () => avisar(cuenta);
    if (contexto.state !== "running") await contexto.resume();
    avisar(cuenta);
    return contexto.state === "running" ? contexto : undefined;
  } catch {
    return undefined;
  }
}

function reproducir(contexto: AudioContext) {
  const inicio = contexto.currentTime;
  // Dos tonos suaves con ataque y salida cortos, sin archivos multimedia.
  for (const [frecuencia, atraso, volumen] of [[659.25, 0, 0.045], [880, 0.09, 0.027]]) {
    const tono = contexto.createOscillator();
    const envolvente = contexto.createGain();
    const desde = inicio + atraso;
    tono.type = "sine";
    tono.frequency.value = frecuencia;
    envolvente.gain.setValueAtTime(0.0001, desde);
    envolvente.gain.exponentialRampToValueAtTime(volumen, desde + 0.018);
    envolvente.gain.exponentialRampToValueAtTime(0.0001, desde + 0.19);
    tono.connect(envolvente).connect(contexto.destination);
    tono.onended = () => {
      tono.disconnect();
      envolvente.disconnect();
    };
    tono.start(desde);
    tono.stop(desde + 0.2);
  }
}

export function cambiarPreferenciaSonido(id: string, habilitado: boolean) {
  const cuenta = cuentas.get(id);
  if (!cuenta) return;
  cuenta.habilitado = habilitado;
  try {
    localStorage.setItem(clave(id), habilitado ? "on" : "off");
  } catch {
    cuenta.coordinacion = false;
  }
  if (habilitado) void prepararAudio(cuenta);
  avisar(cuenta);
}

export async function probarSonido(id: string) {
  const cuenta = cuentas.get(id);
  if (!cuenta) return false;
  const contexto = await prepararAudio(cuenta);
  if (!contexto || cuentas.get(id) !== cuenta || !cuenta.listeners.size) return false;
  reproducir(contexto);
  return true;
}

export async function sonarAvisos(id: string, avisos: string[], scope: number, signal: AbortSignal) {
  const contexto = cuentas.get(id)?.contexto;
  if (!avisos.length || estadoSonido(id) !== "activado" || !contexto || !navigator.locks) return;
  const registro = `${clave(id)}:reproducidos`;
  try {
    await navigator.locks.request(registro, { signal }, () => {
      if (signal.aborted || scope !== getSessionScope() || document.hidden || cuentas.get(id)?.contexto !== contexto
        || contexto.state !== "running" || !leerPreferencia(id)) return;
      const previo = JSON.parse(localStorage.getItem(registro) ?? "null") as { ids: string[]; ultimo: number } | null;
      const ids = new Set(previo?.ids);
      if (avisos.every((aviso) => ids.has(aviso))) return;
      const ahora = Date.now();
      const ultimo = previo?.ultimo ?? 0;
      const reproducirGrupo = ahora - ultimo >= 3_000;
      localStorage.setItem(registro, JSON.stringify({
        ids: [...new Set([...ids, ...avisos])].slice(-1024),
        ultimo: reproducirGrupo ? ahora : ultimo,
      }));
      if (reproducirGrupo) reproducir(contexto);
    });
  } catch {
    // Si el navegador bloquea la coordinación, la bandeja sigue activa.
    const cuenta = cuentas.get(id);
    if (!signal.aborted && cuenta?.contexto === contexto) {
      cuenta.coordinacion = false;
      avisar(cuenta);
    }
  }
}
