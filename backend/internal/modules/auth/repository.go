package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/db"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

const (
	pgUniqueViolationCode = "23505"
	pgUndefinedColumnCode = "42703"
)

func isUndefinedColumn(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == pgUndefinedColumnCode
}

// Repository define las operaciones de persistencia del módulo auth.
type Repository interface {
	CreateJugador(ctx context.Context, email, passwordHash, nombreCompleto, telefono string) (User, error)
	AcceptTerminos(ctx context.Context, id uuid.UUID, version string) (User, error)
	FindByEmail(ctx context.Context, normalizedEmail string) (User, error)
	FindByID(ctx context.Context, id uuid.UUID) (User, error)
	UpdateLastLogin(ctx context.Context, id uuid.UUID) (time.Time, error)
	UpdateProfile(ctx context.Context, id uuid.UUID, nombreCompleto string, telefono *string) (User, error)
	UpdatePasswordHash(ctx context.Context, id uuid.UUID, passwordHash string, expectedVersion int) error
	FindPrimaryComplejoIDByOwner(ctx context.Context, duenoID uuid.UUID) (*uuid.UUID, error)
}

// PostgresRepository implementa Repository sobre PostgreSQL con pgx/v5.
type PostgresRepository struct {
	accessCache *redis.Client
	pool        *pgxpool.Pool
}

// NewRepository crea el repositorio PostgreSQL para autenticación.
func NewRepository(pool *pgxpool.Pool) *PostgresRepository {
	return &PostgresRepository{pool: pool}
}

// CreateJugador inserta siempre un usuario con rol JUGADOR (nunca SUPER_ADMIN ni DUENO).
func (r *PostgresRepository) CreateJugador(ctx context.Context, email, passwordHash, nombreCompleto, telefono string) (User, error) {
	return r.CreateJugadorWithTerminos(ctx, email, passwordHash, nombreCompleto, telefono, nil)
}

// CreateJugadorWithTerminos inserta atómicamente un JUGADOR registrando opcionalmente la aceptación de términos globales.
func (r *PostgresRepository) CreateJugadorWithTerminos(ctx context.Context, email, passwordHash, nombreCompleto, telefono string, terminosVersion *string) (User, error) {
	const query = `
		INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono, terminos_version, terminos_aceptados_at)
		VALUES ('JUGADOR', $1, $2, $3, $4, $5::varchar, CASE WHEN $5::varchar IS NOT NULL THEN NOW() ELSE NULL END)
		RETURNING id, rol, email, password_hash, nombre_completo, telefono, activo,
		          email_verificado_at, ultimo_login_at, terminos_version, terminos_aceptados_at,
		          created_at, updated_at, session_version
	`

	var u User
	err := r.pool.QueryRow(ctx, query, email, passwordHash, nombreCompleto, telefono, terminosVersion).Scan(
		&u.ID,
		&u.Rol,
		&u.Email,
		&u.PasswordHash,
		&u.NombreCompleto,
		&u.Telefono,
		&u.Activo,
		&u.EmailVerificadoAt,
		&u.UltimoLoginAt,
		&u.TerminosVersion,
		&u.TerminosAceptadosAt,
		&u.CreatedAt,
		&u.UpdatedAt,
		&u.SessionVersion,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolationCode {
			return User{}, ErrEmailAlreadyExists
		}
		return User{}, fmt.Errorf("error creando usuario jugador: %w", err)
	}

	return u, nil
}

// AcceptTerminos registra la aceptación explícita de la versión actual de términos globales del usuario.
func (r *PostgresRepository) AcceptTerminos(ctx context.Context, id uuid.UUID, version string) (User, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback(ctx)
	if err := db.SetAdminAuditContext(ctx, tx, nil); err != nil {
		return User{}, err
	}
	const query = `
		UPDATE usuarios
		SET terminos_version = $2,
		    terminos_aceptados_at = NOW()
		WHERE id = $1
		RETURNING id, rol, email, password_hash, nombre_completo, telefono, activo,
		          email_verificado_at, ultimo_login_at, terminos_version, terminos_aceptados_at,
		          created_at, updated_at, session_version
	`

	var u User
	err = tx.QueryRow(ctx, query, id, version).Scan(
		&u.ID,
		&u.Rol,
		&u.Email,
		&u.PasswordHash,
		&u.NombreCompleto,
		&u.Telefono,
		&u.Activo,
		&u.EmailVerificadoAt,
		&u.UltimoLoginAt,
		&u.TerminosVersion,
		&u.TerminosAceptadosAt,
		&u.CreatedAt,
		&u.UpdatedAt,
		&u.SessionVersion,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, ErrUserNotFound
		}
		return User{}, fmt.Errorf("error registrando aceptación de términos globales: %w", err)
	}
	return u, tx.Commit(ctx)
}

