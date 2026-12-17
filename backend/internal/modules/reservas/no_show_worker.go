package reservas

import (
	"context"
	"errors"
	"fmt"
)

const motivoNoShowAutomatico = "Cierre automático al finalizar el turno sin llegada registrada"

func (r *PostgresRepository) closeNoShows(ctx context.Context, batchSize int) (int, error) {
	closed := 0
	for closed < batchSize {
		done, err := r.closeNextNoShow(ctx)
		if err != nil || !done {
			return closed, err
		}
		closed++
	}
	return closed, nil
}

func (r *PostgresRepository) closeNextNoShow(ctx context.Context) (bool, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)

	// Una reserva por transacción evita bloquear varios contadores de faltas a la vez.
	// PostgreSQL revalida la fila si recepción la modifica antes de adquirir el bloqueo.
	locked, err := scanLockedReserva(ctx, tx.QueryRow(ctx, lockedReservaSelect+`
		WHERE r.estado = 'CONFIRMADA' AND r.origen IN ('APP', 'EXTERNA')
		  AND r.checkin_at IS NULL AND r.saldo_pagado_at IS NULL
		  AND upper(r.rango_horario) <= statement_timestamp()
		ORDER BY upper(r.rango_horario), r.id
		LIMIT 1
		FOR UPDATE OF r SKIP LOCKED`))
	if errors.Is(err, ErrReservaNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	if err := markNoShowLockedTx(ctx, tx, locked, nil, motivoNoShowAutomatico); err != nil {
		return false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return false, fmt.Errorf("confirmar cierre automático de %s: %w", locked.ID, err)
	}
	return true, nil
}
