package reservas

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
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

	"github.com/jdpaz-sys/tessar-sports/backend/internal/db"
	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
	"github.com/jdpaz-sys/tessar-sports/backend/internal/modules/auth"
	"github.com/jdpaz-sys/tessar-sports/backend/internal/modules/complejos"
	"github.com/jdpaz-sys/tessar-sports/backend/internal/modules/geo"
	"github.com/jdpaz-sys/tessar-sports/backend/internal/modules/reportes"
)

func openPase2APostgres(t *testing.T, migracionesAdicionales ...string) (context.Context, *pgxpool.Pool) {
	t.Helper()
	dsn := os.Getenv("PASE2A_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requiere PASE2A_TEST_DATABASE_URL para PostgreSQL con PostGIS")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	t.Cleanup(cancel)
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("no se pudo conectar a la base de integración")
	}
	schema := pgx.Identifier{"pase2a_" + strings.ReplaceAll(uuid.NewString(), "-", "")}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		_ = conn.Close(ctx)
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		defer conn.Close(cleanupCtx)
		if _, err := conn.Exec(cleanupCtx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("no se pudo limpiar el esquema aislado: %v", err)
		}
	})
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("configuración de PostgreSQL de integración inválida")
	}
	config.ConnConfig.RuntimeParams["search_path"] = schema + ", public"
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal("no se pudo crear el pool de integración")
	}
	t.Cleanup(pool.Close)
	for _, file := range append([]string{
		"000001_init.up.sql",
		"000002_srs_v02.up.sql", "000002_srs_v02.up.sql",
		"000003_cero_reembolsos.up.sql", "000003_cero_reembolsos.up.sql",
		"000004_planes_cuotas_multicomplejo.up.sql",
		"000005_cuotas_recepcion_contacto.up.sql",
		"000006_multideporte_resenas_terminos.up.sql",
		"000007_autogestion_pago_saas_sunat.up.sql",
		"000008_papelera_jugador.up.sql",
		"000009_centro_notificaciones.up.sql",
	}, migracionesAdicionales...) {
		sql, err := os.ReadFile(filepath.Join("..", "..", "..", "migrations", file))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
	}
	return ctx, pool
}

