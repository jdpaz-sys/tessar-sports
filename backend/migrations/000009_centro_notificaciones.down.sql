DROP INDEX IF EXISTS idx_notificaciones_pendientes_bandeja, idx_notificaciones_bandeja_sede, idx_notificaciones_bandeja;
ALTER TABLE notificaciones DROP COLUMN IF EXISTS archivada_at;
