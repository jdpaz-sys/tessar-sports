package complejos

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type resourceQuota struct {
	limitSQL string
	countSQL string
	code     string
	label    string
}

var (
	cuotaCanchas = resourceQuota{
		limitSQL: `SELECT p.max_canchas FROM complejos c LEFT JOIN planes_suscripcion p ON p.id = c.plan_actual_id WHERE c.id = $1`,
		countSQL: `SELECT count(*) FROM canchas WHERE complejo_id = $1 AND activa`,
		code:     "LIMITE_PLAN_CANCHAS", label: "canchas activas",
	}
	cuotaFotos = resourceQuota{
		limitSQL: `SELECT p.max_fotos FROM complejos c LEFT JOIN planes_suscripcion p ON p.id = c.plan_actual_id WHERE c.id = $1`,
		countSQL: `SELECT count(*) FROM complejo_fotos WHERE complejo_id = $1`,
		code:     "LIMITE_PLAN_FOTOS", label: "fotos de galería",
	}
	cuotaCupones = resourceQuota{
		limitSQL: `SELECT p.max_cupones FROM complejos c LEFT JOIN planes_suscripcion p ON p.id = c.plan_actual_id WHERE c.id = $1`,
		countSQL: `SELECT count(*) FROM cupones WHERE complejo_id = $1 AND activo`,
		code:     "LIMITE_PLAN_CUPONES", label: "cupones activos",
	}
)

// enforceQuota requiere que la transacción ya mantenga el bloqueo del complejo.
func enforceQuota(ctx context.Context, tx pgx.Tx, complejoID uuid.UUID, quota resourceQuota) error {
	var limit *int16
	if err := tx.QueryRow(ctx, quota.limitSQL, complejoID).Scan(&limit); err != nil {
		return err
	}
	if limit == nil {
		return nil
	}

	// Ejecutar el conteo después del bloqueo permite ver las altas ya confirmadas.
	var count int
	if err := tx.QueryRow(ctx, quota.countSQL, complejoID).Scan(&count); err != nil {
		return err
	}
	if count >= int(*limit) {
		return &ruleError{Code: quota.code, Message: fmt.Sprintf("El plan permite hasta %d %s", *limit, quota.label)}
	}
	return nil
}
