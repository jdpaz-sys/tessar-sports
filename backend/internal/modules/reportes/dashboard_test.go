package reportes

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
	"github.com/jdpaz-sys/tessar-sports/backend/internal/modules/reservas"
)

func TestGetDashboardPeriodosYValidaciones(t *testing.T) {
	// 2026-12-15 14:30 America/Lima (19:30 UTC)
	fixedNow := time.Date(2026, 12, 15, 19, 30, 0, 0, time.UTC)
	complejoID := uuid.New()

	store := &fakeReportesStore{
		dashboardAgg: DashboardRawAggregates{
			CobrosPeriodo: CobrosRegistradosResumen{
				IngresosRecibidosTotal: 260.499,
				AdelantosValidados:     180.50,
				SaldosCobrados:         80.00,
				OperacionesCount:       4,
			},
			CobrosHistorico: CobrosRegistradosResumen{
				IngresosRecibidosTotal: 1520.00,
				AdelantosValidados:     980.00,
				SaldosCobrados:         540.00,
				OperacionesCount:       21,
			},
			CobrosHoy: CobrosRegistradosResumen{
				IngresosRecibidosTotal: 60.00,
				AdelantosValidados:     60.00,
				SaldosCobrados:         0,
				OperacionesCount:       1,
			},
			SerieRaw: []SerieCobroRaw{
				{Clave: "2026-12-10", Total: 100, Adelantos: 60, Saldos: 40},
				{Clave: "2026-12-15", Total: 60, Adelantos: 60, Saldos: 0},
			},
			TurnosPeriodo: TurnosFinanzasResumen{
				IngresosConfirmadosTotal: 200.00,
				AdelantosValidados:       120.00,
				SaldosCobrados:           80.00,
				SaldosPorCobrar:          40.00,
				ReservasEfectivas:        2,
			},
			IngresosTurnosHoy: 0,
			PorCobrar: PorCobrarSedeResumen{
				TotalMonto:      40.00,
				TotalReservas:   1,
				ReservasFuturas: PorCobrarTramo{Monto: 40.00, ReservasCount: 1},
			},
		},
	}

	svc := NewService(store)
	svc.now = func() time.Time { return fixedNow }

	// 1. Por defecto -> "mes" (2026-12-01..2026-12-15, serie diaria de 15 puntos)
	resMes, err := svc.GetDashboard(context.Background(), complejoID, "", "", "")
	if err != nil {
		t.Fatalf("error inesperado en GetDashboard por defecto: %v", err)
	}
	if resMes.Periodo.Clave != PeriodoEsteMes || resMes.Periodo.EsHistorico ||
		resMes.Periodo.Desde == nil || *resMes.Periodo.Desde != "2026-12-01" ||
		resMes.Periodo.Hasta == nil || *resMes.Periodo.Hasta != "2026-12-15" {
		t.Fatalf("período por defecto inesperado: %+v", resMes.Periodo)
	}
	if resMes.CobrosPeriodo.IngresosRecibidosTotal != 260.50 {
		t.Fatalf("redondeo inesperado en CobrosPeriodo: %+v", resMes.CobrosPeriodo)
	}
	if resMes.TurnosPeriodo.SaldosPactados != 120.00 {
		t.Fatalf("SaldosPactados debe sumar cobrados (80) + por cobrar (40) = 120, got %.2f", resMes.TurnosPeriodo.SaldosPactados)
	}
	if resMes.SerieCobros.Agrupacion != AgrupacionDia || len(resMes.SerieCobros.Puntos) != 15 {
		t.Fatalf("serie diaria de diciembre esperada con 15 días, got %s (%d)", resMes.SerieCobros.Agrupacion, len(resMes.SerieCobros.Puntos))
	}
	if resMes.PorCobrar.Items == nil || resMes.Operacion.ProximasReservas == nil {
		t.Fatalf("las colecciones JSON vacías no deben serializarse como null")
	}

	// 2. Histórico -> sin filtro de rango, agrupación mensual
	store.dashboardAgg.SerieRaw = []SerieCobroRaw{
		{Clave: "2026-10", Total: 500, Adelantos: 300, Saldos: 200},
		{Clave: "2026-12", Total: 260.50, Adelantos: 180.50, Saldos: 80},
	}
	resHist, err := svc.GetDashboard(context.Background(), complejoID, "historico", "", "")
	if err != nil {
		t.Fatalf("error en período histórico: %v", err)
	}
	if !resHist.Periodo.EsHistorico || resHist.Periodo.Desde != nil || resHist.Periodo.Hasta != nil ||
		store.gotDashboardParams.RangeStart != nil || store.gotDashboardParams.RangeEnd != nil {
		t.Fatalf("histórico no debe acotar RangeStart/RangeEnd: %+v", resHist.Periodo)
	}
	if resHist.SerieCobros.Agrupacion != AgrupacionMes || len(resHist.SerieCobros.Puntos) != 3 {
		t.Fatalf("serie mensual histórica esperada con Oct, Nov (0), Dic = 3 puntos, got %+v", resHist.SerieCobros)
	}

	// 3. Mes anterior -> 2026-11-01..2026-11-30
	resAnt, err := svc.GetDashboard(context.Background(), complejoID, "mes_anterior", "", "")
	if err != nil {
		t.Fatalf("error en mes_anterior: %v", err)
	}
	if resAnt.Periodo.Desde == nil || *resAnt.Periodo.Desde != "2026-11-01" ||
		resAnt.Periodo.Hasta == nil || *resAnt.Periodo.Hasta != "2026-11-30" ||
		len(resAnt.SerieCobros.Puntos) != 30 {
		t.Fatalf("mes_anterior incorrecto: %+v (%d puntos)", resAnt.Periodo, len(resAnt.SerieCobros.Puntos))
	}

	// 4. Personalizado > 45 días -> cambia automáticamente a agrupación mensual
	resCustom, err := svc.GetDashboard(context.Background(), complejoID, "personalizado", "2026-09-01", "2026-12-15")
	if err != nil {
		t.Fatalf("error en personalizado: %v", err)
	}
	if resCustom.SerieCobros.Agrupacion != AgrupacionMes || len(resCustom.SerieCobros.Puntos) != 4 {
		t.Fatalf("esperaba agrupación mensual de 4 meses (Sep..Dic), got %+v", resCustom.SerieCobros)
	}

	resCustomLargo, err := svc.GetDashboard(context.Background(), complejoID, "personalizado", "2023-01-01", "2026-12-15")
	if err != nil {
		t.Fatal(err)
	}
	puntos := resCustomLargo.SerieCobros.Puntos
	if len(puntos) != 48 || puntos[0].Clave != "2023-01" || puntos[0].Total != 0 ||
		puntos[46].Clave != "2026-11" || puntos[46].Total != 0 || puntos[47].Clave != "2026-12" || puntos[47].Total != 260.50 {
		t.Fatalf("el rango largo debe conservar los meses sin movimientos: %+v", puntos)
	}

	// 5. Validaciones de entrada rechazadas con ValidationError
	invalidCases := []struct {
		periodo string
		desde   string
		hasta   string
	}{
		{"invalido", "", ""},
		{"historico", "2026-12-01", "2026-12-15"},
		{"personalizado", "", "2026-12-15"},
		{"personalizado", "2026-12-16", "2026-12-15"},
		{"personalizado", "2026-13-01", "2026-12-15"},
	}
	for _, tc := range invalidCases {
		if _, err := svc.GetDashboard(context.Background(), complejoID, tc.periodo, tc.desde, tc.hasta); err == nil {
			t.Fatalf("esperaba error de validación para periodo=%q desde=%q hasta=%q", tc.periodo, tc.desde, tc.hasta)
		}
	}
}

