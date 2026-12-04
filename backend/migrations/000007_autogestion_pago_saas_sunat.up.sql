BEGIN;

CREATE FUNCTION fn_saas_ruc_valido(ruc text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT CASE WHEN ruc ~ '^(10|15|16|17|20)[0-9]{9}$' THEN
        right(ruc, 1)::int = (
            SELECT (11 - sum(substr(ruc, i::int, 1)::int * peso)::int % 11) % 10
            FROM unnest(ARRAY[5,4,3,2,7,6,5,4,3,2]) WITH ORDINALITY AS p(peso, i)
        ) ELSE false END
$$;

CREATE TABLE config_pago_saas (
    id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    emisor_ruc varchar(11) CHECK (fn_saas_ruc_valido(emisor_ruc)),
    emisor_razon_social varchar(200),
    regimen_tributario text NOT NULL DEFAULT 'MYPE'
        CHECK (regimen_tributario IN ('NRUS', 'RER', 'MYPE', 'GENERAL')),
    aplica_igv boolean NOT NULL DEFAULT true CHECK (regimen_tributario <> 'NRUS' OR NOT aplica_igv),
    titular varchar(200),
    yape_numero varchar(9) CHECK (yape_numero ~ '^9[0-9]{8}$'),
    plin_numero varchar(9) CHECK (plin_numero ~ '^9[0-9]{8}$'),
    banco_nombre varchar(100),
    cuenta_numero varchar(30),
    cci varchar(20) CHECK (cci ~ '^[0-9]{20}$'),
    qr_url text,
    qr_storage_key text CHECK (qr_storage_key ~ '^public/saas/[a-f0-9-]+\.(jpg|png|webp)$'),
    CHECK (qr_url IS NOT DISTINCT FROM ('/api/v1/public/media/' || qr_storage_key)),
    instrucciones varchar(2000),
    updated_by uuid REFERENCES usuarios(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO config_pago_saas DEFAULT VALUES;

CREATE TABLE solicitudes_suscripcion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dueno_id uuid NOT NULL REFERENCES usuarios(id),
    complejo_id uuid NOT NULL REFERENCES complejos(id),
    plan_id uuid NOT NULL REFERENCES planes_suscripcion(id),
    suscripcion_historial_id uuid UNIQUE REFERENCES suscripciones_historial(id),
    plan_nombre varchar(150) NOT NULL,
    periodicidad text NOT NULL CHECK (periodicidad IN ('MENSUAL', 'ANUAL')),
    unidad_duracion text NOT NULL CHECK (unidad_duracion IN ('DIAS', 'MESES')),
    cantidad_duracion smallint NOT NULL CHECK (cantidad_duracion > 0),
    monto_total numeric(10,2) NOT NULL CHECK (monto_total >= 0),
    subtotal_gravado numeric(10,2) NOT NULL CHECK (subtotal_gravado >= 0),
    igv_tasa numeric(4,2) NOT NULL CHECK (igv_tasa IN (0, 18)),
    igv_monto numeric(10,2) NOT NULL CHECK (igv_monto >= 0),
    CHECK (subtotal_gravado + igv_monto = monto_total
           AND subtotal_gravado = round(monto_total * 100 / (100 + igv_tasa), 2)),
    emisor_ruc varchar(11) NOT NULL CHECK (fn_saas_ruc_valido(emisor_ruc)),
    emisor_razon_social varchar(200) NOT NULL,
    regimen_tributario text NOT NULL CHECK (regimen_tributario IN ('NRUS', 'RER', 'MYPE', 'GENERAL')),
    CHECK (regimen_tributario <> 'NRUS' OR (igv_tasa = 0 AND tipo_comprobante_solicitado = 'BOLETA')),
    metodo_pago_saas text NOT NULL CHECK (metodo_pago_saas IN ('YAPE', 'PLIN', 'TRANSFERENCIA')),
    codigo_operacion varchar(80) NOT NULL CHECK (char_length(btrim(codigo_operacion)) > 0),
    comprobante_storage_key text NOT NULL UNIQUE,
    CHECK (comprobante_storage_key ~ ('^private/saas/' || dueno_id || '/[a-f0-9-]+\.(jpg|png|webp)$')),
    comprobante_mime text NOT NULL CHECK (comprobante_mime IN ('image/jpeg','image/png','image/webp')),
    tipo_comprobante_solicitado text NOT NULL,
    cliente_tipo_doc text NOT NULL,
    cliente_num_doc varchar(11) NOT NULL,
    cliente_razon_social varchar(200) NOT NULL CHECK (char_length(btrim(cliente_razon_social)) > 0),
    cliente_direccion_fiscal varchar(300),
    CHECK ((tipo_comprobante_solicitado = 'FACTURA' AND cliente_tipo_doc = 'RUC' AND fn_saas_ruc_valido(cliente_num_doc))
        OR (tipo_comprobante_solicitado = 'BOLETA' AND cliente_tipo_doc = 'DNI' AND cliente_num_doc ~ '^[0-9]{8}$')),
    estado text NOT NULL DEFAULT 'POR_VALIDAR' CHECK (estado IN ('POR_VALIDAR', 'APROBADA', 'RECHAZADA')),
    revisado_por uuid REFERENCES usuarios(id),
    revisado_at timestamptz,
    motivo_rechazo varchar(300),
    dias_regalo_otorgados smallint NOT NULL DEFAULT 0 CHECK (dias_regalo_otorgados BETWEEN 0 AND 60),
    CHECK ((estado = 'POR_VALIDAR' AND revisado_por IS NULL AND revisado_at IS NULL)
        OR (estado <> 'POR_VALIDAR' AND revisado_por IS NOT NULL AND revisado_at IS NOT NULL)),
    CHECK ((estado = 'APROBADA') = (suscripcion_historial_id IS NOT NULL)),
    CHECK ((estado = 'RECHAZADA' AND motivo_rechazo IS NOT NULL AND char_length(btrim(motivo_rechazo)) >= 5)
        OR (estado <> 'RECHAZADA' AND motivo_rechazo IS NULL)),
    CHECK (estado = 'APROBADA' OR dias_regalo_otorgados = 0),
    estado_emision_sunat text NOT NULL DEFAULT 'PENDIENTE'
        CHECK (estado_emision_sunat IN ('PENDIENTE','EMITIDO_MANUAL','EMITIDO_API','NO_APLICA')),
    comprobante_sunat_numero varchar(13),
    comprobante_sunat_emitido_at timestamptz,
    comprobante_sunat_pdf_key text UNIQUE,
    CHECK (comprobante_sunat_numero IS NULL OR comprobante_sunat_numero ~
        (CASE tipo_comprobante_solicitado WHEN 'FACTURA' THEN '^F' ELSE '^B' END || '[A-Z0-9]{3}-[0-9]{1,8}$')),
    CHECK (comprobante_sunat_pdf_key ~ ('^private/saas/' || dueno_id || '/[a-f0-9-]+\.pdf$')),
    CHECK ((estado = 'RECHAZADA') = (estado_emision_sunat = 'NO_APLICA')),
    CHECK ((estado_emision_sunat IN ('EMITIDO_MANUAL', 'EMITIDO_API') AND estado = 'APROBADA'
            AND comprobante_sunat_numero IS NOT NULL AND comprobante_sunat_emitido_at IS NOT NULL)
        OR (estado_emision_sunat IN ('PENDIENTE', 'NO_APLICA')
            AND comprobante_sunat_numero IS NULL AND comprobante_sunat_emitido_at IS NULL AND comprobante_sunat_pdf_key IS NULL)),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_saas_solicitud_pendiente ON solicitudes_suscripcion (dueno_id)
    WHERE estado = 'POR_VALIDAR';
CREATE UNIQUE INDEX uq_saas_operacion_aprobada ON solicitudes_suscripcion (metodo_pago_saas, upper(btrim(codigo_operacion)))
    WHERE estado = 'APROBADA';
CREATE INDEX ix_saas_operacion ON solicitudes_suscripcion (upper(btrim(codigo_operacion)));
CREATE INDEX ix_saas_historial_dueno ON solicitudes_suscripcion (dueno_id, created_at DESC, id DESC);
CREATE INDEX ix_saas_bandeja ON solicitudes_suscripcion (created_at DESC, id DESC);
CREATE INDEX ix_saas_bandeja_estado ON solicitudes_suscripcion (estado, created_at DESC, id DESC);

CREATE FUNCTION fn_proteger_solicitud_saas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'La evidencia SaaS no se puede eliminar' USING ERRCODE = '23514';
    END IF;
    IF (to_jsonb(OLD) - ARRAY['estado', 'revisado_por', 'revisado_at', 'motivo_rechazo',
            'dias_regalo_otorgados', 'suscripcion_historial_id', 'estado_emision_sunat',
            'comprobante_sunat_numero', 'comprobante_sunat_emitido_at', 'comprobante_sunat_pdf_key', 'updated_at'])
        IS DISTINCT FROM
       (to_jsonb(NEW) - ARRAY['estado', 'revisado_por', 'revisado_at', 'motivo_rechazo',
            'dias_regalo_otorgados', 'suscripcion_historial_id', 'estado_emision_sunat',
            'comprobante_sunat_numero', 'comprobante_sunat_emitido_at', 'comprobante_sunat_pdf_key', 'updated_at'])
        OR (OLD.estado <> 'POR_VALIDAR' AND
            ROW(OLD.estado, OLD.revisado_por, OLD.revisado_at, OLD.motivo_rechazo,
                OLD.dias_regalo_otorgados, OLD.suscripcion_historial_id)
            IS DISTINCT FROM
            ROW(NEW.estado, NEW.revisado_por, NEW.revisado_at, NEW.motivo_rechazo,
                NEW.dias_regalo_otorgados, NEW.suscripcion_historial_id))
    THEN
        RAISE EXCEPTION 'El registro de pago SaaS es inmutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

-- La función B1 obtiene entidad_id convirtiendo id a UUID. El singleton usa un UUID
-- estable en la auditoría y conserva su id numérico en cada snapshot.
CREATE FUNCTION fn_auditar_config_pago_saas() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    actor uuid := nullif(current_setting('fdp.admin_actor', true), '')::uuid;
BEGIN
    IF actor IS NOT NULL THEN
        INSERT INTO admin_audit (actor_id, accion, entidad, entidad_id, antes_json, despues_json, motivo, ip, user_agent, request_id)
        VALUES (actor, TG_OP, TG_TABLE_NAME, '00000000-0000-0000-0000-000000000001',
            CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
            CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END,
            nullif(current_setting('fdp.admin_motivo', true), ''),
            CASE WHEN pg_input_is_valid(nullif(current_setting('fdp.admin_ip', true), ''), 'inet')
                 THEN current_setting('fdp.admin_ip', true)::inet END,
            nullif(current_setting('fdp.admin_user_agent', true), ''),
            nullif(current_setting('fdp.admin_request_id', true), ''));
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER trg_capturar_admin_audit AFTER INSERT OR UPDATE OR DELETE ON config_pago_saas
    FOR EACH ROW EXECUTE FUNCTION fn_auditar_config_pago_saas();
CREATE TRIGGER trg_capturar_admin_audit AFTER INSERT OR UPDATE OR DELETE ON solicitudes_suscripcion
    FOR EACH ROW EXECUTE FUNCTION fn_capturar_admin_audit();
CREATE TRIGGER trg_proteger_solicitud_saas BEFORE UPDATE OR DELETE ON solicitudes_suscripcion
    FOR EACH ROW EXECUTE FUNCTION fn_proteger_solicitud_saas();
CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON config_pago_saas
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON solicitudes_suscripcion
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

COMMIT;
