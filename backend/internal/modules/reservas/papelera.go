package reservas

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// La papelera es una preferencia de visibilidad. Conservamos la reserva y su
// auditoría incluso después de 72 horas: el esquema no acredita la ausencia de cobros.
// SetReservaPapeleraJugador mueve (enPapelera=true) o restaura una reserva del jugador.
func (r *PostgresRepository) SetReservaPapeleraJugador(ctx context.Context, jugadorID, reservaID uuid.UUID, enPapelera bool) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("error iniciando transacción de papelera: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		duenoJugador *uuid.UUID
		estado       string
		papeleraAt   *time.Time
	)
	err = tx.QueryRow(ctx, `
		SELECT r.jugador_id, r.estado, r.papelera_jugador_at
		FROM reservas r WHERE r.id = $1 FOR UPDATE`, reservaID).
		Scan(&duenoJugador, &estado, &papeleraAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrReservaNotFound
	}
	if err != nil {
		return fmt.Errorf("error consultando reserva para papelera: %w", err)
	}
	if duenoJugador == nil || *duenoJugador != jugadorID {
		return ErrReservaForbidden
	}

	if enPapelera {
		if !esEstadoTerminal(estado) {
			return ErrInvalidReservaState
		}
		if papeleraAt != nil {
			return nil // idempotente
		}
		_, err = tx.Exec(ctx, `UPDATE reservas SET papelera_jugador_at = NOW() WHERE id = $1`, reservaID)
	} else {
		if papeleraAt == nil {
			return nil // idempotente
		}
		_, err = tx.Exec(ctx, `UPDATE reservas SET papelera_jugador_at = NULL WHERE id = $1`, reservaID)
	}
	if err != nil {
		return fmt.Errorf("error actualizando papelera: %w", err)
	}
	return tx.Commit(ctx)
}

// LimpiarHistorialJugador oculta en una sola sentencia todas las reservas terminales visibles del jugador.
func (r *PostgresRepository) LimpiarHistorialJugador(ctx context.Context, jugadorID uuid.UUID) (int, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE reservas SET papelera_jugador_at = NOW()
		WHERE jugador_id = $1 AND papelera_jugador_at IS NULL
		  AND estado IN ('COMPLETADA', 'CANCELADA', 'EXPIRADA', 'RECHAZADA', 'NO_SHOW')`, jugadorID)
	if err != nil {
		return 0, fmt.Errorf("error limpiando historial del jugador: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

func esEstadoTerminal(estado string) bool {
	switch estado {
	case EstadoCompletada, EstadoCancelada, EstadoExpirada, EstadoRechazada, EstadoNoShow:
		return true
	}
	return false
}
