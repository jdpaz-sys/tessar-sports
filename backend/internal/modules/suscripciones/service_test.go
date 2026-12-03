package suscripciones_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/auth"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/suscripciones"
)

type fakeRepo struct {
	planes          map[uuid.UUID]suscripciones.Plan
	complejos       map[uuid.UUID]suscripciones.ComplejoItem
	createPlanErr   error
	createCompErr   error
	lastCreateParam suscripciones.CreateComplejoParams
	misComplejos    func(uuid.UUID, uuid.UUID) suscripciones.MisComplejosResponse
	metricas        suscripciones.MetricasGlobalesResponse
	metricasHits    int
}

func newFakeRepo() *fakeRepo {
	return &fakeRepo{
		planes:    make(map[uuid.UUID]suscripciones.Plan),
		complejos: make(map[uuid.UUID]suscripciones.ComplejoItem),
	}
}

func (f *fakeRepo) CreatePlan(_ context.Context, p suscripciones.Plan) (suscripciones.Plan, error) {
	if f.createPlanErr != nil {
		return suscripciones.Plan{}, f.createPlanErr
	}
	p.ID = uuid.New()
	p.CreatedAt = time.Now()
	p.UpdatedAt = p.CreatedAt
	f.planes[p.ID] = p
	return p, nil
}

func (f *fakeRepo) ListPlanes(_ context.Context, activo *bool) ([]suscripciones.Plan, error) {
	out := make([]suscripciones.Plan, 0, len(f.planes))
	for _, p := range f.planes {
		if activo == nil || p.Activo == *activo {
			out = append(out, p)
		}
	}
	return out, nil
}

func (f *fakeRepo) UpdatePlan(_ context.Context, id uuid.UUID, apply func(*suscripciones.Plan) error) (suscripciones.Plan, error) {
	p, ok := f.planes[id]
	if !ok {
		return suscripciones.Plan{}, suscripciones.ErrPlanNotFound
	}
	if err := apply(&p); err != nil {
		return suscripciones.Plan{}, err
	}
	p.UpdatedAt = time.Now()
	f.planes[p.ID] = p
	return p, nil
}

func (f *fakeRepo) CreateComplejoWithOwner(_ context.Context, params suscripciones.CreateComplejoParams) (suscripciones.ComplejoDetalleResponse, error) {
	if f.createCompErr != nil {
		return suscripciones.ComplejoDetalleResponse{}, f.createCompErr
	}
	plan, ok := f.planes[params.PlanID]
	if !ok {
		return suscripciones.ComplejoDetalleResponse{}, suscripciones.ErrPlanNotFound
	}
	f.lastCreateParam = params

	now := time.Now()
	inicio, fin, err := suscripciones.CalcularVigencia(now, nil, plan.UnidadDuracion, int(plan.CantidadDuracion))
	if err != nil {
		return suscripciones.ComplejoDetalleResponse{}, err
	}
	estado := suscripciones.EstadoActiva
	if plan.Periodicidad == suscripciones.PeriodicidadPrueba {
		estado = suscripciones.EstadoPrueba
	}

	compID := uuid.New()
	tel := params.DuenoTelefono
	item := suscripciones.ComplejoItem{
		ID:                 compID,
		Slug:               params.Slug,
		Nombre:             params.Nombre,
		Departamento:       params.Departamento,
		Provincia:          params.Provincia,
		Distrito:           params.Distrito,
		Publicado:          false,
		EstadoSuscripcion:  estado,
		SuscripcionVenceAt: &fin,
		Dueno: suscripciones.DuenoResumen{
			ID:             uuid.New(),
			Email:          params.DuenoEmail,
			NombreCompleto: params.DuenoNombre,
			Telefono:       &tel,
			Activo:         true,
		},
		PlanActual: &suscripciones.PlanVigenteResumen{
			ID:           plan.ID,
			Codigo:       plan.Codigo,
			Nombre:       plan.Nombre,
			Periodicidad: plan.Periodicidad,
			Precio:       plan.Precio,
		},
		CreatedAt: now,
		UpdatedAt: now,
	}
	f.complejos[compID] = item
	return suscripciones.ComplejoDetalleResponse{
		ComplejoItem: item,
		Historial: []suscripciones.SuscripcionHistorialItem{
			{
				ID:            uuid.New(),
				ComplejoID:    compID,
				PlanID:        plan.ID,
				PlanNombre:    plan.Nombre,
				Periodicidad:  plan.Periodicidad,
				MontoCobrado:  plan.Precio,
				Estado:        estado,
				InicioAt:      inicio,
				FinAt:         fin,
				RegistradoPor: params.AdminID,
				CreatedAt:     now,
			},
		},
	}, nil
}

func (f *fakeRepo) MisComplejos(_ context.Context, duenoID, complejoID uuid.UUID) (suscripciones.MisComplejosResponse, error) {
	return f.misComplejos(duenoID, complejoID), nil
}

func (f *fakeRepo) ListComplejos(_ context.Context, _ suscripciones.ListComplejosFilter) ([]suscripciones.ComplejoItem, int, error) {
	return []suscripciones.ComplejoItem{}, 0, nil
}

func (f *fakeRepo) GetComplejoDetail(_ context.Context, _ uuid.UUID) (suscripciones.ComplejoDetalleResponse, error) {
	return suscripciones.ComplejoDetalleResponse{}, suscripciones.ErrComplejoNotFound
}

func (f *fakeRepo) RenovarSuscripcion(_ context.Context, params suscripciones.RenovarSuscripcionParams) (suscripciones.OperacionSuscripcionResponse, error) {
	item, ok := f.complejos[params.ComplejoID]
	if !ok {
		return suscripciones.OperacionSuscripcionResponse{}, suscripciones.ErrComplejoNotFound
	}
	item.EstadoSuscripcion = suscripciones.EstadoActiva
	f.complejos[params.ComplejoID] = item
	return suscripciones.OperacionSuscripcionResponse{ComplejoItem: item, SlugsActualizados: []string{item.Slug}}, nil
}