func TestPase2APostgresReservaYRecepcion(t *testing.T) {
	ctx, pool := openPase2APostgres(t)
	repo := NewRepository(pool)

	id := func(sql string, args ...any) uuid.UUID {
		t.Helper()
		var out uuid.UUID
		if err := pool.QueryRow(ctx, sql, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	user := func(role, local string) uuid.UUID {
		return id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ($1, $2, 'test', 'Usuario de prueba', '987654321') RETURNING id`, role, local+"@example.test")
	}
	owner, player, other := user("DUENO", "owner"), user("JUGADOR", "player"), user("JUGADOR", "other")
	venue := id(`INSERT INTO complejos
		(dueno_id, slug, nombre, publicado, ubicacion, direccion_escrita, terminos_reserva, suscripcion_vence_at)
		VALUES ($1, 'srs', 'Complejo SRS', true, ST_GeogFromText('SRID=4326;POINT(-77.6 -11.1)'),
			'Dirección temporal', 'Términos', NOW() + interval '30 days') RETURNING id`, owner)
	court := id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Cancha 1', '7v7') RETURNING id`, venue)
	exec(`INSERT INTO horarios_atencion (complejo_id, dia_semana, minuto_apertura, minuto_cierre)
		SELECT $1, d, 0, 1440 FROM generate_series(0,6) d`, venue)
	exec(`INSERT INTO tarifas_franja (complejo_id, dia_semana, minuto_inicio, minuto_fin, precio_hora)
		SELECT $1, d, 0, 1440, 100 FROM generate_series(0,6) d`, venue)
	method := id(`INSERT INTO metodos_pago_complejo (complejo_id, tipo) VALUES ($1, 'YAPE') RETURNING id`, venue)
	now := time.Now().In(limaLocation)
	day, err := ParseFechaLima(now.AddDate(0, 0, 1).Format(time.DateOnly))
	if err != nil {
		t.Fatal(err)
	}
	start := day.Add(15 * time.Hour)
	newBooking := func() CreateHoldTxOutput {
		t.Helper()
		out, err := repo.CreateHoldTx(ctx, CreateHoldTxInput{ComplejoID: venue, CanchaID: court, JugadorID: player,
			Inicio: start, Fin: start.Add(time.Hour)})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	view := func() disponibilidadUnificadaResponse {
		t.Helper()
		out, err := NewDisponibilidadUnificada(pool, nil).query(ctx, disponibilidadFiltro{Dia: day, Minuto: 15 * 60,
			Duracion: 60, Modalidad: "7v7", Buscar: "srs"})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}

	if result := view(); len(result.Disponibles) != 1 {
		t.Fatalf("horario libre no listado: %+v", result)
	}
	// El precio aceptado por el jugador se contrasta dentro de la transacción real.
	stale := CreateHoldTxInput{ComplejoID: venue, CanchaID: court, JugadorID: player,
		Inicio: start, Fin: start.Add(time.Hour), ImportesEsperados: &ImportesEsperados{MontoTotal: 99, MontoAdelanto: 0}}
	if _, err := repo.CreateHoldTx(ctx, stale); !errors.Is(err, ErrPriceChanged) {
		t.Fatalf("precio desactualizado: %v", err)
	}
	if result := view(); len(result.Disponibles) != 1 {
		t.Fatal("la cotización desactualizada consumió disponibilidad")
	}
	onsite := newBooking()
	if onsite.Reserva.Estado != EstadoPorValidar || onsite.Reserva.MontoAdelanto != 0 || onsite.Reserva.SaldoPendiente != 100 ||
		!onsite.Reserva.HoldExpiraAt.IsZero() {
		t.Fatalf("reserva en recinto incorrecta: %+v", onsite.Reserva)
	}
	if result := view(); len(result.Disponibles) != 0 || len(result.Sugerencias) != 1 {
		t.Fatalf("horario ocupado no sugirió opción: %+v", result)
	}
	if _, err := repo.AprobarComprobanteTx(ctx, venue, onsite.Reserva.ID, owner, uuid.NewString()); err != nil {
		t.Fatalf("aprobar sin adelanto: %v", err)
	}
	if _, err := repo.CheckinReservaTx(ctx, venue, onsite.Reserva.ID, owner, "EFECTIVO"); !errors.Is(err, ErrCheckinTemprano) {
		t.Fatalf("check-in anticipado: %v", err)
	}
	if _, err := repo.MarkNoShowTx(ctx, venue, onsite.Reserva.ID, owner, ""); !errors.Is(err, ErrNoShowFueraVentana) {
		t.Fatalf("no-show anticipado: %v", err)
	}
	if canceled, err := repo.AvisarNoAsistenciaTx(ctx, player, onsite.Reserva.ID, ""); err != nil ||
		canceled.Estado != EstadoCancelada || canceled.ReembolsoPendiente {
		t.Fatalf("aviso de inasistencia: %+v %v", canceled, err)
	}
	if result := view(); len(result.Disponibles) != 1 {
		t.Fatalf("el aviso no liberó el horario: %+v", result)
	}

	closedBooking := func(minus time.Duration, fullyPaid bool) uuid.UUID {
		t.Helper()
		deposit := 0
		if fullyPaid {
			deposit = 100
		}
		end := now.Add(-minus)
		return id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente)
			VALUES ($1, $2, $3, 'APP', 'CONFIRMADA', tstzrange($4, $5, '[)'), NOW(), 100, 100, $6::numeric, 100 - $6::numeric)
			RETURNING id`, venue, court, player, end.Add(-30*time.Minute), end, deposit)
	}
	if _, err := repo.MarkNoShowTx(ctx, venue, closedBooking(49*time.Hour, false), owner, ""); !errors.Is(err, ErrNoShowFueraVentana) {
		t.Fatalf("no-show fuera de 48 horas: %v", err)
	}
	if _, err := repo.MarkNoShowTx(ctx, venue, closedBooking(time.Hour, true), owner, ""); err != nil {
		t.Fatal(err)
	}
	for i := 2; i <= 6; i++ {
		booking := closedBooking(time.Duration(i)*time.Hour, false)
		if _, err := repo.MarkNoShowTx(ctx, venue, booking, owner, ""); err != nil {
			t.Fatal(err)
		}
		if _, err := repo.MarkNoShowTx(ctx, venue, booking, owner, ""); !errors.Is(err, ErrInvalidReservaState) {
			t.Fatalf("no-show repetido: %v", err)
		}
	}
	var faults, notices int
	if err := pool.QueryRow(ctx, `SELECT faltas_count, (SELECT count(*) FROM notificaciones
		WHERE tipo = 'FALTAS_UMBRAL') FROM jugador_faltas_complejo WHERE jugador_id = $1 AND complejo_id = $2`, player, venue).
		Scan(&faults, &notices); err != nil || faults != 5 || notices != 1 {
		t.Fatalf("faltas=%d avisos=%d err=%v", faults, notices, err)
	}

	exec(`UPDATE complejos SET exigir_adelanto_si_4_faltas = true, valor_adelanto = 100 WHERE id = $1`, venue)
	stale.ImportesEsperados = &ImportesEsperados{MontoTotal: 100, MontoAdelanto: 0}
	if _, err := repo.CreateHoldTx(ctx, stale); !errors.Is(err, ErrPriceChanged) {
		t.Fatalf("adelanto desactualizado: %v", err)
	}
	hold := newBooking()
	if hold.Reserva.Estado != EstadoPendientePago || hold.Reserva.MontoAdelanto != 100 || hold.Reserva.SaldoPendiente != 0 {
		t.Fatalf("adelanto por faltas incorrecto: %+v", hold.Reserva)
	}
	comp := RegisterComprobanteParams{ComprobanteID: uuid.New(), ReservaID: hold.Reserva.ID, JugadorID: player,
		MetodoPagoID: method, CodigoOperacion: "op-de-prueba", MontoDeclarado: 99.99, EvidenciaStorageKey: "test/voucher.png"}
	if _, err := repo.RegisterComprobanteTx(ctx, comp); !errors.Is(err, ErrMontoNoConciliado) {
		t.Fatalf("monto distinto aceptado o error inesperado: %v", err)
	}
	comp.MontoDeclarado = 100
	if _, err := repo.RegisterComprobanteTx(ctx, comp); err != nil {
		t.Fatal(err)
	}
	// Ambos montos deben coincidir entre sí, aunque difieran del adelanto de la reserva.
	const updateComprobanteMonto = `UPDATE comprobantes_pago
		SET monto_declarado = $2::numeric, monto_conciliado = $2::numeric WHERE id = $1`
	exec(updateComprobanteMonto, comp.ComprobanteID, 99.99)
	if _, err := repo.AprobarComprobanteTx(ctx, venue, hold.Reserva.ID, owner, uuid.NewString()); !errors.Is(err, ErrMontoNoConciliado) {
		t.Fatalf("aprobar con monto adulterado: %v", err)
	}
	exec(updateComprobanteMonto, comp.ComprobanteID, 100.0)
	if _, err := repo.AprobarComprobanteTx(ctx, venue, hold.Reserva.ID, owner, uuid.NewString()); err != nil {
		t.Fatal(err)
	}
	exec(`UPDATE reservas SET rango_horario = tstzrange(NOW() - interval '1 minute', NOW() + interval '59 minutes', '[)')
		WHERE id = $1`, hold.Reserva.ID)
	detail, err := repo.CheckinReservaTx(ctx, venue, hold.Reserva.ID, owner, "")
	if err != nil || detail.Estado != EstadoCompletada || detail.MetodoPagoSaldo != nil || detail.SaldoPagadoAt != nil {
		t.Fatalf("check-in pagado 100%%: lugar=%s, %v", detail.Estado, err)
	}

	for _, avisoJugador := range []bool{true, false} {
		paid := newBooking()
		comp.ReservaID, comp.ComprobanteID, comp.CodigoOperacion = paid.Reserva.ID, uuid.New(), uuid.NewString()
		if _, err := repo.RegisterComprobanteTx(ctx, comp); err != nil {
			t.Fatal(err)
		}
		if _, err := repo.AprobarComprobanteTx(ctx, venue, paid.Reserva.ID, owner, uuid.NewString()); err != nil {
			t.Fatal(err)
		}
		if avisoJugador {
			cancelada, err := repo.AvisarNoAsistenciaTx(ctx, player, paid.Reserva.ID, "")
			if err != nil || cancelada.Estado != EstadoCancelada || cancelada.ReembolsoPendiente {
				t.Fatalf("aviso con adelanto aprobado: %+v %v", cancelada, err)
			}
			var faltasActuales, avisosComplejo int
			err = pool.QueryRow(ctx, `SELECT faltas_count, (SELECT count(*) FROM notificaciones
				WHERE reserva_id = $1 AND usuario_id = $2 AND tipo = 'RESERVA_CANCELADA')
				FROM jugador_faltas_complejo WHERE jugador_id = $3 AND complejo_id = $4`,
				paid.Reserva.ID, owner, player, venue).Scan(&faltasActuales, &avisosComplejo)
			if err != nil || faltasActuales != faults || avisosComplejo != 1 {
				t.Fatalf("aviso: faltas=%d, notificaciones=%d, error=%v", faltasActuales, avisosComplejo, err)
			}
		} else {
			cancelada, err := repo.CancelReservaDuenoTx(ctx, venue, paid.Reserva.ID, owner, "Motivo de prueba")
			if err != nil || cancelada.Estado != EstadoCancelada || cancelada.ReembolsoPendiente {
				t.Fatalf("cancelación del dueño con adelanto aprobado: %+v %v", cancelada, err)
			}
		}
		if result := view(); len(result.Disponibles) != 1 {
			t.Fatalf("la cancelación no liberó el horario: %+v", result)
		}
	}

	for i := 0; i < 5; i++ {
		_, err := repo.UpsertPushSubscription(ctx, player, UpsertPushSubscriptionInput{
			Endpoint: fmt.Sprintf("https://fcm.googleapis.com/%d", i), P256dh: "test", Auth: "test",
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	route := chi.NewRouter()
	NewHandler(NewService(repo, nil, nil), nil, nil).RegisterAuthenticatedRoutes(route)
	req := httptest.NewRequest(http.MethodPost, "/push-subscriptions", strings.NewReader(
		`{"endpoint":"https://fcm.googleapis.com/sixth","p256dh":"test","auth":"test"}`))
	req = req.WithContext(apphttp.WithAuthUser(ctx, apphttp.AuthUser{UserID: player, Rol: apphttp.RoleJugador}))
	w := httptest.NewRecorder()
	route.ServeHTTP(w, req)
	if w.Code != 422 || !strings.Contains(w.Body.String(), "PUSH_SUBSCRIPTION_LIMIT") {
		t.Fatalf("sexta suscripción: %d %s", w.Code, w.Body.String())
	}
	if _, err := repo.UpsertPushSubscription(ctx, other, UpsertPushSubscriptionInput{
		Endpoint: "https://fcm.googleapis.com/0", P256dh: "test", Auth: "test",
	}); !errors.Is(err, ErrPushEndpointConflict) {
		t.Fatalf("endpoint reasignado o error inesperado: %v", err)
	}

	authRepo := auth.NewRepository(pool)
	h := auth.NewHandler(auth.NewService(authRepo, nil, "secreto de integración con más de 32 caracteres", time.Minute, time.Hour), nil, nil)
	mux := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(string) (apphttp.AuthUser, error) {
			return apphttp.AuthUser{UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &venue}, nil
		},
		TenantChecker: apphttp.NewPostgresTenantChecker(pool),
		MountDueno:    func(r chi.Router) { h.RegisterRecepcionistasRoutes(r, authRepo) },
	})
	var wg sync.WaitGroup
	statuses := make(chan int, 3)
	for i := 0; i < cap(statuses); i++ {
		wg.Go(func() {
			data, _ := json.Marshal(map[string]string{
				"email": fmt.Sprintf("recepcion-%d@example.test", i), "password": "ContraseñaPrueba2026!",
				"nombre_completo": "Recepción prueba", "telefono": "987654321",
			})
			r := httptest.NewRequest(http.MethodPost, "/api/v1/dueno/recepcionistas", strings.NewReader(string(data))).WithContext(ctx)
			r.Header.Set("Authorization", "Bearer owner")
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, r)
			statuses <- w.Code
		})
	}
	wg.Wait()
	close(statuses)
	counts := make(map[int]int)
	for status := range statuses {
		counts[status]++
	}
	if counts[201] != 2 || counts[422] != 1 {
		t.Fatalf("altas concurrentes: %v", counts)
	}
	staffID := id(`SELECT usuario_id FROM recepcionistas_complejo WHERE complejo_id = $1 ORDER BY usuario_id LIMIT 1`, venue)
	foreign := uuid.New()
	reservasHandler := NewHandler(NewService(repo, nil, nil), nil, nil)
	staffRouter := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			switch token {
			case "jugador":
				return apphttp.AuthUser{UserID: player, Rol: apphttp.RoleJugador}, nil
			case "otra-sede":
				return apphttp.AuthUser{UserID: staffID, Rol: apphttp.RoleRecepcionista, ComplejoID: &foreign}, nil
			case "owner":
				return apphttp.AuthUser{UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &venue}, nil
			}
			return apphttp.AuthUser{UserID: staffID, Rol: apphttp.RoleRecepcionista, ComplejoID: &venue}, nil
		},
		TenantChecker:      apphttp.NewPostgresTenantChecker(pool),
		MountDueno:         reservasHandler.RegisterDuenoRoutes,
		MountRecepcionista: reservasHandler.RegisterRecepcionistaRoutes,
	})
	mark := func(booking uuid.UUID) int {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/recepcionista/reservas/"+booking.String()+"/no-show", nil).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer staff")
		w := httptest.NewRecorder()
		staffRouter.ServeHTTP(w, req)
		return w.Code
	}
	if status := mark(closedBooking(50*time.Hour, false)); status != 422 {
		t.Fatalf("no-show fuera de ventana por recepción: %d", status)
	}
	booking := closedBooking(8*time.Hour, false)
	if status := mark(booking); status != 200 {
		t.Fatalf("no-show por recepción: %d", status)
	}
	if status := mark(booking); status != 409 {
		t.Fatalf("no-show repetido por recepción: %d", status)
	}
	var actorRole string
	if err := pool.QueryRow(ctx, `SELECT actor_rol FROM reserva_auditoria
		WHERE reserva_id = $1 AND estado_nuevo = 'NO_SHOW' AND actor_id = $2`, booking, staffID).
		Scan(&actorRole); err != nil || actorRole != "RECEPCIONISTA" {
		t.Fatalf("actor de auditoría: %q, %v", actorRole, err)
	}

	for i, state := range []string{"CONFIRMADA", "NO_SHOW", "COMPLETADA", "CANCELADA"} {
		slot := day.Add(time.Duration(i+1) * time.Hour)
		exec(`INSERT INTO reservas (complejo_id, cancha_id, origen, cliente_externo_nombre, estado, rango_horario,
			precio_base, monto_total, monto_adelanto, saldo_pendiente, saldo_pagado_at)
			VALUES ($1::uuid, $2::uuid, 'EXTERNA', 'Cliente prueba', $3::varchar,
				tstzrange($4::timestamptz, $5::timestamptz, '[)'),100,100,25,75,
				CASE WHEN $3::varchar = 'COMPLETADA' THEN NOW() END)`,
			venue, court, state, slot, slot.Add(time.Hour))
	}
	exec(`INSERT INTO reservas (complejo_id, cancha_id, origen, motivo_bloqueo, estado, rango_horario,
		precio_base, monto_total, monto_adelanto, saldo_pendiente)
		VALUES ($1,$2,'BLOQUEO_MANTENIMIENTO','Prueba','CONFIRMADA',tstzrange($3::timestamptz, $4::timestamptz, '[)'),100,100,25,75)`,
		venue, court, day.Add(7*time.Hour), day.Add(8*time.Hour))
	web := id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
		terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente, saldo_pagado_at)
		VALUES ($1,$2,$3,'APP','COMPLETADA',tstzrange($4::timestamptz, $5::timestamptz, '[)'),NOW(),100,100,40,60,NOW()) RETURNING id`,
		venue, court, player, day.Add(9*time.Hour), day.Add(10*time.Hour))
	exec(`INSERT INTO comprobantes_pago (reserva_id, complejo_id, metodo_pago_id, estado_revision, monto_declarado, monto_conciliado)
		VALUES ($1,$2,$3,'APROBADO',40,40), ($1,$2,$3,'PENDIENTE',20,20)`, web, venue, method)

	totalExterno, adelantoExterno := 150.0, 125.0
	external, err := repo.CreateExternaTx(ctx, CreateExternaTxInput{
		ComplejoID: venue, CanchaID: court, DuenoUserID: owner,
		Inicio: day.Add(11 * time.Hour), Fin: day.Add(12 * time.Hour), ClienteExternoNombre: "Cliente",
		MontoTotalOverride: &totalExterno, MontoAdelanto: &adelantoExterno, CodigoQR: uuid.NewString(),
	})
	if err != nil {
		t.Fatal(err)
	}
	reprogramada, err := repo.ReprogramarDuenoTx(ctx, ReprogramarTxInput{
		ReservaID: external.ID, ComplejoID: &venue, IsDueno: true, ActorID: owner,
		NuevoInicio: day.Add(12 * time.Hour), NuevoFin: day.Add(13 * time.Hour),
	})
	if err != nil || reprogramada.MontoAdelanto != 100 || reprogramada.SaldoPendiente != 0 || reprogramada.ReembolsoPendiente {
		t.Fatalf("reprogramación de externa con adelanto mayor al nuevo total: %+v %v", reprogramada, err)
	}

	finance, err := reportes.NewRepository(pool).GetPeriodoAggregates(ctx, venue, day, day.AddDate(0, 0, 1))
	if err != nil {
		t.Fatal(err)
	}
	if got := finance.Finanzas; got.IngresosConfirmadosTotal != 600 || got.AdelantosCobrados != 465 ||
		got.SaldosCobrados != 135 || got.SaldosPendientesPorCobrar != 75 || got.ReembolsosPendientesCount != 0 {
		t.Fatalf("finanzas conciliadas inesperadas: %+v", got)
	}

	// Tres franjas libres compiten por los dos holds del mismo jugador.
	type intento struct {
		id  uuid.UUID
		err error
	}
	intentos := make(chan intento, 3)
	for i := range 3 {
		go func() {
			inicio := start.Add(time.Duration(i) * time.Hour)
			out, err := repo.CreateHoldTx(ctx, CreateHoldTxInput{ComplejoID: venue, CanchaID: court,
				JugadorID: player, Inicio: inicio, Fin: inicio.Add(time.Hour)})
			intentos <- intento{out.Reserva.ID, err}
		}()
	}
	var holds []uuid.UUID
	for range 3 {
		result := <-intentos
		if result.err == nil {
			holds = append(holds, result.id)
		} else if !errors.Is(result.err, ErrTooManyActiveHolds) {
			t.Fatal(result.err)
		}
	}
	if len(holds) != 2 {
		t.Fatalf("holds concurrentes admitidos: %d", len(holds))
	}
	if err := repo.SetReservaPapeleraJugador(ctx, player, holds[0], true); !errors.Is(err, ErrInvalidReservaState) {
		t.Fatalf("ocultar hold activo: %v", err)
	}
	cancelHold := func(id uuid.UUID) {
		t.Helper()
		if _, err := repo.CancelReservaJugadorTx(ctx, player, id, "Prueba de abandono"); err != nil {
			t.Fatal(err)
		}
		var avisos int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM notificaciones WHERE reserva_id=$1
			AND usuario_id=$2 AND tipo='RESERVA_CANCELADA'`, id, owner).Scan(&avisos); err != nil || avisos != 0 {
			t.Fatalf("avisos al dueño=%d error=%v", avisos, err)
		}
	}
	for _, id := range holds {
		cancelHold(id)
	}
	cancelHold(newBooking().Reserva.ID)
	expired := newBooking().Reserva.ID
	exec(`UPDATE reservas SET hold_expira_at=now()-interval '1 minute' WHERE id=$1`, expired)
	if n, err := repo.ExpireStaleHolds(ctx, 10); err != nil || n != 1 {
		t.Fatalf("vencimiento de hold: %d, %v", n, err)
	}
	if err := repo.SetReservaPapeleraJugador(ctx, other, holds[0], true); !errors.Is(err, ErrReservaForbidden) {
		t.Fatalf("ocultar reserva ajena: %v", err)
	}
	if err := repo.SetReservaPapeleraJugador(ctx, player, holds[0], true); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.LimpiarHistorialJugador(ctx, player); err != nil {
		t.Fatal(err)
	}
	exec(`UPDATE reservas SET papelera_jugador_at=now()-interval '4 days' WHERE jugador_id=$1
		AND papelera_jugador_at IS NOT NULL`, player)
	exec(`INSERT INTO reservas_abandonadas_resumen VALUES ($1, CURRENT_DATE, 7, 3)`, venue)
	// Una instantánea completa detecta pérdidas o alteraciones de cualquier fila,
	// incluidos actores, importes y agregados anteriores a esta política.
	snapshot := func() string {
		t.Helper()
		var value string
		err := pool.QueryRow(ctx, `SELECT jsonb_build_array(
			(SELECT jsonb_agg(r ORDER BY id) FROM reservas r),
			(SELECT jsonb_agg(a ORDER BY id) FROM reserva_auditoria a),
			(SELECT jsonb_agg(c ORDER BY id) FROM comprobantes_pago c),
			(SELECT jsonb_agg(s ORDER BY complejo_id,dia) FROM reservas_abandonadas_resumen s))::text`).Scan(&value)
		if err != nil {
			t.Fatal(err)
		}
		return value
	}
	before := snapshot()
	storage, err := db.NewLocalFileStorage(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	results := make(chan error, 4)
	for range cap(results) {
		go func() { results <- repo.aplicarRetencion(ctx, storage, 2) }()
	}
	for range cap(results) {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	if err := repo.aplicarRetencion(ctx, storage, 2); err != nil {
		t.Fatal(err)
	}
	if before != snapshot() {
		t.Fatal("la retención alteró reservas, auditoría, comprobantes o contadores")
	}
	hist, _, err := repo.ListDuenoReservas(ctx, venue, DuenoReservasQueryParams{Historial: true, Limit: 100})
	if err != nil {
		t.Fatal(err)
	}
	seen := map[uuid.UUID]DuenoReservaItem{}
	for _, r := range hist {
		seen[r.ID] = r
	}
	if seen[holds[0]].Estado != EstadoCancelada || seen[expired].Estado != EstadoExpirada || seen[onsite.Reserva.ID].Estado != EstadoCancelada ||
		seen[web].SaldoPagadoAt == nil || seen[web].MontoAdelanto != 40 || seen[web].SaldoPendiente != 60 {
		t.Fatal("historial del dueño incompleto")
	}
	items, _, _, err := repo.ListJugadorReservas(ctx, player, ListJugadorReservasFilter{Papelera: true, Limit: 100})
	if err != nil || len(items) == 0 {
		t.Fatalf("papelera: %v", err)
	}
	for _, item := range items {
		if item.PapeleraAt == nil || item.PapeleraEliminaAt != nil {
			t.Fatalf("plazo inesperado: %v", item.ID)
		}
	}
	if _, total, _, err := repo.ListJugadorReservas(ctx, player, ListJugadorReservasFilter{Estado: EstadoCancelada, Limit: 100}); err != nil || total != 0 {
		t.Fatalf("visibles antes de restaurar=%d error=%v", total, err)
	}
	for range 2 {
		if err := repo.SetReservaPapeleraJugador(ctx, player, holds[0], false); err != nil {
			t.Fatal(err)
		}
	}
	items, _, _, err = repo.ListJugadorReservas(ctx, player, ListJugadorReservasFilter{Estado: EstadoCancelada, Limit: 100})
	if err != nil || len(items) != 1 || items[0].ID != holds[0] || items[0].Estado != EstadoCancelada {
		t.Fatalf("restauración inesperada: %+v %v", items, err)
	}
	_, err = repo.CreateHoldTx(ctx, CreateHoldTxInput{ComplejoID: venue, CanchaID: court,
		JugadorID: player, Inicio: start, Fin: start.Add(time.Hour)})
	var cooldown *HoldCooldownError
	if !errors.As(err, &cooldown) || cooldown.RetryAfter <= 0 || cooldown.RetryAfter > 15*time.Minute {
		t.Fatalf("enfriamiento tras cuatro abandonos: %v", err)
	}

	t.Run("T43LlegadaCobroEHistorial", func(t *testing.T) {
		// El flujo combinado anterior sigue admitiendo el saldo completo sin adelanto.
		combined := closedBooking(126*time.Hour, false)
		got, err := repo.CheckinReservaTx(ctx, venue, combined, owner, "EFECTIVO")
		if err != nil || got.Estado != EstadoCompletada || got.SaldoPagadoAt == nil || got.ResponsableCobro == nil || got.SaldoPendiente != 100 || got.AdelantoRecibido != 0 {
			t.Fatalf("llegada y cobro: %+v %v", got, err)
		}
		for _, estado := range []string{EstadoCancelada, EstadoExpirada, EstadoRechazada, EstadoNoShow} {
			exec(`UPDATE reservas SET estado=$2 WHERE id=$1`, combined, estado)
			if _, err := repo.CheckinReservaTx(ctx, venue, combined, owner, ""); !errors.Is(err, ErrInvalidReservaState) {
				t.Fatalf("llegada en %s: %v", estado, err)
			}
		}
		courtReception := id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Cancha recepción', '7v7') RETURNING id`, venue)
		qr := uuid.NewString()
		startReception := now.Add(15 * time.Minute).Truncate(time.Microsecond)
		booking := id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente, codigo_qr)
			VALUES ($1,$2,$3,'APP','CONFIRMADA',tstzrange($4,$5,'[)'),NOW(),100,100,60,40,$6) RETURNING id`,
			venue, courtReception, player, startReception, startReception.Add(time.Hour), qr)
		exec(`INSERT INTO comprobantes_pago (reserva_id,complejo_id,metodo_pago_id,estado_revision,monto_declarado,monto_conciliado)
              VALUES ($1,$2,$3,'APROBADO',60,60),($1,$2,$3,'PENDIENTE',20,20)`, booking, venue, method)
		const lista = "/api/v1/recepcionista/reservas"
		detalle := lista + "/" + booking.String()
		cobrar := detalle + "/cobrar-saldo"
		request := func(method, path, token, body string) *httptest.ResponseRecorder {
			req := httptest.NewRequest(method, path, strings.NewReader(body)).WithContext(ctx)
			req.Header.Set("Authorization", "Bearer "+token)
			w := httptest.NewRecorder()
			staffRouter.ServeHTTP(w, req)
			return w
		}
		readDetail := func(w *httptest.ResponseRecorder) DuenoReservaDetail {
			t.Helper()
			var env struct{ Data DuenoReservaDetail }
			if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &env) != nil {
				t.Fatalf("detalle HTTP: %d %s", w.Code, w.Body.String())
			}
			return env.Data
		}
		if _, err := repo.GetDuenoReservaByQR(ctx, foreign, qr); !errors.Is(err, ErrReservaNotFound) {
			t.Fatalf("QR de otra sede: %v", err)
		}
		if _, err := repo.CheckinReservaTx(ctx, foreign, booking, staffID, ""); !errors.Is(err, ErrReservaNotFound) {
			t.Fatalf("llegada de otra sede: %v", err)
		}
		if _, err := repo.CobrarSaldoTx(ctx, venue, booking, staffID, "YAPE"); !errors.Is(err, ErrInvalidReservaState) {
			t.Fatalf("cobro antes de llegada: %v", err)
		}
		ficha := readDetail(request(http.MethodGet, lista+"/qr/"+qr, "staff", ""))
		if ficha.SaldoPorCobrar != 40 || ficha.SaldoCobrado != 0 || ficha.MontoTotal != 100 || ficha.AdelantoRecibido != 60 {
			t.Fatalf("QR antes de llegada: %+v", ficha)
		}
		arrived := readDetail(request(http.MethodPost, detalle+"/checkin", "staff", ""))
		if arrived.CheckinAt == nil || arrived.ResponsableLlegada == nil || arrived.SaldoPagadoAt != nil ||
			arrived.MetodoPagoSaldo != nil || arrived.AdelantoRecibido != 60 || arrived.SaldoPorCobrar != 40 || arrived.SaldoCobrado != 0 {
			t.Fatalf("llegada con saldo abierto: %+v", arrived)
		}
		if _, err := repo.CheckinReservaTx(ctx, venue, booking, staffID, "YAPE"); !errors.Is(err, ErrInvalidReservaState) {
			t.Fatalf("llegada repetida: %v", err)
		}
		if err := repo.SetReservaPapeleraJugador(ctx, player, booking, true); err != nil {
			t.Fatal(err)
		}
		verify := func(pendiente, cobrado float64) {
			t.Helper()
			agg, err := reportes.NewRepository(pool).GetPeriodoTotals(ctx, venue, startReception, startReception.Add(time.Microsecond))
			if err != nil || agg.Finanzas.IngresosConfirmadosTotal != 60+cobrado || agg.Finanzas.AdelantosCobrados != 60 ||
				agg.Finanzas.SaldosPendientesPorCobrar != pendiente || agg.Finanzas.SaldosCobrados != cobrado {
				t.Fatalf("reporte: %+v %v", agg.Finanzas, err)
			}
		}
		verify(40, 0)
		fecha := arrived.Inicio.Format(time.DateOnly)
		agenda := lista + "?fecha_desde=" + fecha + "&fecha_hasta=" + fecha
		for _, caso := range []struct {
			path, token string
			presente    bool
		}{
			{agenda, "staff", false},
			{agenda + "&incluir_llegadas=true", "staff", true},
			{agenda + "&incluir_llegadas=true", "otra-sede", false},
		} {
			w := request(http.MethodGet, caso.path, caso.token, "")
			if w.Code != http.StatusOK || strings.Contains(w.Body.String(), booking.String()) != caso.presente {
				t.Fatalf("agenda (%s, %s): %d %s", caso.path, caso.token, w.Code, w.Body.String())
			}
		}
		if w := request(http.MethodGet, lista+"?incluir_llegadas=true", "staff", ""); w.Code != http.StatusBadRequest {
			t.Fatalf("agenda sin fecha: %d %s", w.Code, w.Body.String())
		}
		recuperada := readDetail(request(http.MethodGet, detalle, "staff", ""))
		if recuperada.CheckinAt == nil || !recuperada.CheckinAt.Equal(*arrived.CheckinAt) ||
			recuperada.SaldoPagadoAt != nil || recuperada.SaldoPorCobrar != 40 {
			t.Fatalf("recuperación por ID: %+v", recuperada)
		}
		for token, status := range map[string]int{"otra-sede": http.StatusNotFound, "jugador": http.StatusForbidden} {
			if w := request(http.MethodGet, detalle, token, ""); w.Code != status {
				t.Fatalf("detalle con %s: %d %s", token, w.Code, w.Body.String())
			}
			if w := request(http.MethodPost, cobrar, token, `{"metodo_pago_saldo":"EFECTIVO"}`); w.Code != status {
				t.Fatalf("cobro con %s: %d %s", token, w.Code, w.Body.String())
			}
		}
		var llegadas, cobros int
		if err := pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE accion='CHECKIN_COMPLETADO'),
			count(*) FILTER (WHERE accion='SALDO_COBRADO') FROM reserva_auditoria WHERE reserva_id=$1`, booking).
			Scan(&llegadas, &cobros); err != nil || llegadas != 1 || cobros != 0 {
			t.Fatalf("auditoría antes de cobrar: llegadas=%d cobros=%d %v", llegadas, cobros, err)
		}
		post := func(body string) int {
			return request(http.MethodPost, cobrar, "staff", body).Code
		}
		if code := post(`{}`); code != 400 {
			t.Fatalf("método obligatorio: %d", code)
		}
		results := make(chan int, 4)
		for range cap(results) {
			go func() { results <- post(`{"metodo_pago_saldo":"EFECTIVO"}`) }()
		}
		for range cap(results) {
			if code := <-results; code != 200 {
				t.Fatalf("reintento cobro: %d", code)
			}
		}
		if code := post(`{"metodo_pago_saldo":"YAPE"}`); code != 409 {
			t.Fatalf("cambio de método: %d", code)
		}
		verify(0, 40)
		actual := readDetail(request(http.MethodGet, "/api/v1/dueno/reservas/"+booking.String(), "owner", ""))
		if actual.SaldoPagadoAt == nil || actual.ResponsableCobro == nil || actual.MetodoPagoSaldo == nil ||
			*actual.MetodoPagoSaldo != "EFECTIVO" || actual.CheckinAt == nil || !actual.CheckinAt.Equal(*arrived.CheckinAt) ||
			actual.SaldoPendiente != 40 || actual.SaldoPorCobrar != 0 || actual.SaldoCobrado != 40 || actual.AdelantoRecibido != 60 {
			t.Fatalf("detalle final: %+v", actual)
		}
		var n int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM reserva_auditoria WHERE reserva_id=$1 AND accion='SALDO_COBRADO' AND actor_id=$2 AND actor_rol='RECEPCIONISTA'`, booking, staffID).Scan(&n); err != nil || n != 1 {
			t.Fatalf("auditoría de cobro: %d %v", n, err)
		}
		var avisosLlegada, avisosCobro int
		if err := pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE tipo=$3), count(*) FILTER (WHERE tipo=$4)
			FROM notificaciones WHERE reserva_id=$1 AND usuario_id=$2`, booking, player, NotifLlegadaRegistrada, NotifCobroEnCancha).
			Scan(&avisosLlegada, &avisosCobro); err != nil || avisosLlegada != 1 || avisosCobro != 1 {
			t.Fatalf("avisos al jugador: llegada=%d cobro=%d error=%v", avisosLlegada, avisosCobro, err)
		}
	})

}

