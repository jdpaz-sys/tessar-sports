DROP TABLE IF EXISTS reservas_abandonadas_resumen;
DROP INDEX IF EXISTS idx_reservas_papelera_purga;
DROP INDEX IF EXISTS idx_reservas_papelera_jugador;
ALTER TABLE reservas DROP COLUMN IF EXISTS papelera_jugador_at;
