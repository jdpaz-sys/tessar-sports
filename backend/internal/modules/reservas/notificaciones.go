package reservas

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
)

// ---------- Contratos API: Notificaciones in-app y Web Push (Decisión 6) ----------

type notificacionScope struct {
	ComplejoID *uuid.UUID
	Rol        string
}

type notificacionCursor struct {
	CreatedAt time.Time
	ID        uuid.UUID
}

type ListNotificacionesFilter struct {
	notificacionScope
	Archivadas   bool
	Antes        *notificacionCursor
	SoloNoLeidas bool
	Limit        int
	Offset       int
}

// NotificacionItem representa una notificación in-app del usuario autenticado.
type NotificacionItem struct {
	ID          uuid.UUID  `json:"id"`
	ComplejoID  *uuid.UUID `json:"complejo_id,omitempty"`
	ReservaID   *uuid.UUID `json:"reserva_id,omitempty"`
	Tipo        string     `json:"tipo"`
	Titulo      string     `json:"titulo"`
	Mensaje     string     `json:"mensaje"`
	Leida       bool       `json:"leida"`
	LeidaAt     *time.Time `json:"leida_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	ArchivadaAt *time.Time `json:"archivada_at,omitempty"`
}

// NotificacionesListResponse envuelve la bandeja de notificaciones junto al conteo de no leídas.
type NotificacionesListResponse struct {
	Items              []NotificacionItem `json:"items"`
	Total              int                `json:"total"`
	TotalNoLeidas      int                `json:"total_no_leidas"`
	Limit              int                `json:"limit"`
	Offset             int                `json:"offset"`
	Siguiente          string             `json:"siguiente,omitempty"`
	Corte              time.Time          `json:"corte"`
	TotalLeidasActivas int                `json:"total_leidas_activas"`
}

type notificacionesResumen struct {
	TotalNoLeidas int         `json:"total_no_leidas"`
	Revision      string      `json:"revision"`
	Corte         time.Time   `json:"corte"`
	Nuevas        []uuid.UUID `json:"nuevas"`
}

// LeerTodasNotificacionesResponse reporta cuántas notificaciones se marcaron como leídas.
type LeerTodasNotificacionesResponse struct {
	MarcadasLeidas int64 `json:"marcadas_leidas"`
}

// UpsertPushSubscriptionRequest representa el cuerpo de POST /api/v1/push-subscriptions.
type UpsertPushSubscriptionRequest struct {
	Endpoint  string `json:"endpoint"`
	P256dh    string `json:"p256dh"`
	Auth      string `json:"auth"`
	UserAgent string `json:"user_agent,omitempty"`
}

// UpsertPushSubscriptionInput contiene los datos normalizados listos para upsert SQL.
type UpsertPushSubscriptionInput struct {
	Endpoint  string
	P256dh    string
	Auth      string
	UserAgent *string
}

// PushSubscriptionResponse confirma el registro o actualización de una suscripción Web Push.
type PushSubscriptionResponse struct {
	ID            uuid.UUID  `json:"id"`
	Endpoint      string     `json:"endpoint"`
	UserAgent     *string    `json:"user_agent,omitempty"`
	Activa        bool       `json:"activa"`
	UltimoEnvioAt *time.Time `json:"ultimo_envio_at,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

// DeletePushSubscriptionRequest permite enviar el endpoint a desactivar en el cuerpo de DELETE.
type DeletePushSubscriptionRequest struct {
	Endpoint string `json:"endpoint"`
}

// DeletePushSubscriptionResponse confirma la desactivación del endpoint del usuario autenticado.
type DeletePushSubscriptionResponse struct {
	Desactivada bool   `json:"desactivada"`
	Endpoint    string `json:"endpoint"`
}

// ---------- Repositorio PostgreSQL ----------

// Cada lectura y mutación comprueba el destinatario y la asignación vigente.
const notificacionScopeSQL = `
	usuario_id = $1
	AND ($2::uuid IS NULL OR complejo_id = $2)
	AND CASE $3::text
		WHEN 'DUENO' THEN complejo_id IS NULL OR complejo_id IN (
			SELECT id FROM complejos WHERE dueno_id = $1
		)
		WHEN 'RECEPCIONISTA' THEN complejo_id = (
			SELECT a.complejo_id FROM recepcionistas_complejo a
			JOIN usuarios u ON u.id = a.usuario_id
			WHERE a.usuario_id = $1 AND a.complejo_id = $2 AND a.activo
			  AND u.activo AND u.rol = 'RECEPCIONISTA'
		) AND tipo IN ('` + NotifReservaPorValidar + `', '` + NotifComprobantePorValidar + `',
			'` + NotifReservaConfirmada + `', '` + NotifComprobanteRechazado + `', '` + NotifReservaCancelada + `', '` + NotifReservaReprogramada + `',
			'` + NotifReservaNoShow + `', '` + NotifCobroEnCanchaPendiente + `')
		AND EXISTS (SELECT 1 FROM reservas r WHERE r.id = notificaciones.reserva_id AND r.complejo_id = $2)
		ELSE TRUE
	END`

// La transición y las copias de recepción se confirman en la misma transacción.
func insertNotificacionesRecepcionTx(ctx context.Context, tx pgx.Tx, complejoID, reservaID uuid.UUID, tipo, titulo, mensaje string) error {
	const query = `
		INSERT INTO notificaciones (usuario_id, complejo_id, reserva_id, tipo, titulo, mensaje, created_at)
		SELECT a.usuario_id, a.complejo_id, $2, $3, $4, $5, clock_timestamp()
		FROM recepcionistas_complejo a
		JOIN usuarios u ON u.id = a.usuario_id
		WHERE a.complejo_id = $1 AND a.activo AND u.activo AND u.rol = 'RECEPCIONISTA'`
	if _, err := tx.Exec(ctx, query, complejoID, reservaID, tipo, titulo, mensaje); err != nil {
		return fmt.Errorf("error creando avisos de recepción (%s): %w", tipo, err)
	}
	return nil
}

func insertNotificacionCobroPendienteTx(ctx context.Context, tx pgx.Tx, complejoID, reservaID uuid.UUID) error {
	return insertNotificacionesRecepcionTx(ctx, tx, complejoID, reservaID, NotifCobroEnCanchaPendiente,
		"Cobro en cancha pendiente", "Se registró la asistencia de un turno con saldo por cobrar.")
}

const notificacionColumns = "id, complejo_id, reserva_id, tipo, titulo, mensaje, leida_at, created_at, archivada_at"

func (r *PostgresRepository) ResumenNotificaciones(ctx context.Context, usuarioID uuid.UUID, scope notificacionScope, desde *time.Time) (notificacionesResumen, error) {
	// El contador, la revisión de la bandeja y los IDs provienen del mismo snapshot.
	// La revisión también detecta cambios de lectura y archivo sin un aviso nuevo.
	const query = `
		SELECT COUNT(*) FILTER (WHERE archivada_at IS NULL AND leida_at IS NULL),
		       COALESCE(bit_xor(hashtextextended(ROW(id, leida_at, archivada_at)::text, 0)), 0)::text,
		       statement_timestamp(),
		       ARRAY(SELECT id FROM notificaciones WHERE ` + notificacionScopeSQL + `
		             AND created_at > $4::timestamptz
		             ORDER BY created_at DESC, id DESC LIMIT 64)
		FROM notificaciones WHERE ` + notificacionScopeSQL
	var res notificacionesResumen
	err := r.pool.QueryRow(ctx, query, usuarioID, scope.ComplejoID, scope.Rol, desde).
		Scan(&res.TotalNoLeidas, &res.Revision, &res.Corte, &res.Nuevas)
	return res, err
}

func scanNotificacion(row pgx.Row) (NotificacionItem, error) {
	var item NotificacionItem
	err := row.Scan(&item.ID, &item.ComplejoID, &item.ReservaID, &item.Tipo,
		&item.Titulo, &item.Mensaje, &item.LeidaAt, &item.CreatedAt, &item.ArchivadaAt)
	if item.Tipo == NotifComprobantePorValidar && strings.Contains(item.Mensaje, ", op. ") {
		item.Mensaje = "Se recibió un comprobante de adelanto. Abre la reserva para consultar su estado."
	}
	if item.Tipo == NotifReservaNoShow && item.Titulo == "Reserva marcada como No-Show" {
		item.Titulo = "Inasistencia registrada"
	}
	item.Leida = item.LeidaAt != nil
	item.LeidaAt = toLimaPtr(item.LeidaAt)
	item.ArchivadaAt = toLimaPtr(item.ArchivadaAt)
	item.CreatedAt = item.CreatedAt.In(limaLocation)
	return item, err
}

func (r *PostgresRepository) ListNotificaciones(ctx context.Context, usuarioID uuid.UUID, filter ListNotificacionesFilter) (NotificacionesListResponse, error) {
	resp := NotificacionesListResponse{
		Items: make([]NotificacionItem, 0, filter.Limit), Limit: filter.Limit, Offset: filter.Offset,
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return resp, err
	}
	defer tx.Rollback(ctx)

	// La vista, el contador y el corte de las acciones masivas comparten el mismo snapshot.
	const vista = "(archivada_at IS NOT NULL) = $4 AND (NOT $5::boolean OR leida_at IS NULL)"
	const counts = `
		SELECT COUNT(*) FILTER (WHERE ` + vista + `),
		       COUNT(*) FILTER (WHERE archivada_at IS NULL AND leida_at IS NULL),
		       COUNT(*) FILTER (WHERE archivada_at IS NULL AND leida_at IS NOT NULL),
		       statement_timestamp()
		FROM notificaciones WHERE ` + notificacionScopeSQL
	if err := tx.QueryRow(ctx, counts, usuarioID, filter.ComplejoID, filter.Rol,
		filter.Archivadas, filter.SoloNoLeidas).Scan(&resp.Total, &resp.TotalNoLeidas, &resp.TotalLeidasActivas, &resp.Corte); err != nil {
		return resp, fmt.Errorf("contando notificaciones: %w", err)
	}
	if resp.Total == 0 {
		return resp, tx.Commit(ctx)
	}

	const list = `SELECT ` + notificacionColumns + ` FROM notificaciones
		WHERE ` + notificacionScopeSQL + ` AND ` + vista + `
		  AND ($6::timestamptz IS NULL OR (created_at, id) < ($6, $7::uuid))
		ORDER BY created_at DESC, id DESC LIMIT $8 OFFSET $9`
	var fecha *time.Time
	var id uuid.UUID
	if filter.Antes != nil {
		fecha, id = &filter.Antes.CreatedAt, filter.Antes.ID
	}
	rows, err := tx.Query(ctx, list, usuarioID, filter.ComplejoID, filter.Rol, filter.Archivadas,
		filter.SoloNoLeidas, fecha, id, filter.Limit+1, filter.Offset)
	if err != nil {
		return resp, fmt.Errorf("listando notificaciones: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		item, err := scanNotificacion(rows)
		if err != nil {
			return resp, err
		}
		if len(resp.Items) == filter.Limit {
			last := resp.Items[len(resp.Items)-1]
			resp.Siguiente = last.CreatedAt.UTC().Format(time.RFC3339Nano) + "/" + last.ID.String()
			break
		}
		resp.Items = append(resp.Items, item)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return resp, err
	}
	return resp, tx.Commit(ctx)
}

type notificacionAccion string

const (
	notificacionLeer      notificacionAccion = "leer"
	notificacionArchivar  notificacionAccion = "archivar"
	notificacionRestaurar notificacionAccion = "restaurar"
)

const updateNotificacionSQL = `UPDATE notificaciones SET
	leida_at = CASE WHEN $5 = 'leer' THEN COALESCE(leida_at, clock_timestamp()) ELSE leida_at END,
	archivada_at = CASE $5 WHEN 'archivar' THEN COALESCE(archivada_at, clock_timestamp())
	                      WHEN 'restaurar' THEN NULL ELSE archivada_at END`

func (r *PostgresRepository) UpdateNotificacion(ctx context.Context, usuarioID, notificacionID uuid.UUID, scope notificacionScope, accion notificacionAccion) (NotificacionItem, error) {
	const query = updateNotificacionSQL + ` WHERE ` + notificacionScopeSQL + ` AND id = $4 RETURNING ` + notificacionColumns
	item, err := scanNotificacion(r.pool.QueryRow(ctx, query, usuarioID, scope.ComplejoID, scope.Rol, notificacionID, accion))
	if errors.Is(err, pgx.ErrNoRows) {
		return NotificacionItem{}, ErrNotificacionNotFound
	}
	return item, err
}

// UpdateNotificacionesSeleccionadas aplica una sola operación sobre los IDs autorizados.
func (r *PostgresRepository) UpdateNotificacionesSeleccionadas(ctx context.Context, usuarioID uuid.UUID, ids []uuid.UUID, scope notificacionScope, accion notificacionAccion) (int64, error) {
	const query = `WITH seleccion AS MATERIALIZED (
		SELECT id FROM notificaciones WHERE ` + notificacionScopeSQL + ` AND id = ANY($4::uuid[])
		ORDER BY id FOR UPDATE
	) ` + updateNotificacionSQL + ` WHERE id IN (SELECT id FROM seleccion)`
	tag, err := r.pool.Exec(ctx, query, usuarioID, scope.ComplejoID, scope.Rol, ids, accion)
	return tag.RowsAffected(), err
}

func (r *PostgresRepository) UpdateNotificacionesActivas(ctx context.Context, usuarioID uuid.UUID, scope notificacionScope, accion notificacionAccion, corte *time.Time) (int64, error) {
	const query = `UPDATE notificaciones SET
		leida_at = CASE WHEN $4 = 'leer' THEN clock_timestamp() ELSE leida_at END,
		archivada_at = CASE WHEN $4 = 'archivar' THEN clock_timestamp() ELSE archivada_at END
		WHERE ` + notificacionScopeSQL + ` AND archivada_at IS NULL
		  AND ($5::timestamptz IS NULL OR created_at <= $5)
		  AND (($4 = 'leer' AND leida_at IS NULL) OR ($4 = 'archivar' AND leida_at <= $5))`
	tag, err := r.pool.Exec(ctx, query, usuarioID, scope.ComplejoID, scope.Rol, accion, corte)
	return tag.RowsAffected(), err
}

// UpsertPushSubscription inserta o actualiza una suscripción Web Push por su endpoint único.
func (r *PostgresRepository) UpsertPushSubscription(ctx context.Context, usuarioID uuid.UUID, in UpsertPushSubscriptionInput) (PushSubscriptionResponse, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return PushSubscriptionResponse{}, err
	}
	defer tx.Rollback(ctx)
	var lockedUser uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM usuarios WHERE id = $1 FOR UPDATE`, usuarioID).Scan(&lockedUser); err != nil {
		return PushSubscriptionResponse{}, err
	}
	var owner uuid.UUID
	var active bool
	err = tx.QueryRow(ctx, `SELECT usuario_id, activa FROM push_subscriptions WHERE endpoint = $1`, in.Endpoint).Scan(&owner, &active)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return PushSubscriptionResponse{}, err
	}
	if err == nil && owner != usuarioID {
		return PushSubscriptionResponse{}, ErrPushEndpointConflict
	}
	if !active {
		var count int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM push_subscriptions WHERE usuario_id = $1 AND activa`, usuarioID).Scan(&count); err != nil {
			return PushSubscriptionResponse{}, err
		}
		if count >= 5 {
			return PushSubscriptionResponse{}, ErrPushSubscriptionLimit
		}
	}
	const sql = `
		INSERT INTO push_subscriptions (usuario_id, endpoint, p256dh, auth, user_agent, activa)
		VALUES ($1, $2, $3, $4, $5, true)
		ON CONFLICT (endpoint) DO UPDATE SET
			p256dh = EXCLUDED.p256dh,
			auth = EXCLUDED.auth,
			user_agent = EXCLUDED.user_agent,
			activa = true,
			updated_at = NOW()
		WHERE push_subscriptions.usuario_id = EXCLUDED.usuario_id
		RETURNING id, endpoint, user_agent, activa, ultimo_envio_at, created_at, updated_at`

	var (
		out           PushSubscriptionResponse
		ultimoEnvioAt *time.Time
		createdAt     time.Time
		updatedAt     time.Time
	)
	if err := tx.QueryRow(ctx, sql,
		usuarioID,
		in.Endpoint,
		in.P256dh,
		in.Auth,
		in.UserAgent,
	).Scan(
		&out.ID,
		&out.Endpoint,
		&out.UserAgent,
		&out.Activa,
		&ultimoEnvioAt,
		&createdAt,
		&updatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PushSubscriptionResponse{}, ErrPushEndpointConflict
		}
		return PushSubscriptionResponse{}, fmt.Errorf("error guardando suscripción Web Push: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return PushSubscriptionResponse{}, err
	}

	out.UltimoEnvioAt = toLimaPtr(ultimoEnvioAt)
	out.CreatedAt = createdAt.In(limaLocation)
	out.UpdatedAt = updatedAt.In(limaLocation)
	return out, nil
}

