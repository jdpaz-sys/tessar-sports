package complejos_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io/fs"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/db"
	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/auth"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/complejos"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/geo"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/reportes"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/reservas"
)

func openB2Postgres(t *testing.T) (context.Context, *pgxpool.Pool) {
	t.Helper()
	dsn := os.Getenv("PASE2A_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requiere PASE2A_TEST_DATABASE_URL con PostgreSQL y PostGIS")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	t.Cleanup(cancel)
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("no se pudo conectar al PostgreSQL de integración")
	}
	schema := pgx.Identifier{"b2_" + strings.ReplaceAll(uuid.NewString(), "-", "")}.Sanitize()
	t.Cleanup(func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		defer admin.Close(cleanup)
		if _, err := admin.Exec(cleanup, "DROP SCHEMA IF EXISTS "+schema+" CASCADE"); err != nil {
			t.Errorf("no se pudo limpiar el esquema aislado: %v", err)
		}
	})
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("conexión de integración inválida")
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ", public"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	for _, file := range []string{
		"000001_init.up.sql", "000002_srs_v02.up.sql", "000003_cero_reembolsos.up.sql",
		"000004_planes_cuotas_multicomplejo.up.sql", "000005_cuotas_recepcion_contacto.up.sql",
		"000006_multideporte_resenas_terminos.up.sql",
	} {
		data, err := os.ReadFile(filepath.Join("..", "..", "..", "migrations", file))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(data)); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
	}
	return ctx, pool
}

