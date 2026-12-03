BEGIN;

-- 1. Multi-deporte libre en canchas (sin restricción por plan)
ALTER TABLE canchas
    DROP CONSTRAINT IF EXISTS chk_canchas_modalidad,
    DROP CONSTRAINT IF EXISTS chk_canchas_superficie;

ALTER TABLE canchas
    ALTER COLUMN modalidad TYPE VARCHAR(30);

ALTER TABLE canchas
    ADD CONSTRAINT chk_canchas_modalidad CHECK (
        modalidad IN (
            '5v5', '6v6', '7v7', '8v8', '9v9', '11v11',
            'FUTSAL', 'VOLEY', 'VOLEY_PLAYA', 'BASQUET', 'TENIS', 'PADEL', 'MULTIDEPORTIVA'
        )
    ),
    ADD CONSTRAINT chk_canchas_superficie CHECK (
        superficie IN ('SINTETICO', 'GRASS_NATURAL', 'LOZA', 'PARQUET', 'ARENA')
    );

-- 2. Reseñas verificadas de cancha (RN-30)
CREATE TABLE IF NOT EXISTS resenas_cancha (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reserva_id  UUID NOT NULL UNIQUE REFERENCES reservas(id) ON DELETE RESTRICT,
    complejo_id UUID NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
    cancha_id   UUID NOT NULL,
    jugador_id  UUID NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    estrellas   SMALLINT NOT NULL,
    comentario  VARCHAR(400),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_resenas_cancha_complejo
        FOREIGN KEY (cancha_id, complejo_id) REFERENCES canchas(id, complejo_id) ON DELETE CASCADE,
    CONSTRAINT chk_resenas_estrellas CHECK (estrellas BETWEEN 1 AND 5),
    CONSTRAINT chk_resenas_comentario_no_vacio CHECK (
        comentario IS NULL OR btrim(comentario) <> ''
    )
);

CREATE INDEX IF NOT EXISTS idx_resenas_complejo_created
    ON resenas_cancha (complejo_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resenas_cancha_created
    ON resenas_cancha (cancha_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resenas_jugador
    ON resenas_cancha (jugador_id);

-- 3. Trazabilidad de términos y condiciones globales
ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS terminos_version VARCHAR(30) NULL,
    ADD COLUMN IF NOT EXISTS terminos_aceptados_at TIMESTAMPTZ NULL;

ALTER TABLE reservas
    ADD COLUMN IF NOT EXISTS terminos_globales_version VARCHAR(30) NULL;

COMMIT;
