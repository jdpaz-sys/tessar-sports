package auth

import (
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"

	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
)

const (
	TerminosGlobalesVersionActual = "v1.0"
	TerminosGlobalesActualizadoEn = "2026-12-03"
)

var (
	ErrEmailAlreadyExists      = errors.New("el correo electrónico ya está registrado")
	ErrInvalidCredentials      = errors.New("credenciales inválidas")
	ErrInvalidCurrentPassword  = errors.New("la contraseña actual es incorrecta")
	ErrAccountInactive         = errors.New("la cuenta se encuentra desactivada")
	ErrSessionStateUnavailable = errors.New("estado de sesión temporalmente no disponible")
	ErrInvalidToken            = errors.New("token inválido o expirado")
	ErrUserNotFound            = errors.New("usuario no encontrado")
	ErrTerminosNoAceptados     = errors.New("debes aceptar los términos y condiciones globales para continuar")
)

// ValidationError agrupa errores de validación de entrada por campo.
type ValidationError struct {
	Message string
	Fields  map[string]string
}

func (e *ValidationError) Error() string {
	return e.Message
}

// User mapea la tabla usuarios respetando exactamente sus columnas y nulabilidad.
type User struct {
	SessionVersion      int
	ID                  uuid.UUID  `json:"id"`
	Rol                 string     `json:"rol"`
	Email               string     `json:"email"`
	PasswordHash        string     `json:"-"`
	NombreCompleto      string     `json:"nombre_completo"`
	Telefono            *string    `json:"telefono"`
	Activo              bool       `json:"activo"`
	EmailVerificadoAt   *time.Time `json:"email_verificado_at"`
	UltimoLoginAt       *time.Time `json:"ultimo_login_at"`
	TerminosVersion     *string    `json:"terminos_version"`
	TerminosAceptadosAt *time.Time `json:"terminos_aceptados_at"`
	CreatedAt           time.Time  `json:"created_at"`
	UpdatedAt           time.Time  `json:"updated_at"`
}

// UserProfile representa el perfil público limpio del usuario (nunca incluye password_hash).
type UserProfile struct {
	ComplejoNombre          string     `json:"complejo_nombre,omitempty"`
	ID                      uuid.UUID  `json:"id"`
	Rol                     string     `json:"rol"`
	Email                   string     `json:"email"`
	NombreCompleto          string     `json:"nombre_completo"`
	Telefono                *string    `json:"telefono"`
	Activo                  bool       `json:"activo"`
	ComplejoID              *uuid.UUID `json:"complejo_id"`
	EmailVerificadoAt       *time.Time `json:"email_verificado_at"`
	UltimoLoginAt           *time.Time `json:"ultimo_login_at"`
	CreatedAt               time.Time  `json:"created_at"`
	TerminosVersion         *string    `json:"terminos_version"`
	TerminosAceptadosAt     *time.Time `json:"terminos_aceptados_at"`
	RequiereAceptarTerminos bool       `json:"requiere_aceptar_terminos"`
}

// MarshalJSON preserva el perfil mínimo estricto de RECEPCIONISTA (11 campos) y expone términos en los demás roles.
func (p UserProfile) MarshalJSON() ([]byte, error) {
	if p.Rol == apphttp.RoleRecepcionista {
		type recepcionistaProfile struct {
			ComplejoNombre    string     `json:"complejo_nombre,omitempty"`
			ID                uuid.UUID  `json:"id"`
			Rol               string     `json:"rol"`
			Email             string     `json:"email"`
			NombreCompleto    string     `json:"nombre_completo"`
			Telefono          *string    `json:"telefono"`
			Activo            bool       `json:"activo"`
			ComplejoID        *uuid.UUID `json:"complejo_id"`
			EmailVerificadoAt *time.Time `json:"email_verificado_at"`
			UltimoLoginAt     *time.Time `json:"ultimo_login_at"`
			CreatedAt         time.Time  `json:"created_at"`
		}
		return json.Marshal(recepcionistaProfile{
			ComplejoNombre:    p.ComplejoNombre,
			ID:                p.ID,
			Rol:               p.Rol,
			Email:             p.Email,
			NombreCompleto:    p.NombreCompleto,
			Telefono:          p.Telefono,
			Activo:            p.Activo,
			ComplejoID:        p.ComplejoID,
			EmailVerificadoAt: p.EmailVerificadoAt,
			UltimoLoginAt:     p.UltimoLoginAt,
			CreatedAt:         p.CreatedAt,
		})
	}
	type fullProfile UserProfile
	return json.Marshal(fullProfile(p))
}