// DeactivatePushSubscription desactiva el endpoint Web Push perteneciente al usuario autenticado.
func (r *PostgresRepository) DeactivatePushSubscription(ctx context.Context, usuarioID uuid.UUID, endpoint string) error {
	const sql = `
		UPDATE push_subscriptions
		SET activa = false,
		    updated_at = NOW()
		WHERE usuario_id = $1 AND endpoint = $2`

	tag, err := r.pool.Exec(ctx, sql, usuarioID, endpoint)
	if err != nil {
		return fmt.Errorf("error desactivando suscripción Web Push: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrPushSubscriptionNotFound
	}
	return nil
}

// ---------- Lógica de Servicio ----------

// ListNotificaciones valida paginación y recupera la bandeja in-app del usuario autenticado.
func (s *Service) ListNotificaciones(ctx context.Context, usuarioID uuid.UUID, filter ListNotificacionesFilter) (NotificacionesListResponse, error) {
	fields := make(map[string]string)

	limit := filter.Limit
	if limit == 0 {
		limit = DefaultListLimit
	} else if limit < 1 || limit > MaxListLimit {
		fields["limit"] = "limit debe estar entre 1 y 50"
	}

	if filter.Offset < 0 {
		fields["offset"] = "offset debe ser mayor o igual a 0"
	}

	if len(fields) > 0 {
		return NotificacionesListResponse{}, &ValidationError{
			Message: "Parámetros de notificaciones inválidos",
			Fields:  fields,
		}
	}

	filter.Limit = limit
	return s.repo.ListNotificaciones(ctx, usuarioID, filter)
}

// UpsertPushSubscription valida claves VAPID/W3C y registra/actualiza la suscripción Web Push.
func (s *Service) UpsertPushSubscription(ctx context.Context, usuarioID uuid.UUID, req UpsertPushSubscriptionRequest, fallbackUA string) (PushSubscriptionResponse, error) {
	fields := make(map[string]string)

	endpoint := strings.TrimSpace(req.Endpoint)
	if endpoint == "" || len(endpoint) > 2048 {
		fields["endpoint"] = "endpoint es obligatorio y debe ser una URL válida"
	} else {
		if _, err := parsePushEndpoint(endpoint); err != nil {
			fields["endpoint"] = err.Error()
		}
	}

	p256dh := strings.TrimSpace(req.P256dh)
	if p256dh == "" || len(p256dh) > 512 {
		fields["p256dh"] = "p256dh es obligatorio"
	}

	authKey := strings.TrimSpace(req.Auth)
	if authKey == "" || len(authKey) > 512 {
		fields["auth"] = "auth es obligatorio"
	}

	if len(fields) > 0 {
		return PushSubscriptionResponse{}, &ValidationError{
			Message: "Datos de suscripción Web Push inválidos",
			Fields:  fields,
		}
	}

	ua := strings.TrimSpace(req.UserAgent)
	if ua == "" {
		ua = strings.TrimSpace(fallbackUA)
	}
	var uaPtr *string
	if ua != "" {
		ua = truncateRunes(ua, 255)
		uaPtr = &ua
	}

	return s.repo.UpsertPushSubscription(ctx, usuarioID, UpsertPushSubscriptionInput{
		Endpoint:  endpoint,
		P256dh:    p256dh,
		Auth:      authKey,
		UserAgent: uaPtr,
	})
}

// DeletePushSubscription valida y desactiva la suscripción Web Push del usuario autenticado.
func (s *Service) DeletePushSubscription(ctx context.Context, usuarioID uuid.UUID, rawEndpoint string) (DeletePushSubscriptionResponse, error) {
	endpoint := strings.TrimSpace(rawEndpoint)
	if endpoint == "" || len(endpoint) > 2048 {
		return DeletePushSubscriptionResponse{}, &ValidationError{
			Message: "Datos inválidos",
			Fields:  map[string]string{"endpoint": "endpoint es obligatorio"},
		}
	}

	if err := s.repo.DeactivatePushSubscription(ctx, usuarioID, endpoint); err != nil {
		return DeletePushSubscriptionResponse{}, err
	}

	return DeletePushSubscriptionResponse{
		Desactivada: true,
		Endpoint:    endpoint,
	}, nil
}

// ---------- Handlers HTTP ----------

// El dueño mantiene el acceso de lectura general preexistente, pero toda acción masiva
// debe indicar una sede. Para jugadores y administradores el alcance es su propia cuenta.
func scopeNotificaciones(w http.ResponseWriter, r *http.Request, masiva bool) (apphttp.AuthUser, notificacionScope, bool) {
	user, ok := apphttp.AuthUserFromContext(r.Context())
	scope := notificacionScope{Rol: user.Rol}
	if !ok {
		apphttp.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Autenticación requerida")
		return user, scope, false
	}
	if raw := r.URL.Query().Get("complejo_id"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil || id == uuid.Nil {
			apphttp.WriteValidationError(w, "Sede inválida", map[string]string{"complejo_id": "Selecciona una sede válida"})
			return user, scope, false
		}
		scope.ComplejoID = &id
	} else if masiva && scope.Rol == apphttp.RoleDueno {
		apphttp.WriteError(w, http.StatusBadRequest, "TENANT_REQUIRED", "Selecciona la sede para aplicar esta acción")
		return user, scope, false
	}
	if scope.Rol == apphttp.RoleRecepcionista {
		if user.ComplejoID == nil || *user.ComplejoID == uuid.Nil ||
			(scope.ComplejoID != nil && *scope.ComplejoID != *user.ComplejoID) {
			apphttp.WriteError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "No tienes acceso a este complejo deportivo")
			return user, scope, false
		}
		scope.ComplejoID = user.ComplejoID
	}
	return user, scope, true
}

