export type TipoMetodoPagoDueno = "YAPE" | "PLIN" | "TRANSFERENCIA";

export interface DuenoMetodoPagoItem {
  id: string;
  complejo_id: string;
  tipo: TipoMetodoPagoDueno;
  etiqueta: string | null;
  titular: string | null;
  entidad_financiera: string | null;
  numero_destino: string | null;
  cci: string | null;
  qr_url: string | null;
  qr_storage_key?: string | null;
  llave_publica?: string | null;
  tiene_credenciales: boolean;
  instrucciones: string | null;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateDuenoMetodoPagoPayload {
  tipo: TipoMetodoPagoDueno;
  etiqueta?: string | null;
  titular: string;
  entidad_financiera?: string | null;
  numero_destino?: string | null;
  cci?: string | null;
  instrucciones?: string | null;
  activo?: boolean;
}

export interface UpdateDuenoMetodoPagoPayload {
  etiqueta?: string | null;
  titular?: string | null;
  entidad_financiera?: string | null;
  numero_destino?: string | null;
  cci?: string | null;
  instrucciones?: string | null;
  activo?: boolean;
}

export type TipoDescuentoCupon = "PORCENTAJE" | "MONTO_FIJO";

export interface DuenoCuponItem {
  id: string;
  complejo_id: string;
  codigo: string;
  descripcion: string | null;
  tipo_descuento: TipoDescuentoCupon;
  valor_descuento: number;
  valido_desde: string;
  valido_hasta: string | null;
  max_usos: number | null;
  usos_actuales: number;
  acumulable_hora_muerta: boolean;
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateDuenoCuponPayload {
  codigo: string;
  descripcion?: string | null;
  tipo_descuento: TipoDescuentoCupon;
  valor_descuento: number;
  valido_desde?: string;
  valido_hasta?: string | null;
  max_usos?: number | null;
  acumulable_hora_muerta?: boolean;
  activo?: boolean;
}

export interface UpdateDuenoCuponPayload {
  codigo?: string;
  descripcion?: string | null;
  tipo_descuento?: TipoDescuentoCupon;
  valor_descuento?: number;
  valido_desde?: string;
  valido_hasta?: string | null;
  max_usos?: number | null;
  acumulable_hora_muerta?: boolean;
  activo?: boolean;
}

export interface DuenoRecepcionistaItem {
  id: string;
  complejo_id: string;
  email: string;
  nombre_completo: string;
  telefono: string;
  activo: boolean;
  creado_por: string;
  created_at: string;
  updated_at: string;
}

export interface CreateDuenoRecepcionistaPayload {
  nombre_completo: string;
  email: string;
  telefono: string;
  password: string;
}

export interface UpdateDuenoRecepcionistaPayload {
  activo?: boolean;
  nombre_completo?: string;
  telefono?: string;
}