func TestHandlerDashboardPermisosYAislamiento(t *testing.T) {
	dueno1, dueno2, staff := uuid.New(), uuid.New(), uuid.New()
	sede1, sede2 := uuid.New(), uuid.New()

	store := &fakeReportesStore{}
	svc := NewService(store)
	svc.now = func() time.Time { return time.Date(2026, 12, 15, 12, 0, 0, 0, limaLocation) }
	handler := NewHandler(svc, nil)

	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			switch token {
			case "dueno-1":
				return apphttp.AuthUser{UserID: dueno1, Rol: apphttp.RoleDueno, ComplejoID: &sede1}, nil
			case "dueno-2":
				return apphttp.AuthUser{UserID: dueno2, Rol: apphttp.RoleDueno, ComplejoID: &sede2}, nil
			case "recepcionista":
				return apphttp.AuthUser{UserID: staff, Rol: apphttp.RoleRecepcionista, ComplejoID: &sede1}, nil
			default:
				return apphttp.AuthUser{}, errors.New("token inválido")
			}
		},
		TenantChecker: func(_ context.Context, userID, complejoID uuid.UUID) (bool, error) {
			return (userID == dueno1 && complejoID == sede1) || (userID == dueno2 && complejoID == sede2), nil
		},
		MountDueno: func(dueno chi.Router) {
			handler.RegisterDuenoRoutes(dueno)
		},
	})

	// 1. Dueño consulta su sede -> 200 + Cache-Control private, no-store
	req := httptest.NewRequest(http.MethodGet, "/api/v1/dueno/dashboard?periodo=hoy", nil)
	req.Header.Set("Authorization", "Bearer dueno-1")
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK || rr.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("esperaba 200 con Cache-Control private, no-store, got %d (%q): %s",
			rr.Code, rr.Header().Get("Cache-Control"), rr.Body.String())
	}

	// 2. Intento cross-tenant -> 403 TENANT_FORBIDDEN
	reqCross := httptest.NewRequest(http.MethodGet, "/api/v1/dueno/dashboard?periodo=mes", nil)
	reqCross.Header.Set("Authorization", "Bearer dueno-1")
	reqCross.Header.Set("X-Complejo-ID", sede2.String())
	rrCross := httptest.NewRecorder()
	router.ServeHTTP(rrCross, reqCross)
	if rrCross.Code != http.StatusForbidden {
		t.Fatalf("esperaba 403 en intento cross-tenant, got %d: %s", rrCross.Code, rrCross.Body.String())
	}

	// 3. Recepcionista no puede acceder al dashboard económico del dueño -> 403 FORBIDDEN
	reqStaff := httptest.NewRequest(http.MethodGet, "/api/v1/dueno/dashboard", nil)
	reqStaff.Header.Set("Authorization", "Bearer recepcionista")
	rrStaff := httptest.NewRecorder()
	router.ServeHTTP(rrStaff, reqStaff)
	if rrStaff.Code != http.StatusForbidden {
		t.Fatalf("esperaba 403 para recepcionista, got %d: %s", rrStaff.Code, rrStaff.Body.String())
	}
}