func (f *fakeRepo) CambiarEstadoSuscripcion(_ context.Context, params suscripciones.CambiarEstadoParams) (suscripciones.OperacionSuscripcionResponse, error) {
	item, ok := f.complejos[params.ComplejoID]
	if !ok {
		return suscripciones.OperacionSuscripcionResponse{}, suscripciones.ErrComplejoNotFound
	}
	item.EstadoSuscripcion = params.NuevoEstado
	f.complejos[params.ComplejoID] = item
	return suscripciones.OperacionSuscripcionResponse{ComplejoItem: item}, nil
}

func (f *fakeRepo) GetMetricasGlobales(_ context.Context) (suscripciones.MetricasGlobalesResponse, error) {
	f.metricasHits++
	return f.metricas, nil
}

type fakeMetricsCache struct {
	stored      *suscripciones.MetricasGlobalesResponse
	invalidated int
}

func (c *fakeMetricsCache) Get(_ context.Context) (*suscripciones.MetricasGlobalesResponse, error) {
	return c.stored, nil
}

func (c *fakeMetricsCache) Set(_ context.Context, data suscripciones.MetricasGlobalesResponse, _ time.Duration) error {
	cp := data
	c.stored = &cp
	return nil
}

func (c *fakeMetricsCache) Invalidate(_ context.Context) error {
	c.stored = nil
	c.invalidated++
	return nil
}

func TestCalcularVigencia(t *testing.T) {
	lima, err := time.LoadLocation("America/Lima")
	if err != nil {
		lima = time.FixedZone("America/Lima", -5*60*60)
	}

	baseNow := time.Date(2026, 11, 25, 10, 30, 0, 0, lima)

	t.Run("plan PRUEBA en DIAS", func(t *testing.T) {
		inicio, fin, err := suscripciones.CalcularVigencia(baseNow, nil, suscripciones.UnidadDias, 15)
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		expectedFin := time.Date(2026, 12, 10, 10, 30, 0, 0, lima)
		if !inicio.Equal(baseNow) || !fin.Equal(expectedFin) {
			t.Fatalf("vigencia PRUEBA incorrecta: inicio=%v fin=%v (esperado fin=%v)", inicio, fin, expectedFin)
		}
	})

	t.Run("plan MENSUAL estandar y ajuste fin de mes (clamping)", func(t *testing.T) {
		_, finNormal, err := suscripciones.CalcularVigencia(baseNow, nil, suscripciones.UnidadMeses, 1)
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if want := time.Date(2026, 12, 25, 10, 30, 0, 0, lima); !finNormal.Equal(want) {
			t.Fatalf("fin mensual incorrecto: got %v, want %v", finNormal, want)
		}

		jan31 := time.Date(2026, 1, 31, 18, 0, 0, 0, lima)
		_, finClamped, err := suscripciones.CalcularVigencia(jan31, nil, suscripciones.UnidadMeses, 1)
		if err != nil {
			t.Fatalf("error inesperado en clamping: %v", err)
		}
		if want := time.Date(2026, 2, 28, 18, 0, 0, 0, lima); !finClamped.Equal(want) {
			t.Fatalf("clamping febrero no bisiesto incorrecto: got %v, want %v", finClamped, want)
		}

		jan31Leap := time.Date(2028, 1, 31, 18, 0, 0, 0, lima)
		_, finLeap, err := suscripciones.CalcularVigencia(jan31Leap, nil, suscripciones.UnidadMeses, 1)
		if err != nil {
			t.Fatalf("error inesperado en bisiesto: %v", err)
		}
		if want := time.Date(2028, 2, 29, 18, 0, 0, 0, lima); !finLeap.Equal(want) {
			t.Fatalf("clamping febrero bisiesto incorrecto: got %v, want %v", finLeap, want)
		}
	})

	t.Run("plan ANUAL 12 meses", func(t *testing.T) {
		_, fin, err := suscripciones.CalcularVigencia(baseNow, nil, suscripciones.UnidadMeses, 12)
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if want := time.Date(2027, 11, 25, 10, 30, 0, 0, lima); !fin.Equal(want) {
			t.Fatalf("fin anual incorrecto: got %v, want %v", fin, want)
		}
	})

	t.Run("renovacion extiende desde suscripcion_vence_at si sigue vigente", func(t *testing.T) {
		venceVigente := time.Date(2026, 12, 10, 15, 0, 0, 0, lima)
		inicio, fin, err := suscripciones.CalcularVigencia(baseNow, &venceVigente, suscripciones.UnidadMeses, 12)
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if !inicio.Equal(venceVigente) {
			t.Fatalf("debió iniciar en venceVigente (%v), obtuvo %v", venceVigente, inicio)
		}
		if want := time.Date(2027, 12, 10, 15, 0, 0, 0, lima); !fin.Equal(want) {
			t.Fatalf("fin extendido incorrecto: got %v, want %v", fin, want)
		}
	})

	t.Run("renovacion inicia desde NOW si ya vencio", func(t *testing.T) {
		vencePasado := time.Date(2026, 11, 1, 12, 0, 0, 0, lima)
		inicio, fin, err := suscripciones.CalcularVigencia(baseNow, &vencePasado, suscripciones.UnidadMeses, 1)
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if !inicio.Equal(baseNow) {
			t.Fatalf("debió reiniciar desde baseNow (%v), obtuvo %v", baseNow, inicio)
		}
		if want := time.Date(2026, 12, 25, 10, 30, 0, 0, lima); !fin.Equal(want) {
			t.Fatalf("fin desde NOW incorrecto: got %v, want %v", fin, want)
		}
	})
}