func (h *Handler) handleListNotificaciones(w http.ResponseWriter, r *http.Request) {
	user, scope, ok := scopeNotificaciones(w, r, false)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	q := r.URL.Query()
	fields := make(map[string]string)
	filter := ListNotificacionesFilter{notificacionScope: scope}
	switch q.Get("vista") {
	case "", "todas":
	case "archivadas":
		filter.Archivadas = true
	case "sin_leer":
		filter.SoloNoLeidas = true
	default:
		fields["vista"] = "Selecciona una vista válida"
	}
	if raw := q.Get("antes"); raw != "" {
		fecha, idText, _ := strings.Cut(raw, "/")
		at, fechaErr := time.Parse(time.RFC3339Nano, fecha)
		id, idErr := uuid.Parse(idText)
		if fechaErr != nil || idErr != nil || id == uuid.Nil || q.Get("offset") != "" {
			fields["antes"] = "Cursor de notificaciones inválido"
		} else {
			filter.Antes = &notificacionCursor{CreatedAt: at, ID: id}
		}
	}

	if rawSolo := strings.TrimSpace(q.Get("solo_no_leidas")); rawSolo != "" {
		parsed, err := strconv.ParseBool(rawSolo)
		if err != nil {
			fields["solo_no_leidas"] = "solo_no_leidas debe ser true o false"
		} else {
			filter.SoloNoLeidas = filter.SoloNoLeidas || parsed
		}
	}

	if rawLimit := strings.TrimSpace(q.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed < 1 || parsed > MaxListLimit {
			fields["limit"] = "limit debe ser un entero entre 1 y 50"
		} else {
			filter.Limit = parsed
		}
	}

	if rawOffset := strings.TrimSpace(q.Get("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			fields["offset"] = "offset debe ser un entero mayor o igual a 0"
		} else {
			filter.Offset = parsed
		}
	}

	if len(fields) > 0 {
		apphttp.WriteValidationError(w, "Parámetros de notificaciones inválidos", fields)
		return
	}

	res, err := h.service.ListNotificaciones(r.Context(), user.UserID, filter)
	if err != nil {
		h.writeServiceError(w, r, "list_notificaciones_error", err)
		return
	}

	apphttp.WriteJSON(w, http.StatusOK, res)
}