// FindByEmail busca un usuario por correo normalizado aprovechando uq_usuarios_email_lower.
func (r *PostgresRepository) FindByEmail(ctx context.Context, normalizedEmail string) (User, error) {
	const query = `
		SELECT id, rol, email, password_hash, nombre_completo, telefono, activo,
		       email_verificado_at, ultimo_login_at, terminos_version, terminos_aceptados_at,
		       created_at, updated_at, session_version
		FROM usuarios
		WHERE LOWER(email) = $1
	`

	var u User
	err := r.pool.QueryRow(ctx, query, normalizedEmail).Scan(
		&u.ID,
		&u.Rol,
		&u.Email,
		&u.PasswordHash,
		&u.NombreCompleto,
		&u.Telefono,
		&u.Activo,
		&u.EmailVerificadoAt,
		&u.UltimoLoginAt,
		&u.TerminosVersion,
		&u.TerminosAceptadosAt,
		&u.CreatedAt,
		&u.UpdatedAt,
		&u.SessionVersion,
	)
	if err != nil {
		if isUndefinedColumn(err) {
			const legacyQuery = `
				SELECT id, rol, email, password_hash, nombre_completo, telefono, activo,
				       email_verificado_at, ultimo_login_at, created_at, updated_at, session_version
				FROM usuarios
				WHERE LOWER(email) = $1
			`
			err = r.pool.QueryRow(ctx, legacyQuery, normalizedEmail).Scan(
				&u.ID, &u.Rol, &u.Email, &u.PasswordHash, &u.NombreCompleto, &u.Telefono, &u.Activo,
				&u.EmailVerificadoAt, &u.UltimoLoginAt, &u.CreatedAt, &u.UpdatedAt, &u.SessionVersion,
			)
		}
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, ErrUserNotFound
		}
		return User{}, fmt.Errorf("error buscando usuario por email: %w", err)
	}

	return u, nil
}

// FindByID busca un usuario por su UUID.
func (r *PostgresRepository) FindByID(ctx context.Context, id uuid.UUID) (User, error) {
	const query = `
		SELECT id, rol, email, password_hash, nombre_completo, telefono, activo,
		       email_verificado_at, ultimo_login_at, terminos_version, terminos_aceptados_at,
		       created_at, updated_at, session_version
		FROM usuarios
		WHERE id = $1
	`

	var u User
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&u.ID,
		&u.Rol,
		&u.Email,
		&u.PasswordHash,
		&u.NombreCompleto,
		&u.Telefono,
		&u.Activo,
		&u.EmailVerificadoAt,
		&u.UltimoLoginAt,
		&u.TerminosVersion,
		&u.TerminosAceptadosAt,
		&u.CreatedAt,
		&u.UpdatedAt,
		&u.SessionVersion,
	)
	if err != nil {
		if isUndefinedColumn(err) {
			const legacyQuery = `
				SELECT id, rol, email, password_hash, nombre_completo, telefono, activo,
				       email_verificado_at, ultimo_login_at, created_at, updated_at, session_version
				FROM usuarios
				WHERE id = $1
			`
			err = r.pool.QueryRow(ctx, legacyQuery, id).Scan(
				&u.ID, &u.Rol, &u.Email, &u.PasswordHash, &u.NombreCompleto, &u.Telefono, &u.Activo,
				&u.EmailVerificadoAt, &u.UltimoLoginAt, &u.CreatedAt, &u.UpdatedAt, &u.SessionVersion,
			)
		}
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, ErrUserNotFound
		}
		return User{}, fmt.Errorf("error buscando usuario por id: %w", err)
	}

	return u, nil
}