func openIsolatedTestPostgres(t *testing.T) (context.Context, *pgxpool.Pool) {
	t.Helper()
	dsn := os.Getenv("PASE2A_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requiere PASE2A_TEST_DATABASE_URL para pruebas de integración aisladas con PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	t.Cleanup(cancel)

	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("no se pudo conectar a PostgreSQL de pruebas: %v", err)
	}
	schema := pgx.Identifier{"t52_" + strings.ReplaceAll(uuid.NewString(), "-", "")}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		_ = conn.Close(ctx)
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cleanupCancel()
		defer conn.Close(cleanupCtx)
		if _, err := conn.Exec(cleanupCtx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("no se pudo limpiar el esquema temporal %s: %v", schema, err)
		}
	})

	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ", public"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)

	for _, file := range []string{
		"000001_init.up.sql",
		"000002_srs_v02.up.sql",
		"000003_cero_reembolsos.up.sql",
		"000004_planes_cuotas_multicomplejo.up.sql",
		"000005_cuotas_recepcion_contacto.up.sql",
		"000006_multideporte_resenas_terminos.up.sql",
		"000007_autogestion_pago_saas_sunat.up.sql",
		"000008_papelera_jugador.up.sql",
	} {
		sqlBytes, err := os.ReadFile(filepath.Join("..", "..", "..", "migrations", file))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sqlBytes)); err != nil {
			t.Fatalf("migración %s: %v", file, err)
		}
	}
	return ctx, pool
}