func (h *Handler) handleResumenNotificaciones(w http.ResponseWriter, r *http.Request) {
	user, scope, ok := scopeNotificaciones(w, r, true)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	var desde *time.Time
	if raw := r.URL.Query().Get("desde"); raw != "" {
		value, err := time.Parse(time.RFC3339Nano, raw)
		if err != nil {
			apphttp.WriteValidationError(w, "Corte inválido", map[string]string{"desde": "El corte de notificaciones es inválido"})
			return
		}
		desde = &value
	}

	res, err := h.service.repo.ResumenNotificaciones(r.Context(), user.UserID, scope, desde)
	if err != nil {
		h.writeServiceError(w, r, "resumen_notificaciones_error", err)
		return
	}
	apphttp.WriteJSON(w, http.StatusOK, res)
}

func (h *Handler) handleUpdateNotificacion(accion notificacionAccion) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, scope, ok := scopeNotificaciones(w, r, false)
		if !ok {
			return
		}
		id, err := uuid.Parse(chi.URLParam(r, "notificacionID"))
		if err != nil || id == uuid.Nil {
			apphttp.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Identificador de notificación inválido")
			return
		}
		res, err := h.service.repo.UpdateNotificacion(r.Context(), user.UserID, id, scope, accion)
		if err != nil {
			h.writeServiceError(w, r, "update_notificacion_error", err)
			return
		}
		apphttp.WriteJSON(w, http.StatusOK, res)
	}
}

