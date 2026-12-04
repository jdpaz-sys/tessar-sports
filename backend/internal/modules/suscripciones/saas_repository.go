package suscripciones

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/db"
)

const solicitudJSON = `(to_jsonb(s) - 'comprobante_storage_key' - 'comprobante_sunat_pdf_key')
	|| jsonb_build_object('tiene_pdf_sunat', s.comprobante_sunat_pdf_key IS NOT NULL)`

func leerJSON(row pgx.Row) (out json.RawMessage, err error) {
	err = row.Scan(&out)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errSaaSNoEncontrado
	}
	return
}

func (r *PostgresRepository) planesSaaS(ctx context.Context, dueno, sede uuid.UUID) (json.RawMessage, error) {
	return leerJSON(r.pool.QueryRow(ctx, `
		SELECT jsonb_build_object(
			'planes', coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.orden, p.precio, p.created_at, p.id)
				FROM planes_suscripcion p WHERE p.activo AND p.periodicidad IN ('MENSUAL', 'ANUAL')), '[]'),
			'pago_saas', to_jsonb(c) - 'qr_storage_key' - 'updated_by' - 'created_at' - 'updated_at'
				|| jsonb_build_object('configurado', `+configuradoSaaSSQL+`),
			'solicitud_pendiente', (SELECT `+solicitudJSON+` FROM solicitudes_suscripcion s
				WHERE s.dueno_id = $1 AND s.estado = 'POR_VALIDAR'),
			'plan_actual_id', sede.plan_actual_id)
		FROM config_pago_saas c
		JOIN complejos sede ON sede.id = $2 AND sede.dueno_id = $1
		WHERE c.id = 1`, dueno, sede))
}

const configuradoSaaSSQL = `(c.emisor_ruc IS NOT NULL AND c.emisor_razon_social IS NOT NULL
	AND c.titular IS NOT NULL AND (c.yape_numero IS NOT NULL OR c.plin_numero IS NOT NULL
		OR c.qr_url IS NOT NULL OR (c.banco_nombre IS NOT NULL AND (c.cuenta_numero IS NOT NULL OR c.cci IS NOT NULL))))`

func configSaaS(ctx context.Context, q rowQuerier) (json.RawMessage, error) {
	return leerJSON(q.QueryRow(ctx, `
		SELECT to_jsonb(c) - 'qr_storage_key' || jsonb_build_object('configurado', `+configuradoSaaSSQL+`)
		FROM config_pago_saas c WHERE c.id = 1`))
}

