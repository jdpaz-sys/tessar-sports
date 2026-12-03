BEGIN;

ALTER TABLE planes_suscripcion
    ADD COLUMN max_complejos SMALLINT CHECK (max_complejos IS NULL OR max_complejos >= 1),
    ADD COLUMN max_canchas SMALLINT CHECK (max_canchas IS NULL OR max_canchas >= 1),
    ADD COLUMN max_recepcionistas SMALLINT CHECK (max_recepcionistas IS NULL OR max_recepcionistas >= 0),
    ADD COLUMN max_cupones SMALLINT CHECK (max_cupones IS NULL OR max_cupones >= 0),
    ADD COLUMN max_fotos SMALLINT CHECK (max_fotos IS NULL OR max_fotos >= 1),
    ADD COLUMN nivel_reportes VARCHAR(20) NOT NULL DEFAULT 'COMPLETO'
        CHECK (nivel_reportes IN ('BASICO', 'ESTANDAR', 'COMPLETO')),
    ADD COLUMN permite_exportar_reportes BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN orden SMALLINT NOT NULL DEFAULT 0 CHECK (orden >= 0);

ALTER TABLE suscripciones_historial
    ADD COLUMN dias_regalo SMALLINT NOT NULL DEFAULT 0 CHECK (dias_regalo BETWEEN 0 AND 90);

COMMIT;