func TestNormalizeHelpers(t *testing.T) {
	if got := suscripciones.NormalizeSlug("  Complejo El Ñato - Huacho!  "); got != "complejo-el-nato-huacho" {
		t.Fatalf("NormalizeSlug inesperado: %q", got)
	}
	if got := suscripciones.NormalizePlanCode("Plan Anual Élite 2026"); got != "PLAN_ANUAL_ELITE_2026" {
		t.Fatalf("NormalizePlanCode inesperado: %q", got)
	}
}

func TestPlanAndComplejoValidations(t *testing.T) {
	ctx := context.Background()
	repo := newFakeRepo()
	cache := &fakeMetricsCache{}
	svc := suscripciones.NewService(repo, cache)

	// 1. Plan PRUEBA con precio > 0 debe fallar con ValidationError
	_, err := svc.CreatePlan(ctx, suscripciones.CreatePlanRequest{
		Nombre:           "Prueba Incorrecta",
		Periodicidad:     "PRUEBA",
		UnidadDuracion:   "DIAS",
		CantidadDuracion: 7,
		Precio:           19.90,
	})
	var valErr *suscripciones.ValidationError
	if !errors.As(err, &valErr) || valErr.Fields["precio"] == "" {
		t.Fatalf("esperaba ValidationError en precio para PRUEBA, obtuvo: %v", err)
	}

	// 2. Crear plan MENSUAL válido y verificar edición segura
	planMensual, err := svc.CreatePlan(ctx, suscripciones.CreatePlanRequest{
		Nombre:           "Plan Mensual Pro",
		Periodicidad:     "MENSUAL",
		UnidadDuracion:   "MESES",
		CantidadDuracion: 1,
		Precio:           99.90,
	})
	if err != nil {
		t.Fatalf("error creando plan mensual: %v", err)
	}
	if planMensual.Codigo != "PLAN_MENSUAL_PRO" || !planMensual.Activo {
		t.Fatalf("plan creado con datos inesperados: %+v", planMensual)
	}

	nuevoPrecio := 119.90
	actualizado, err := svc.UpdatePlan(ctx, planMensual.ID, suscripciones.UpdatePlanRequest{
		Precio: &nuevoPrecio,
	})
	if err != nil || actualizado.Precio != 119.90 {
		t.Fatalf("error actualizando precio del plan: err=%v plan=%+v", err, actualizado)
	}

	// 3. Alta de complejo + DUENO con Argon2id real, defaults geográficos e invalidación de caché
	_ = cache.Set(ctx, suscripciones.MetricasGlobalesResponse{}, time.Minute)
	adminID := uuid.New()
	comp, err := svc.CreateComplejo(ctx, adminID, suscripciones.CreateComplejoRequest{
		Nombre: "La Bombonera Huacho",
		PlanID: planMensual.ID.String(),
		Dueno: suscripciones.CreateDuenoInput{
			Email:          "  DUENO@Bombonera.PE ",
			Password:       "ClaveSegura2026!",
			NombreCompleto: "Carlos Mendoza",
			Telefono:       "+51 987654321",
		},
	})
	if err != nil {
		t.Fatalf("error en CreateComplejo: %v", err)
	}
	if comp.Slug != "la-bombonera-huacho" || comp.Publicado || comp.Departamento != "Lima" || comp.Distrito != "Huacho" {
		t.Fatalf("defaults de complejo incorrectos: %+v", comp)
	}
	if comp.Dueno.Email != "dueno@bombonera.pe" {
		t.Fatalf("email no normalizado: %q", comp.Dueno.Email)
	}
	okHash, err := auth.VerifyPassword("ClaveSegura2026!", repo.lastCreateParam.DuenoPassHash)
	if err != nil || !okHash {
		t.Fatalf("hash Argon2id generado para el dueño no verifica: ok=%v err=%v", okHash, err)
	}
	if cache.invalidated != 1 {
		t.Fatalf("esperaba invalidación de caché de métricas tras crear complejo, obtuvo %d", cache.invalidated)
	}

	// 4. Cambiar estado sin motivo debe ser rechazado
	_, err = svc.CambiarEstadoSuscripcion(ctx, adminID, comp.ID, suscripciones.CambiarEstadoSuscripcionRequest{
		Estado: "SUSPENDIDA",
	})
	if !errors.As(err, &valErr) || valErr.Fields["motivo"] == "" {
		t.Fatalf("esperaba ValidationError por falta de motivo al suspender, obtuvo: %v", err)
	}
}

