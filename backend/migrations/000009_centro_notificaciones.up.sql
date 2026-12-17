ALTER TABLE notificaciones ADD COLUMN archivada_at TIMESTAMPTZ;

CREATE INDEX idx_notificaciones_bandeja
    ON notificaciones (usuario_id, (archivada_at IS NOT NULL), created_at DESC, id DESC);
CREATE INDEX idx_notificaciones_bandeja_sede
    ON notificaciones (usuario_id, complejo_id, (archivada_at IS NOT NULL), created_at DESC, id DESC);
CREATE INDEX idx_notificaciones_pendientes_bandeja
    ON notificaciones (usuario_id, complejo_id, created_at DESC, id DESC)
    WHERE archivada_at IS NULL AND leida_at IS NULL;