func (h *Handler) handleUpdateNotificacionesSeleccionadas(w http.ResponseWriter, r *http.Request) {
	user, scope, ok := scopeNotificaciones(w, r, true)
	if !ok {
		return
	}
	var req struct {
		IDs    []uuid.UUID        `json:"ids"`
		Accion notificacionAccion `json:"accion"`
	}
	if err := apphttp.DecodeJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, http.StatusBadRequest, "INVALID_JSON", "Selección de avisos inválida")
		return
	}
	switch req.Accion {
	case notificacionLeer, notificacionArchivar, notificacionRestaurar:
	default:
		apphttp.WriteValidationError(w, "Acción inválida", map[string]string{"accion": "Elige qué hacer con los avisos seleccionados"})
		return
	}
	seen := make(map[uuid.UUID]struct{}, len(req.IDs))
	ids := req.IDs[:0]
	for _, id := range req.IDs {
		if id == uuid.Nil {
			apphttp.WriteValidationError(w, "Selección de avisos inválida", map[string]string{"ids": "Hay un aviso con identificador inválido"})
			return
		}
		if _, ok := seen[id]; !ok {
			ids = append(ids, id)
			seen[id] = struct{}{}
		}
	}
	if len(ids) == 0 {
		apphttp.WriteValidationError(w, "Selecciona al menos un aviso", map[string]string{"ids": "La selección está vacía"})
		return
	}
	n, err := h.service.repo.UpdateNotificacionesSeleccionadas(r.Context(), user.UserID, ids, scope, req.Accion)
	if err != nil {
		h.writeServiceError(w, r, "update_notificaciones_seleccionadas_error", err)
		return
	}
	// Los IDs inexistentes y ajenos tienen el mismo resultado y no se revelan.
	apphttp.WriteJSON(w, http.StatusOK, struct {
		Procesadas int64 `json:"procesadas"`
		Omitidas   int64 `json:"omitidas"`
	}{Procesadas: n, Omitidas: int64(len(ids)) - n})
}

