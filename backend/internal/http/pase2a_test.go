package apphttp

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

func TestTrustedClientIPIgnoresUntrustedForwarding(t *testing.T) {
	trusted := []netip.Prefix{netip.MustParsePrefix("10.0.0.0/24")}
	for _, tc := range []struct{ remote, forwarded, want string }{
		{"192.168.1.9:47123", "1.2.3.4", "192.168.1.9"},
		{"10.0.0.2:47123", "1.2.3.4, 192.168.1.9, 10.0.0.3", "192.168.1.9"},
		{"10.0.0.2:47123", "malformed", "10.0.0.2"},
	} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = tc.remote
		r.Header.Set("X-Forwarded-For", tc.forwarded)
		r.Header.Set("X-Real-IP", "1.2.3.4")
		TrustedClientIP(trusted)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
			if ip := ClientIP(r); ip != tc.want {
				t.Errorf("IP = %s, esperada %s", ip, tc.want)
			}
		})).ServeHTTP(httptest.NewRecorder(), r)
	}
}

func TestHealthDegraded(t *testing.T) {
	pool, err := pgxpool.New(t.Context(), "postgres://tester@localhost/test")
	if err != nil {
		t.Fatal(err)
	}
	pool.Close()
	valkey := redis.NewClient(&redis.Options{})
	if err := valkey.Close(); err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	mux := NewRouter(RouterConfig{Logger: logger, HealthHandler: NewHealthHandler(pool, valkey, logger)})
	req := httptest.NewRequest(http.MethodGet, "/api/v1/health", nil)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)

	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("HTTP = %d, esperado %d", w.Code, http.StatusServiceUnavailable)
	}

	var body HealthResponse
	if err := json.NewDecoder(w.Body).Decode(&body); err != nil {
		t.Fatalf("respuesta de salud inválida: %v", err)
	}
	if body.Service != "tessar-sports-api" || body.Status != "degraded" {
		t.Errorf("identidad o estado inesperados: %+v", body)
	}
	if body.Checks["postgres"] != "error" || body.Checks["valkey"] != "error" {
		t.Errorf("estado inesperado de dependencias: %v", body.Checks)
	}
	id := w.Header().Get("X-Request-ID")
	if _, err := uuid.Parse(id); err != nil || strings.Count(logs.String(), id) != 3 {
		t.Fatal("el access log y los dos fallos de health deben compartir el ID de respuesta")
	}
	for _, event := range []string{"healthcheck_postgres_failed", "healthcheck_valkey_failed", "http_request"} {
		if !strings.Contains(logs.String(), event) {
			t.Errorf("falta evento de health %q", event)
		}
	}
}

func TestRequestLogOmitsSensitiveInputs(t *testing.T) {
	const (
		qr           = "QR_PRIVADO_DE_ENSAYO"
		privateInput = "VALOR_PRIVADO_DE_ENSAYO"
		pattern      = "/api/v1/recepcionista/reservas/qr/{codigoQR}"
	)
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	router := NewRouter(RouterConfig{
		Logger: logger,
		TokenParser: func(string) (AuthUser, error) {
			tenant := uuid.New()
			return AuthUser{UserID: uuid.New(), Rol: RoleRecepcionista, ComplejoID: &tenant}, nil
		},
		MountRecepcionista: func(r chi.Router) {
			r.Get("/reservas/qr/{codigoQR}", func(_ http.ResponseWriter, _ *http.Request) {
				panic(privateInput)
			})
		},
	})
	req := httptest.NewRequest(http.MethodGet, "/api/v1/recepcionista/reservas/qr/"+qr+"?dato="+privateInput, nil)
	req.Header.Set("Authorization", "Bearer "+privateInput)
	req.Header.Set("Cookie", "refresh_token="+privateInput)
	req.Header.Set("X-Request-ID", privateInput)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	id := w.Header().Get("X-Request-ID")
	if _, err := uuid.Parse(id); err != nil || w.Code != http.StatusInternalServerError {
		t.Fatalf("se esperaba HTTP 500 con un ID generado por el servidor, HTTP %d", w.Code)
	}
	recorded := logs.String()
	for _, want := range []string{pattern, "panic_recovered", "duration_ms", `"method":"GET"`, `"status":500`} {
		if !strings.Contains(recorded, want) {
			t.Errorf("falta %q en los logs", want)
		}
	}
	if strings.Count(recorded, id) != 2 || strings.Contains(recorded, qr) ||
		strings.Contains(recorded, privateInput) || strings.Contains(w.Body.String(), privateInput) {
		t.Fatal("los fallos deben correlacionarse sin registrar valores privados")
	}
}