// UpdateLastLogin actualiza ultimo_login_at al instante actual en PostgreSQL.
func (r *PostgresRepository) UpdateLastLogin(ctx context.Context, id uuid.UUID) (time.Time, error) {
	const query = `
		UPDATE usuarios
		SET ultimo_login_at = NOW()
		WHERE id = $1
		RETURNING ultimo_login_at
	`

	var lastLogin time.Time
	if err := r.pool.QueryRow(ctx, query, id).Scan(&lastLogin); err != nil {
		return time.Time{}, fmt.Errorf("error actualizando ultimo_login_at: %w", err)
	}
	return lastLogin, nil
}

// UpdateProfile actualiza nombre_completo y telefono del usuario autenticado.
func (r *PostgresRepository) UpdateProfile(ctx context.Context, id uuid.UUID, nombreCompleto string, telefono *string) (User, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback(ctx)
	if err := db.SetAdminAuditContext(ctx, tx, nil); err != nil {
		return User{}, err
	}
	const query = `
		UPDATE usuarios
		SET nombre_completo = $2,
		    telefono = $3
		WHERE id = $1
		RETURNING id, rol, email, password_hash, nombre_completo, telefono, activo,
		          email_verificado_at, ultimo_login_at, terminos_version, terminos_aceptados_at,
		          created_at, updated_at, session_version
	`

	var u User
	err = tx.QueryRow(ctx, query, id, nombreCompleto, telefono).Scan(
		&u.ID,
		&u.Rol,
		&u.Email,
		&u.PasswordHash,
		&u.NombreCompleto,
		&u.Telefono,
		&u.Activo,
		&u.EmailVerificadoAt,
		&u.UltimoLoginAt,
		&u.TerminosVersion,
		&u.TerminosAceptadosAt,
		&u.CreatedAt,
		&u.UpdatedAt,
		&u.SessionVersion,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, ErrUserNotFound
		}
		return User{}, fmt.Errorf("error actualizando perfil de usuario: %w", err)
	}
	return u, tx.Commit(ctx)
}

// UpdatePasswordHash actualiza el hash Argon2id de la contraseña del usuario autenticado.
func (r *PostgresRepository) UpdatePasswordHash(ctx context.Context, id uuid.UUID, passwordHash string, expectedVersion int) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := db.SetAdminAuditContext(ctx, tx, nil); err != nil {
		return err
	}
	const query = `
		UPDATE usuarios
		SET password_hash = $2, session_version = session_version + 1
		WHERE id = $1 AND session_version = $3 AND activo
		RETURNING id
	`

	var updatedID uuid.UUID
	if err = tx.QueryRow(ctx, query, id, passwordHash, expectedVersion).Scan(&updatedID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrUserNotFound
		}
		return fmt.Errorf("error actualizando contraseña de usuario: %w", err)
	}
	if err := r.InvalidateAccessState(ctx, id); err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// FindPrimaryComplejoIDByOwner obtiene el primer complejo asociado a un DUENO, o nil si aún no tiene uno.
func (r *PostgresRepository) FindPrimaryComplejoIDByOwner(ctx context.Context, duenoID uuid.UUID) (*uuid.UUID, error) {
	const query = `
		SELECT id
		FROM complejos
		WHERE dueno_id = $1
		ORDER BY created_at ASC
		LIMIT 1
	`

	var complejoID uuid.UUID
	err := r.pool.QueryRow(ctx, query, duenoID).Scan(&complejoID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("error consultando complejo del dueño: %w", err)
	}

	return &complejoID, nil
}

func (r *PostgresRepository) FindComplejoByRecepcionista(ctx context.Context, id uuid.UUID) (*uuid.UUID, string, error) {
	var complejoID uuid.UUID
	var nombre string
	err := r.pool.QueryRow(ctx, `SELECT c.id, c.nombre FROM recepcionistas_complejo r
		JOIN complejos c ON c.id = r.complejo_id WHERE r.usuario_id = $1 AND r.activo`, id).Scan(&complejoID, &nombre)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", ErrAccountInactive
	}
	return &complejoID, nombre, err
}