func TestAdminRoutesRBACAndHTTPErrors(t *testing.T) {
	repo := newFakeRepo()
	repo.metricas.Complejos.Activa = 3
	cache := &fakeMetricsCache{}
	svc := suscripciones.NewService(repo, cache)
	silentLogger := slog.New(slog.NewTextHandler(io.Discard, nil))
	handler := suscripciones.NewHandler(svc, silentLogger)

	adminID := uuid.New()
	duenoID := uuid.New()
	jugadorID := uuid.New()

	parseToken := func(token string) (apphttp.AuthUser, error) {
		switch token {
		case "tok-super-admin":
			return apphttp.AuthUser{UserID: adminID, Rol: apphttp.RoleSuperAdmin}, nil
		case "tok-dueno":
			return apphttp.AuthUser{UserID: duenoID, Rol: apphttp.RoleDueno}, nil
		case "tok-jugador":
			return apphttp.AuthUser{UserID: jugadorID, Rol: apphttp.RoleJugador}, nil
		default:
			return apphttp.AuthUser{}, errors.New("token inválido")
		}
	}

	router := apphttp.NewRouter(apphttp.RouterConfig{
		Logger:      silentLogger,
		TokenParser: parseToken,
		MountAdmin: func(admin chi.Router) {
			handler.RegisterAdminRoutes(admin)
		},
	})

	// 1. Sin token -> 401
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/metricas", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("sin token esperaba 401, obtuvo %d", rec.Code)
	}

	// 2. DUENO y JUGADOR rechazados con 403 Forbidden en rutas /api/v1/admin/*
	for _, tc := range []struct {
		name   string
		token  string
		method string
		path   string
	}{
		{"dueno en metricas", "tok-dueno", http.MethodGet, "/api/v1/admin/metricas"},
		{"dueno en planes", "tok-dueno", http.MethodGet, "/api/v1/admin/planes"},
		{"dueno creando complejo", "tok-dueno", http.MethodPost, "/api/v1/admin/complejos"},
		{"jugador en metricas", "tok-jugador", http.MethodGet, "/api/v1/admin/metricas"},
		{"jugador creando plan", "tok-jugador", http.MethodPost, "/api/v1/admin/planes"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(tc.method, tc.path, nil)
			r.Header.Set("Authorization", "Bearer "+tc.token)
			w := httptest.NewRecorder()
			router.ServeHTTP(w, r)
			if w.Code != http.StatusForbidden {
				t.Fatalf("%s: esperaba 403 Forbidden, obtuvo %d (%s)", tc.name, w.Code, w.Body.String())
			}
		})
	}

	// 3. SUPER_ADMIN accede a metricas (200 OK) y segundo llamado golpea caché Valkey
	for i := 0; i < 2; i++ {
		r := httptest.NewRequest(http.MethodGet, "/api/v1/admin/metricas", nil)
		r.Header.Set("Authorization", "Bearer tok-super-admin")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("SUPER_ADMIN en metricas esperaba 200, obtuvo %d", w.Code)
		}
	}
	if repo.metricasHits != 1 {
		t.Fatalf("esperaba 1 consulta a repositorio gracias al caché, obtuvo %d", repo.metricasHits)
	}

	// 4. UUID inválido -> 400, recurso inexistente -> 404, campo desconocido -> 400, conflicto email -> 409
	rBadUUID := httptest.NewRequest(http.MethodGet, "/api/v1/admin/complejos/no-es-uuid", nil)
	rBadUUID.Header.Set("Authorization", "Bearer tok-super-admin")
	wBadUUID := httptest.NewRecorder()
	router.ServeHTTP(wBadUUID, rBadUUID)
	if wBadUUID.Code != http.StatusBadRequest {
		t.Fatalf("UUID inválido esperaba 400, obtuvo %d", wBadUUID.Code)
	}

	rNotFound := httptest.NewRequest(http.MethodGet, "/api/v1/admin/complejos/"+uuid.NewString(), nil)
	rNotFound.Header.Set("Authorization", "Bearer tok-super-admin")
	wNotFound := httptest.NewRecorder()
	router.ServeHTTP(wNotFound, rNotFound)
	if wNotFound.Code != http.StatusNotFound {
		t.Fatalf("complejo inexistente esperaba 404, obtuvo %d", wNotFound.Code)
	}

	rUnknownField := httptest.NewRequest(http.MethodPost, "/api/v1/admin/planes", bytes.NewBufferString(`{"nombre":"Test","campo_extra":true}`))
	rUnknownField.Header.Set("Authorization", "Bearer tok-super-admin")
	wUnknownField := httptest.NewRecorder()
	router.ServeHTTP(wUnknownField, rUnknownField)
	if wUnknownField.Code != http.StatusBadRequest {
		t.Fatalf("campo JSON desconocido esperaba 400, obtuvo %d", wUnknownField.Code)
	}

	planBody, _ := json.Marshal(suscripciones.CreatePlanRequest{
		Nombre:           "Plan Anual Test",
		Periodicidad:     "ANUAL",
		UnidadDuracion:   "MESES",
		CantidadDuracion: 12,
		Precio:           990.00,
	})
	rPlan := httptest.NewRequest(http.MethodPost, "/api/v1/admin/planes", bytes.NewReader(planBody))
	rPlan.Header.Set("Authorization", "Bearer tok-super-admin")
	wPlan := httptest.NewRecorder()
	router.ServeHTTP(wPlan, rPlan)
	if wPlan.Code != http.StatusCreated {
		t.Fatalf("crear plan esperaba 201, obtuvo %d (%s)", wPlan.Code, wPlan.Body.String())
	}

	repo.createPlanErr = suscripciones.ErrPlanCodeAlreadyExists
	rDupPlan := httptest.NewRequest(http.MethodPost, "/api/v1/admin/planes", bytes.NewReader(planBody))
	rDupPlan.Header.Set("Authorization", "Bearer tok-super-admin")
	wDupPlan := httptest.NewRecorder()
	router.ServeHTTP(wDupPlan, rDupPlan)
	if wDupPlan.Code != http.StatusConflict {
		t.Fatalf("código duplicado esperaba 409 Conflict, obtuvo %d", wDupPlan.Code)
	}
}

type spyPublicCacheInvalidator struct {
	slugs []string
	err   error
}

func (s *spyPublicCacheInvalidator) InvalidatePublicComplejo(_ context.Context, slug string) error {
	s.slugs = append(s.slugs, slug)
	return s.err
}

