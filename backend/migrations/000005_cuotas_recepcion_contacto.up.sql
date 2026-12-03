ALTER TABLE complejos
    ADD COLUMN contacto_recepcionista_id UUID NULL REFERENCES usuarios(id) ON DELETE SET NULL;

CREATE INDEX idx_complejos_contacto_recepcionista
    ON complejos (contacto_recepcionista_id)
    WHERE contacto_recepcionista_id IS NOT NULL;