func TestFaseB3PostgresMultideporteResenasRankingYTerminos(t *testing.T) {
	ctx, pool := openPase2APostgres(t)

	id := func(sql string, args ...any) uuid.UUID {
		t.Helper()
		var out uuid.UUID
		if err := pool.QueryRow(ctx, sql, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}

	owner := id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
		VALUES ('DUENO', 'dueno-b3@example.test', 'test', 'Dueño B3', '987654321') RETURNING id`)
	otherPlayer := id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
		VALUES ('JUGADOR', 'otro-b3@example.test', 'test', 'Pedro Gómez', '987654322') RETURNING id`)

	createVenue := func(slug, nombre string) uuid.UUID {
		v := id(`INSERT INTO complejos
			(dueno_id, slug, nombre, publicado, ubicacion, direccion_escrita, terminos_reserva, suscripcion_vence_at)
			VALUES ($1, $2, $3, true, ST_GeogFromText('SRID=4326;POINT(-77.606 -11.106)'),
				'Av. Grau 100', 'Términos del complejo', NOW() + interval '30 days') RETURNING id`, owner, slug, nombre)
		exec(`INSERT INTO horarios_atencion (complejo_id, dia_semana, minuto_apertura, minuto_cierre)
			SELECT $1, d, 0, 1440 FROM generate_series(0,6) d`, v)
		exec(`INSERT INTO tarifas_franja (complejo_id, dia_semana, minuto_inicio, minuto_fin, precio_hora)
			SELECT $1, d, 0, 1440, 80 FROM generate_series(0,6) d`, v)
		exec(`INSERT INTO metodos_pago_complejo (complejo_id, tipo) VALUES ($1, 'YAPE')`, v)
		return v
	}

	venueTop := createVenue("complejo-top-b3", "Complejo Top B3")
	venueUna := createVenue("complejo-una-b3", "Complejo Una B3")
	venueCero := createVenue("complejo-cero-b3", "Complejo Cero B3")

	// 1. Multi-deporte libre + ARENA en complejos, geo y disponibilidad_unificada
	complejosSvc := complejos.NewService(complejos.NewRepository(pool))
	var voleyPlayaCourt uuid.UUID
	for _, spec := range []struct{ mod, sup string }{
		{"VOLEY", "LOZA"},
		{"VOLEY_PLAYA", "ARENA"},
		{"FUTSAL", "PARQUET"},
		{"BASQUET", "PARQUET"},
		{"PADEL", "SINTETICO"},
		{"MULTIDEPORTIVA", "ARENA"},
	} {
		created, err := complejosSvc.CreateCancha(ctx, venueTop, complejos.CreateCanchaRequest{
			Nombre:     "Cancha " + spec.mod,
			Modalidad:  strings.ToLower(spec.mod),
			Superficie: strings.ToLower(spec.sup),
		})
		if err != nil {
			t.Fatalf("CreateCancha(%s, %s): %v", spec.mod, spec.sup, err)
		}
		if created.Modalidad != spec.mod || created.Superficie != spec.sup {
			t.Fatalf("persistencia canónica inesperada: %+v", created)
		}
		if spec.mod == "VOLEY_PLAYA" {
			voleyPlayaCourt = created.ID
		}
	}
	courtUna := id(`INSERT INTO canchas (complejo_id, nombre, modalidad, superficie)
		VALUES ($1, 'Cancha 5v5', '5v5', 'SINTETICO') RETURNING id`, venueUna)
	_ = id(`INSERT INTO canchas (complejo_id, nombre, modalidad, superficie)
		VALUES ($1, 'Cancha Arena', 'VOLEY_PLAYA', 'ARENA') RETURNING id`, venueCero)

	now := time.Now().In(limaLocation)
	day, err := ParseFechaLima(now.AddDate(0, 0, 1).Format(time.DateOnly))
	if err != nil {
		t.Fatal(err)
	}
	dispOut, err := NewDisponibilidadUnificada(pool, nil).query(ctx, disponibilidadFiltro{
		Dia: day, Minuto: 16 * 60, Duracion: 60, Modalidad: "VOLEY_PLAYA",
	})
	if err != nil || len(dispOut.Disponibles) < 2 {
		t.Fatalf("disponibilidad unificada VOLEY_PLAYA inesperada: %+v, err=%v", dispOut, err)
	}

	// 2. Términos globales (register false/true/nil + aceptar-terminos + reserva APP con terminos_globales_version)
	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo, nil, "secreto-b3-integracion-con-mas-de-32-caracteres", 15*time.Minute, 24*time.Hour)
	falso, verdadero := false, true
	if _, err := authSvc.Register(ctx, auth.RegisterRequest{
		Email: "rechazo-b3@example.test", Password: "Password2026!", NombreCompleto: "Usuario Rechazo",
		Telefono: "987654321", AceptarTerminosGlobales: &falso,
	}); !errors.Is(err, auth.ErrTerminosNoAceptados) {
		t.Fatalf("register con false debía fallar con ErrTerminosNoAceptados, obtuvo: %v", err)
	}
	regDirecto, err := authSvc.Register(ctx, auth.RegisterRequest{
		Email: "directo-b3@example.test", Password: "Password2026!", NombreCompleto: "Juan Pérez",
		Telefono: "987654321", AceptarTerminosGlobales: &verdadero,
	})
	if err != nil || regDirecto.TerminosVersion == nil || *regDirecto.TerminosVersion != auth.TerminosGlobalesVersionActual || regDirecto.RequiereAceptarTerminos {
		t.Fatalf("register(true) inesperado: %+v, err=%v", regDirecto, err)
	}
	regPendiente, err := authSvc.Register(ctx, auth.RegisterRequest{
		Email: "pendiente-b3@example.test", Password: "Password2026!", NombreCompleto: "Carla Quispe",
		Telefono: "987654321",
	})
	if err != nil || !regPendiente.RequiereAceptarTerminos || regPendiente.TerminosVersion != nil {
		t.Fatalf("register(nil) inesperado: %+v, err=%v", regPendiente, err)
	}
	accepted, err := authSvc.AceptarTerminos(ctx, regPendiente.ID, auth.AceptarTerminosRequest{})
	if err != nil || accepted.TerminosVersion != auth.TerminosGlobalesVersionActual || accepted.RequiereAceptarTerminos {
		t.Fatalf("AceptarTerminos inesperado: %+v, err=%v", accepted, err)
	}

	// Crear reserva APP y verificar terminos_globales_version en PostgreSQL
	reservasRepo := NewRepository(pool)
	spyCache := &spySlugInvalidator{}
	reservasSvc := NewService(reservasRepo, nil, nil).WithPublicCacheInvalidator(spyCache)
	start := day.Add(18 * time.Hour)
	createdReserva, err := reservasSvc.CreateReserva(ctx, regDirecto.ID, CreateReservaRequest{
		ComplejoID:     venueTop.String(),
		CanchaID:       voleyPlayaCourt.String(),
		Inicio:         start.Format(time.RFC3339),
		Fin:            start.Add(time.Hour).Format(time.RFC3339),
		AceptaTerminos: true,
	})
	if err != nil {
		t.Fatalf("CreateReserva APP: %v", err)
	}
	var savedTermVer *string
	if err := pool.QueryRow(ctx, `SELECT terminos_globales_version FROM reservas WHERE id = $1`, createdReserva.Reserva.ID).Scan(&savedTermVer); err != nil ||
		savedTermVer == nil || *savedTermVer != auth.TerminosGlobalesVersionActual {
		t.Fatalf("terminos_globales_version en BD = %v, err=%v", savedTermVer, err)
	}

	// 3. Ciclo completo de reseña verificada en PostgreSQL + privacidad + invalidación caché
	exec(`UPDATE reservas SET estado = 'CONFIRMADA' WHERE id = $1`, createdReserva.Reserva.ID)
	if _, err := reservasSvc.CreateResena(ctx, regDirecto.ID, createdReserva.Reserva.ID, CreateResenaRequest{Estrellas: 5}); !errors.Is(err, ErrReservaNoCompletada) {
		t.Fatalf("reseñar en CONFIRMADA debía devolver ErrReservaNoCompletada, obtuvo %v", err)
	}
	exec(`UPDATE reservas SET estado = 'COMPLETADA' WHERE id = $1`, createdReserva.Reserva.ID)
	if _, err := reservasSvc.CreateResena(ctx, otherPlayer, createdReserva.Reserva.ID, CreateResenaRequest{Estrellas: 5}); !errors.Is(err, ErrReservaNotFound) {
		t.Fatalf("otro jugador reseñando debía devolver ErrReservaNotFound (404), obtuvo %v", err)
	}
	comentario := "Arena impecable para vóley playa"
	resena1, err := reservasSvc.CreateResena(ctx, regDirecto.ID, createdReserva.Reserva.ID, CreateResenaRequest{
		Estrellas:  5,
		Comentario: &comentario,
	})
	if err != nil || resena1.Estrellas != 5 {
		t.Fatalf("CreateResena 1 falló: %+v, %v", resena1, err)
	}
	if _, err := reservasSvc.CreateResena(ctx, regDirecto.ID, createdReserva.Reserva.ID, CreateResenaRequest{Estrellas: 4}); !errors.Is(err, ErrResenaYaExiste) {
		t.Fatalf("reseña duplicada debía devolver ErrResenaYaExiste (409), obtuvo %v", err)
	}
	spyCache.mu.Lock()
	slugs := append([]string(nil), spyCache.slugs...)
	spyCache.mu.Unlock()
	if len(slugs) != 1 || slugs[0] != "complejo-top-b3" {
		t.Fatalf("invalidación Valkey tras reseña = %v", slugs)
	}

	// Sembrar 19 reseñas adicionales en venueTop (17 de 5★ y 2 de 4★ -> total 20 reseñas, suma 98, promedio 4.90★)
	for i := 0; i < 19; i++ {
		stars := 5
		if i >= 17 {
			stars = 4
		}
		slot := now.Add(-time.Duration(i+2) * 2 * time.Hour)
		rid := id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario, terminos_aceptados_at, terminos_globales_version)
			VALUES ($1, $2, $3, 'APP', 'COMPLETADA', tstzrange($4, $5, '[)'), NOW(), 'v1.0') RETURNING id`,
			venueTop, voleyPlayaCourt, regDirecto.ID, slot, slot.Add(time.Hour))
		exec(`INSERT INTO resenas_cancha (reserva_id, complejo_id, cancha_id, jugador_id, estrellas, comentario)
			VALUES ($1, $2, $3, $4, $5, 'Partido verificado')`, rid, venueTop, voleyPlayaCourt, regDirecto.ID, stars)
	}

	// Sembrar 1 sola reseña de 5★ en venueUna (promedio 5.00★ con 1 reseña)
	ridUna := id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario, terminos_aceptados_at, terminos_globales_version)
		VALUES ($1, $2, $3, 'APP', 'COMPLETADA', tstzrange($4, $5, '[)'), NOW(), 'v1.0') RETURNING id`,
		venueUna, courtUna, regPendiente.ID, now.Add(-5*time.Hour), now.Add(-4*time.Hour))
	exec(`INSERT INTO resenas_cancha (reserva_id, complejo_id, cancha_id, jugador_id, estrellas, comentario)
		VALUES ($1, $2, $3, $4, 5, 'Única reseña 5 estrellas')`, ridUna, venueUna, courtUna, regPendiente.ID)

	// 4. Explorar con orden=mejor_calificados en SQL real y verificar ficha + listado público de reseñas
	geoSvc := geo.NewService(geo.NewRepository(pool), nil, geo.ServiceConfig{})
	ranked, err := geoSvc.ExploreComplejos(ctx, geo.ExploreComplejosFilter{
		Orden: geo.OrdenExploreMejorCalificados,
	})
	if err != nil {
		t.Fatalf("ExploreComplejos(mejor_calificados): %v", err)
	}
	if len(ranked.Items) != 3 ||
		ranked.Items[0].ID != venueTop || ranked.Items[0].RatingPromedio != 4.9 || ranked.Items[0].TotalResenas != 20 ||
		ranked.Items[1].ID != venueUna || ranked.Items[1].RatingPromedio != 5.0 || ranked.Items[1].TotalResenas != 1 ||
		ranked.Items[2].ID != venueCero || ranked.Items[2].RatingPromedio != 0 || ranked.Items[2].TotalResenas != 0 {
		t.Fatalf("ranking ponderado SQL inesperado: %+v", ranked.Items)
	}

	fichaTop, err := geoSvc.GetPublicComplejoBySlug(ctx, "complejo-top-b3")
	if err != nil || fichaTop.RatingPromedio != 4.9 || fichaTop.TotalResenas != 20 {
		t.Fatalf("ficha pública rating inesperado: %+v, %v", fichaTop, err)
	}

	pubResenas, err := geoSvc.ListPublicComplejoResenas(ctx, "complejo-top-b3", geo.ListPublicResenasFilter{Limit: 5})
	if err != nil || pubResenas.TotalResenas != 20 || len(pubResenas.Items) != 5 {
		t.Fatalf("ListPublicComplejoResenas inesperado: %+v, %v", pubResenas, err)
	}
	if pubResenas.Items[0].JugadorNombrePublico != "Juan P." {
		t.Fatalf("privacidad jugador_nombre_publico = %q, esperado 'Juan P.'", pubResenas.Items[0].JugadorNombrePublico)
	}
}