func TestPublicCacheInvalidationOnSuscripcionChanges(t *testing.T) {
	ctx := context.Background()
	repo := newFakeRepo()
	cache := &fakeMetricsCache{}
	inv := &spyPublicCacheInvalidator{}
	silentLogger := slog.New(slog.NewTextHandler(io.Discard, nil))
	svc := suscripciones.NewService(repo, cache).WithPublicCacheInvalidator(inv, silentLogger)

	adminID := uuid.New()
	plan, err := svc.CreatePlan(ctx, suscripciones.CreatePlanRequest{
		Nombre:           "Mensual Pro",
		Periodicidad:     "MENSUAL",
		UnidadDuracion:   "MESES",
		CantidadDuracion: 1,
		Precio:           99,
	})
	if err != nil {
		t.Fatalf("CreatePlan falló: %v", err)
	}

	comp, err := svc.CreateComplejo(ctx, adminID, suscripciones.CreateComplejoRequest{
		Nombre: "Estadio Huacho",
		PlanID: plan.ID.String(),
		Dueno: suscripciones.CreateDuenoInput{
			Email:          "owner@huacho.pe",
			Password:       "ClaveSegura2026!",
			NombreCompleto: "Luis Ramos",
			Telefono:       "987654321",
		},
	})
	if err != nil {
		t.Fatalf("CreateComplejo falló: %v", err)
	}

	if _, err := svc.RenovarSuscripcion(ctx, adminID, comp.ID, suscripciones.RenovarSuscripcionRequest{
		PlanID: plan.ID.String(),
	}); err != nil {
		t.Fatalf("RenovarSuscripcion falló: %v", err)
	}

	motivo := "Mantenimiento administrativo"
	if _, err := svc.CambiarEstadoSuscripcion(ctx, adminID, comp.ID, suscripciones.CambiarEstadoSuscripcionRequest{
		Estado: "SUSPENDIDA",
		Motivo: &motivo,
	}); err != nil {
		t.Fatalf("CambiarEstadoSuscripcion falló: %v", err)
	}

	if len(inv.slugs) != 2 || inv.slugs[0] != "estadio-huacho" || inv.slugs[1] != "estadio-huacho" {
		t.Fatalf("esperaba 2 invalidaciones de slug estadio-huacho, obtenido: %v", inv.slugs)
	}

	// Si Valkey falla al invalidar, no debe romper la operación principal
	inv.err = errors.New("valkey connection refused")
	motivoReact := "Reactivado tras pago"
	if _, err := svc.CambiarEstadoSuscripcion(ctx, adminID, comp.ID, suscripciones.CambiarEstadoSuscripcionRequest{
		Estado: "ACTIVA",
		Motivo: &motivoReact,
	}); err != nil {
		t.Fatalf("fallo puntual de Valkey no debe romper CambiarEstadoSuscripcion: %v", err)
	}
}

func TestCuotasPlanCreateYUpdate(t *testing.T) {
	ctx := context.Background()
	svc := suscripciones.NewService(newFakeRepo(), nil)

	cobre := suscripciones.CreatePlanRequest{
		Nombre: "Cobre", Periodicidad: "MENSUAL", UnidadDuracion: "MESES", CantidadDuracion: 1,
	}
	for _, tc := range []struct {
		body  string
		field string
	}{
		{`{"max_complejos":0}`, "max_complejos"},
		{`{"max_canchas":32768}`, "max_canchas"},
		{`{"max_recepcionistas":-1}`, "max_recepcionistas"},
		{`{"max_cupones":-1}`, "max_cupones"},
		{`{"max_fotos":0}`, "max_fotos"},
		{`{"nivel_reportes":"basico"}`, "nivel_reportes"},
		{`{"orden":-1}`, "orden"},
	} {
		t.Run(tc.field, func(t *testing.T) {
			req := cobre
			if err := json.Unmarshal([]byte(tc.body), &req); err != nil {
				t.Fatal(err)
			}
			_, err := svc.CreatePlan(ctx, req)
			var invalid *suscripciones.ValidationError
			if !errors.As(err, &invalid) || invalid.Fields[tc.field] == "" {
				t.Fatalf("alta: esperaba validación de %s, recibió %v", tc.field, err)
			}

			plan, err := svc.CreatePlan(ctx, cobre)
			if err != nil {
				t.Fatal(err)
			}
			var patch suscripciones.UpdatePlanRequest
			if err := json.Unmarshal([]byte(tc.body), &patch); err != nil {
				t.Fatal(err)
			}
			_, err = svc.UpdatePlan(ctx, plan.ID, patch)
			if !errors.As(err, &invalid) || invalid.Fields[tc.field] == "" {
				t.Fatalf("patch: esperaba validación de %s, recibió %v", tc.field, err)
			}
		})
	}

	if err := json.Unmarshal([]byte(`{"max_complejos":2,"max_canchas":3,"max_cupones":0,
		"max_recepcionistas":0,"max_fotos":1,"nivel_reportes":"ESTANDAR","permite_exportar_reportes":true,"orden":3}`), &cobre); err != nil {
		t.Fatal(err)
	}
	plan, err := svc.CreatePlan(ctx, cobre)
	if err != nil || plan.Orden != 3 || plan.NivelReportes != "ESTANDAR" || !plan.PermiteExportarReportes {
		t.Fatalf("cuotas de alta: %+v, %v", plan, err)
	}
	var patch suscripciones.UpdatePlanRequest
	if err := json.Unmarshal([]byte(`{"max_complejos":null,"max_canchas":4,"permite_exportar_reportes":false,"orden":0}`), &patch); err != nil {
		t.Fatal(err)
	}
	plan, err = svc.UpdatePlan(ctx, plan.ID, patch)
	if err != nil || plan.MaxComplejos != nil || plan.MaxCanchas == nil || *plan.MaxCanchas != 4 ||
		plan.MaxCupones == nil || *plan.MaxCupones != 0 || plan.PermiteExportarReportes || plan.Orden != 0 ||
		plan.NivelReportes != "ESTANDAR" {
		t.Fatalf("aplicación parcial: %+v, %v", plan, err)
	}
}

