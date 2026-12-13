-- Papelera del jugador (vista personal). Ocultar una reserva NO la elimina para el dueño:
-- el historial del complejo (pagos, adelantos, saldos) se conserva siempre.
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS papelera_jugador_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_reservas_papelera_jugador
    ON reservas (jugador_id, papelera_jugador_at DESC)
    WHERE papelera_jugador_at IS NOT NULL;

-- Soporte de la purga: solo reservas abandonadas (sin pago) que llevan días en la papelera.
CREATE INDEX IF NOT EXISTS idx_reservas_papelera_purga
    ON reservas (papelera_jugador_at)
    WHERE papelera_jugador_at IS NOT NULL AND estado IN ('EXPIRADA', 'CANCELADA');

-- Contadores diarios que sobreviven a la purga para no perder métricas de abandono.
CREATE TABLE IF NOT EXISTS reservas_abandonadas_resumen (
    complejo_id UUID NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
    dia         DATE NOT NULL,
    canceladas  INTEGER NOT NULL DEFAULT 0 CHECK (canceladas >= 0),
    expiradas   INTEGER NOT NULL DEFAULT 0 CHECK (expiradas >= 0),
    PRIMARY KEY (complejo_id, dia)
);
