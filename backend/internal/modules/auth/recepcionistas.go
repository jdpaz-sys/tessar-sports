package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
)

type recepcionista struct {
	ID             uuid.UUID `json:"id"`
	ComplejoID     uuid.UUID `json:"complejo_id"`
	Email          string    `json:"email"`
	NombreCompleto string    `json:"nombre_completo"`
	Telefono       string    `json:"telefono"`
	Activo         bool      `json:"activo"`
	CreadoPor      uuid.UUID `json:"creado_por"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type recepcionistasLimiteError struct{ limit int16 }

func (e *recepcionistasLimiteError) Error() string {
	return fmt.Sprintf("El plan permite hasta %d recepcionistas activos", e.limit)
}

type updateRecepcionistaRequest struct {
	Activo         *bool   `json:"activo"`
	Telefono       *string `json:"telefono"`
	NombreCompleto *string `json:"nombre_completo"`
}

type recepcionComplejo struct {
	limit    *int16
	slug     string
	contacto *uuid.UUID
}

func lockRecepcionComplejo(ctx context.Context, tx pgx.Tx, complejoID, duenoID uuid.UUID) (recepcionComplejo, error) {
	var complejo recepcionComplejo
	var planID, planEncontrado *uuid.UUID
	err := tx.QueryRow(ctx, `
		SELECT c.plan_actual_id, p.max_recepcionistas, c.slug, c.contacto_recepcionista_id, p.id
		FROM complejos c LEFT JOIN planes_suscripcion p ON p.id = c.plan_actual_id
		WHERE c.id = $1 AND c.dueno_id = $2 FOR UPDATE OF c`, complejoID, duenoID).
		Scan(&planID, &complejo.limit, &complejo.slug, &complejo.contacto, &planEncontrado)
	if err != nil {
		return complejo, err
	}
	if planID == nil {
		legacyLimit := int16(2)
		complejo.limit = &legacyLimit
	} else if planEncontrado == nil {
		// El plan pudo crearse en la transacción que liberó el bloqueo del complejo.
		err = tx.QueryRow(ctx, `SELECT max_recepcionistas FROM planes_suscripcion WHERE id = $1`, planID).
			Scan(&complejo.limit)
	}
	return complejo, err
}

func enforceRecepcionistasQuota(ctx context.Context, tx pgx.Tx, complejoID uuid.UUID, limit *int16) error {
	if limit == nil {
		return nil
	}
	var count int
	err := tx.QueryRow(ctx, `
		SELECT count(*) FROM recepcionistas_complejo r JOIN usuarios u ON u.id = r.usuario_id
		WHERE r.complejo_id = $1 AND r.activo AND u.activo`, complejoID).Scan(&count)
	if err != nil {
		return err
	}
	if count >= int(*limit) {
		return &recepcionistasLimiteError{limit: *limit}
	}
	return nil
}

const recepcionistaSelect = `SELECT u.id, r.complejo_id, u.email, u.nombre_completo,
	u.telefono, r.activo, r.creado_por, r.created_at, r.updated_at
	FROM recepcionistas_complejo r JOIN usuarios u ON u.id = r.usuario_id
	WHERE r.complejo_id = $1`

func (r *PostgresRepository) createRecepcionista(ctx context.Context, v recepcionista, hash string) (recepcionista, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return v, err
	}
	defer tx.Rollback(ctx)
	complejo, err := lockRecepcionComplejo(ctx, tx, v.ComplejoID, v.CreadoPor)
	if err != nil {
		return v, err
	}
	if err := enforceRecepcionistasQuota(ctx, tx, v.ComplejoID, complejo.limit); err != nil {
		return v, err
	}
	if err := tx.QueryRow(ctx, `INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ('RECEPCIONISTA', $1, $2, $3, $4) RETURNING id`,
		v.Email, hash, v.NombreCompleto, v.Telefono).Scan(&v.ID); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolationCode {
			return v, ErrEmailAlreadyExists
		}
		return v, err
	}
	err = tx.QueryRow(ctx, `INSERT INTO recepcionistas_complejo (usuario_id, complejo_id, creado_por) VALUES ($1, $2, $3)
		RETURNING activo, created_at, updated_at`, v.ID, v.ComplejoID, v.CreadoPor).
		Scan(&v.Activo, &v.CreatedAt, &v.UpdatedAt)
	if err != nil {
		return v, err
	}
	return v, tx.Commit(ctx)
}

type recepcionistaUpdate struct {
	user           recepcionista
	revokedVersion int
	invalidateSlug string
}

func (r *PostgresRepository) updateRecepcionista(ctx context.Context, complejoID, duenoID, id uuid.UUID, req updateRecepcionistaRequest) (recepcionistaUpdate, error) {
	var result recepcionistaUpdate
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)

	complejo, err := lockRecepcionComplejo(ctx, tx, complejoID, duenoID)
	if err != nil {
		return result, err
	}
	var previous bool
	if err := tx.QueryRow(ctx, `SELECT activo FROM recepcionistas_complejo WHERE complejo_id = $1 AND usuario_id = $2 FOR UPDATE`,
		complejoID, id).Scan(&previous); err != nil {
		return result, err
	}
	cambiaActivo := req.Activo != nil && previous != *req.Activo
	if cambiaActivo && *req.Activo {
		if err := enforceRecepcionistasQuota(ctx, tx, complejoID, complejo.limit); err != nil {
			return result, err
		}
	}

	if _, err := tx.Exec(ctx, `
		UPDATE recepcionistas_complejo SET activo = COALESCE($3::boolean, activo)
		WHERE complejo_id = $1 AND usuario_id = $2`, complejoID, id, req.Activo); err != nil {
		return result, err
	}
	if cambiaActivo || req.Telefono != nil || req.NombreCompleto != nil {
		var versionAnterior int
		err := tx.QueryRow(ctx, `
			UPDATE usuarios
			SET activo = CASE WHEN $2 THEN $3::boolean ELSE activo END,
				telefono = COALESCE($4, telefono),
				nombre_completo = COALESCE($5, nombre_completo),
				session_version = session_version + CASE WHEN $2 THEN 1 ELSE 0 END
			WHERE id = $1 AND rol = 'RECEPCIONISTA'
			RETURNING session_version - CASE WHEN $2 THEN 1 ELSE 0 END`,
			id, cambiaActivo, req.Activo, req.Telefono, req.NombreCompleto).Scan(&versionAnterior)
		if err != nil {
			return result, err
		}
		if cambiaActivo {
			if err := r.InvalidateAccessState(ctx, id); err != nil {
				return result, err
			}
			if !*req.Activo {
				result.revokedVersion = versionAnterior
			}
		}
	}
	if req.Activo != nil && !*req.Activo {
		if !cambiaActivo {
			if err := tx.QueryRow(ctx, `SELECT session_version - 1 FROM usuarios WHERE id = $1`,
				id).Scan(&result.revokedVersion); err != nil {
				return result, err
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE complejos SET contacto_recepcionista_id = NULL
			WHERE id = $1 AND contacto_recepcionista_id = $2`, complejoID, id); err != nil {
			return result, err
		}
	}
	if (complejo.contacto != nil && *complejo.contacto == id) || req.Telefono != nil {
		result.invalidateSlug = complejo.slug
	}

	user := &result.user
	err = tx.QueryRow(ctx, recepcionistaSelect+` AND r.usuario_id = $2`, complejoID, id).Scan(
		&user.ID, &user.ComplejoID, &user.Email, &user.NombreCompleto, &user.Telefono,
		&user.Activo, &user.CreadoPor, &user.CreatedAt, &user.UpdatedAt)
	if err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}