func TestB2CuotasYContacto(t *testing.T) {
	ctx, pool := openB2Postgres(t)
	id := func(sql string, args ...any) uuid.UUID {
		t.Helper()
		var result uuid.UUID
		if err := pool.QueryRow(ctx, sql, args...).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	user := func(role, email string) uuid.UUID {
		return id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ($1, $2, 'test', 'Usuario de prueba', '987654321') RETURNING id`, role, email+"@example.test")
	}
	owner, player := user("DUENO", "owner"), user("JUGADOR", "player")
	plan := id(`INSERT INTO planes_suscripcion
		(codigo, nombre, periodicidad, unidad_duracion, cantidad_duracion, max_canchas, max_fotos, max_cupones, max_recepcionistas, nivel_reportes)
		VALUES ('CUOTAS', 'Plan de prueba', 'MENSUAL', 'MESES', 1, 1, 1, 1, 1, 'BASICO') RETURNING id`)
	slug := "b2-" + uuid.NewString()
	venue := id(`INSERT INTO complejos (dueno_id, plan_actual_id, slug, nombre, telefono_contacto)
		VALUES ($1, $2, $3, 'Complejo de prueba', '900000001') RETURNING id`, owner, plan, slug)
	otherVenue := id(`INSERT INTO complejos (dueno_id, slug, nombre)
		VALUES ($1, 'otra-sede', 'Otra sede') RETURNING id`, owner)
	otherStaff := user("RECEPCIONISTA", "otra-sede")
	exec(`INSERT INTO recepcionistas_complejo (usuario_id, complejo_id, creado_por) VALUES ($1,$2,$3)`, otherStaff, otherVenue, owner)

	authRepo := auth.NewRepository(pool)
	storageDir := t.TempDir()
	storage, err := db.NewLocalFileStorage(storageDir)
	if err != nil {
		t.Fatal(err)
	}
	venueService := complejos.NewService(complejos.NewRepository(pool)).WithStorage(storage)
	var cache *geo.ValkeyCache
	var sessions auth.SessionStore
	if raw := os.Getenv("PASE2A_TEST_VALKEY_URL"); raw != "" {
		cfg, err := redis.ParseURL(raw)
		if err != nil {
			t.Fatal("URL de Valkey de integración inválida")
		}
		client := redis.NewClient(cfg)
		t.Cleanup(func() {
			defer client.Close()
			if err := cache.InvalidatePublicComplejo(context.Background(), slug); err != nil {
				t.Errorf("limpieza de caché: %v", err)
			}
		})
		cache = geo.NewValkeyCache(client)
		sessions = auth.NewValkeySessionStore(client)
		venueService.WithPublicCacheInvalidator(cache)
	}
	authService := auth.NewService(authRepo, sessions, "clave-de-integración-B2-solo-para-pruebas", time.Minute, time.Hour)
	authHandler := auth.NewHandler(authService, nil, nil)
	reportHandler := reportes.NewHandler(reportes.NewService(reportes.NewRepository(pool)), nil)
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			if token == "owner" {
				return apphttp.AuthUser{UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &venue}, nil
			}
			return authService.ParseAccessToken(token)
		},
		TenantChecker: apphttp.NewPostgresTenantChecker(pool),
		MountV1:       authHandler.RegisterRoutes,
		MountDueno: func(r chi.Router) {
			authHandler.RegisterRecepcionistasRoutesWithCache(r, authRepo, cache.InvalidatePublicComplejo)
			complejos.NewHandler(venueService, nil).RegisterDuenoRoutes(r)
			reportHandler.RegisterDuenoRoutes(r)
		},
	})

	send := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "/api/v1/dueno"+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer owner")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	expect := func(w *httptest.ResponseRecorder, status int, code string) {
		t.Helper()
		if w.Code != status || (code != "" && !strings.Contains(w.Body.String(), code)) {
			t.Fatalf("HTTP %d %s, se esperaba %d %s", w.Code, w.Body, status, code)
		}
	}
	responseID := func(w *httptest.ResponseRecorder) uuid.UUID {
		t.Helper()
		var response struct {
			Data struct{ ID uuid.UUID }
		}
		if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || response.Data.ID == uuid.Nil {
			t.Fatalf("respuesta sin ID: %s", w.Body)
		}
		return response.Data.ID
	}

	createCourt := func(nombre string, inactive bool) *httptest.ResponseRecorder {
		body := fmt.Sprintf(`{"nombre":%q,"modalidad":"7v7","superficie":"SINTETICO"}`, nombre)
		if inactive {
			body = strings.TrimSuffix(body, "}") + `,"activa":false}`
		}
		return send("POST", "/canchas", body)
	}
	w := createCourt("Principal", false)
	expect(w, 201, "")
	court := responseID(w)
	expect(createCourt("Sin cupo", false), 422, "LIMITE_PLAN_CANCHAS")
	w = createCourt("Inactiva", true)
	expect(w, 201, "")
	inactiveCourt := responseID(w)
	expect(send("PATCH", "/canchas/"+court.String(), `{"nombre":"Principal editada"}`), 200, "")
	expect(send("PATCH", "/canchas/"+court.String(), `{"activa":false}`), 200, "")
	expect(send("PATCH", "/canchas/"+inactiveCourt.String(), `{"activa":true}`), 200, "")
	expect(send("PATCH", "/canchas/"+court.String(), `{"activa":true}`), 422, "LIMITE_PLAN_CANCHAS")

	createCoupon := func(code string, active bool) *httptest.ResponseRecorder {
		return send("POST", "/cupones", fmt.Sprintf(`{"codigo":%q,"tipo_descuento":"PORCENTAJE","valor_descuento":10,"activo":%t}`, code, active))
	}
	exec(`UPDATE planes_suscripcion SET max_cupones = 0 WHERE id = $1`, plan)
	expect(createCoupon("CUPOCERO", true), 422, "LIMITE_PLAN_CUPONES")
	exec(`UPDATE planes_suscripcion SET max_cupones = 1 WHERE id = $1`, plan)
	w = createCoupon("PRIMERO", true)
	expect(w, 201, "")
	coupon := responseID(w)
	expect(createCoupon("SINCUPO", true), 422, "LIMITE_PLAN_CUPONES")
	w = createCoupon("INACTIVO", false)
	expect(w, 201, "")
	inactiveCoupon := responseID(w)
	expect(send("PATCH", "/cupones/"+coupon.String(), `{"activo":false}`), 200, "")
	expect(send("PATCH", "/cupones/"+inactiveCoupon.String(), `{"activo":true}`), 200, "")
	expect(send("PATCH", "/cupones/"+coupon.String(), `{"activo":true}`), 422, "LIMITE_PLAN_CUPONES")

	var pngData bytes.Buffer
	if err := png.Encode(&pngData, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	upload := func() *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		part, err := writer.CreateFormFile("archivo", "cancha.png")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := part.Write(pngData.Bytes()); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest("POST", "/api/v1/dueno/fotos", &body).WithContext(ctx)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		req.Header.Set("Authorization", "Bearer owner")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	w = upload()
	expect(w, 201, "")
	foto := responseID(w)
	expect(upload(), 422, "LIMITE_PLAN_FOTOS")
	files := 0
	if err := filepath.WalkDir(storageDir, func(_ string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			files++
		}
		return err
	}); err != nil || files != 1 {
		t.Fatalf("archivos de galería: %d, error: %v", files, err)
	}
	expect(send("DELETE", "/fotos/"+foto.String(), ""), 200, "")
	expect(upload(), 201, "")

	const password = "ContraseñaIntegración2026!"
	staffBody := func(email string) string {
		return fmt.Sprintf(`{"email":%q,"password":%q,"nombre_completo":"Recepción de prueba","telefono":"900000002"}`, email, password)
	}
	results := make(chan *httptest.ResponseRecorder, 2)
	var wg sync.WaitGroup
	for _, email := range []string{"recepcion1@example.test", "recepcion2@example.test"} {
		wg.Go(func() { results <- send("POST", "/recepcionistas", staffBody(email)) })
	}
	wg.Wait()
	close(results)
	var staff uuid.UUID
	var rejected int
	for result := range results {
		if result.Code == 201 {
			staff = responseID(result)
		} else {
			expect(result, 422, "RECEPCIONISTAS_LIMITE")
			rejected++
		}
	}
	if staff == uuid.Nil || rejected != 1 {
		t.Fatal("una sola alta concurrente debía obtener cupo")
	}
	staffPath := "/recepcionistas/" + staff.String()
	var staffEmail string
	if err := pool.QueryRow(ctx, "SELECT email FROM usuarios WHERE id = $1", staff).Scan(&staffEmail); err != nil {
		t.Fatal(err)
	}
	expect(send("PATCH", staffPath, `{}`), 400, "")
	expect(send("PATCH", staffPath, `{"telefono":"abc","nombre_completo":"x"}`), 400, "VALIDATION_ERROR")

	exec(`UPDATE complejos SET publicado = true, ubicacion = ST_GeogFromText('SRID=4326;POINT(-77.6 -11.1)'),
		direccion_escrita = 'Dirección prueba', terminos_reserva = 'Términos de prueba',
		suscripcion_vence_at = now() + interval '7 days' WHERE id = $1`, venue)
	setContact := func(contact uuid.UUID) *httptest.ResponseRecorder {
		return send("PATCH", "/complejo", fmt.Sprintf(`{"contacto_recepcionista_id":%q}`, contact))
	}
	expect(setContact(otherStaff), 422, "RECEPCIONISTA_CONTACTO_INVALIDO")
	expect(setContact(staff), 200, `"telefono_contacto_efectivo":"900000002"`)

	booking := id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario, terminos_aceptados_at)
		VALUES ($1, $2, $3, 'APP', 'CONFIRMADA', tstzrange(now(), now() + interval '1 hour', '[)'), now()) RETURNING id`, venue, court, player)
	var publicCache geo.Cache
	if cache != nil {
		publicCache = cache
	}
	catalog := geo.NewService(geo.NewRepository(pool), publicCache, geo.ServiceConfig{})
	checkPhone := func(want string) {
		t.Helper()
		public, err := catalog.GetPublicComplejoBySlug(ctx, slug)
		if err != nil || public.TelefonoContacto == nil || *public.TelefonoContacto != want {
			t.Fatalf("contacto catálogo: %+v, %v; se esperaba %s", public, err, want)
		}
		detail, _, err := reservas.NewRepository(pool).GetJugadorReservaDetail(ctx, booking)
		if err != nil || detail.Complejo.TelefonoContacto == nil || *detail.Complejo.TelefonoContacto != want {
			t.Fatalf("contacto de ruta: %+v, %v; se esperaba %s", detail.Complejo, err, want)
		}
	}
	seedCache := func() {
		t.Helper()
		if cache != nil {
			if err := cache.SetPublicComplejo(ctx, slug, geo.PublicComplejoFicha{}, time.Minute); err != nil {
				t.Fatal(err)
			}
		}
	}
	checkCache := func() {
		t.Helper()
		if cache != nil {
			if ficha, err := cache.GetPublicComplejo(ctx, slug); err != nil || ficha != nil {
				t.Fatalf("la ficha debía quedar invalidada: %+v, %v", ficha, err)
			}
		}
	}
	checkPhone("900000002")
	seedCache()
	expect(send("PATCH", staffPath, `{"telefono":"900000003","nombre_completo":"Recepción actualizada"}`), 200, "Recepción actualizada")
	expect(send("GET", "/complejo", ""), 200, `"telefono_contacto_efectivo":"900000003"`)
	checkCache()
	checkPhone("900000003")

	var accessToken, refreshToken string
	if cache != nil {
		login, err := authService.Login(ctx, auth.LoginRequest{Email: staffEmail, Password: password})
		if err != nil {
			t.Fatal(err)
		}
		accessToken, refreshToken = login.AccessToken, login.RefreshToken
		for _, tc := range []struct{ method, path string }{
			{"PATCH", "/api/v1/auth/me"},
			{"GET", "/api/v1/dueno/reportes/resumen/exportar"},
		} {
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{"telefono":"900000005"}`)).WithContext(ctx)
			req.Header.Set("Authorization", "Bearer "+accessToken)
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			expect(w, 403, "FORBIDDEN")
		}
	}

	seedCache()
	expect(send("PATCH", staffPath, `{"activo":false}`), 200, "")
	expect(send("GET", "/complejo", ""), 200, `"contacto_recepcionista_id":null`)
	checkCache()
	checkPhone("900000001")
	if refreshToken != "" {
		if _, err := authService.Refresh(ctx, auth.RefreshRequest{RefreshToken: refreshToken}); err == nil {
			t.Fatal("el refresh token de la cuenta desactivada seguía utilizable")
		}
	}
	expect(setContact(staff), 422, "RECEPCIONISTA_CONTACTO_INVALIDO")
	w = send("POST", "/recepcionistas", staffBody("nuevo@example.test"))
	expect(w, 201, "")
	replacement := responseID(w)
	expect(send("PATCH", staffPath, `{"activo":true}`), 422, "RECEPCIONISTAS_LIMITE")
	exec(`UPDATE usuarios SET activo = false WHERE id = $1`, replacement)
	expect(send("PATCH", staffPath, `{"activo":true}`), 200, "")
	expect(setContact(staff), 200, "")
	seedCache()
	expect(send("PATCH", "/complejo", `{"contacto_recepcionista_id":null}`), 200, `"telefono_contacto_efectivo":"900000001"`)
	checkCache()

	expect(send("GET", "/reportes/resumen?desde=2026-01-01&hasta=2026-02-01", ""), 200, `"ocupacion_por_cancha":[]`)
	expect(send("GET", "/reportes/resumen?desde=2026-01-01&hasta=2026-02-02", ""), 422, "LIMITE_PLAN_REPORTES")
	expect(send("GET", "/reportes/resumen/exportar", ""), 403, "PLAN_NO_PERMITE_EXPORTAR")

	exec(`UPDATE planes_suscripcion SET max_canchas = NULL, max_cupones = NULL, max_fotos = NULL,
			max_recepcionistas = NULL, nivel_reportes = 'COMPLETO', permite_exportar_reportes = true WHERE id = $1`, plan)
	expect(send("PATCH", "/canchas/"+court.String(), `{"activa":true}`), 200, "")
	expect(createCourt("Sin tope", false), 201, "")
	expect(send("PATCH", "/cupones/"+coupon.String(), `{"activo":true}`), 200, "")
	expect(createCoupon("SINTOPE", true), 201, "")
	expect(upload(), 201, "")
	expect(send("POST", "/recepcionistas", staffBody("sin-tope@example.test")), 201, "")
	expect(send("POST", "/recepcionistas", staffBody("tercera-activa@example.test")), 201, "")
	expect(send("GET", "/reportes/resumen/exportar", ""), 200, "ocupacion_por_cancha")
	exec(`UPDATE complejos SET plan_actual_id = NULL WHERE id = $1`, venue)
	expect(send("GET", "/reportes/resumen", ""), 200, `"nivel_reportes":"COMPLETO"`)
	expect(send("GET", "/reportes/resumen/exportar", ""), 403, "PLAN_NO_PERMITE_EXPORTAR")
	expect(send("POST", "/recepcionistas", staffBody("sin-plan@example.test")), 422, "RECEPCIONISTAS_LIMITE")
}