func TestDashboardEconomicoOperativoPostgres(t *testing.T) {
	ctx, pool := openIsolatedTestPostgres(t)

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

	user := func(rol, email string) uuid.UUID {
		return id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ($1, $2, 'hash', $3, '987654321') RETURNING id`, rol, email, "Usuario "+email)
	}
	owner := user("DUENO", "dueno@t52.test")
	otherOwner := user("DUENO", "otro@t52.test")
	player := user("JUGADOR", "jugador@t52.test")

	createVenue := func(duenoID uuid.UUID, slug string) uuid.UUID {
		return id(`INSERT INTO complejos
			(dueno_id, slug, nombre, publicado, ubicacion, direccion_escrita, terminos_reserva, suscripcion_vence_at)
			VALUES ($1, $2, $3, true, ST_GeogFromText('SRID=4326;POINT(-77.6 -11.1)'),
				'Av. Principal 123', 'Términos vigentes', NOW() + interval '30 days') RETURNING id`,
			duenoID, slug, "Complejo "+slug)
	}
	venue := createVenue(owner, "sede-principal")
	secondVenue := createVenue(owner, "sede-norte")
	foreignVenue := createVenue(otherOwner, "sede-ajena")

	court := id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Cancha Central', '7v7') RETURNING id`, venue)
	secondCourt := id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Cancha Norte', '6v6') RETURNING id`, secondVenue)
	foreignCourt := id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Cancha Ajena', '5v5') RETURNING id`, foreignVenue)
	method := id(`INSERT INTO metodos_pago_complejo (complejo_id, tipo) VALUES ($1, 'YAPE') RETURNING id`, venue)

	for _, v := range []uuid.UUID{venue, secondVenue, foreignVenue} {
		exec(`INSERT INTO horarios_atencion (complejo_id, dia_semana, minuto_apertura, minuto_cierre)
			SELECT $1, d, 480, 1380 FROM generate_series(0, 6) d`, v)
	}

	// Aislamiento: datos en segunda sede del mismo dueño y en sede ajena.
	exec(`INSERT INTO reservas (
			complejo_id, cancha_id, origen, estado, cliente_externo_nombre, rango_horario,
			precio_base, monto_total, monto_adelanto, saldo_pendiente, created_at
		) VALUES
		($1, $2, 'EXTERNA', 'CONFIRMADA', 'Cliente Norte',
			tstzrange('2026-12-15 19:00:00-05'::timestamptz, '2026-12-15 20:00:00-05'::timestamptz, '[)'),
			120, 120, 70, 50, '2026-12-15 10:00:00-05'::timestamptz),
		($3, $4, 'EXTERNA', 'CONFIRMADA', 'Cliente Ajeno',
			tstzrange('2026-12-15 19:00:00-05'::timestamptz, '2026-12-15 20:00:00-05'::timestamptz, '[)'),
			900, 900, 900, 0, '2026-12-15 10:00:00-05'::timestamptz)`,
		secondVenue, secondCourt, foreignVenue, foreignCourt)

	currentNow := time.Date(2026, 12, 15, 13, 0, 0, 0, limaLocation)
	repo := NewRepository(pool)
	svc := NewService(repo)
	svc.now = func() time.Time { return currentNow }
	handler := NewHandler(svc, nil)
	reservasRepo := reservas.NewRepository(pool)

	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			return apphttp.AuthUser{UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &venue}, nil
		},
		TenantChecker: apphttp.NewPostgresTenantChecker(pool),
		MountDueno:    handler.RegisterDuenoRoutes,
	})

	fetchDashboard := func(targetVenue uuid.UUID, query string, wantStatus int) DashboardResponse {
		t.Helper()
		path := "/api/v1/dueno/dashboard"
		if query != "" {
			path += "?" + query
		}
		req := httptest.NewRequest(http.MethodGet, path, nil).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer dueno")
		req.Header.Set("X-Complejo-ID", targetVenue.String())
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		if rr.Code != wantStatus {
			t.Fatalf("GET %s -> %d, esperaba %d: %s", path, rr.Code, wantStatus, rr.Body.String())
		}
		var env struct {
			Data DashboardResponse `json:"data"`
		}
		if wantStatus == http.StatusOK {
			if err := json.Unmarshal(rr.Body.Bytes(), &env); err != nil {
				t.Fatal(err)
			}
		}
		return env.Data
	}

	// 1. Complejo sin reservas (sede principal vacía, sin contaminación de segunda sede ni sede ajena).
	vacio := fetchDashboard(venue, "periodo=mes", http.StatusOK)
	if vacio.CobrosPeriodo.IngresosRecibidosTotal != 0 ||
		vacio.CobrosHistorico.IngresosRecibidosTotal != 0 ||
		vacio.CobrosHoy.IngresosRecibidosTotal != 0 ||
		vacio.PorCobrar.TotalMonto != 0 ||
		len(vacio.PorCobrar.Items) != 0 ||
		len(vacio.Operacion.ProximasReservas) != 0 {
		t.Fatalf("complejo sin reservas debe reportar todos los indicadores en cero: %+v", vacio)
	}

	// 2, 3 y 6. Reserva de S/ 100 creada HOY (15 Dic) cuyo turno es MAÑANA (16 Dic 18:00-19:00),
	// con adelanto validado HOY de S/ 60 y saldo pactado de S/ 40.
	reserva100 := id(`INSERT INTO reservas (
			complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente, codigo_qr, created_at
		) VALUES (
			$1, $2, $3, 'APP', 'CONFIRMADA',
			tstzrange('2026-12-16 18:00:00-05'::timestamptz, '2026-12-16 19:00:00-05'::timestamptz, '[)'),
			'2026-12-15 11:00:00-05'::timestamptz, 100, 100, 60, 40, 'FDP-TEST-100',
			'2026-12-15 11:00:00-05'::timestamptz
		) RETURNING id`, venue, court, player)
	exec(`INSERT INTO comprobantes_pago (
			reserva_id, complejo_id, metodo_pago_id, estado_revision,
			monto_declarado, monto_conciliado, validado_por, validado_at, created_at
		) VALUES (
			$1, $2, $3, 'APROBADO', 60, 60, $4,
			'2026-12-15 11:05:00-05'::timestamptz, '2026-12-15 11:01:00-05'::timestamptz
		)`, reserva100, venue, method, owner)

	antesCobro := fetchDashboard(venue, "periodo=hoy", http.StatusOK)
	if antesCobro.CobrosHoy.IngresosRecibidosTotal != 60 ||
		antesCobro.CobrosHoy.AdelantosValidados != 60 ||
		antesCobro.CobrosHoy.SaldosCobrados != 0 ||
		antesCobro.CobrosHoy.IngresosTurnosHoy != 0 {
		t.Fatalf("cobros de hoy debe reflejar S/ 60 validados hoy y S/ 0 en turnos de hoy: %+v", antesCobro.CobrosHoy)
	}
	if antesCobro.PorCobrar.TotalMonto != 40 ||
		antesCobro.PorCobrar.ReservasFuturas.Monto != 40 ||
		antesCobro.PorCobrar.TurnosHoy.Monto != 0 ||
		antesCobro.PorCobrar.ConLlegada.Monto != 0 ||
		len(antesCobro.PorCobrar.Items) != 1 ||
		antesCobro.PorCobrar.Items[0].Categoria != CategoriaPorCobrarFutura {
		t.Fatalf("el saldo futuro de S/ 40 debe clasificarse como reserva futura por cobrar: %+v", antesCobro.PorCobrar)
	}
	if antesCobro.Operacion.Actividad.TurnosHoyTotal != 0 ||
		antesCobro.Operacion.Actividad.ReservasConfirmadasVigentes != 1 ||
		len(antesCobro.Operacion.ProximasReservas) != 1 ||
		antesCobro.Operacion.ProximasReservas[0].EsHoy {
		t.Fatalf("próxima reserva de mañana no reflejada adecuadamente: %+v", antesCobro.Operacion)
	}

	detalleAntes, err := reservasRepo.GetDuenoReservaDetail(ctx, venue, reserva100)
	if err != nil {
		t.Fatal(err)
	}
	if detalleAntes.AdelantoRecibido != 60 || detalleAntes.SaldoPendiente != 40 ||
		detalleAntes.SaldoCobrado != 0 || detalleAntes.SaldoPorCobrar != 40 {
		t.Fatalf("desalineación con DuenoReservaDetail antes del cobro: %+v", detalleAntes)
	}

	// 4. Llegada sin cobrar saldo el 16 Dic -> pasa a COMPLETADA con saldo abierto (CON_LLEGADA),
	// y luego cobro posterior de los S/ 40 en fecha distinta (16 Dic vs adelanto del 15 Dic).
	currentNow = time.Date(2026, 12, 16, 17, 50, 0, 0, limaLocation)
	exec(`UPDATE reservas SET estado = 'COMPLETADA', checkin_at = $2, checkin_por = $3
		WHERE id = $1 AND complejo_id = $4`, reserva100, currentNow, owner, venue)

	conLlegada := fetchDashboard(venue, "periodo=personalizado&desde=2026-12-01&hasta=2026-12-16", http.StatusOK)
	if conLlegada.PorCobrar.TotalMonto != 40 ||
		conLlegada.PorCobrar.ConLlegada.Monto != 40 ||
		conLlegada.PorCobrar.ConLlegada.ReservasCount != 1 ||
		conLlegada.Operacion.Atencion.CobrosTrasLlegadaCount != 1 ||
		conLlegada.Operacion.Atencion.CobrosTrasLlegadaMonto != 40 ||
		conLlegada.TurnosPeriodo.SaldosPactados != 40 ||
		conLlegada.TurnosPeriodo.SaldosCobrados != 0 ||
		conLlegada.TurnosPeriodo.SaldosPorCobrar != 40 {
		t.Fatalf("estado con llegada y saldo abierto incorrecto: porCobrar=%+v turnos=%+v",
			conLlegada.PorCobrar, conLlegada.TurnosPeriodo)
	}

	// Cobro posterior usando la transacción real CobrarSaldoTx.
	detalleDespues, err := reservasRepo.CobrarSaldoTx(ctx, venue, reserva100, owner, "EFECTIVO")
	if err != nil {
		t.Fatalf("error en CobrarSaldoTx: %v", err)
	}
	// Fijamos saldo_pagado_at determinísticamente en 2026-12-16 19:05 Lima para verificar separación de fechas.
	cobroTime := time.Date(2026, 12, 16, 19, 5, 0, 0, limaLocation)
	exec(`UPDATE reservas SET saldo_pagado_at = $2 WHERE id = $1`, reserva100, cobroTime)
	currentNow = time.Date(2026, 12, 16, 19, 10, 0, 0, limaLocation)

	detalleDespues, err = reservasRepo.GetDuenoReservaDetail(ctx, venue, reserva100)
	if err != nil {
		t.Fatal(err)
	}
	if detalleDespues.AdelantoRecibido != 60 ||
		detalleDespues.SaldoPendiente != 40 ||
		detalleDespues.SaldoCobrado != 40 ||
		detalleDespues.SaldoPorCobrar != 0 {
		t.Fatalf("contrato de saldo_pendiente/saldo_cobrado/saldo_por_cobrar alterado: %+v", detalleDespues)
	}

	// 5 y 7. Conciliación después de cobrar los S/ 40 y separación de cobros en diferentes fechas (15 Dic vs 16 Dic).
	despuesHoy16 := fetchDashboard(venue, "periodo=hoy", http.StatusOK)
	if despuesHoy16.CobrosHoy.IngresosRecibidosTotal != 40 ||
		despuesHoy16.CobrosHoy.AdelantosValidados != 0 ||
		despuesHoy16.CobrosHoy.SaldosCobrados != 40 ||
		despuesHoy16.CobrosHoy.IngresosTurnosHoy != 100 {
		t.Fatalf("el 16 Dic solo se cobró S/ 40 de saldo, mientras el turno jugado hoy suma S/ 100: %+v", despuesHoy16.CobrosHoy)
	}

	despuesDia15 := fetchDashboard(venue, "periodo=personalizado&desde=2026-12-15&hasta=2026-12-15", http.StatusOK)
	if despuesDia15.CobrosPeriodo.IngresosRecibidosTotal != 60 ||
		despuesDia15.CobrosPeriodo.AdelantosValidados != 60 ||
		despuesDia15.CobrosPeriodo.SaldosCobrados != 0 {
		t.Fatalf("el día 15 Dic debe conservar exactamente los S/ 60 de adelanto validado: %+v", despuesDia15.CobrosPeriodo)
	}

	despuesMes := fetchDashboard(venue, "periodo=mes", http.StatusOK)
	reporteMes, err := svc.GetResumen(ctx, venue, "2026-12-01", "2026-12-16")
	if err != nil {
		t.Fatal(err)
	}
	if despuesMes.CobrosPeriodo.IngresosRecibidosTotal != 100 ||
		despuesMes.CobrosHistorico.IngresosRecibidosTotal != 100 ||
		despuesMes.PorCobrar.TotalMonto != 0 ||
		despuesMes.TurnosPeriodo.IngresosConfirmadosTotal != reporteMes.Finanzas.IngresosConfirmadosTotal ||
		despuesMes.TurnosPeriodo.AdelantosValidados != reporteMes.Finanzas.AdelantosCobrados ||
		despuesMes.TurnosPeriodo.SaldosCobrados != reporteMes.Finanzas.SaldosCobrados ||
		despuesMes.TurnosPeriodo.SaldosPorCobrar != reporteMes.Finanzas.SaldosPendientesPorCobrar ||
		despuesMes.TurnosPeriodo.SaldosPactados != 40 {
		t.Fatalf("conciliación fallida entre dashboard y reportes: dashboard=%+v reporte=%+v",
			despuesMes.TurnosPeriodo, reporteMes.Finanzas)
	}

	// 8. Estados especiales: EXPIRADA, POR_VALIDAR (pendiente), RECHAZADA, CANCELADA sin pago,
	// CANCELADA con adelanto retenido, NO_SHOW con adelanto retenido, y reserva en papelera del jugador.
	// 8a. Reserva en papelera del jugador -> NO excluye los S/ 100 recibidos.
	exec(`UPDATE reservas SET papelera_jugador_at = NOW() WHERE id = $1`, reserva100)

	// 8b. EXPIRADA (S/ 80 cotizados, sin comprobante aprobado -> S/ 0).
	exec(`INSERT INTO reservas (
			complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente
		) VALUES (
			$1, $2, $3, 'APP', 'EXPIRADA',
			tstzrange('2026-12-14 10:00:00-05'::timestamptz, '2026-12-14 11:00:00-05'::timestamptz, '[)'),
			'2026-12-14 09:00:00-05'::timestamptz, 80, 80, 40, 40
		)`, venue, court, player)

	// 8c. RECHAZADA con comprobante RECHAZADO -> S/ 0.
	rechazadaID := id(`INSERT INTO reservas (
			complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente
		) VALUES (
			$1, $2, $3, 'APP', 'RECHAZADA',
			tstzrange('2026-12-14 11:00:00-05'::timestamptz, '2026-12-14 12:00:00-05'::timestamptz, '[)'),
			'2026-12-14 09:00:00-05'::timestamptz, 80, 80, 40, 40
		) RETURNING id`, venue, court, player)
	exec(`INSERT INTO comprobantes_pago (
			reserva_id, complejo_id, metodo_pago_id, estado_revision, monto_declarado, motivo_rechazo, validado_por, validado_at
		) VALUES ($1, $2, $3, 'RECHAZADO', 40, 'Captura ilegible', $4, '2026-12-14 09:15:00-05'::timestamptz)`,
		rechazadaID, venue, method, owner)

	// 8d. POR_VALIDAR con comprobante PENDIENTE de S/ 50 (> 30 min) -> S/ 0 recibidos, aparece en Atención.
	porValidarID := id(`INSERT INTO reservas (
			complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, por_validar_desde, precio_base, monto_total, monto_adelanto, saldo_pendiente
		) VALUES (
			$1, $2, $3, 'APP', 'POR_VALIDAR',
			tstzrange('2026-12-17 20:00:00-05'::timestamptz, '2026-12-17 21:00:00-05'::timestamptz, '[)'),
			'2026-12-16 18:00:00-05'::timestamptz, '2026-12-16 18:10:00-05'::timestamptz, 100, 100, 50, 50
		) RETURNING id`, venue, court, player)
	exec(`INSERT INTO comprobantes_pago (
			reserva_id, complejo_id, metodo_pago_id, estado_revision, monto_declarado
		) VALUES ($1, $2, $3, 'PENDIENTE', 50)`, porValidarID, venue, method)

	// 8e. CANCELADA tras adelanto aprobado (S/ 35 retenidos, saldo S/ 35 descartado) + NO_SHOW externo (S/ 45 retenidos).
	canceladaConPago := id(`INSERT INTO reservas (
			complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, cancelado_at, motivo_cancelacion, precio_base, monto_total, monto_adelanto, saldo_pendiente
		) VALUES (
			$1, $2, $3, 'APP', 'CANCELADA',
			tstzrange('2026-12-14 15:00:00-05'::timestamptz, '2026-12-14 16:00:00-05'::timestamptz, '[)'),
			'2026-12-13 10:00:00-05'::timestamptz, '2026-12-13 18:00:00-05'::timestamptz, 'Aviso jugador', 70, 70, 35, 35
		) RETURNING id`, venue, court, player)
	exec(`INSERT INTO comprobantes_pago (
			reserva_id, complejo_id, metodo_pago_id, estado_revision, monto_declarado, monto_conciliado, validado_por, validado_at
		) VALUES ($1, $2, $3, 'APROBADO', 35, 35, $4, '2026-12-13 10:05:00-05'::timestamptz)`,
		canceladaConPago, venue, method, owner)

	exec(`INSERT INTO reservas (
			complejo_id, cancha_id, origen, estado, cliente_externo_nombre, rango_horario,
			precio_base, monto_total, monto_adelanto, saldo_pendiente, created_at
		) VALUES (
			$1, $2, 'EXTERNA', 'NO_SHOW', 'Cliente NoShow',
			tstzrange('2026-12-14 17:00:00-05'::timestamptz, '2026-12-14 18:00:00-05'::timestamptz, '[)'),
			90, 90, 45, 45, '2026-12-13 12:00:00-05'::timestamptz
		)`, venue, court)

	conEspeciales := fetchDashboard(venue, "periodo=mes", http.StatusOK)
	reporteConEspeciales, err := svc.GetResumen(ctx, venue, "2026-12-01", "2026-12-16")
	if err != nil {
		t.Fatal(err)
	}
	// Total recibido = 100 (reserva100 en papelera) + 35 (cancelada con adelanto) + 45 (no-show) = 180.
	if conEspeciales.CobrosPeriodo.IngresosRecibidosTotal != 180 ||
		conEspeciales.TurnosPeriodo.IngresosConfirmadosTotal != 180 ||
		reporteConEspeciales.Finanzas.IngresosConfirmadosTotal != 180 ||
		conEspeciales.PorCobrar.TotalMonto != 0 ||
		conEspeciales.TurnosPeriodo.CanceladasConAdelanto != 2 {
		t.Fatalf("contabilización de estados especiales incorrecta: cobros=%+v turnos=%+v porCobrar=%+v reporte=%+v",
			conEspeciales.CobrosPeriodo, conEspeciales.TurnosPeriodo, conEspeciales.PorCobrar, reporteConEspeciales.Finanzas)
	}
	if conEspeciales.Operacion.Atencion.PorValidarCount != 1 ||
		conEspeciales.Operacion.Atencion.PorValidarDemoradasCount != 1 ||
		conEspeciales.Operacion.Atencion.PorValidarMontoDeclarado != 50 {
		t.Fatalf("comprobante pendiente POR_VALIDAR mal reportado en atención: %+v", conEspeciales.Operacion.Atencion)
	}

	// 10 y 11. Cambio de sede del mismo dueño y bloqueo ante sede ajena.
	sedeNorteRes := fetchDashboard(secondVenue, "periodo=historico", http.StatusOK)
	if sedeNorteRes.ComplejoID != secondVenue ||
		sedeNorteRes.CobrosHistorico.IngresosRecibidosTotal != 70 ||
		sedeNorteRes.PorCobrar.TotalMonto != 50 {
		t.Fatalf("cambio a segunda sede no aisló los importes (esperaba 70 recibidos y 50 por cobrar): %+v", sedeNorteRes)
	}
	fetchDashboard(foreignVenue, "periodo=historico", http.StatusForbidden)
}
