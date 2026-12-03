BEGIN;

ALTER TABLE reservas
    DROP COLUMN IF EXISTS terminos_globales_version;

ALTER TABLE usuarios
    DROP COLUMN IF EXISTS terminos_aceptados_at,
    DROP COLUMN IF EXISTS terminos_version;

DROP INDEX IF EXISTS idx_resenas_jugador;
DROP INDEX IF EXISTS idx_resenas_cancha_created;
DROP INDEX IF EXISTS idx_resenas_complejo_created;
DROP TABLE IF EXISTS resenas_cancha;

ALTER TABLE canchas
    DROP CONSTRAINT IF EXISTS chk_canchas_modalidad,
    DROP CONSTRAINT IF EXISTS chk_canchas_superficie;

ALTER TABLE canchas
    ALTER COLUMN modalidad TYPE VARCHAR(15);

ALTER TABLE canchas
    ADD CONSTRAINT chk_canchas_modalidad CHECK (
        modalidad IN ('5v5', '6v6', '7v7', '8v8', '9v9', '11v11')
    ),
    ADD CONSTRAINT chk_canchas_superficie CHECK (
        superficie IN ('SINTETICO', 'GRASS_NATURAL', 'LOZA', 'PARQUET')
    );

COMMIT;
