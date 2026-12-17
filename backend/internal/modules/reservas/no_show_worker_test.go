package reservas

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
	"github.com/jdpaz-sys/tessar-sports/backend/internal/modules/reportes"
)

func TestCierreAutomaticoInasistenciasPostgres(t *testing.T) {
	ctx, pool := openPase2APostgres(t, "000010_cierre_inasistencias.up.sql")
	repo := NewRepository(pool)
	newID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	user := func(rol, email string) uuid.UUID {
		return newID(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ($1, $2, 'test', 'Cuenta sintética', '987654321') RETURNING id`, rol, email)
	}
	owner := user("DUENO", "dueno-t56a@example.test")
	player := user("JUGADOR", "jugador-t56a@example.test")
	staff := user("RECEPCIONISTA", "recepcion-t56a@example.test")
	venue := func(slug string) uuid.UUID {
		return newID(`INSERT INTO complejos (dueno_id, slug, nombre, direccion_escrita, ubicacion)
			VALUES ($1, $2, 'Sede de prueba', 'Dirección sintética', ST_GeogFromText('SRID=4326;POINT(-77.6 -11.1)')) RETURNING id`, owner, slug)
	}
	sede, otraSede := venue("t56a-principal"), venue("t56a-secundaria")
	exec(`INSERT INTO recepcionistas_complejo (usuario_id, complejo_id, creado_por) VALUES ($1, $2, $3)`, staff, sede, owner)
	court := newID(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Cancha 1', '7v7') RETURNING id`, sede)
	method := newID(`INSERT INTO metodos_pago_complejo (complejo_id, tipo) VALUES ($1, 'YAPE') RETURNING id`, sede)
	now := time.Now().In(limaLocation)
	today, err := ParseFechaLima(now.Format(time.DateOnly))
	if err != nil {
		t.Fatal(err)
	}
	turnDay := today.AddDate(0, 0, -3)
	paidDay := turnDay.AddDate(0, 0, -1)
	booking := func(start time.Time, estado string, reprogramaciones int) uuid.UUID {
		return newID(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado,
			rango_horario, terminos_aceptados_at, precio_base, monto_total, monto_adelanto,
			saldo_pendiente, reprogramaciones_count)
			VALUES ($1, $2, $3, 'APP', $4, tstzrange($5, $6, '[)'), $5, 50, 50, 30, 20, $7) RETURNING id`,
			sede, court, player, estado, start, start.Add(time.Hour), reprogramaciones)
	}
	absent := booking(turnDay.Add(8*time.Hour+30*time.Minute), EstadoConfirmada, 0)
	awaiting := booking(turnDay.Add(10*time.Hour), EstadoPorValidar, 0)
	canceled := booking(turnDay.Add(11*time.Hour), EstadoCancelada, 0)
	future := booking(today.AddDate(0, 0, 1).Add(9*time.Hour), EstadoConfirmada, 0)
	rescheduled := booking(today.AddDate(0, 0, 1).Add(11*time.Hour), EstadoConfirmada, 1)
	arrival := booking(today.AddDate(0, 0, -1).Add(12*time.Hour), EstadoConfirmada, 0)
	if _, err := repo.CheckinReservaTx(ctx, sede, arrival, staff, ""); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO comprobantes_pago (reserva_id, complejo_id, metodo_pago_id, estado_revision,
			monto_declarado, monto_conciliado, validado_por, validado_at, created_at, motivo_rechazo)
		VALUES ($1, $3, $4, 'APROBADO', 30, 30, $5, $6, $6, NULL),
		       ($2, $3, $4, 'PENDIENTE', 30, NULL, NULL, NULL, $6, NULL),
		       ($2, $3, $4, 'RECHAZADO', 30, NULL, $5, $6, $6, 'Recibo previo inválido')`,
		absent, awaiting, sede, method, owner, paidDay.Add(12*time.Hour))

	finance := reportes.NewRepository(pool)
	turnEnd := turnDay.AddDate(0, 0, 1)
	before, err := finance.GetPeriodoTotals(ctx, sede, turnDay, turnEnd)
	if err != nil || before.Finanzas.IngresosConfirmadosTotal != 30 || before.Finanzas.SaldosPendientesPorCobrar != 20 {
		t.Fatalf("antes del cierre: %+v, %v", before.Finanzas, err)
	}

	worker := NewExpirationWorker(repo, 0, nil).WithNoShowClosure(repo)
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() { worker.runNoShowTick(ctx) })
	}
	wg.Wait()
	if n, err := repo.closeNoShows(ctx, 100); err != nil || n != 0 {
		t.Fatalf("segunda pasada: %d cierres, %v", n, err)
	}

	detail := func(id uuid.UUID) DuenoReservaDetail {
		t.Helper()
		out, err := repo.GetDuenoReservaDetail(ctx, sede, id)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	absentDetail := detail(absent)
	if absentDetail.Estado != EstadoNoShow || absentDetail.MontoTotal != 50 || absentDetail.SaldoPendiente != 20 ||
		absentDetail.AdelantoRecibido != 30 || absentDetail.SaldoCobrado != 0 || absentDetail.SaldoPorCobrar != 0 ||
		absentDetail.Inasistencia == nil || !absentDetail.Inasistencia.Automatica || absentDetail.Inasistencia.Motivo == nil {
		t.Fatalf("inasistencia sin historial económico o auditoría: %+v", absentDetail)
	}
	for id, want := range map[uuid.UUID]string{
		future: EstadoConfirmada, rescheduled: EstadoConfirmada, canceled: EstadoCancelada,
		awaiting: EstadoPorValidar, arrival: EstadoCompletada,
	} {
		if got := detail(id).Estado; got != want {
			t.Fatalf("reserva %s: estado %s, esperado %s", id, got, want)
		}
	}
	if got := detail(arrival); got.SaldoPorCobrar != 20 || got.SaldoCobrado != 0 || got.CheckinAt == nil {
		t.Fatalf("llegada sin cobro: %+v", got)
	}
	if _, err := repo.CheckinReservaTx(ctx, sede, absent, staff, "EFECTIVO"); !errors.Is(err, ErrInvalidReservaState) {
		t.Fatalf("llegada posterior al cierre: %v", err)
	}

	var audits, notifs, playerNotifs, staffNotifs, faults int
	if err := pool.QueryRow(ctx, `SELECT
		(SELECT COUNT(*) FROM reserva_auditoria WHERE reserva_id = $1 AND estado_nuevo = 'NO_SHOW' AND actor_rol = 'SISTEMA'),
		(SELECT COUNT(*) FROM notificaciones WHERE reserva_id = $1 AND tipo = 'RESERVA_NO_SHOW'),
		(SELECT COUNT(*) FROM notificaciones WHERE reserva_id = $1 AND tipo = 'RESERVA_NO_SHOW' AND usuario_id = $2),
		(SELECT COUNT(*) FROM notificaciones WHERE reserva_id = $1 AND tipo = 'RESERVA_NO_SHOW' AND usuario_id = $4),
		(SELECT faltas_count FROM jugador_faltas_complejo WHERE jugador_id = $2 AND complejo_id = $3)`,
		absent, player, sede, staff).Scan(&audits, &notifs, &playerNotifs, &staffNotifs, &faults); err != nil ||
		audits != 1 || notifs != 2 || playerNotifs != 1 || staffNotifs != 1 || faults != 1 {
		t.Fatalf("efectos del cierre: auditorías %d, avisos %d (jugador %d, recepción %d), faltas %d, %v",
			audits, notifs, playerNotifs, staffNotifs, faults, err)
	}
	after, err := finance.GetPeriodoTotals(ctx, sede, turnDay, turnEnd)
	if err != nil || after.Finanzas.IngresosConfirmadosTotal != 30 || after.Finanzas.SaldosPendientesPorCobrar != 0 ||
		after.Finanzas.InasistenciasNoCobradas != 20 || after.PorEstado[EstadoNoShow] != 1 {
		t.Fatalf("después del cierre: %+v, %v", after, err)
	}
	dashboard := func(start, end *time.Time) reportes.DashboardRawAggregates {
		t.Helper()
		out, err := finance.GetDashboardAggregates(ctx, sede, reportes.DashboardQueryParams{
			Now: now, HoyStart: today, MananaStart: today.AddDate(0, 0, 1), RangeStart: start, RangeEnd: end, ItemsLimit: 20,
		})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	paidPeriod := dashboard(&paidDay, &turnDay)
	turnPeriod := dashboard(&turnDay, &turnEnd)
	if paidPeriod.CobrosPeriodo.IngresosRecibidosTotal != 30 || paidPeriod.CobrosPeriodo.OperacionesCount != 1 ||
		paidPeriod.TurnosPeriodo.IngresosConfirmadosTotal != 0 || turnPeriod.CobrosPeriodo.IngresosRecibidosTotal != 0 ||
		turnPeriod.TurnosPeriodo.IngresosConfirmadosTotal != 30 || turnPeriod.TurnosPeriodo.InasistenciasNoCobradas != 20 ||
		turnPeriod.PorCobrar.ConLlegada.Monto != 20 || turnPeriod.Atencion.TurnosPorCerrarCount != 0 {
		t.Fatalf("conciliación por fecha de cobro y turno: %+v / %+v", paidPeriod, turnPeriod)
	}
	if _, err := repo.GetDuenoReservaDetail(ctx, otraSede, absent); !errors.Is(err, ErrReservaNotFound) {
		t.Fatalf("detalle fuera de la sede: %v", err)
	}
	handler := NewHandler(NewService(repo, nil, nil), nil, nil)
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			if token == "jugador" {
				return apphttp.AuthUser{UserID: player, Rol: apphttp.RoleJugador}, nil
			}
			return apphttp.AuthUser{UserID: staff, Rol: apphttp.RoleRecepcionista, ComplejoID: &sede}, nil
		},
		TenantChecker:      apphttp.NewPostgresTenantChecker(pool),
		MountRecepcionista: handler.RegisterRecepcionistaRoutes,
	})
	fetch := func(path, token string, tenant uuid.UUID) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, path, nil).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("X-Complejo-ID", tenant.String())
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		return rr
	}
	date := turnDay.Format(time.DateOnly)
	path := "/api/v1/recepcionista/reservas/inasistencias?fecha_desde=" + date + "&fecha_hasta=" + date + "&estado=CANCELADA"
	if res := fetch(path, "staff", sede); res.Code != 200 || !strings.Contains(res.Body.String(), absent.String()) ||
		strings.Contains(res.Body.String(), canceled.String()) || strings.Contains(res.Body.String(), awaiting.String()) {
		t.Fatalf("historial de recepción: %d %s", res.Code, res.Body.String())
	}
	if res := fetch(path, "staff", otraSede); res.Code != 403 {
		t.Fatalf("historial en otra sede: %d %s", res.Code, res.Body.String())
	}
	if res := fetch(path, "jugador", sede); res.Code != 403 {
		t.Fatalf("historial para jugador: %d %s", res.Code, res.Body.String())
	}

	// La recepción conserva la fila durante su transacción y el worker salta ese turno.
	racing := booking(turnDay.Add(13*time.Hour), EstadoConfirmada, 0)
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := lockDuenoReservaTx(ctx, tx, sede, racing); err != nil {
		t.Fatal(err)
	}
	arrivalDone := make(chan error, 1)
	go func() {
		_, err := repo.CheckinReservaTx(ctx, sede, racing, staff, "")
		arrivalDone <- err
	}()
	n, err := repo.closeNoShows(ctx, 100)
	if n != 0 || err != nil {
		t.Fatalf("el worker debía saltar el turno bloqueado: %d, %v", n, err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-arrivalDone; err != nil {
		t.Fatal(err)
	}
	worker.runNoShowTick(ctx)
	if got := detail(racing); got.Estado != EstadoCompletada || got.SaldoPorCobrar != 20 {
		t.Fatalf("la llegada perdió el saldo o fue reclasificada: %+v", got)
	}

	// Historial inconsistente de una versión anterior: una llegada o un saldo ya registrado exige revisión.
	legacyArrival := booking(turnDay.Add(15*time.Hour), EstadoConfirmada, 0)
	legacyPayment := booking(turnDay.Add(16*time.Hour), EstadoConfirmada, 0)
	exec(`UPDATE reservas SET checkin_at = $2, checkin_por = $3 WHERE id = $1`, legacyArrival, turnDay, staff)
	exec(`UPDATE reservas SET saldo_pagado_at = $2, metodo_pago_saldo = 'EFECTIVO' WHERE id = $1`, legacyPayment, paidDay)
	worker.runNoShowTick(ctx)
	for _, id := range []uuid.UUID{legacyArrival, legacyPayment} {
		if got := detail(id); got.Estado != EstadoConfirmada || got.Inasistencia != nil {
			t.Fatalf("se reclasificó una reserva con llegada o pago registrado: %+v", got)
		}
	}

}
