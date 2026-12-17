package reservas

import (
	"encoding/json"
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

func TestCorregirInasistenciaPostgres(t *testing.T) {
	ctx, pool := openPase2APostgres(t)
	repo := NewRepository(pool)
	id := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var out uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	user := func(email, role string) uuid.UUID {
		return id(`INSERT INTO usuarios (email, rol, password_hash, nombre_completo, telefono)
			VALUES ($1, $2, 'test', $2, '999000001') RETURNING id`, email+"@example.test", role)
	}
	owner, staff := user("owner", "DUENO"), user("staff", "RECEPCIONISTA")
	player, admin := user("player", "JUGADOR"), user("admin", "SUPER_ADMIN")
	venue := func(slug string) uuid.UUID {
		return id(`INSERT INTO complejos (dueno_id, slug, nombre) VALUES ($1, $2, $2) RETURNING id`, owner, slug)
	}
	sede, otra := venue("principal"), venue("otra")
	court := id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, 'Central', '7v7') RETURNING id`, sede)
	method := id(`INSERT INTO metodos_pago_complejo (complejo_id, tipo) VALUES ($1, 'YAPE') RETURNING id`, sede)
	now := time.Now().In(limaLocation)
	today, err := ParseFechaLima(now.Format(time.DateOnly))
	if err != nil {
		t.Fatal(err)
	}
	day := today.AddDate(0, 0, -1)
	seed := func(hour int, adelanto int) uuid.UUID {
		start := day.Add(time.Duration(hour) * time.Hour)
		return id(`INSERT INTO reservas (complejo_id, cancha_id, jugador_id, origen, estado, rango_horario,
			terminos_aceptados_at, precio_base, monto_total, monto_adelanto, saldo_pendiente)
			VALUES ($1,$2,$3,'APP','CONFIRMADA',tstzrange($4,$5,'[)'),$4,50,50,$6,50-$6::numeric) RETURNING id`,
			sede, court, player, start, start.Add(time.Hour), adelanto)
	}
	booking, legitimate, prepaid := seed(10, 30), seed(12, 0), seed(14, 50)
	for reserva, amount := range map[uuid.UUID]int{booking: 30, prepaid: 50} {
		id(`INSERT INTO comprobantes_pago (reserva_id, complejo_id, metodo_pago_id, estado_revision,
			monto_declarado, monto_conciliado, validado_at, validado_por)
			VALUES ($1,$2,$3,'APROBADO',$4,$4,$5,$6) RETURNING id`, reserva, sede, method, amount, day, owner)
	}
	if n, err := repo.closeNoShows(ctx, 100); err != nil || n != 3 {
		t.Fatalf("preparar inasistencias: %d, %v", n, err)
	}
	handler := NewHandler(NewService(repo, nil, nil), nil, nil)
	actor := map[string]apphttp.AuthUser{
		"owner":  {UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &sede},
		"staff":  {UserID: staff, Rol: apphttp.RoleRecepcionista, ComplejoID: &sede},
		"player": {UserID: player, Rol: apphttp.RoleJugador},
		"admin":  {UserID: admin, Rol: apphttp.RoleSuperAdmin},
	}
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser:   func(token string) (apphttp.AuthUser, error) { return actor[token], nil },
		TenantChecker: apphttp.NewPostgresTenantChecker(pool),
		MountDueno:    handler.RegisterDuenoRoutes, MountRecepcionista: handler.RegisterRecepcionistaRoutes,
	})
	post := func(prefix, token string, tenant, reserva uuid.UUID, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/"+prefix+"/reservas/"+reserva.String()+"/corregir-inasistencia",
			strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("X-Complejo-ID", tenant.String())
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	const body = `{"motivo":"La recepción verificó la asistencia del jugador."}`
	for _, token := range []string{"staff", "player", "admin"} {
		if got := post("dueno", token, sede, booking, body); got.Code != 403 {
			t.Fatalf("permiso %s: %d %s", token, got.Code, got.Body)
		}
	}
	if got := post("recepcionista", "staff", sede, booking, body); got.Code != 403 {
		t.Fatalf("ruta de recepción: %d %s", got.Code, got.Body)
	}
	if got := post("dueno", "owner", otra, booking, body); got.Code != 404 {
		t.Fatalf("otra sede: %d %s", got.Code, got.Body)
	}
	if got := post("dueno", "owner", sede, booking, `{"motivo":"  "}`); got.Code != 400 {
		t.Fatalf("motivo en blanco: %d %s", got.Code, got.Body)
	}

	var wg sync.WaitGroup
	responses := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		wg.Go(func() { responses <- post("dueno", "owner", sede, booking, body) })
	}
	wg.Go(func() {
		if n, err := repo.closeNoShows(ctx, 100); err != nil || n != 0 {
			t.Errorf("worker concurrente: %d, %v", n, err)
		}
	})
	wg.Wait()
	close(responses)
	for got := range responses {
		var response struct{ Data DuenoReservaDetail }
		if got.Code != 200 || json.Unmarshal(got.Body.Bytes(), &response) != nil {
			t.Fatalf("corrección: %d %s", got.Code, got.Body)
		}
		d := response.Data
		if d.Estado != EstadoCompletada || d.CheckinAt != nil || d.SaldoPagadoAt != nil || d.SaldoCobrado != 0 ||
			d.AdelantoRecibido != 30 || d.SaldoPorCobrar != 20 || d.MontoTotal != 50 ||
			d.Inasistencia == nil || !d.Inasistencia.Automatica ||
			d.CorreccionInasistencia == nil || d.CorreccionInasistencia.Motivo == nil ||
			d.CorreccionInasistencia.Responsable == nil || *d.CorreccionInasistencia.Responsable != "DUENO" ||
			d.CorreccionInasistencia.RegistradaAt.Before(now) {
			t.Fatalf("detalle corregido: %+v", d)
		}
	}
	if got := post("dueno", "owner", sede, prepaid, body); got.Code != 200 {
		t.Fatalf("corregir reserva sin falta contabilizada: %d %s", got.Code, got.Body)
	}
	var faults, audit, original int
	var counted, otherCounted bool
	if err := pool.QueryRow(ctx, `SELECT
		(SELECT faltas_count FROM jugador_faltas_complejo WHERE jugador_id = $1 AND complejo_id = $2),
		(SELECT count(*) FROM reserva_auditoria WHERE reserva_id = $3 AND accion = 'NO_SHOW_CORREGIDO' AND actor_id = $5),
		(SELECT count(*) FROM reserva_auditoria WHERE reserva_id = $3 AND accion = 'NO_SHOW_AUTOMATICO'),
		(SELECT falta_contabilizada FROM reservas WHERE id = $3),
		(SELECT falta_contabilizada FROM reservas WHERE id = $4)`, player, sede, booking, legitimate, owner).
		Scan(&faults, &audit, &original, &counted, &otherCounted); err != nil || faults != 1 || audit != 1 || original != 1 || counted || !otherCounted {
		t.Fatalf("contadores y auditoría: %d %d %d %t %t %v", faults, audit, original, counted, otherCounted, err)
	}

	finance := reportes.NewRepository(pool)
	totals, err := finance.GetPeriodoTotals(ctx, sede, day, today)
	if err != nil || totals.Finanzas.IngresosConfirmadosTotal != 80 || totals.Finanzas.SaldosPendientesPorCobrar != 20 ||
		totals.Finanzas.InasistenciasNoCobradas != 50 {
		t.Fatalf("finanzas: %+v %v", totals.Finanzas, err)
	}
	dashboard, err := finance.GetDashboardAggregates(ctx, sede, reportes.DashboardQueryParams{
		Now: now, HoyStart: today, MananaStart: today.AddDate(0, 0, 1), ItemsLimit: 20,
	})
	if err != nil || dashboard.PorCobrar.ConLlegada.Monto != 20 || len(dashboard.PorCobrar.Items) != 1 ||
		dashboard.CobrosHistorico.IngresosRecibidosTotal != 80 {
		t.Fatalf("dashboard: %+v %v", dashboard.PorCobrar, err)
	}
	list, _, err := repo.ListDuenoReservas(ctx, sede, DuenoReservasQueryParams{IncluirLlegadas: true, Desde: &day, HastaEnd: &today, Limit: 10})
	if err != nil || len(list) != 2 || !list[0].AsistenciaCorregida || !list[1].AsistenciaCorregida {
		t.Fatalf("agenda de recepción: %+v %v", list, err)
	}
	cal, err := repo.CalendarioAgenda(ctx, sede, nil, day, today, now)
	if err != nil || len(cal.Dias) != 1 || cal.Dias[0].Atencion != 1 {
		t.Fatalf("indicadores de Agenda: %+v %v", cal, err)
	}
	if n, err := repo.closeNoShows(ctx, 100); n != 0 || err != nil {
		t.Fatalf("worker posterior: %d %v", n, err)
	}
	cobro, err := repo.CobrarSaldoTx(ctx, sede, booking, staff, "EFECTIVO")
	if err != nil || cobro.SaldoCobrado != 20 || cobro.CheckinAt != nil {
		t.Fatalf("cobro explícito posterior: %+v %v", cobro, err)
	}
}
