package reservas

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
)

func (f *fakeStore) CalendarioAgenda(_ context.Context, _ uuid.UUID, _ *uuid.UUID, _, _, _ time.Time) (CalendarioAgenda, error) {
	return CalendarioAgenda{Dias: []DiaCalendarioAgenda{}}, nil
}

func TestCalendarioAgendaPostgres(t *testing.T) {
	ctx, pool := openPase2APostgres(t)
	id := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var value uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	dueno := func(email string) uuid.UUID {
		return id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ('DUENO', $1, 'test', 'Dueño de prueba', '987654321') RETURNING id`, email)
	}
	sede := func(owner uuid.UUID, slug string) uuid.UUID {
		return id(`INSERT INTO complejos (dueno_id, slug, nombre) VALUES ($1, $2, $2) RETURNING id`, owner, slug)
	}
	cancha := func(venue uuid.UUID, nombre string) uuid.UUID {
		return id(`INSERT INTO canchas (complejo_id, nombre, modalidad) VALUES ($1, $2, 'TENIS') RETURNING id`, venue, nombre)
	}

	owner, otro := dueno("calendario@example.test"), dueno("otra-sede@example.test")
	venue, segundaSede, ajena := sede(owner, "calendario"), sede(owner, "segunda"), sede(otro, "ajena")
	central, lateral := cancha(venue, "Central"), cancha(venue, "Lateral")
	segundaCancha, ajenaCancha := cancha(segundaSede, "Segunda"), cancha(ajena, "Ajena")
	ahora := time.Date(2026, 12, 15, 12, 0, 0, 0, limaLocation)

	registrar := func(venue, court uuid.UUID, origen, estado, hora string, saldo int, hold, llegada, pagado *time.Time) uuid.UUID {
		t.Helper()
		inicio, err := time.ParseInLocation("2006-01-02 15:04", hora, limaLocation)
		if err != nil {
			t.Fatal(err)
		}
		return id(`
			INSERT INTO reservas (
				complejo_id, cancha_id, origen, estado, cliente_externo_nombre, motivo_bloqueo, rango_horario,
				precio_base, monto_total, monto_adelanto, saldo_pendiente, hold_expira_at, checkin_at, saldo_pagado_at
			) VALUES ($1, $2, $3, $4, 'Cliente ficticio', 'Mantenimiento',
				tstzrange($5::timestamptz, $6::timestamptz, '[)'), 100, 100, 100 - $7::numeric, $7, $8, $9, $10)
			RETURNING id`, venue, court, origen, estado, inicio, inicio.Add(time.Hour), saldo, hold, llegada, pagado)
	}

	vencido, vigente := ahora.Add(-time.Minute), ahora.Add(time.Minute)
	saldoPendiente := registrar(venue, central, OrigenExterna, EstadoCompletada, "2026-12-15 10:00", 50, nil, &vencido, nil)
	registrar(venue, lateral, OrigenExterna, EstadoConfirmada, "2026-12-15 11:00", 0, nil, nil, nil)
	registrar(venue, central, OrigenExterna, EstadoConfirmada, "2026-12-15 15:00", 50, nil, nil, &vencido)
	registrar(venue, lateral, OrigenBloqueoMantenimiento, EstadoConfirmada, "2026-12-15 16:00", 0, nil, nil, nil)
	registrar(venue, central, OrigenExterna, EstadoExpirada, "2026-12-16 15:00", 0, nil, nil, nil)
	registrar(venue, lateral, OrigenExterna, EstadoCancelada, "2026-12-16 16:00", 0, nil, nil, nil)
	registrar(venue, lateral, OrigenExterna, EstadoPendientePago, "2026-12-17 17:00", 0, &vencido, nil, nil)
	registrar(venue, lateral, OrigenExterna, EstadoPendientePago, "2026-12-18 18:00", 0, &vigente, nil, nil)
	registrar(venue, central, OrigenExterna, EstadoPorValidar, "2026-12-31 23:00", 50, nil, nil, nil)
	registrar(venue, central, OrigenExterna, EstadoConfirmada, "2027-01-01 00:00", 0, nil, nil, nil)
	registrar(segundaSede, segundaCancha, OrigenExterna, EstadoConfirmada, "2026-12-15 13:00", 0, nil, nil, nil)
	registrar(ajena, ajenaCancha, OrigenExterna, EstadoConfirmada, "2026-12-15 14:00", 0, nil, nil, nil)

	service := NewService(NewRepository(pool), nil, nil)
	service.now = func() time.Time { return ahora }
	handler := NewHandler(service, nil, nil)
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			if token == "recepcion" {
				return apphttp.AuthUser{UserID: uuid.New(), Rol: apphttp.RoleRecepcionista, ComplejoID: &venue}, nil
			}
			return apphttp.AuthUser{UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &venue}, nil
		},
		TenantChecker:      apphttp.NewPostgresTenantChecker(pool),
		MountDueno:         handler.RegisterDuenoRoutes,
		MountRecepcionista: handler.RegisterRecepcionistaRoutes,
	})
	consultar := func(path, token string, tenant uuid.UUID, status int) CalendarioAgenda {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/api/v1"+path, nil).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer "+token)
		if tenant != uuid.Nil {
			req.Header.Set("X-Complejo-ID", tenant.String())
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s devolvió %d, esperado %d: %s", path, res.Code, status, res.Body)
		}
		var resultado struct {
			Data CalendarioAgenda `json:"data"`
		}
		if status == 200 {
			if err := json.Unmarshal(res.Body.Bytes(), &resultado); err != nil {
				t.Fatal(err)
			}
			if strings.Contains(res.Body.String(), "Cliente ficticio") {
				t.Fatal("el resumen incluye datos de clientes")
			}
		}
		return resultado.Data
	}

	const ruta = "/dueno/reservas/calendario"
	res := consultar(ruta+"?mes=2026-12", "dueno", venue, 200)
	want := []DiaCalendarioAgenda{
		{Fecha: "2026-12-15", Activas: 1, Historial: 2, Atencion: 1, Bloqueos: 1},
		{Fecha: "2026-12-16", Historial: 2},
		{Fecha: "2026-12-18", Activas: 1},
		{Fecha: "2026-12-31", Activas: 1, Atencion: 1},
	}
	if !reflect.DeepEqual(res.Dias, want) || res.SiguienteFecha == nil || *res.SiguienteFecha != "2027-01-01" ||
		res.ProximoTurno == nil || res.ProximoTurno.Inicio != "2026-12-15T15:00:00-05:00" || res.ProximoTurno.Cancha != "Central" {
		t.Fatalf("resumen de diciembre incorrecto: %+v", res)
	}

	filtrado := consultar(fmt.Sprintf("%s?mes=2026-12&cancha_id=%s", ruta, lateral), "dueno", venue, 200)
	if !reflect.DeepEqual(filtrado.Dias, []DiaCalendarioAgenda{
		{Fecha: "2026-12-15", Historial: 1, Bloqueos: 1}, {Fecha: "2026-12-16", Historial: 1}, {Fecha: "2026-12-18", Activas: 1},
	}) || filtrado.ProximoTurno != nil || filtrado.SiguienteFecha != nil {
		t.Fatalf("filtro por cancha incorrecto: %+v", filtrado)
	}

	enero := consultar(ruta+"?mes=2027-01", "dueno", venue, 200)
	if !reflect.DeepEqual(enero.Dias, []DiaCalendarioAgenda{{Fecha: "2027-01-01", Activas: 1}}) {
		t.Fatalf("el corte de medianoche de Lima es incorrecto: %+v", enero)
	}
	vacio := consultar(ruta+"?mes=2026-11", "dueno", venue, 200)
	if vacio.Dias == nil || len(vacio.Dias) != 0 || vacio.SiguienteFecha == nil || *vacio.SiguienteFecha != "2026-12-18" {
		t.Fatalf("mes sin actividad incorrecto: %+v", vacio)
	}

	resSegunda := consultar(ruta+"?mes=2026-12", "dueno", segundaSede, 200)
	if len(resSegunda.Dias) != 1 || resSegunda.ProximoTurno == nil || resSegunda.ProximoTurno.Cancha != "Segunda" {
		t.Fatalf("el cambio de sede no aisló los resultados: %+v", resSegunda)
	}
	consultar(ruta+"?mes=2026-12", "dueno", ajena, 403)
	consultar(ruta+"?mes=2026-13", "dueno", venue, 400)
	consultar(ruta+"?mes=2026-12&cancha_id=invalida", "dueno", venue, 400)
	consultar(ruta+"?mes=2026-12", "recepcion", uuid.Nil, 403)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/dueno/reservas/"+saldoPendiente.String()+"/cobrar-saldo",
		strings.NewReader(`{"metodo_pago_saldo":"EFECTIVO"}`)).WithContext(ctx)
	req.Header.Set("Authorization", "Bearer dueno")
	req.Header.Set("X-Complejo-ID", venue.String())
	req.Header.Set("Content-Type", "application/json")
	pago := httptest.NewRecorder()
	router.ServeHTTP(pago, req)
	if pago.Code != http.StatusOK {
		t.Fatalf("cobro desde agenda: %d %s", pago.Code, pago.Body)
	}
	despues := consultar(ruta+"?mes=2026-12", "dueno", venue, 200)
	want[0].Atencion = 0
	if !reflect.DeepEqual(despues.Dias, want) {
		t.Fatalf("el cobro debe resolver el aviso y conservar la actividad: %+v", despues.Dias)
	}

	ahora = time.Date(2026, 12, 31, 23, 50, 0, 0, limaLocation)
	registrar(venue, lateral, OrigenExterna, EstadoCompletada, "2027-01-01 00:00", 0, nil, &ahora, nil)
	cruce := consultar(ruta+"?mes=2026-12&cancha_id="+lateral.String(), "dueno", venue, 200)
	if cruce.SiguienteFecha == nil || *cruce.SiguienteFecha != "2027-01-01" {
		t.Fatalf("el check-in previo a medianoche debe conservar el próximo día con reservas: %+v", cruce)
	}
}