func TestMisComplejosHTTPUsaActorYSedeVerificada(t *testing.T) {
	dueno := uuid.New()
	base, seleccionada := uuid.New(), uuid.New()
	repo := newFakeRepo()
	repo.misComplejos = func(actor, tenant uuid.UUID) suscripciones.MisComplejosResponse {
		if actor != dueno || tenant != seleccionada {
			t.Fatalf("actor=%s sede=%s", actor, tenant)
		}
		return suscripciones.MisComplejosResponse{
			Complejos:  []suscripciones.SedeDueno{{ID: base}, {ID: seleccionada, EsActual: true}},
			PlanActual: &suscripciones.PlanDueno{ID: uuid.New(), CuotasPlan: suscripciones.CuotasPlan{NivelReportes: "BASICO"}},
			UsoActual:  suscripciones.UsoPlan{ComplejosTotal: 2, FotosTotal: 1},
		}
	}
	router := routerB1(suscripciones.NewService(repo, nil), uuid.New(), dueno, base,
		func(_ context.Context, owner, tenant uuid.UUID) (bool, error) {
			return owner == dueno && (tenant == base || tenant == seleccionada), nil
		})
	const path = "/api/v1/dueno/mis-complejos"
	for _, test := range []struct {
		token, tenant string
		status        int
	}{
		{"", "", http.StatusUnauthorized},
		{"admin", "", http.StatusForbidden},
		{"dueno", uuid.NewString(), http.StatusForbidden},
		{"dueno", seleccionada.String(), http.StatusOK},
	} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if test.token != "" {
			req.Header.Set("Authorization", "Bearer "+test.token)
		}
		req.Header.Set("X-Complejo-ID", test.tenant)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != test.status {
			t.Fatalf("esperaba %d, obtuvo %d (%s)", test.status, rec.Code, rec.Body)
		}
		if rec.Code == http.StatusOK && (!strings.Contains(rec.Body.String(), `"max_complejos":null`) ||
			!strings.Contains(rec.Body.String(), `"es_actual":true`) ||
			!strings.Contains(rec.Body.String(), `"uso_actual":{"complejos_total":2`)) {
			t.Fatalf("contrato inesperado: %s", rec.Body)
		}
	}
}

func routerB1(svc *suscripciones.Service, adminID, duenoID, complejoID uuid.UUID, ownership apphttp.TenantOwnershipChecker) http.Handler {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := suscripciones.NewHandler(svc, logger)
	return apphttp.NewRouter(apphttp.RouterConfig{
		Logger: logger, MountAdmin: h.RegisterAdminRoutes, MountDueno: h.RegisterDuenoRoutes, TenantChecker: ownership,
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			switch token {
			case "admin":
				return apphttp.AuthUser{UserID: adminID, Rol: apphttp.RoleSuperAdmin}, nil
			case "dueno":
				return apphttp.AuthUser{UserID: duenoID, Rol: apphttp.RoleDueno, ComplejoID: &complejoID}, nil
			default:
				return apphttp.AuthUser{}, errors.New("token inválido")
			}
		},
	})
}

func postgresB1(t *testing.T) (context.Context, *pgxpool.Pool) {
	t.Helper()
	dsn := os.Getenv("PASE2A_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requiere PASE2A_TEST_DATABASE_URL para PostgreSQL con PostGIS")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	t.Cleanup(cancel)
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("no se pudo conectar a PostgreSQL de integración")
	}
	schema := pgx.Identifier{"b1_" + strings.ReplaceAll(uuid.NewString(), "-", "")}.Sanitize()
	t.Cleanup(func() {
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		defer conn.Close(cleanupCtx)
		if _, err := conn.Exec(cleanupCtx, "DROP SCHEMA IF EXISTS "+schema+" CASCADE"); err != nil {
			t.Errorf("limpieza de esquema: %v", err)
		}
	})
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("DSN de integración inválido")
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ", public"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	apply := func(file string) {
		t.Helper()
		sql, err := os.ReadFile(filepath.Join("..", "..", "..", "migrations", file))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
	}
	apply("000001_init.up.sql")
	apply("000002_srs_v02.up.sql")
	apply("000003_cero_reembolsos.up.sql")
	if _, err := pool.Exec(ctx, `INSERT INTO planes_suscripcion(codigo,nombre,periodicidad,unidad_duracion,cantidad_duracion,precio)
		VALUES ('LEGADO','Plan previo a B1','MENSUAL','MESES',1,42.5)`); err != nil {
		t.Fatal(err)
	}
	migration := "000004_planes_cuotas_multicomplejo"
	apply(migration + ".up.sql")
	apply(migration + ".down.sql")
	var precio float64
	if err := pool.QueryRow(ctx, `SELECT precio::float8 FROM planes_suscripcion WHERE codigo = 'LEGADO'`).Scan(&precio); err != nil || precio != 42.5 {
		t.Fatalf("el down alteró el plan previo: precio=%v, error=%v", precio, err)
	}
	apply(migration + ".up.sql")
	return ctx, pool
}