func TestErrorLogAttrKeepsOnlySQLState(t *testing.T) {
	const private = "DATO_PRIVADO_DE_ENSAYO"
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	logger.Error("db_failure", ErrorLogAttr(&pgconn.PgError{Code: "23505", Message: private, Detail: private}))
	if out := logs.String(); !strings.Contains(out, `"sqlstate":"23505"`) || strings.Contains(out, private) {
		t.Fatal("el evento debe registrar SQLSTATE sin los mensajes del driver")
	}
}

func TestCORSDevLANYProduccion(t *testing.T) {
	handler := func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }
	for _, tc := range []struct {
		dev     bool
		origin  string
		allowed bool
	}{
		{true, "http://localhost:3000", true},
		{true, "http://127.0.0.1:3000", true},
		{true, "http://192.168.1.9:3000", true},
		{true, "http://192.168.1.9:3001", false},
		{true, "http://192.168.1.9.example.test:3000", false},
		{false, "http://192.168.1.9:3000", false},
		{false, "https://app.example.test", true},
		{false, "*", false},
	} {
		mux := NewRouter(RouterConfig{Development: tc.dev, CORSAllowedOrigins: []string{"https://app.example.test", "*"}, HealthHandler: handler})
		req := httptest.NewRequest(http.MethodOptions, "/api/v1/health", nil)
		req.Header.Set("Origin", tc.origin)
		req.Header.Set("Access-Control-Request-Method", "GET")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if tc.allowed != (w.Header().Get("Access-Control-Allow-Origin") == tc.origin && w.Header().Get("Access-Control-Allow-Credentials") == "true") {
			t.Errorf("origen %s, dev %v, headers %v", tc.origin, tc.dev, w.Header())
		}
	}
}

func TestRecepcionistaTenantYRutasRestringidas(t *testing.T) {
	venue := uuid.New()
	user := AuthUser{UserID: uuid.New(), Rol: RoleRecepcionista, ComplejoID: &venue}
	mux := NewRouter(RouterConfig{
		TokenParser: func(token string) (AuthUser, error) {
			if token != "recepcionista" {
				return AuthUser{}, errors.New("token inválido")
			}
			return user, nil
		},
		MountRecepcionista: func(r chi.Router) {
			r.Get("/reservas", func(w http.ResponseWriter, r *http.Request) {
				if id, _ := TenantIDFromContext(r.Context()); id != venue {
					t.Errorf("complejo = %s, esperado %s", id, venue)
				}
				w.WriteHeader(http.StatusOK)
			})
		},
		MountDueno: func(r chi.Router) {
			r.Get("/reportes", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
		},
	})
	for _, tc := range []struct {
		path, tenant string
		status       int
	}{
		{"/recepcionista/reservas", venue.String(), 200},
		{"/recepcionista/reservas", uuid.NewString(), 403},
		{"/recepcionista/reservas/historial", "", 403},
		{"/dueno/reportes", "", 403},
	} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1"+tc.path, nil)
		req.Header.Set("Authorization", "Bearer recepcionista")
		req.Header.Set("X-Complejo-ID", tc.tenant)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != tc.status {
			t.Errorf("%s = %d, esperado %d", tc.path, w.Code, tc.status)
		}
	}
}
