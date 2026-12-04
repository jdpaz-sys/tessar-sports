export type RegimenTributario = "NRUS" | "RER" | "MYPE" | "GENERAL";
export type EstadoSolicitudSaas = "POR_VALIDAR" | "APROBADA" | "RECHAZADA";
export type EstadoEmisionSunat = "PENDIENTE" | "EMITIDO_MANUAL" | "EMITIDO_API" | "NO_APLICA";
export type TipoComprobanteSunat = "FACTURA" | "BOLETA";
export type MetodoPagoSaas = "YAPE" | "PLIN" | "TRANSFERENCIA";

export type ConfigPagoSaasInput = {
  emisor_ruc: string | null;
  emisor_razon_social: string | null;
  regimen_tributario: RegimenTributario;
  aplica_igv: boolean;
  titular: string | null;
  yape_numero: string | null;
  plin_numero: string | null;
  banco_nombre: string | null;
  cuenta_numero: string | null;
  cci: string | null;
  instrucciones: string | null;
};

export interface PagoSaasPublico extends ConfigPagoSaasInput {
  id: 1;
  qr_url: string | null;
  configurado: boolean;
}

export interface ConfigPagoSaas extends PagoSaasPublico {
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SolicitudPagoSaas {
  id: string;
  dueno_id: string;
  complejo_id: string;
  plan_id: string;
  suscripcion_historial_id: string | null;
  plan_nombre: string;
  periodicidad: "MENSUAL" | "ANUAL";
  unidad_duracion: "DIAS" | "MESES";
  cantidad_duracion: number;
  monto_total: number;
  subtotal_gravado: number;
  igv_tasa: 0 | 18;
  igv_monto: number;
  emisor_ruc: string;
  emisor_razon_social: string;
  regimen_tributario: RegimenTributario;
  metodo_pago_saas: MetodoPagoSaas;
  codigo_operacion: string;
  comprobante_mime: "image/jpeg" | "image/png" | "image/webp";
  tipo_comprobante_solicitado: TipoComprobanteSunat;
  cliente_tipo_doc: "RUC" | "DNI";
  cliente_num_doc: string;
  cliente_razon_social: string;
  cliente_direccion_fiscal: string | null;
  estado: EstadoSolicitudSaas;
  revisado_por: string | null;
  revisado_at: string | null;
  motivo_rechazo: string | null;
  dias_regalo_otorgados: number;
  estado_emision_sunat: EstadoEmisionSunat;
  comprobante_sunat_numero: string | null;
  comprobante_sunat_emitido_at: string | null;
  tiene_pdf_sunat: boolean;
  created_at: string;
  updated_at: string;
}

export interface SolicitudPagoAdmin extends SolicitudPagoSaas {
  dueno: { id: string; email: string; nombre_completo: string };
  complejo: { id: string; nombre: string; slug: string };
  dias_regalo_disponible: boolean;
  alerta_operacion_duplicada: boolean;
}

export interface BandejaPagosSaas {
  items: SolicitudPagoAdmin[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export type AprobarPagoSaasInput = {
  dias_regalo?: number;
  observaciones?: string;
  comprobante_sunat_numero?: string;
};