func (h *Handler) RegisterRecepcionistasRoutes(r chi.Router, repo *PostgresRepository) {
	h.RegisterRecepcionistasRoutesWithCache(r, repo, nil)
}

func (h *Handler) RegisterRecepcionistasRoutesWithCache(r chi.Router, repo *PostgresRepository, invalidatePublicComplejo func(context.Context, string) error) {
	r.Get("/recepcionistas", func(w http.ResponseWriter, r *http.Request) {
		id, _ := apphttp.TenantIDFromContext(r.Context())
		rows, err := repo.pool.Query(r.Context(), recepcionistaSelect+" ORDER BY r.created_at, u.id", id)
		if err != nil {
			h.handleError(w, err)
			return
		}
		users, err := pgx.CollectRows(rows, pgx.RowToStructByPos[recepcionista])
		if err != nil {
			h.handleError(w, err)
			return
		}
		apphttp.WriteJSON(w, http.StatusOK, users)
	})
	r.Post("/recepcionistas", func(w http.ResponseWriter, r *http.Request) {
		var req RegisterRequest
		if err := apphttp.DecodeJSON(w, r, &req); err != nil {
			apphttp.WriteError(w, http.StatusBadRequest, "INVALID_JSON", err.Error())
			return
		}
		fields := make(map[string]string)
		email := NormalizeEmail(req.Email)
		if !ValidateEmail(email) {
			fields["email"] = "Correo inválido"
		}
		if problem := ValidatePassword(req.Password); problem != "" {
			fields["password"] = problem
		}
		name := strings.TrimSpace(req.NombreCompleto)
		if n := utf8.RuneCountInString(name); n < 2 || n > 150 {
			fields["nombre_completo"] = "Debe contener de 2 a 150 caracteres"
		}
		phone := strings.TrimSpace(req.Telefono)
		if !ValidatePhone(phone) {
			fields["telefono"] = "Teléfono inválido"
		}
		if len(fields) != 0 {
			apphttp.WriteValidationError(w, "Datos de recepción inválidos", fields)
			return
		}
		hash, err := HashPasswordContext(r.Context(), req.Password)
		if err != nil {
			h.handleError(w, err)
			return
		}
		actor, _ := apphttp.AuthUserFromContext(r.Context())
		complejoID, _ := apphttp.TenantIDFromContext(r.Context())
		user, err := repo.createRecepcionista(r.Context(), recepcionista{
			ComplejoID: complejoID, CreadoPor: actor.UserID, Email: email, NombreCompleto: name, Telefono: phone,
		}, hash)
		var limitErr *recepcionistasLimiteError
		if errors.As(err, &limitErr) {
			apphttp.WriteError(w, http.StatusUnprocessableEntity, "RECEPCIONISTAS_LIMITE", err.Error())
			return
		}
		if err != nil {
			h.handleError(w, err)
			return
		}
		apphttp.WriteJSON(w, http.StatusCreated, user)
	})
	r.Patch("/recepcionistas/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			apphttp.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Identificador de recepcionista inválido")
			return
		}
		var req updateRecepcionistaRequest
		if err := apphttp.DecodeJSON(w, r, &req); err != nil || (req.Activo == nil && req.Telefono == nil && req.NombreCompleto == nil) {
			apphttp.WriteError(w, http.StatusBadRequest, "INVALID_ACTIVO", "Envía al menos uno de activo, telefono o nombre_completo con su tipo correspondiente")
			return
		}
		fields := make(map[string]string)
		if req.Telefono != nil {
			*req.Telefono = strings.TrimSpace(*req.Telefono)
			if !ValidatePhone(*req.Telefono) {
				fields["telefono"] = "Teléfono inválido"
			}
		}
		if req.NombreCompleto != nil {
			*req.NombreCompleto = strings.TrimSpace(*req.NombreCompleto)
			if n := utf8.RuneCountInString(*req.NombreCompleto); n < 2 || n > 150 {
				fields["nombre_completo"] = "Debe contener de 2 a 150 caracteres"
			}
		}
		if len(fields) != 0 {
			apphttp.WriteValidationError(w, "Datos de recepción inválidos", fields)
			return
		}

		actor, _ := apphttp.AuthUserFromContext(r.Context())
		complejoID, _ := apphttp.TenantIDFromContext(r.Context())
		update, err := repo.updateRecepcionista(r.Context(), complejoID, actor.UserID, id, req)
		var limitErr *recepcionistasLimiteError
		if errors.As(err, &limitErr) {
			apphttp.WriteError(w, http.StatusUnprocessableEntity, "RECEPCIONISTAS_LIMITE", err.Error())
			return
		}
		if errors.Is(err, pgx.ErrNoRows) {
			apphttp.WriteError(w, http.StatusNotFound, "RECEPCIONISTA_NOT_FOUND", "Recepcionista no encontrado")
			return
		}
		if err != nil {
			h.handleError(w, err)
			return
		}
		if update.revokedVersion > 0 && h.service.sessions != nil {
			ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Second)
			defer cancel()
			if err := h.service.sessions.RevokeAllUserRefreshTokens(ctx, id, update.revokedVersion, h.service.refreshTTL); err != nil {
				h.logger.Warn("recepcionista_valkey_revoke_error", "error", err)
			}
		}
		if update.invalidateSlug != "" && invalidatePublicComplejo != nil {
			ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Second)
			defer cancel()
			if err := invalidatePublicComplejo(ctx, update.invalidateSlug); err != nil {
				h.logger.Warn("recepcionista_valkey_public_cache_error", "slug", update.invalidateSlug, "error", err)
			}
		}
		apphttp.WriteJSON(w, http.StatusOK, update.user)
	})
}
