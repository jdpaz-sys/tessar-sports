package reservas

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// Reglas anti-abuso de bloqueos temporales (holds). Los jugadores pueden equivocarse y cancelar,
// pero el ciclo reservar → abandonar no debe saturar la agenda de los complejos.
const (
	// MaxHoldsActivosPorJugador limita los bloqueos PENDIENTE_PAGO vigentes simultáneos (RN anti-acaparamiento).
	MaxHoldsActivosPorJugador = 2
	// MaxHoldsAbandonadosVentana: a partir del 4.º abandono dentro de la ventana el jugador espera el enfriamiento.
	MaxHoldsAbandonadosVentana = 4
	VentanaAbandonoHolds       = 30 * time.Minute
	EnfriamientoHolds          = 15 * time.Minute
)

var ErrTooManyActiveHolds = errors.New("ya tienes reservas pendientes de pago; paga o cancela una antes de reservar otra")

// HoldCooldownError indica que el jugador debe esperar RetryAfter antes de crear otro bloqueo.
type HoldCooldownError struct{ RetryAfter time.Duration }

func (e *HoldCooldownError) Error() string {
	return fmt.Sprintf("has cancelado o dejado vencer varias reservas seguidas; espera %d min para reservar de nuevo", int(e.RetryAfter.Minutes())+1)
}

// verificarLimitesHoldTx aplica tope de holds activos y enfriamiento por abandonos.
// Se serializa por jugador con un advisory lock transaccional para que dos peticiones
// simultáneas no puedan saltarse el tope.
func verificarLimitesHoldTx(ctx context.Context, q dbQuerier, jugadorID uuid.UUID, dbNow time.Time) error {
	if _, err := q.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, jugadorID.String()); err != nil {
		return fmt.Errorf("error serializando límites de reserva: %w", err)
	}

	var activos int
	if err := q.QueryRow(ctx, `
		SELECT COUNT(*) FROM reservas
		WHERE jugador_id = $1 AND estado = 'PENDIENTE_PAGO' AND hold_expira_at > $2`,
		jugadorID, dbNow).Scan(&activos); err != nil {
		return fmt.Errorf("error contando bloqueos activos: %w", err)
	}
	if activos >= MaxHoldsActivosPorJugador {
		return ErrTooManyActiveHolds
	}

	// Abandono = el jugador canceló un hold sin pagar, o el hold venció por tiempo.
	var abandonados int
	var ultimo *time.Time
	if err := q.QueryRow(ctx, `
		SELECT COUNT(*), MAX(a.created_at)
		FROM reserva_auditoria a JOIN reservas r ON r.id = a.reserva_id
		WHERE r.jugador_id = $1
		  AND a.estado_anterior = 'PENDIENTE_PAGO'
		  AND a.created_at > $2::timestamptz - make_interval(secs => $3::float8)
		  AND ((a.accion = $4 AND a.actor_id = $1) OR a.accion = $5)`,
		jugadorID, dbNow, VentanaAbandonoHolds.Seconds(), AccionReservaCanceladaJugador, AccionHoldExpirado,
	).Scan(&abandonados, &ultimo); err != nil {
		return fmt.Errorf("error contando bloqueos abandonados: %w", err)
	}
	if abandonados >= MaxHoldsAbandonadosVentana && ultimo != nil {
		if espera := ultimo.Add(EnfriamientoHolds).Sub(dbNow); espera > 0 {
			return &HoldCooldownError{RetryAfter: espera}
		}
	}
	return nil
}
