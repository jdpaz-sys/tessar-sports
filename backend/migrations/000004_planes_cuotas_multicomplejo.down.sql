BEGIN;

ALTER TABLE suscripciones_historial DROP COLUMN dias_regalo;

ALTER TABLE planes_suscripcion
    DROP COLUMN max_complejos,
    DROP COLUMN max_canchas,
    DROP COLUMN max_recepcionistas,
    DROP COLUMN max_cupones,
    DROP COLUMN max_fotos,
    DROP COLUMN nivel_reportes,
    DROP COLUMN permite_exportar_reportes,
    DROP COLUMN orden;

COMMIT;