func (h *Handler) handleUpdateNotificacionesActivas(accion notificacionAccion) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, scope, ok := scopeNotificaciones(w, r, true)
		if !ok {
			return
		}
		var corte *time.Time
		if raw := r.URL.Query().Get("corte"); raw != "" || accion == notificacionArchivar {
			value, err := time.Parse(time.RFC3339Nano, raw)
			if err != nil {
				apphttp.WriteValidationError(w, "Actualiza la bandeja y vuelve a intentarlo", map[string]string{"corte": "Corte de bandeja inválido"})
				return
			}
			corte = &value
		}
		n, err := h.service.repo.UpdateNotificacionesActivas(r.Context(), user.UserID, scope, accion, corte)
		if err != nil {
			h.writeServiceError(w, r, "update_notificaciones_activas_error", err)
			return
		}
		if accion == notificacionLeer {
			apphttp.WriteJSON(w, http.StatusOK, LeerTodasNotificacionesResponse{MarcadasLeidas: n})
		} else {
			apphttp.WriteJSON(w, http.StatusOK, struct {
				Archivadas int64 `json:"archivadas"`
			}{Archivadas: n})
		}
	}
}

func (h *Handler) handleUpsertPushSubscription(w http.ResponseWriter, r *http.Request) {
	user, ok := apphttp.AuthUserFromContext(r.Context())
	if !ok {
		apphttp.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Autenticación requerida")
		return
	}

	var req UpsertPushSubscriptionRequest
	if err := apphttp.DecodeJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}

	res, err := h.service.UpsertPushSubscription(r.Context(), user.UserID, req, r.UserAgent())
	if err != nil {
		h.writeServiceError(w, r, "upsert_push_subscription_error", err)
		return
	}

	apphttp.WriteJSON(w, http.StatusOK, res)
}

func (h *Handler) handleDeletePushSubscription(w http.ResponseWriter, r *http.Request) {
	user, ok := apphttp.AuthUserFromContext(r.Context())
	if !ok {
		apphttp.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Autenticación requerida")
		return
	}

	var req DeletePushSubscriptionRequest
	if err := apphttp.DecodeOptionalJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
		return
	}

	endpoint := strings.TrimSpace(req.Endpoint)
	if endpoint == "" {
		endpoint = strings.TrimSpace(r.URL.Query().Get("endpoint"))
	}

	res, err := h.service.DeletePushSubscription(r.Context(), user.UserID, endpoint)
	if err != nil {
		h.writeServiceError(w, r, "delete_push_subscription_error", err)
		return
	}

	apphttp.WriteJSON(w, http.StatusOK, res)
}

func truncateRunes(s string, max int) string {
	if utf8.RuneCountInString(s) <= max {
		return s
	}
	runes := []rune(s)
	return string(runes[:max])
}
