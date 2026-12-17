package reservas

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

func (r *PostgresRepository) CorregirNoShowTx(ctx context.Context, complejoID, reservaID, actorID uuid.UUID, motivo string) (DuenoReservaDetail, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return DuenoReservaDetail{}, err
	}
	defer tx.Rollback(ctx)

	locked, err := lockDuenoReservaTx(ctx, tx, complejoID, reservaID)
	if err != nil {
		return DuenoReservaDetail{}, err
	}
	if locked.DuenoID != actorID {
		return DuenoReservaDetail{}, ErrReservaForbidden
	}
	if locked.Estado == EstadoCompletada {
		detail, err := getDuenoReservaDetail(ctx, tx, complejoID, reservaID)
		if err != nil {
			return DuenoReservaDetail{}, err
		}
		if detail.CorreccionInasistencia != nil {
			return detail, nil
		}
	}
	if locked.Estado != EstadoNoShow || (locked.Origen != OrigenApp && locked.Origen != OrigenExterna) {
		return DuenoReservaDetail{}, ErrInvalidReservaState
	}

	if locked.FaltaContabilizada {
		if locked.JugadorID == nil {
			return DuenoReservaDetail{}, ErrInvalidReservaState
		}
		tag, err := tx.Exec(ctx, `
			UPDATE jugador_faltas_complejo SET faltas_count = faltas_count - 1
			WHERE jugador_id = $1 AND complejo_id = $2 AND faltas_count > 0`, *locked.JugadorID, complejoID)
		if err != nil {
			return DuenoReservaDetail{}, err
		}
		if tag.RowsAffected() != 1 {
			return DuenoReservaDetail{}, ErrInvalidReservaState
		}
	}
	if _, err := tx.Exec(ctx, `
		UPDATE reservas SET estado = 'COMPLETADA', falta_contabilizada = false
		WHERE id = $1 AND complejo_id = $2`, reservaID, complejoID); err != nil {
		return DuenoReservaDetail{}, err
	}
	if err := insertAuditoriaTx(ctx, tx, auditInsertParams{
		ReservaID: reservaID, ComplejoID: complejoID, Accion: AccionNoShowCorregido,
		EstadoAnterior: strPtr(EstadoNoShow), EstadoNuevo: EstadoCompletada,
		CanchaAnteriorID: &locked.CanchaID, CanchaNuevaID: &locked.CanchaID,
		RangoAnteriorIni: &locked.Inicio, RangoAnteriorFin: &locked.Fin,
		RangoNuevoIni: &locked.Inicio, RangoNuevoFin: &locked.Fin,
		ActorID: &actorID, Motivo: motivo,
	}); err != nil {
		return DuenoReservaDetail{}, err
	}

	detail, err := getDuenoReservaDetail(ctx, tx, complejoID, reservaID)
	if err != nil {
		return DuenoReservaDetail{}, err
	}
	if detail.SaldoPagadoAt == nil && toCents(detail.SaldoPendiente) > 0 {
		if err := insertNotificacionCobroPendienteTx(ctx, tx, complejoID, reservaID); err != nil {
			return DuenoReservaDetail{}, err
		}
	}
	return detail, tx.Commit(ctx)
}

func cargarAuditoriaInasistencia(ctx context.Context, q dbQuerier, detail *DuenoReservaDetail) error {
	rows, err := q.Query(ctx, `
		SELECT DISTINCT ON (a.estado_nuevo)
			a.estado_nuevo, a.motivo, a.created_at, u.nombre_completo, a.accion = $3
		FROM reserva_auditoria a
		LEFT JOIN usuarios u ON u.id = a.actor_id
		WHERE a.reserva_id = $1 AND a.complejo_id = $2
		  AND (a.estado_nuevo = 'NO_SHOW' OR a.accion = $4)
		ORDER BY a.estado_nuevo, a.created_at DESC, a.id DESC`,
		detail.ID, detail.ComplejoID, AccionNoShowAutomatico, AccionNoShowCorregido)
	if err != nil {
		return fmt.Errorf("consultar auditoría de inasistencia: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var estado string
		var evento InasistenciaDetalle
		if err := rows.Scan(&estado, &evento.Motivo, &evento.RegistradaAt, &evento.Responsable, &evento.Automatica); err != nil {
			return err
		}
		evento.RegistradaAt = evento.RegistradaAt.In(limaLocation)
		if estado == EstadoNoShow {
			detail.Inasistencia = &evento
		} else {
			detail.CorreccionInasistencia = &evento
		}
	}
	return rows.Err()
}