func (r *PostgresRepository) guardarConfigSaaS(ctx context.Context, actor uuid.UUID, req configSaaSInput) (out json.RawMessage, err error) {
	err = pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if err := db.SetAdminAuditContext(ctx, tx, nil); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE config_pago_saas SET emisor_ruc = $1, emisor_razon_social = $2, regimen_tributario = $3,
				aplica_igv = $4, titular = $5, yape_numero = $6, plin_numero = $7, banco_nombre = $8,
				cuenta_numero = $9, cci = $10, instrucciones = $11, updated_by = $12 WHERE id = 1`,
			req.RUC, req.RazonSocial, req.Regimen, *req.AplicaIGV, req.Titular, req.Yape, req.Plin,
			req.Banco, req.Cuenta, req.CCI, req.Instrucciones, actor)
		if err != nil {
			return err
		}
		out, err = configSaaS(ctx, tx)
		return err
	})
	return
}

// La bandera de commit permite distinguir un rollback confirmado de un fallo de red durante COMMIT.
func (r *PostgresRepository) guardarQRSaaS(ctx context.Context, actor uuid.UUID, key string) (out json.RawMessage, anterior *string, alConfirmar bool, err error) {
	err = pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if err := db.SetAdminAuditContext(ctx, tx, nil); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT qr_storage_key FROM config_pago_saas WHERE id = 1 FOR UPDATE`).Scan(&anterior); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE config_pago_saas SET qr_storage_key = $1, qr_url = $2, updated_by = $3 WHERE id = 1`,
			key, db.PublicMediaURLPrefix+key, actor); err != nil {
			return err
		}
		var err error
		out, err = configSaaS(ctx, tx)
		alConfirmar = err == nil
		return err
	})
	return
}

func (r *PostgresRepository) crearSolicitudSaaS(ctx context.Context, dueno, sede uuid.UUID, req solicitudSaaSInput, key, mime string) (out json.RawMessage, alConfirmar bool, err error) {
	err = pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var pendiente bool
		err := tx.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM solicitudes_suscripcion WHERE dueno_id = $1 AND estado = 'POR_VALIDAR'
		)`, dueno).Scan(&pendiente)
		if err != nil {
			return err
		}
		if pendiente {
			return errSaaSPendiente
		}
		var regimen string
		var aplicaIGV, configurado bool
		if err := tx.QueryRow(ctx, `SELECT regimen_tributario, aplica_igv, `+configuradoSaaSSQL+`
			FROM config_pago_saas c WHERE id = 1 FOR SHARE`).Scan(&regimen, &aplicaIGV, &configurado); err != nil {
			return err
		}
		if regimen == "NRUS" && req.TipoComprobante == "FACTURA" {
			return errSaaSSoloBoleta
		}
		if !configurado {
			return errSaaSSinConfig
		}

		var centimos int64
		if err := tx.QueryRow(ctx, `SELECT (precio * 100)::bigint FROM planes_suscripcion
			WHERE id = $1 AND activo AND periodicidad IN ('MENSUAL', 'ANUAL') FOR SHARE`, req.PlanID).Scan(&centimos); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return &ValidationError{Message: "Plan comercial no disponible", Fields: map[string]string{"plan_id": "Selecciona un plan comercial activo"}}
			}
			return err
		}
		base, tasa, igv := calcularIGVSaaS(centimos, aplicaIGV)

		out, err = leerJSON(tx.QueryRow(ctx, `
			INSERT INTO solicitudes_suscripcion AS s (
				dueno_id, complejo_id, plan_id, plan_nombre, periodicidad, unidad_duracion, cantidad_duracion,
				monto_total, subtotal_gravado, igv_tasa, igv_monto, emisor_ruc, emisor_razon_social, regimen_tributario,
				metodo_pago_saas, codigo_operacion, comprobante_storage_key, comprobante_mime,
				tipo_comprobante_solicitado, cliente_tipo_doc, cliente_num_doc, cliente_razon_social, cliente_direccion_fiscal
			)
			SELECT $1, sede.id, p.id, p.nombre, p.periodicidad, p.unidad_duracion, p.cantidad_duracion,
				p.precio, $4::bigint::numeric / 100, $5::smallint, $6::bigint::numeric / 100, c.emisor_ruc,
				c.emisor_razon_social, c.regimen_tributario, $7, $8, $9, $10, $11, $12, $13, $14, nullif($15, '')
			FROM config_pago_saas c CROSS JOIN planes_suscripcion p
			JOIN complejos sede ON sede.id = $2 AND sede.dueno_id = $1
			WHERE c.id = 1 AND p.id = $3
			RETURNING `+solicitudJSON,
			dueno, sede, req.PlanID, base, tasa, igv, req.Metodo, req.Codigo, key, mime, req.TipoComprobante,
			req.TipoDoc, req.NumDoc, req.RazonSocial, req.Direccion))
		alConfirmar = err == nil
		return err
	})
	return out, alConfirmar, mapearConflictoSaaS(err)
}

func calcularIGVSaaS(total int64, aplica bool) (base int64, tasa int16, igv int64) {
	if !aplica {
		return total, 0, 0
	}
	base = (total*100 + 59) / 118
	return base, 18, total - base
}

func (r *PostgresRepository) historialSaaS(ctx context.Context, dueno uuid.UUID) (json.RawMessage, error) {
	return leerJSON(r.pool.QueryRow(ctx, `
		SELECT coalesce(jsonb_agg(`+solicitudJSON+` ORDER BY s.created_at DESC, s.id DESC), '[]')
		FROM solicitudes_suscripcion s WHERE s.dueno_id = $1`, dueno))
}

func (r *PostgresRepository) bandejaSaaS(ctx context.Context, estado string, page, limit int) (json.RawMessage, error) {
	return leerJSON(r.pool.QueryRow(ctx, `
		WITH total AS (
			SELECT count(*) AS n FROM solicitudes_suscripcion WHERE $1 = '' OR estado = $1
		), pagina AS (
			SELECT s.* FROM solicitudes_suscripcion s WHERE $1 = '' OR s.estado = $1
			ORDER BY s.created_at DESC, s.id DESC LIMIT $2 OFFSET $3
		), items AS (
			SELECT jsonb_agg(`+solicitudJSON+` || jsonb_build_object(
				'dueno', jsonb_build_object('id', u.id, 'email', u.email, 'nombre_completo', u.nombre_completo),
				'complejo', jsonb_build_object('id', c.id, 'nombre', c.nombre, 'slug', c.slug),
				'dias_regalo_disponible', `+diasRegaloDisponibleSQL("s.dueno_id")+`,
				'alerta_operacion_duplicada', EXISTS (
					SELECT 1 FROM solicitudes_suscripcion d
					WHERE d.id <> s.id AND upper(btrim(d.codigo_operacion)) = upper(btrim(s.codigo_operacion))
				)) ORDER BY s.created_at DESC, s.id DESC) AS datos
			FROM pagina s JOIN usuarios u ON u.id = s.dueno_id JOIN complejos c ON c.id = s.complejo_id
		)
		SELECT jsonb_build_object('items', coalesce(items.datos, '[]'), 'total', total.n,
			'page', $4::integer, 'limit', $2::integer, 'total_pages', (total.n + $2 - 1) / $2)
		FROM total CROSS JOIN items`, estado, limit, int64(page-1)*int64(limit), page))
}