func TestB1PostgresPlanesRegalosYSedes(t *testing.T) {
	ctx, pool := postgresB1(t)
	id := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var out uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	adminID := id(`INSERT INTO usuarios(rol,email,password_hash,nombre_completo)
		VALUES ('SUPER_ADMIN','admin-b1@example.test','test','Admin integración') RETURNING id`)
	repo := suscripciones.NewRepository(pool)
	inv := &spyPublicCacheInvalidator{}
	svc := suscripciones.NewService(repo, nil).WithPublicCacheInvalidator(inv, nil)
	router := routerB1(svc, adminID, uuid.Nil, uuid.Nil, nil)
	const base = "/api/v1/admin/complejos"
	request := func(method, path, body, token, tenant string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+token)
		if tenant != "" {
			req.Header.Set("X-Complejo-ID", tenant)
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		return res
	}
	check := func(res *httptest.ResponseRecorder, status int, code string, dst any) {
		t.Helper()
		if res.Code != status {
			t.Fatalf("HTTP %d != %d: %s", res.Code, status, res.Body)
		}
		var envelope struct {
			Data  json.RawMessage
			Error apphttp.ErrorDetail
		}
		if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
			t.Fatal(err)
		}
		if envelope.Error.Code != code {
			t.Fatalf("código %q != %q: %s", envelope.Error.Code, code, res.Body)
		}
		if dst != nil {
			if err := json.Unmarshal(envelope.Data, dst); err != nil {
				t.Fatal(err)
			}
		}
	}
	createPlan := func(body string) suscripciones.Plan {
		t.Helper()
		var plan suscripciones.Plan
		check(request(http.MethodPost, "/api/v1/admin/planes", body, "admin", ""), http.StatusCreated, "", &plan)
		return plan
	}
	prueba := createPlan(`{"nombre":"Prueba B1","periodicidad":"PRUEBA","unidad_duracion":"DIAS","cantidad_duracion":14,"orden":2}`)
	pago := createPlan(`{"nombre":"Oro B1","periodicidad":"MENSUAL","unidad_duracion":"MESES","cantidad_duracion":1,
		"precio":112.35,"max_complejos":2,"max_fotos":4,"nivel_reportes":"ESTANDAR","orden":1}`)
	var planes []suscripciones.Plan
	check(request(http.MethodGet, "/api/v1/admin/planes", "", "admin", ""), http.StatusOK, "", &planes)
	if len(planes) != 3 || planes[0].Codigo != "LEGADO" || planes[0].MaxComplejos != nil ||
		planes[0].NivelReportes != "COMPLETO" || planes[0].PermiteExportarReportes ||
		planes[1].ID != pago.ID || planes[2].ID != prueba.ID ||
		prueba.NivelReportes != "COMPLETO" || prueba.MaxComplejos != nil {
		t.Fatalf("catálogo: %+v", planes)
	}
	alta := func(slug string, plan suscripciones.Plan, dias int) *httptest.ResponseRecorder {
		return request(http.MethodPost, base, fmt.Sprintf(`{"nombre":%q,"plan_id":%q,"dias_regalo":%d,
			"dueno":{"email":%q,"password":"ClaveSeguraB1!","nombre_completo":"Dueño B1","telefono":"987654321"}}`,
			slug, plan.ID, dias, slug+"@example.test"), "admin", "")
	}
	sede := func(slug string, owner uuid.UUID, dias int) *httptest.ResponseRecorder {
		return request(http.MethodPost, base, fmt.Sprintf(`{"nombre":%q,"dueno_id":%q,"dias_regalo":%d}`, slug, owner, dias), "admin", "")
	}
	renovar := func(venue uuid.UUID, plan suscripciones.Plan, dias int) *httptest.ResponseRecorder {
		return request(http.MethodPost, base+"/"+venue.String()+"/suscripciones/renovar",
			fmt.Sprintf(`{"plan_id":%q,"dias_regalo":%d}`, plan.ID, dias), "admin", "")
	}
	assertRegalo := func(event suscripciones.SuscripcionHistorialItem, dias int16) {
		t.Helper()
		_, fin, err := suscripciones.CalcularVigencia(event.InicioAt, nil, suscripciones.UnidadMeses, 1)
		if err != nil || event.DiasRegalo != dias || !event.FinAt.Equal(fin.AddDate(0, 0, int(dias))) ||
			event.Estado != suscripciones.EstadoActiva || event.MontoCobrado != pago.Precio {
			t.Fatalf("evento de compra: %+v", event)
		}
	}

	check(alta("prueba-con-regalo", prueba, 5), 422, "DIAS_REGALO_NO_APLICA_PRUEBA", nil)
	check(alta("pago-regalo-invalido", pago, 61), 400, "VALIDATION_ERROR", nil)
	var primera suscripciones.ComplejoDetalleResponse
	check(alta("primera-compra", pago, 60), 201, "", &primera)
	assertRegalo(primera.Historial[0], 60)
	if primera.DiasRegaloDisponible {
		t.Fatal("el dueño con un plan pago conserva el beneficio")
	}
	check(sede("sede-regalo", primera.Dueno.ID, 5), 422, "DIAS_REGALO_SOLO_PRIMERA_COMPRA", nil)
	check(request(http.MethodPost, base, fmt.Sprintf(`{"nombre":"Modo ambiguo","dueno_id":%q,"dueno":{}}`,
		primera.Dueno.ID), "admin", ""), 400, "VALIDATION_ERROR", nil)
	check(sede("sede-dueno-inexistente", uuid.New(), 0), 404, "DUENO_NOT_FOUND", nil)
	var otra suscripciones.ComplejoDetalleResponse
	altas := make(chan *httptest.ResponseRecorder, 2)
	for _, nombre := range []string{"sede-con-cupo-a", "sede-con-cupo-b"} {
		go func() { altas <- sede(nombre, primera.Dueno.ID, 0) }()
	}
	for range 2 {
		res := <-altas
		if res.Code == 201 && otra.ID == uuid.Nil {
			check(res, 201, "", &otra)
		} else {
			check(res, 422, "LIMITE_PLAN_COMPLEJOS", nil)
		}
	}
	if otra.Dueno.ID != primera.Dueno.ID || otra.PlanActual.ID != pago.ID ||
		!otra.SuscripcionVenceAt.Equal(*primera.SuscripcionVenceAt) || otra.EstadoSuscripcion != primera.EstadoSuscripcion ||
		otra.TelefonoContacto == nil || *otra.TelefonoContacto != "987654321" ||
		otra.Historial[0].MontoCobrado != 0 || otra.Historial[0].DiasRegalo != 0 {
		t.Fatalf("herencia de sede: %+v", otra)
	}
	check(sede("sede-sin-cupo", primera.Dueno.ID, 0), 422, "LIMITE_PLAN_COMPLEJOS", nil)
	check(renovar(primera.ID, pago, 1), 422, "DIAS_REGALO_SOLO_PRIMERA_COMPRA", nil)
	var compraSinRegalo suscripciones.ComplejoDetalleResponse
	check(alta("pago-sin-regalo", pago, 0), 201, "", &compraSinRegalo)
	check(renovar(compraSinRegalo.ID, pago, 1), 422, "DIAS_REGALO_SOLO_PRIMERA_COMPRA", nil)

	var inicial suscripciones.ComplejoDetalleResponse
	check(alta("inicio-prueba", prueba, 0), 201, "", &inicial)
	if !inicial.DiasRegaloDisponible {
		t.Fatal("el dueño en prueba debería ser elegible")
	}
	check(renovar(inicial.ID, prueba, 3), 422, "DIAS_REGALO_NO_APLICA_PRUEBA", nil)
	var segunda suscripciones.ComplejoDetalleResponse
	check(sede("prueba-sede-dos", inicial.Dueno.ID, 0), 201, "", &segunda)
	check(sede("prueba-sede-tres", inicial.Dueno.ID, 0), 201, "", nil)
	if !segunda.DiasRegaloDisponible {
		t.Fatal("el alta de una segunda sede de prueba consumió el beneficio")
	}

	resultados := make(chan *httptest.ResponseRecorder, 2)
	// Las dos solicitudes compiten por el regalo desde sedes distintas del mismo dueño.
	for _, venue := range []uuid.UUID{inicial.ID, segunda.ID} {
		go func(venue uuid.UUID) { resultados <- renovar(venue, pago, 10) }(venue)
	}
	var compra suscripciones.OperacionSuscripcionResponse
	for range 2 {
		res := <-resultados
		if res.Code == http.StatusOK && compra.ID == uuid.Nil {
			check(res, 200, "", &compra)
		} else {
			check(res, 422, "DIAS_REGALO_SOLO_PRIMERA_COMPRA", nil)
		}
	}
	assertRegalo(compra.EventoHistorial, 10)
	if !compra.EventoHistorial.InicioAt.Equal(*inicial.SuscripcionVenceAt) {
		t.Fatalf("se perdió la vigencia de prueba: %+v", compra.EventoHistorial)
	}
	slices.Sort(inv.slugs)
	if !slices.Equal(inv.slugs, []string{"inicio-prueba", "prueba-sede-dos", "prueba-sede-tres"}) {
		t.Fatalf("slugs invalidados: %v", inv.slugs)
	}
	for _, venue := range []uuid.UUID{inicial.ID, segunda.ID} {
		var detalle suscripciones.ComplejoDetalleResponse
		check(request(http.MethodGet, base+"/"+venue.String(), "", "admin", ""), 200, "", &detalle)
		if detalle.DiasRegaloDisponible || detalle.PlanActual.ID != pago.ID ||
			detalle.EstadoSuscripcion != "ACTIVA" || !detalle.SuscripcionVenceAt.Equal(*compra.SuscripcionVenceAt) {
			t.Fatalf("detalle de sede sincronizada: %+v", detalle)
		}
	}
	check(renovar(segunda.ID, pago, 2), 422, "DIAS_REGALO_SOLO_PRIMERA_COMPRA", nil)
	check(request(http.MethodPatch, base+"/"+inicial.ID.String()+"/suscripcion/estado",
		`{"estado":"SUSPENDIDA","motivo":"SLA de la sede"}`, "admin", ""), 200, "", nil)

	exec(`INSERT INTO canchas(complejo_id,nombre,modalidad,activa)
		VALUES ($1,'Activa','7v7',true),($1,'Inactiva','7v7',false),($2,'Otra sede','7v7',true)`, segunda.ID, inicial.ID)
	exec(`INSERT INTO cupones(complejo_id,codigo,tipo_descuento,valor_descuento,activo)
		VALUES ($1,'ACTIVO','PORCENTAJE',15,true),($1,'INACTIVO','PORCENTAJE',15,false)`, segunda.ID)
	exec(`INSERT INTO complejo_fotos(complejo_id,url) VALUES ($1,'/uno'),($1,'/dos'),($2,'/otra')`, segunda.ID, inicial.ID)
	recepcionista := id(`INSERT INTO usuarios(rol,email,password_hash,nombre_completo,telefono)
		VALUES ('RECEPCIONISTA','recepcion-b1@example.test','test','Recepción','987654320') RETURNING id`)
	exec(`INSERT INTO recepcionistas_complejo(usuario_id,complejo_id,creado_por) VALUES ($1,$2,$3)`,
		recepcionista, segunda.ID, inicial.Dueno.ID)
	router = routerB1(svc, adminID, inicial.Dueno.ID, inicial.ID, func(ctx context.Context, owner, venue uuid.UUID) (bool, error) {
		var owns bool
		err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM complejos WHERE dueno_id = $1 AND id = $2)`, owner, venue).Scan(&owns)
		return owns, err
	})
	var mis suscripciones.MisComplejosResponse
	check(request(http.MethodGet, "/api/v1/dueno/mis-complejos", "", "dueno", segunda.ID.String()), 200, "", &mis)
	if len(mis.Complejos) != 3 || mis.Complejos[0].ID != inicial.ID || mis.Complejos[0].EstadoSuscripcion != "SUSPENDIDA" ||
		mis.Complejos[0].EsActual || !mis.Complejos[1].EsActual || mis.Complejos[1].EstadoSuscripcion != "ACTIVA" ||
		mis.PlanActual == nil || mis.PlanActual.ID != pago.ID || mis.PlanActual.MaxFotos == nil || *mis.PlanActual.MaxFotos != 4 ||
		mis.UsoActual != (suscripciones.UsoPlan{ComplejosTotal: 3, CanchasActivas: 1, RecepcionistasActivos: 1, CuponesActivos: 1, FotosTotal: 2}) {
		t.Fatalf("mis complejos: %+v", mis)
	}
	check(request(http.MethodGet, "/api/v1/dueno/mis-complejos", "", "dueno", primera.ID.String()), 403, "TENANT_FORBIDDEN", nil)

	var actualizado suscripciones.Plan
	check(request(http.MethodPatch, "/api/v1/admin/planes/"+pago.ID.String(),
		`{"max_complejos":null}`, "admin", ""), 200, "", &actualizado)
	if actualizado.MaxComplejos != nil || actualizado.MaxFotos == nil || *actualizado.MaxFotos != 4 {
		t.Fatalf("patch a ilimitado: %+v", actualizado)
	}
	check(sede("sede-ilimitada", primera.Dueno.ID, 0), 201, "", nil)
	exec(`UPDATE complejos SET suscripcion_vence_at = NOW() - interval '1 day' WHERE dueno_id = $1`, primera.Dueno.ID)
	check(sede("sede-vencida", primera.Dueno.ID, 0), 422, "SUSCRIPCION_NO_VIGENTE", nil)
}
