import type { EstadoSuscripcionDueno } from "@/webapp/types/dueno";
import type { PagoSaasPublico, SolicitudPagoSaas } from "@/webapp/types/pagosSaas";

interface CuotasPlan {
  max_complejos: number | null;
  max_canchas: number | null;
  max_recepcionistas: number | null;
  max_cupones: number | null;
  max_fotos: number | null;
  nivel_reportes: string;
  permite_exportar_reportes: boolean;
}

interface PlanActual extends CuotasPlan {
  id: string;
  codigo: string;
  nombre: string;
  periodicidad: string;
}

export interface PlanComercial extends PlanActual {
  periodicidad: "MENSUAL" | "ANUAL";
  unidad_duracion: "DIAS" | "MESES";
  cantidad_duracion: number;
  precio: number;
  descripcion: string | null;
  activo: boolean;
  orden: number;
  created_at: string;
  updated_at: string;
}

export interface SedeDueno {
  id: string;
  slug: string;
  nombre: string;
  distrito: string;
  publicado: boolean;
  estado_suscripcion: EstadoSuscripcionDueno;
  suscripcion_vence_at: string | null;
  es_actual: boolean;
}

export interface MisComplejos {
  complejos: SedeDueno[];
  plan_actual: PlanActual | null;
  uso_actual: {
    complejos_total: number;
    canchas_activas: number;
    recepcionistas_activos: number;
    cupones_activos: number;
    fotos_total: number;
  };
}

export interface CatalogoDueno {
  planes: PlanComercial[];
  pago_saas: PagoSaasPublico;
  solicitud_pendiente: SolicitudPagoSaas | null;
  plan_actual_id: string | null;
}

export type NuevaSede = {
  nombre: string;
  departamento: string;
  provincia: string;
  distrito: string;
  slug?: string;
  descripcion?: string;
  telefono_contacto?: string;
};