func (r *PostgresRepository) archivoSolicitudSaaS(ctx context.Context, id uuid.UUID, dueno *uuid.UUID, pdf bool) (string, string, error) {
	var key *string
	var mime string
	err := r.pool.QueryRow(ctx, `
		SELECT CASE WHEN $3 THEN comprobante_sunat_pdf_key ELSE comprobante_storage_key END,
			CASE WHEN $3 THEN 'application/pdf' ELSE comprobante_mime END
		FROM solicitudes_suscripcion WHERE id = $1 AND ($2::uuid IS NULL OR dueno_id = $2)`, id, dueno, pdf).Scan(&key, &mime)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && key == nil) {
		return "", "", errSaaSNoEncontrado
	}
	if err != nil {
		return "", "", err
	}
	return *key, mime, nil
}

func (r *PostgresRepository) aprobarSaaS(ctx context.Context, id, actor uuid.UUID, dias int, obs, numero *string) (out json.RawMessage, slugs []string, err error) {
	err = pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if err := db.SetAdminAuditContext(ctx, tx, obs); err != nil {
			return err
		}
		// Todos los cambios comerciales B1/B4 serializan primero por dueño.
		var dueno uuid.UUID
		err := tx.QueryRow(ctx, `SELECT u.id FROM usuarios u JOIN solicitudes_suscripcion s
			ON s.dueno_id = u.id WHERE s.id = $1 FOR UPDATE OF u`, id).Scan(&dueno)
		if errors.Is(err, pgx.ErrNoRows) {
			return errSaaSNoEncontrado
		}
		if err != nil {
			return err
		}

		var hist insertHistorialArgs
		var estado, tipo, unidad string
		var cantidad int
		err = tx.QueryRow(ctx, `
			SELECT estado, tipo_comprobante_solicitado, complejo_id, plan_id, plan_nombre, periodicidad,
				unidad_duracion, cantidad_duracion, monto_total::text, metodo_pago_saas, codigo_operacion
			FROM solicitudes_suscripcion WHERE id = $1 FOR UPDATE`, id).Scan(
			&estado, &tipo, &hist.complejoID, &hist.planID, &hist.planNombre, &hist.periodicidad,
			&unidad, &cantidad, &hist.montoCobradoExacto, &hist.metodoPagoSaaS, &hist.referenciaPago)
		if err != nil {
			return err
		}
		if estado != "POR_VALIDAR" {
			return errSaaSProcesada
		}
		if numero != nil && !numeroSunatValido(*numero, tipo) {
			return errSaaSNumero
		}

		// El índice único sigue siendo la autoridad cuando dos dueños aprueban en paralelo.
		var duplicado bool
		err = tx.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM solicitudes_suscripcion WHERE estado = 'APROBADA' AND metodo_pago_saas = $1
			AND upper(btrim(codigo_operacion)) = upper(btrim($2::text))
		)`, hist.metodoPagoSaaS, hist.referenciaPago).Scan(&duplicado)
		if err != nil {
			return err
		}
		if duplicado {
			return errSaaSOperacionDuplicada
		}
		if dias > 0 {
			disponible, err := diasRegaloDisponible(ctx, tx, dueno)
			if err != nil {
				return err
			}
			if !disponible {
				return ErrDiasRegaloPrimeraCompra
			}
		}

		// Orden estable de sedes. Se conserva el vencimiento más largo, incluso entre sedes antiguas divergentes.
		var vence *time.Time
		var ahora time.Time
		err = tx.QueryRow(ctx, `
			WITH sedes AS MATERIALIZED (
				SELECT suscripcion_vence_at FROM complejos WHERE dueno_id = $1 ORDER BY id FOR UPDATE
			)
			SELECT max(suscripcion_vence_at), clock_timestamp() FROM sedes`, dueno).Scan(&vence, &ahora)
		if err != nil {
			return err
		}
		hist.inicioAt, hist.finAt, err = CalcularVigencia(ahora, vence, unidad, cantidad)
		if err != nil {
			return err
		}
		hist.finAt = hist.finAt.AddDate(0, 0, dias)
		hist.diasRegalo, hist.estado, hist.registradoPor, hist.observaciones = dias, EstadoActiva, actor, obs
		evento, err := insertHistorialTx(ctx, tx, hist)
		if err != nil {
			return err
		}

		out, err = leerJSON(tx.QueryRow(ctx, `
			UPDATE solicitudes_suscripcion AS s SET estado = 'APROBADA', revisado_por = $2,
				revisado_at = clock_timestamp(), dias_regalo_otorgados = $3, suscripcion_historial_id = $4,
				comprobante_sunat_numero = $5::varchar,
				estado_emision_sunat = CASE WHEN $5::varchar IS NULL THEN 'PENDIENTE' ELSE 'EMITIDO_MANUAL' END,
				comprobante_sunat_emitido_at = CASE WHEN $5::varchar IS NOT NULL THEN clock_timestamp() END
			WHERE s.id = $1 RETURNING `+solicitudJSON, id, actor, dias, evento.ID, numero))
		if err != nil {
			return err
		}
		slugs, err = activarPlanSedes(ctx, tx, dueno, hist.planID, hist.finAt)
		return err
	})
	return out, slugs, mapearConflictoSaaS(err)
}

func (r *PostgresRepository) rechazarSaaS(ctx context.Context, id, actor uuid.UUID, motivo string) (out json.RawMessage, err error) {
	err = pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if err := db.SetAdminAuditContext(ctx, tx, &motivo); err != nil {
			return err
		}
		estado, _, _, err := bloquearSolicitudSaaS(ctx, tx, id)
		if err != nil {
			return err
		}
		if estado != "POR_VALIDAR" {
			return errSaaSProcesada
		}
		out, err = leerJSON(tx.QueryRow(ctx, `
			UPDATE solicitudes_suscripcion AS s SET estado = 'RECHAZADA', motivo_rechazo = $2, revisado_por = $3,
				revisado_at = clock_timestamp(), estado_emision_sunat = 'NO_APLICA'
			WHERE s.id = $1 RETURNING `+solicitudJSON, id, motivo, actor))
		return err
	})
	return
}

func bloquearSolicitudSaaS(ctx context.Context, tx pgx.Tx, id uuid.UUID) (estado, tipo string, anterior *string, err error) {
	err = tx.QueryRow(ctx, `SELECT estado, tipo_comprobante_solicitado, comprobante_sunat_pdf_key
		FROM solicitudes_suscripcion WHERE id = $1 FOR UPDATE`, id).Scan(&estado, &tipo, &anterior)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errSaaSNoEncontrado
	}
	return
}

func (r *PostgresRepository) registrarSunatSaaS(ctx context.Context, id uuid.UUID, numero string, key *string) (out json.RawMessage, anterior *string, alConfirmar bool, err error) {
	err = pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if err := db.SetAdminAuditContext(ctx, tx, nil); err != nil {
			return err
		}
		estado, tipo, pdf, err := bloquearSolicitudSaaS(ctx, tx, id)
		if err != nil {
			return err
		}
		if estado != "APROBADA" {
			return errSaaSNoAprobada
		}
		if !numeroSunatValido(numero, tipo) {
			return errSaaSNumero
		}

		// Si se corrige el número, el PDF del número anterior deja de representar el documento.
		out, err = leerJSON(tx.QueryRow(ctx, `
			UPDATE solicitudes_suscripcion AS s SET
				comprobante_sunat_emitido_at = CASE WHEN comprobante_sunat_numero = $2
					THEN comprobante_sunat_emitido_at ELSE clock_timestamp() END,
				comprobante_sunat_pdf_key = coalesce($3, CASE WHEN comprobante_sunat_numero = $2
					THEN comprobante_sunat_pdf_key END),
				comprobante_sunat_numero = $2, estado_emision_sunat = 'EMITIDO_MANUAL'
			WHERE s.id = $1
			RETURNING `+solicitudJSON, id, numero, key))
		if err == nil && pdf != nil {
			var actual *string
			err = tx.QueryRow(ctx, `SELECT comprobante_sunat_pdf_key FROM solicitudes_suscripcion WHERE id = $1`, id).Scan(&actual)
			if actual == nil || *actual != *pdf {
				anterior = pdf
			}
		}
		alConfirmar = err == nil
		return err
	})
	return
}

func mapearConflictoSaaS(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		switch pgErr.ConstraintName {
		case "uq_saas_solicitud_pendiente":
			return errSaaSPendiente
		case "uq_saas_operacion_aprobada":
			return errSaaSOperacionDuplicada
		}
	}
	return err
}
