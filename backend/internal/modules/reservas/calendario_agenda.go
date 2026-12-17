package reservas

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
)

type DiaCalendarioAgenda struct {
	Fecha     string `json:"fecha"`
	Activas   int    `json:"activas"`
	Historial int    `json:"historial"`
	Atencion  int    `json:"atencion"`
	Bloqueos  int    `json:"bloqueos"`
}

type ProximoTurnoAgenda struct {
	Fecha  string `json:"fecha"`
	Inicio string `json:"inicio"`
	Cancha string `json:"cancha"`
}

type CalendarioAgenda struct {
	Dias           []DiaCalendarioAgenda `json:"dias"`
	SiguienteFecha *string               `json:"siguiente_fecha"`
	ProximoTurno   *ProximoTurnoAgenda   `json:"proximo_turno"`
}

func (h *Handler) handleCalendarioAgenda(w http.ResponseWriter, r *http.Request) {
	complejoID, ok := apphttp.TenantIDFromContext(r.Context())
	if !ok {
		apphttp.WriteError(w, http.StatusForbidden, "TENANT_REQUIRED", "Contexto de complejo requerido")
		return
	}

	q := r.URL.Query()
	var canchaID *uuid.UUID
	if raw := q.Get("cancha_id"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil || id == uuid.Nil {
			apphttp.WriteValidationError(w, "Cancha inválida", map[string]string{"cancha_id": "Usa un UUID válido"})
			return
		}
		canchaID = &id
	}
	res, err := h.service.CalendarioAgenda(r.Context(), complejoID, canchaID, q.Get("mes"))
	if err != nil {
		h.writeServiceError(w, r, "dueno_calendario_agenda_error", err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	apphttp.WriteJSON(w, http.StatusOK, res)
}

func (s *Service) CalendarioAgenda(ctx context.Context, complejoID uuid.UUID, canchaID *uuid.UUID, mes string) (CalendarioAgenda, error) {
	desde, err := ParseFechaLima(mes + "-01")
	if err != nil || desde.Year() < 1 {
		return CalendarioAgenda{}, &ValidationError{
			Message: "Mes de agenda inválido",
			Fields:  map[string]string{"mes": "Usa el formato YYYY-MM"},
		}
	}
	return s.repo.CalendarioAgenda(ctx, complejoID, canchaID, desde, desde.AddDate(0, 1, 0), s.now())
}

func (r *PostgresRepository) CalendarioAgenda(ctx context.Context, complejoID uuid.UUID, canchaID *uuid.UUID, desde, hasta, ahora time.Time) (CalendarioAgenda, error) {
	// Las dos ramas acotan el mes con los índices existentes de agenda e historial.
	// La fecha de inicio y todos los cortes se interpretan como días de Lima.
	const resumen = `
		WITH turnos AS (
			SELECT rango_horario, estado, origen, false AS asistencia_registrada, saldo_pagado_at, saldo_pendiente
			FROM reservas
			WHERE complejo_id = $1 AND ($2::uuid IS NULL OR cancha_id = $2)
			  AND lower(rango_horario) >= $3 AND lower(rango_horario) < $4
			  AND estado IN ('PENDIENTE_PAGO', 'POR_VALIDAR', 'CONFIRMADA')
			  AND (estado <> 'PENDIENTE_PAGO' OR hold_expira_at > $5)
			UNION ALL
			SELECT rango_horario, estado, origen, (estado = 'COMPLETADA' AND (checkin_at IS NOT NULL OR ` + asistenciaCorregidaSQL + `)), saldo_pagado_at, saldo_pendiente
			FROM reservas r
			WHERE complejo_id = $1 AND ($2::uuid IS NULL OR cancha_id = $2)
			  AND lower(rango_horario) >= $3 AND lower(rango_horario) < $4
			  AND estado IN ('COMPLETADA', 'CANCELADA', 'NO_SHOW', 'EXPIRADA', 'RECHAZADA')
			  AND origen <> 'BLOQUEO_MANTENIMIENTO'
		), indicadores AS (
			SELECT (lower(rango_horario) AT TIME ZONE 'America/Lima')::date AS fecha,
				origen = 'BLOQUEO_MANTENIMIENTO' AS bloqueo,
				upper(rango_horario) > $5
					AND estado IN ('PENDIENTE_PAGO', 'POR_VALIDAR', 'CONFIRMADA', 'COMPLETADA') AS activo,
				estado = 'POR_VALIDAR' OR (
					(estado = 'CONFIRMADA' OR (estado = 'COMPLETADA' AND asistencia_registrada))
					AND saldo_pagado_at IS NULL AND saldo_pendiente > 0
				) AS requiere_atencion
			FROM turnos
		)
		SELECT to_char(fecha, 'YYYY-MM-DD'),
			count(*) FILTER (WHERE NOT bloqueo AND activo),
			count(*) FILTER (WHERE NOT bloqueo AND NOT activo),
			count(*) FILTER (WHERE NOT bloqueo AND requiere_atencion),
			count(*) FILTER (WHERE bloqueo AND activo)
		FROM indicadores
		WHERE NOT bloqueo OR activo
		GROUP BY fecha
		ORDER BY fecha`

	resultado := CalendarioAgenda{Dias: []DiaCalendarioAgenda{}}
	rows, err := r.pool.Query(ctx, resumen, complejoID, canchaID, desde, hasta, ahora)
	if err != nil {
		return CalendarioAgenda{}, fmt.Errorf("consultar resumen mensual de agenda: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var dia DiaCalendarioAgenda
		if err := rows.Scan(&dia.Fecha, &dia.Activas, &dia.Historial, &dia.Atencion, &dia.Bloqueos); err != nil {
			return CalendarioAgenda{}, fmt.Errorf("leer resumen mensual de agenda: %w", err)
		}
		resultado.Dias = append(resultado.Dias, dia)
	}
	if err := rows.Err(); err != nil {
		return CalendarioAgenda{}, fmt.Errorf("leer resumen mensual de agenda: %w", err)
	}

	hoy := ahora.In(limaLocation)
	manana := time.Date(hoy.Year(), hoy.Month(), hoy.Day()+1, 0, 0, 0, 0, limaLocation)
	desdeSiguiente := hasta
	if desdeSiguiente.Before(manana) {
		desdeSiguiente = manana
	}
	const proximos = `
		SELECT to_char(LEAST((
			SELECT lower(rango_horario)
			FROM reservas
			WHERE complejo_id = $1 AND ($2::uuid IS NULL OR cancha_id = $2)
			  AND lower(rango_horario) >= $3 AND origen <> 'BLOQUEO_MANTENIMIENTO'
			  AND estado IN ('PENDIENTE_PAGO', 'POR_VALIDAR', 'CONFIRMADA')
			  AND (estado <> 'PENDIENTE_PAGO' OR hold_expira_at > $4)
			ORDER BY lower(rango_horario), id LIMIT 1
		), (
			SELECT lower(rango_horario)
			FROM reservas
			WHERE complejo_id = $1 AND ($2::uuid IS NULL OR cancha_id = $2)
			  AND lower(rango_horario) >= $3 AND origen <> 'BLOQUEO_MANTENIMIENTO'
			  AND estado = 'COMPLETADA'
			ORDER BY lower(rango_horario), id LIMIT 1
		)) AT TIME ZONE 'America/Lima', 'YYYY-MM-DD'), proximo.inicio, proximo.nombre
		FROM (SELECT 1) AS agenda
		LEFT JOIN LATERAL (
			SELECT lower(r.rango_horario) AS inicio, ca.nombre
			FROM reservas r
			JOIN canchas ca ON ca.id = r.cancha_id AND ca.complejo_id = r.complejo_id
			WHERE r.complejo_id = $1 AND ($2::uuid IS NULL OR r.cancha_id = $2)
			  AND lower(r.rango_horario) >= $4 AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
			  AND r.estado IN ('PENDIENTE_PAGO', 'POR_VALIDAR', 'CONFIRMADA')
			  AND r.estado = 'CONFIRMADA'
			ORDER BY lower(r.rango_horario), r.id LIMIT 1
		) proximo ON true`
	var inicio *time.Time
	var cancha *string
	if err := r.pool.QueryRow(ctx, proximos, complejoID, canchaID, desdeSiguiente, ahora).
		Scan(&resultado.SiguienteFecha, &inicio, &cancha); err != nil {
		return CalendarioAgenda{}, fmt.Errorf("consultar próximos turnos de agenda: %w", err)
	}
	if inicio != nil && cancha != nil {
		local := inicio.In(limaLocation)
		resultado.ProximoTurno = &ProximoTurnoAgenda{
			Fecha: local.Format(time.DateOnly), Inicio: local.Format(time.RFC3339), Cancha: *cancha,
		}
	}
	return resultado, nil
}
