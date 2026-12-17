CREATE INDEX IF NOT EXISTS idx_reservas_cierre_inasistencias
    ON reservas (upper(rango_horario), id)
    WHERE estado = 'CONFIRMADA' AND origen IN ('APP', 'EXTERNA')
      AND checkin_at IS NULL AND saldo_pagado_at IS NULL;