func toUserProfile(u User, complejoID *uuid.UUID) UserProfile {
	requiere := u.Rol != apphttp.RoleRecepcionista &&
		(u.TerminosVersion == nil || *u.TerminosVersion != TerminosGlobalesVersionActual)
	return UserProfile{
		ID:                      u.ID,
		Rol:                     u.Rol,
		Email:                   u.Email,
		NombreCompleto:          u.NombreCompleto,
		Telefono:                u.Telefono,
		Activo:                  u.Activo,
		ComplejoID:              complejoID,
		EmailVerificadoAt:       u.EmailVerificadoAt,
		UltimoLoginAt:           u.UltimoLoginAt,
		CreatedAt:               u.CreatedAt,
		TerminosVersion:         u.TerminosVersion,
		TerminosAceptadosAt:     u.TerminosAceptadosAt,
		RequiereAceptarTerminos: requiere,
	}
}

// RegisterRequest captura únicamente los datos permitidos para autorregistro de JUGADOR.
type RegisterRequest struct {
	Email                   string `json:"email"`
	Password                string `json:"password"`
	NombreCompleto          string `json:"nombre_completo"`
	Telefono                string `json:"telefono"`
	AceptarTerminosGlobales *bool  `json:"aceptar_terminos_globales"`
}

// LoginRequest contiene las credenciales y el rol opcional del flujo de acceso.
type LoginRequest struct {
	Email        string `json:"email"`
	Password     string `json:"password"`
	ExpectedRole string `json:"expected_role,omitempty"`
}

// RefreshRequest contiene el Refresh Token opaco a rotar.
type RefreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

// LogoutRequest contiene el Refresh Token opaco a revocar.
type LogoutRequest struct {
	RefreshToken string `json:"refresh_token"`
}

// AuthTokensResponse devuelve el par de tokens y el perfil autenticado.
type AuthTokensResponse struct {
	AccessToken   string      `json:"access_token"`
	RefreshToken  string      `json:"-"`
	RefreshMaxAge int         `json:"-"`
	TokenType     string      `json:"token_type"`
	ExpiresIn     int64       `json:"expires_in"`
	User          UserProfile `json:"user"`
}

// RegisterResponse envuelve el perfil recién registrado.
type RegisterResponse struct {
	User UserProfile `json:"user"`
}

// MeResponse envuelve el perfil del usuario autenticado.
type MeResponse struct {
	User UserProfile `json:"user"`
}

// MessageResponse devuelve una confirmación textual simple.
type MessageResponse struct {
	Message string `json:"message"`
}

// UpdateProfileRequest contiene los campos editables por el usuario en PATCH /api/v1/auth/me.
type UpdateProfileRequest struct {
	NombreCompleto *string `json:"nombre_completo"`
	Telefono       *string `json:"telefono"`
}

// ChangePasswordRequest exige la contraseña actual y la nueva contraseña en POST /api/v1/auth/change-password.
type ChangePasswordRequest struct {
	PasswordActual string `json:"password_actual"`
	PasswordNueva  string `json:"password_nueva"`
}

// ChangePasswordResponse confirma el cambio de contraseña y el estado de revocación de sesiones activas.
type ChangePasswordResponse struct {
	Message           string `json:"message"`
	SesionesRevocadas bool   `json:"sesiones_revocadas"`
}

// TerminosGlobalesResponse expone la versión vigente y política global de términos en GET /api/v1/public/terminos.
type TerminosGlobalesResponse struct {
	Version                  string `json:"version"`
	PoliticaNoDevolucion     bool   `json:"politica_no_devolucion"`
	Resumen                  string `json:"resumen"`
	TextoDefinitivoPendiente bool   `json:"texto_definitivo_pendiente"`
	ActualizadoEn            string `json:"actualizado_en"`
}

// AceptarTerminosRequest permite enviar opcionalmente la versión aceptada en POST /api/v1/auth/aceptar-terminos.
type AceptarTerminosRequest struct {
	Version string `json:"version,omitempty"`
}

// AceptarTerminosResponse devuelve la trazabilidad registrada tras aceptar términos globales.
type AceptarTerminosResponse struct {
	TerminosVersion         string    `json:"terminos_version"`
	TerminosAceptadosAt     time.Time `json:"terminos_aceptados_at"`
	RequiereAceptarTerminos bool      `json:"requiere_aceptar_terminos"`
}
