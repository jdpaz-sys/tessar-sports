package reservas

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
)

func TestT53BandejaPostgres(t *testing.T) {
	ctx, pool := openPase2APostgres(t)
	repo := NewRepository(pool)
	id := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var value uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	user := func(email string) uuid.UUID {
		t.Helper()
		return id(`INSERT INTO usuarios (rol,email,password_hash,nombre_completo,telefono)
			VALUES ('DUENO',$1,'test','Dueño de prueba','987654321') RETURNING id`, email)
	}
	owner, other := user("centro@example.test"), user("otro@example.test")
	venue := func(owner uuid.UUID, slug string) uuid.UUID {
		t.Helper()
		return id(`INSERT INTO complejos (dueno_id,slug,nombre,ubicacion,direccion_escrita,terminos_reserva,suscripcion_vence_at)
			VALUES ($1,$2,'Complejo de prueba',ST_GeogFromText('SRID=4326;POINT(-77.6 -11.1)'),
			'Dirección de prueba','Términos',now()+interval '30 days') RETURNING id`, owner, slug)
	}
	first, second, foreign := venue(owner, "primera"), venue(owner, "segunda"), venue(other, "tercera")
	insertar := func(user, site uuid.UUID) uuid.UUID {
		t.Helper()
		return id(`INSERT INTO notificaciones (usuario_id,complejo_id,tipo,titulo,mensaje)
			VALUES ($1,$2,'SUSCRIPCION_POR_VENCER','Aviso','Mensaje') RETURNING id`, user, site)
	}
	a, b := insertar(owner, first), insertar(owner, first)
	c := insertar(owner, second)
	ajena := insertar(other, first)
	_ = insertar(owner, foreign) // Una sede que ya tiene otro propietario.
	scope := notificacionScope{ComplejoID: &first, Rol: apphttp.RoleDueno}
	resumen := func(usuario uuid.UUID, alcance notificacionScope, desde *time.Time) notificacionesResumen {
		t.Helper()
		res, err := repo.ResumenNotificaciones(ctx, usuario, alcance, desde)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	base := resumen(owner, scope, nil)
	if base.TotalNoLeidas != 2 || base.Corte.IsZero() || len(base.Nuevas) != 0 {
		t.Fatalf("resumen inicial: %+v", base)
	}
	if res := resumen(owner, notificacionScope{ComplejoID: &foreign, Rol: apphttp.RoleDueno}, nil); res.TotalNoLeidas != 0 {
		t.Fatalf("resumen de sede transferida: %+v", res)
	}

	listar := func(archivadas, soloNoLeidas bool, antes *notificacionCursor) NotificacionesListResponse {
		t.Helper()
		res, err := repo.ListNotificaciones(ctx, owner, ListNotificacionesFilter{
			notificacionScope: scope, Archivadas: archivadas, SoloNoLeidas: soloNoLeidas, Antes: antes, Limit: 1,
		})
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	inicial := listar(false, true, nil)
	if inicial.TotalNoLeidas != 2 || inicial.Total != 2 || inicial.Siguiente == "" || inicial.Items[0].ID != b {
		t.Fatalf("bandeja inicial: %+v", inicial)
	}
	actualizar := func(notifID uuid.UUID, accion notificacionAccion) NotificacionItem {
		t.Helper()
		item, err := repo.UpdateNotificacion(ctx, owner, notifID, scope, accion)
		if err != nil {
			t.Fatal(err)
		}
		return item
	}
	bArchivada := actualizar(b, notificacionArchivar)
	if bArchivada.Leida || bArchivada.ArchivadaAt == nil || listar(true, false, nil).TotalNoLeidas != 1 {
		t.Fatal("archivar un aviso alteró su lectura o el contador")
	}
	if repetida := actualizar(b, notificacionArchivar); !repetida.ArchivadaAt.Equal(*bArchivada.ArchivadaAt) {
		t.Fatal("el reintento cambió la fecha de archivo")
	}
	nueva := insertar(owner, first)
	_ = insertar(other, first)
	conNuevas := resumen(owner, scope, &base.Corte)
	if conNuevas.TotalNoLeidas != 2 || conNuevas.Revision == base.Revision ||
		len(conNuevas.Nuevas) != 1 || conNuevas.Nuevas[0] != nueva {
		t.Fatalf("resumen con altas y cambios: %+v", conNuevas)
	}
	pagina := listar(false, true, &notificacionCursor{CreatedAt: inicial.Items[0].CreatedAt, ID: b})
	if len(pagina.Items) != 1 || pagina.Items[0].ID != a {
		t.Fatalf("el cursor perdió el aviso: %+v", pagina)
	}
	if recuperada := actualizar(b, notificacionRestaurar); recuperada.ArchivadaAt != nil || recuperada.Leida {
		t.Fatal("restaurar alteró el estado previo")
	}
	if res := resumen(owner, scope, &conNuevas.Corte); len(res.Nuevas) != 0 ||
		res.Revision == conNuevas.Revision || res.TotalNoLeidas != 3 {
		t.Fatalf("restaurar debe cambiar la revisión sin generar aviso: %+v", res)
	}
	for _, notifID := range []uuid.UUID{c, ajena} {
		if _, err := repo.UpdateNotificacion(ctx, owner, notifID, scope, notificacionLeer); !errors.Is(err, ErrNotificacionNotFound) {
			t.Fatalf("actualización fuera del alcance: %v", err)
		}
	}
	global, err := repo.ListNotificaciones(ctx, owner, ListNotificacionesFilter{
		notificacionScope: notificacionScope{Rol: apphttp.RoleDueno}, Limit: 20,
	})
	if err != nil || global.Total != 4 {
		t.Fatalf("la vista general del dueño incluyó una sede transferida: %+v, %v", global, err)
	}

	masiva := func(accion notificacionAccion, snapshot NotificacionesListResponse, esperado int64) {
		t.Helper()
		hechas, err := repo.UpdateNotificacionesActivas(ctx, owner, scope, accion, &snapshot.Corte)
		if err != nil || hechas != esperado {
			t.Fatalf("acción %s: afectadas=%d, error=%v", accion, hechas, err)
		}
	}
	masiva(notificacionLeer, inicial, 2)
	masiva(notificacionLeer, inicial, 0)
	if sinLeer := listar(false, true, nil); sinLeer.TotalNoLeidas != 1 || sinLeer.Items[0].ID != nueva {
		t.Fatalf("se marcó como leído un aviso posterior al corte: %+v", sinLeer)
	}
	masiva(notificacionArchivar, listar(false, false, nil), 2)
	if archivadas := listar(true, false, nil); archivadas.Total != 2 || !archivadas.Items[0].Leida || archivadas.TotalNoLeidas != 1 {
		t.Fatalf("archivo masivo: %+v", archivadas)
	}
	if recuperada := actualizar(a, notificacionRestaurar); !recuperada.Leida {
		t.Fatal("al restaurar se perdió la lectura guardada")
	}
	otraSede, err := repo.ListNotificaciones(ctx, owner, ListNotificacionesFilter{
		notificacionScope: notificacionScope{ComplejoID: &second, Rol: apphttp.RoleDueno}, Limit: 1,
	})
	if err != nil || otraSede.TotalNoLeidas != 1 || otraSede.Items[0].ID != c {
		t.Fatalf("la acción masiva modificó otra sede: %+v, %v", otraSede, err)
	}

	// La ruta heredada sigue disponible, con sede obligatoria para la mutación masiva del dueño.
	handler := NewHandler(NewService(repo, nil, nil), nil, nil)
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(string) (apphttp.AuthUser, error) {
			return apphttp.AuthUser{UserID: owner, Rol: apphttp.RoleDueno}, nil
		},
		MountNotificaciones: handler.RegisterNotificacionesRoutes,
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/notificaciones/leer-todas", strings.NewReader("")).WithContext(ctx)
	req.Header.Set("Authorization", "Bearer fixture")
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)
	if resp.Code != http.StatusBadRequest {
		t.Fatalf("acción masiva sin sede: %d %s", resp.Code, resp.Body.String())
	}

	posterior := insertar(owner, first)
	noExiste := uuid.New()
	seleccion := func(sede string, accion notificacionAccion, ids ...uuid.UUID) *httptest.ResponseRecorder {
		t.Helper()
		body, err := json.Marshal(map[string]any{"ids": ids, "accion": accion})
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, "/api/v1/notificaciones/seleccion"+sede, strings.NewReader(string(body))).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer fixture")
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	sede := "?complejo_id=" + first.String()
	procesar := func(accion notificacionAccion, procesadas, omitidas int, ids ...uuid.UUID) {
		t.Helper()
		w := seleccion(sede, accion, ids...)
		var res struct {
			Data struct{ Procesadas, Omitidas int }
		}
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &res) != nil ||
			res.Data.Procesadas != procesadas || res.Data.Omitidas != omitidas {
			t.Fatalf("selección %s: %d %s", accion, w.Code, w.Body.String())
		}
	}
	if w := seleccion("", notificacionArchivar, nueva); w.Code != http.StatusBadRequest {
		t.Fatalf("selección del dueño sin sede: %d %s", w.Code, w.Body.String())
	}
	if w := seleccion(sede, notificacionArchivar); w.Code != http.StatusBadRequest {
		t.Fatalf("selección vacía: %d %s", w.Code, w.Body.String())
	}
	procesar(notificacionArchivar, 2, 3, nueva, a, c, ajena, noExiste, nueva)
	if archivadas := listar(true, false, nil); archivadas.Total != 3 || archivadas.TotalNoLeidas != 1 {
		t.Fatalf("el archivo de la selección modificó el alcance o la lectura: %+v", archivadas)
	}
	if item := listar(false, true, nil).Items[0]; item.ID != posterior {
		t.Fatalf("se modificó un aviso que llegó después de seleccionar: %+v", item)
	}
	var antes, despues time.Time
	fechaArchivo := func(destino *time.Time) {
		t.Helper()
		if err := pool.QueryRow(ctx, `SELECT archivada_at FROM notificaciones WHERE id=$1`, nueva).Scan(destino); err != nil {
			t.Fatal(err)
		}
	}
	fechaArchivo(&antes)
	procesar(notificacionArchivar, 2, 0, nueva, a)
	fechaArchivo(&despues)
	if !antes.Equal(despues) {
		t.Fatal("reintentar el archivo cambió su fecha")
	}
	procesar(notificacionRestaurar, 1, 1, nueva, c)
	if activas := listar(false, true, nil); activas.Total != 2 || activas.TotalNoLeidas != 2 {
		t.Fatalf("restaurar cambió la lectura: %+v", activas)
	}
	procesar(notificacionLeer, 1, 0, nueva)
	if activas := listar(false, true, nil); activas.Total != 1 || activas.Items[0].ID != posterior {
		t.Fatalf("la lectura de la selección modificó otros avisos: %+v", activas)
	}
	var otrosIntactos int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM notificaciones
		WHERE id IN ($1,$2) AND archivada_at IS NULL AND leida_at IS NULL`, c, ajena).Scan(&otrosIntactos); err != nil || otrosIntactos != 2 {
		t.Fatalf("la selección modificó otro destinatario o sede: avisos intactos=%d, error=%v", otrosIntactos, err)
	}
}

func TestT56B1NotificacionesRecepcionPostgres(t *testing.T) {
	ctx, pool := openPase2APostgres(t)
	repo := NewRepository(pool)
	id := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var result uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	user := func(role, name string) uuid.UUID {
		t.Helper()
		return id(`INSERT INTO usuarios (rol,email,password_hash,nombre_completo,telefono)
			VALUES ($1,$2,'test','Identidad sintética','987654321') RETURNING id`, role, name+"@example.test")
	}
	owner := user(apphttp.RoleDueno, "owner")
	player := user(apphttp.RoleJugador, "player")
	admin := user(apphttp.RoleSuperAdmin, "admin")
	first, second := user(apphttp.RoleRecepcionista, "first"), user(apphttp.RoleRecepcionista, "second")
	other, disabled := user(apphttp.RoleRecepcionista, "other"), user(apphttp.RoleRecepcionista, "disabled")
	venue := func(slug string) (uuid.UUID, uuid.UUID) {
		t.Helper()
		site := id(`INSERT INTO complejos
			(dueno_id,slug,nombre,publicado,ubicacion,direccion_escrita,terminos_reserva,suscripcion_vence_at)
			VALUES ($1,$2,'Sede de prueba',true,ST_GeogFromText('SRID=4326;POINT(-77.6 -11.1)'),
			'Dirección sintética','Términos',now()+interval '30 days') RETURNING id`, owner, slug)
		court := id(`INSERT INTO canchas (complejo_id,nombre,modalidad) VALUES ($1,'Cancha 1','7v7') RETURNING id`, site)
		exec(`INSERT INTO horarios_atencion (complejo_id,dia_semana,minuto_apertura,minuto_cierre)
			SELECT $1,d,0,1440 FROM generate_series(0,6) d`, site)
		exec(`INSERT INTO tarifas_franja (complejo_id,dia_semana,minuto_inicio,minuto_fin,precio_hora)
			SELECT $1,d,0,1440,100 FROM generate_series(0,6) d`, site)
		return site, court
	}
	site, court := venue("recepcion-uno")
	foreign, foreignCourt := venue("recepcion-dos")
	exec(`INSERT INTO recepcionistas_complejo (usuario_id,complejo_id,creado_por,activo)
		VALUES ($1,$5,$7,true),($2,$5,$7,true),($3,$6,$7,true),($4,$5,$7,false)`, first, second, other, disabled, site, foreign, owner)
	method := id(`INSERT INTO metodos_pago_complejo (complejo_id,tipo) VALUES ($1,'YAPE') RETURNING id`, site)

	handler := NewHandler(NewService(repo, nil, nil), nil, nil)
	users := map[string]apphttp.AuthUser{
		"owner":  {UserID: owner, Rol: apphttp.RoleDueno},
		"player": {UserID: player, Rol: apphttp.RoleJugador},
		"admin":  {UserID: admin, Rol: apphttp.RoleSuperAdmin},
		"first":  {UserID: first, Rol: apphttp.RoleRecepcionista, ComplejoID: &site},
		"second": {UserID: second, Rol: apphttp.RoleRecepcionista, ComplejoID: &site},
		"other":  {UserID: other, Rol: apphttp.RoleRecepcionista, ComplejoID: &foreign},
		"stale":  {UserID: first, Rol: apphttp.RoleRecepcionista, ComplejoID: &foreign},
	}
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			if actor, ok := users[token]; ok {
				return actor, nil
			}
			return apphttp.AuthUser{}, errors.New("token de prueba inválido")
		},
		MountNotificaciones: handler.RegisterNotificacionesRoutes,
		MountAuthenticated:  handler.RegisterAuthenticatedRoutes,
		MountJugador:        handler.RegisterJugadorRoutes,
		MountRecepcionista:  handler.RegisterRecepcionistaRoutes,
		MountDueno:          handler.RegisterDuenoRoutes,
	})
	request := func(user, method, path, body string, status int, result any) {
		t.Helper()
		req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer "+user)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s %s %s: %d, esperado %d (%s)", user, method, path, w.Code, status, w.Body.String())
		}
		if result != nil {
			env := struct{ Data any }{Data: result}
			if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
				t.Fatal(err)
			}
		}
	}
	list := func(token, query string) NotificacionesListResponse {
		t.Helper()
		var out NotificacionesListResponse
		request(token, http.MethodGet, "/notificaciones"+query, "", http.StatusOK, &out)
		return out
	}
	summary := func(token string, since time.Time) notificacionesResumen {
		t.Helper()
		var out notificacionesResumen
		query := ""
		if !since.IsZero() {
			query = "?desde=" + since.UTC().Format(time.RFC3339Nano)
		}
		request(token, http.MethodGet, "/notificaciones/resumen"+query, "", http.StatusOK, &out)
		return out
	}
	initial := summary("first", time.Time{})
	if initial.TotalNoLeidas != 0 || len(initial.Nuevas) != 0 {
		t.Fatalf("resumen inicial: %+v", initial)
	}

	now := time.Now().In(limaLocation)
	// Two Lima calendar days keep the morning slots beyond the 24-hour minimum.
	fixtureDate := now.AddDate(0, 0, 2)
	fixtureDay := time.Date(fixtureDate.Year(), fixtureDate.Month(), fixtureDate.Day(), 0, 0, 0, 0, limaLocation)
	hold := func(site, court uuid.UUID, hour int) uuid.UUID {
		t.Helper()
		start := fixtureDay.Add(time.Duration(hour) * time.Hour)
		out, err := repo.CreateHoldTx(ctx, CreateHoldTxInput{ComplejoID: site, CanchaID: court, JugadorID: player,
			Inicio: start, Fin: start.Add(time.Hour)})
		if err != nil {
			t.Fatal(err)
		}
		return out.Reserva.ID
	}
	reservation := hold(site, court, 10)
	foreignReserva := hold(foreign, foreignCourt, 10)
	seed := func(user, site, booking uuid.UUID, tipo string) uuid.UUID {
		t.Helper()
		return id(`INSERT INTO notificaciones (usuario_id,complejo_id,reserva_id,tipo,titulo,mensaje)
			VALUES ($1,$2,$3,$4,'Texto restringido','Texto restringido') RETURNING id`, user, site, booking, tipo)
	}
	restricted := seed(first, site, reservation, NotifSuscripcionVencida)
	foreignCopy := seed(first, foreign, foreignReserva, NotifReservaPorValidar)
	mismatched := seed(first, site, foreignReserva, NotifReservaPorValidar)
	ownerAdmin := seed(owner, site, reservation, NotifSuscripcionVencida)
	adminNotice := seed(admin, site, reservation, "PAGO_SAAS")
	check := func(token string, want uuid.UUID) NotificacionItem {
		t.Helper()
		out := list(token, "")
		if out.Total != 1 || out.TotalNoLeidas != 1 || len(out.Items) != 1 || out.Items[0].ReservaID == nil ||
			*out.Items[0].ReservaID != want || out.Items[0].Tipo != NotifReservaPorValidar {
			t.Fatalf("bandeja de %s: %+v", token, out)
		}
		return out.Items[0]
	}
	itemA, itemB := check("first", reservation), check("second", reservation)
	check("other", foreignReserva)
	t.Log("Una transición real produjo copias por sede y destinatario. Filas ajenas, cruzadas y SaaS quedaron excluidas.")
	ownerList := list("owner", "?complejo_id="+site.String())
	if ownerList.Total != 2 || ownerList.Items[0].ID != ownerAdmin ||
		itemA.ID == itemB.ID || itemA.ID == ownerList.Items[1].ID {
		t.Fatalf("copias del evento: recepción=%s/%s, dueño=%+v", itemA.ID, itemB.ID, ownerList)
	}
	ownerID := ownerList.Items[1].ID
	if got := list("admin", ""); got.Total != 1 || got.Items[0].ID != adminNotice {
		t.Fatalf("bandeja admin: %+v", got)
	}
	if got := summary("first", initial.Corte); got.TotalNoLeidas != 1 || len(got.Nuevas) != 1 || got.Nuevas[0] != itemA.ID {
		t.Fatalf("resumen filtrado: %+v", got)
	}
	request("first", http.MethodGet, "/notificaciones?complejo_id="+foreign.String(), "", http.StatusForbidden, nil)
	request("first", http.MethodGet, "/notificaciones/resumen?complejo_id="+foreign.String(), "", http.StatusForbidden, nil)
	if got := list("stale", ""); got.Total != 0 {
		t.Fatalf("un token con sede desactualizada expuso filas: %+v", got)
	}
	for _, forbiddenID := range []uuid.UUID{restricted, foreignCopy, itemB.ID, ownerID, mismatched} {
		request("first", http.MethodPatch, "/notificaciones/"+forbiddenID.String()+"/leer", "", http.StatusNotFound, nil)
	}
	request("first", http.MethodGet, "/recepcionista/reservas/"+reservation.String(), "", http.StatusOK, nil)
	request("first", http.MethodGet, "/recepcionista/reservas/"+foreignReserva.String(), "", http.StatusNotFound, nil)
	request("first", http.MethodPost, "/recepcionista/reservas/"+reservation.String()+"/reprogramar", "{}", http.StatusForbidden, nil)
	request("first", http.MethodGet, "/dueno/reservas", "", http.StatusForbidden, nil)
	request("first", http.MethodPost, "/push-subscriptions", "{}", http.StatusForbidden, nil)

	pathA := "/notificaciones/" + itemA.ID.String()
	request("first", http.MethodPatch, pathA+"/leer", "", http.StatusOK, nil)
	var selected struct{ Procesadas, Omitidas int }
	request("first", http.MethodPost, "/notificaciones/seleccion",
		fmt.Sprintf(`{"accion":"archivar","ids":[%q,%q,%q,%q,%q]}`, itemA.ID, itemB.ID, ownerID, restricted, foreignCopy),
		http.StatusOK, &selected)
	if selected.Procesadas != 1 || selected.Omitidas != 4 {
		t.Fatalf("alcance de selección: %+v", selected)
	}
	if got := list("first", "?vista=archivadas"); got.Total != 1 || !got.Items[0].Leida ||
		got.Items[0].ArchivadaAt == nil || got.TotalNoLeidas != 0 {
		t.Fatalf("estado destinatario: %+v", got)
	}
	check("second", reservation)
	if got := list("owner", "?complejo_id="+site.String()); got.TotalNoLeidas != 2 || got.Items[1].ArchivadaAt != nil {
		t.Fatalf("estado del dueño afectado: %+v", got)
	}
	request("first", http.MethodPatch, pathA+"/restaurar", "", http.StatusOK, nil)
	if got := list("first", "?vista=todas"); got.Total != 1 || !got.Items[0].Leida || got.Items[0].ArchivadaAt != nil {
		t.Fatalf("restauración: %+v", got)
	}
	t.Log("La selección archivó una copia y omitió cuatro IDs. Leer, archivar y restaurar preservaron las bandejas del dueño y del otro recepcionista.")

	approve := func(booking uuid.UUID) error {
		_, err := repo.AprobarComprobanteTx(ctx, site, booking, owner, uuid.NewString())
		return err
	}
	results := make(chan error, 2)
	for i := 0; i < cap(results); i++ {
		go func() { results <- approve(reservation) }()
	}
	approved := 0
	for i := 0; i < cap(results); i++ {
		if err := <-results; err == nil {
			approved++
		} else if !errors.Is(err, ErrInvalidReservaState) {
			t.Fatal(err)
		}
	}
	if approved != 1 {
		t.Fatalf("aprobaciones concurrentes: %d", approved)
	}
	move := ReprogramarTxInput{ReservaID: reservation, JugadorID: &player, ActorID: player,
		NuevoInicio: fixtureDay.Add(12 * time.Hour), NuevoFin: fixtureDay.Add(13 * time.Hour)}
	if _, err := repo.ReprogramarJugadorTx(ctx, move); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.ReprogramarJugadorTx(ctx, move); err == nil {
		t.Fatal("se aceptó un reintento de reprogramación al mismo turno")
	}
	if _, err := repo.CancelReservaJugadorTx(ctx, player, reservation, "Motivo privado sintético"); err != nil {
		t.Fatal(err)
	}
	exec(`UPDATE complejos SET modalidad_pago = 'CON_ADELANTO', valor_adelanto = 30 WHERE id = $1`, site)
	payable := hold(site, court, 14)
	comp := RegisterComprobanteParams{ComprobanteID: uuid.New(), ReservaID: payable, JugadorID: player,
		MetodoPagoID: method, CodigoOperacion: "privado-56B1", MontoDeclarado: 30, EvidenciaStorageKey: "test/voucher.png"}
	if _, err := repo.RegisterComprobanteTx(ctx, comp); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RegisterComprobanteTx(ctx, comp); err == nil {
		t.Fatal("se aceptó el reintento de comprobante")
	}
	confirmed := func(start, end time.Time) uuid.UUID {
		t.Helper()
		return id(`INSERT INTO reservas (complejo_id,cancha_id,jugador_id,origen,estado,rango_horario,
			terminos_aceptados_at,precio_base,monto_total,monto_adelanto,saldo_pendiente)
			VALUES ($1,$2,$3,'APP','CONFIRMADA',tstzrange($4,$5,'[)'),NOW(),100,100,0,100) RETURNING id`,
			site, court, player, start, end)
	}
	noShow := confirmed(now.Add(-2*time.Hour), now.Add(-time.Hour))
	if _, err := repo.MarkNoShowTx(ctx, site, noShow, second, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.CorregirNoShowTx(ctx, site, noShow, owner, "Asistencia verificada"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.CorregirNoShowTx(ctx, site, noShow, owner, "Asistencia verificada"); err != nil {
		t.Fatal(err)
	}
	arrival := confirmed(now.Add(-15*time.Minute), now.Add(45*time.Minute))
	if _, err := repo.CheckinReservaTx(ctx, site, arrival, second, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.CheckinReservaTx(ctx, site, arrival, second, ""); err == nil {
		t.Fatal("se aceptó un reintento de llegada")
	}
	if _, err := repo.CobrarSaldoTx(ctx, site, arrival, second, "EFECTIVO"); err != nil {
		t.Fatal(err)
	}
	want := map[string]int{
		NotifReservaPorValidar: 1, NotifReservaConfirmada: 1, NotifReservaReprogramada: 1, NotifReservaCancelada: 1,
		NotifComprobantePorValidar: 1, NotifReservaNoShow: 1, NotifCobroEnCanchaPendiente: 2,
	}
	for _, token := range []string{"first", "second"} {
		out := list(token, "?vista=todas")
		counts := make(map[string]int)
		for _, item := range out.Items {
			counts[item.Tipo]++
			if strings.Contains(item.Mensaje, "S/") || strings.Contains(item.Mensaje, "privado") {
				t.Fatalf("aviso con datos innecesarios: %+v", item)
			}
		}
		if !maps.Equal(counts, want) {
			t.Fatalf("eventos para %s: %v, esperado %v", token, counts, want)
		}
	}
	check("other", foreignReserva)
	if got := list("player", ""); got.Total != 4 || got.Items[0].Tipo != NotifCobroEnCancha ||
		got.Items[1].Tipo != NotifLlegadaRegistrada || got.Items[2].Tipo != NotifReservaNoShow ||
		got.Items[3].Tipo != NotifReservaConfirmada {
		t.Fatalf("avisos del jugador: %+v", got)
	}
	t.Log("Eventos, actualización de contador, privacidad del contenido y reintentos verificados, incluida la aprobación concurrente.")

	// T6.2: comprobar la recuperación de un rechazo y las copias de revisión por rol.
	pending, err := repo.GetDuenoReservaDetail(ctx, site, payable)
	if err != nil || pending.Estado != EstadoPorValidar || pending.AdelantoRecibido != 0 {
		t.Fatalf("comprobante en revisión contabilizado: %+v, %v", pending, err)
	}
	const motivoPago = "La referencia no coincide"
	if _, err := repo.RechazarComprobanteTx(ctx, site, payable, second, motivoPago); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RechazarComprobanteTx(ctx, site, payable, second, motivoPago); !errors.Is(err, ErrInvalidReservaState) {
		t.Fatalf("rechazo repetido: %v", err)
	}
	if _, err := repo.RegisterComprobanteTx(ctx, comp); !errors.Is(err, ErrInvalidReservaState) {
		t.Fatalf("reenvío en reserva rechazada: %v", err)
	}
	service := NewService(repo, nil, nil)
	checkRejected := func(booking uuid.UUID, motivo string, hasVoucher bool) {
		t.Helper()
		detail, err := service.GetJugadorReservaDetail(ctx, player, booking)
		if err != nil || detail.Estado != EstadoRechazada || detail.MotivoRechazo == nil || *detail.MotivoRechazo != motivo || detail.CodigoQR != nil {
			t.Fatalf("detalle recuperado: %+v, %v", detail, err)
		}
		operational, err := repo.GetDuenoReservaDetail(ctx, site, booking)
		if err != nil || operational.AdelantoRecibido != 0 {
			t.Fatalf("reserva rechazada contabilizada: %+v, %v", operational, err)
		}
		var recovered JugadorReservaDetail
		request("player", http.MethodGet, "/jugador/reservas/"+booking.String(), "", http.StatusOK, &recovered)
		if recovered.MotivoRechazo == nil || *recovered.MotivoRechazo != motivo || recovered.Estado != EstadoRechazada {
			t.Fatalf("motivo ausente de la respuesta HTTP: %+v", recovered)
		}
		if hasVoucher && (len(detail.Comprobantes) != 1 || detail.Comprobantes[0].EstadoRevision != "RECHAZADO") {
			t.Fatalf("comprobante rechazado: %+v", detail.Comprobantes)
		}
		if !hasVoucher && len(detail.Comprobantes) != 0 {
			t.Fatal("solicitud sin adelanto con comprobante")
		}
		if _, err := service.GetJugadorReservaDetail(ctx, owner, booking); !errors.Is(err, ErrReservaForbidden) {
			t.Fatalf("detalle ajeno expuesto: %v", err)
		}
		for _, token := range []string{"first", "second", "owner", "player"} {
			count := 0
			for _, item := range list(token, "").Items {
				if item.ReservaID != nil && *item.ReservaID == booking && item.Tipo == NotifComprobanteRechazado {
					count++
					if token != "player" && strings.Contains(item.Mensaje, motivo) {
						t.Fatalf("motivo difundido a la bandeja operativa: %+v", item)
					}
				}
			}
			if count != 1 {
				t.Fatalf("avisos de rechazo para %s: %d", token, count)
			}
		}
	}
	checkRejected(payable, motivoPago, true)
	exec(`UPDATE complejos SET modalidad_pago = 'SIN_ADELANTO' WHERE id = $1`, site)
	withoutAdvance := hold(site, court, 15)
	const motivoSolicitud = "Horario no disponible por mantenimiento"
	if _, err := repo.RechazarComprobanteTx(ctx, site, withoutAdvance, second, motivoSolicitud); err != nil {
		t.Fatal(err)
	}
	checkRejected(withoutAdvance, motivoSolicitud, false)
	exec(`UPDATE complejos SET modalidad_pago = 'CON_ADELANTO', valor_adelanto = 30 WHERE id = $1`, site)
	approvedWithAdvance := hold(site, court, 17)
	comp.ComprobanteID, comp.ReservaID, comp.CodigoOperacion = uuid.New(), approvedWithAdvance, "t62-aprobado"
	if _, err := repo.RegisterComprobanteTx(ctx, comp); err != nil {
		t.Fatal(err)
	}
	if detail, err := service.GetJugadorReservaDetail(ctx, player, approvedWithAdvance); err != nil || detail.Estado != EstadoPorValidar || detail.CodigoQR != nil {
		t.Fatalf("recuperación pendiente: %+v, %v", detail, err)
	}
	if detail, err := repo.AprobarComprobanteTx(ctx, site, approvedWithAdvance, second, uuid.NewString()); err != nil || detail.AdelantoRecibido != 30 {
		t.Fatalf("aprobación del adelanto: %+v, %v", detail, err)
	}
	if detail, err := service.GetJugadorReservaDetail(ctx, player, approvedWithAdvance); err != nil || detail.Estado != EstadoConfirmada || detail.CodigoQR == nil {
		t.Fatalf("recuperación confirmada: %+v, %v", detail, err)
	}
	for _, token := range []string{"first", "second", "owner", "player"} {
		count := 0
		for _, item := range list(token, "").Items {
			if item.ReservaID != nil && *item.ReservaID == approvedWithAdvance && item.Tipo == NotifReservaConfirmada {
				count++
			}
		}
		if count != 1 {
			t.Fatalf("avisos de aprobación por recepción para %s: %d", token, count)
		}
	}
	check("other", foreignReserva)

	// Simula un token aún aceptado por la capa de autenticación después de la baja.
	exec(`UPDATE recepcionistas_complejo SET activo = false WHERE usuario_id = $1`, first)
	if got := list("first", ""); got.Total != 0 || got.TotalNoLeidas != 0 || len(got.Items) != 0 {
		t.Fatalf("revocación de la consulta: %+v", got)
	}
	if got := summary("first", initial.Corte); got.TotalNoLeidas != 0 || len(got.Nuevas) != 0 {
		t.Fatalf("revocación del resumen: %+v", got)
	}
	request("first", http.MethodPatch, pathA+"/archivar", "", http.StatusNotFound, nil)
	request("first", http.MethodPost, "/notificaciones/seleccion", fmt.Sprintf(`{"accion":"leer","ids":[%q]}`, itemA.ID),
		http.StatusOK, &selected)
	if selected.Procesadas != 0 || selected.Omitidas != 1 {
		t.Fatalf("revocación de selección: %+v", selected)
	}
	var bulk struct {
		Marcadas   int `json:"marcadas_leidas"`
		Archivadas int `json:"archivadas"`
	}
	request("first", http.MethodPost, "/notificaciones/leer-todas", "", http.StatusOK, &bulk)
	request("first", http.MethodPost, "/notificaciones/archivar-leidas?corte="+time.Now().UTC().Format(time.RFC3339Nano),
		"", http.StatusOK, &bulk)
	if bulk.Marcadas != 0 || bulk.Archivadas != 0 {
		t.Fatalf("revocación de acciones globales: %+v", bulk)
	}
	exec(`UPDATE complejos SET modalidad_pago = 'SIN_ADELANTO' WHERE id = $1`, site)
	after := hold(site, court, 16)
	var recipient uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT usuario_id FROM notificaciones WHERE reserva_id=$1 AND usuario_id IN ($2,$3,$4)`,
		after, first, second, disabled).Scan(&recipient); err != nil || recipient != second {
		t.Fatalf("destinatario posterior a la baja: %s, %v", recipient, err)
	}
	var excluded int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM notificaciones WHERE reserva_id=$1 AND usuario_id IN ($2,$3)`,
		after, first, disabled).Scan(&excluded); err != nil || excluded != 0 {
		t.Fatalf("se emitieron avisos para asignaciones inactivas: %d, %v", excluded, err)
	}
	t.Log("La baja bloqueó listas, conteos y mutaciones con el token simulado, y excluyó al destinatario de avisos posteriores.")

	t.Run("T63GestionJugador", func(t *testing.T) {
		before, err := service.GetJugadorReservaDetail(ctx, player, approvedWithAdvance)
		if err != nil || before.CodigoQR == nil || before.MontoAdelanto != 30 {
			t.Fatalf("reserva inicial: %+v, %v", before, err)
		}
		path := "/jugador/reservas/" + approvedWithAdvance.String()
		payload := func(hour int, expected int16, total float64, advance float64) string {
			start := fixtureDay.Add(time.Duration(hour) * time.Hour)
			return fmt.Sprintf(`{"cancha_id":%q,"nuevo_inicio":%q,"nuevo_fin":%q,"reprogramaciones_esperadas":%d,"importes_esperados":{"monto_total":%f,"monto_adelanto":%f}}`,
				court, start.Format(time.RFC3339), start.Add(time.Hour).Format(time.RFC3339), expected, total, advance)
		}
		var quote JugadorReservaDetail
		request("player", http.MethodPost, path+"/reprogramar/cotizar", payload(16, 0, 100, 30), http.StatusConflict, nil)
		request("player", http.MethodPost, path+"/reprogramar", payload(16, 0, 100, 30), http.StatusConflict, nil)
		request("owner", http.MethodPost, path+"/reprogramar/cotizar", payload(18, 0, 100, 30), http.StatusForbidden, nil)
		request("player", http.MethodPost, path+"/reprogramar/cotizar", payload(18, 0, 100, 30), http.StatusOK, &quote)
		if quote.CotizacionReprogramacion == nil || quote.CotizacionReprogramacion.SaldoPendiente != 70 ||
			quote.ReprogramacionesCount != 0 || !quote.Inicio.Equal(before.Inicio) {
			t.Fatalf("cotización alteró la reserva: %+v", quote)
		}
		otherPlayer := user(apphttp.RoleJugador, "t63-other")
		if _, err := repo.ReprogramarJugadorTx(ctx, ReprogramarTxInput{ReservaID: approvedWithAdvance,
			JugadorID: &otherPlayer, ActorID: otherPlayer, SoloCotizar: true,
			NuevoInicio: fixtureDay.Add(18 * time.Hour), NuevoFin: fixtureDay.Add(19 * time.Hour)}); !errors.Is(err, ErrReservaForbidden) {
			t.Fatalf("cotización ajena: %v", err)
		}
		request("player", http.MethodPost, path+"/reprogramar", payload(18, 0, 99, 30), http.StatusConflict, nil)
		afterQuote, err := service.GetJugadorReservaDetail(ctx, player, approvedWithAdvance)
		if err != nil || !afterQuote.Inicio.Equal(before.Inicio) || afterQuote.ReprogramacionesCount != 0 {
			t.Fatalf("cotización o precio obsoleto modificó el turno: %+v, %v", afterQuote, err)
		}

		// Dos confirmaciones desde la misma versión no pueden consumir ambas reprogramaciones.
		count := int16(0)
		moves := make(chan error, 2)
		for _, hour := range []int{18, 19} {
			go func(hour int) {
				_, err := repo.ReprogramarJugadorTx(ctx, ReprogramarTxInput{
					ReservaID: approvedWithAdvance, JugadorID: &player, ActorID: player,
					NuevoInicio: fixtureDay.Add(time.Duration(hour) * time.Hour), NuevoFin: fixtureDay.Add(time.Duration(hour+1) * time.Hour),
					ReprogramacionesEsperadas: &count, ImportesEsperados: &ImportesEsperados{MontoTotal: 100, MontoAdelanto: 30},
				})
				moves <- err
			}(hour)
		}
		success := 0
		for i := 0; i < 2; i++ {
			if err := <-moves; err == nil {
				success++
			} else if !errors.Is(err, ErrInvalidReservaState) {
				t.Fatal(err)
			}
		}
		moved, err := service.GetJugadorReservaDetail(ctx, player, approvedWithAdvance)
		if err != nil || success != 1 || moved.ReprogramacionesCount != 1 || moved.CodigoQR == nil ||
			*moved.CodigoQR != *before.CodigoQR || moved.SaldoPendiente != 70 || moved.Inicio.Equal(before.Inicio) {
			t.Fatalf("cambios concurrentes o ticket: %d, %+v, %v", success, moved, err)
		}
		// La franja anterior queda disponible. El nuevo turno más barato conserva la transferencia original.
		var overlaps int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM reservas WHERE cancha_id=$1
			AND rango_horario && tstzrange($2,$3,'[)') AND estado IN ('PENDIENTE_PAGO','POR_VALIDAR','CONFIRMADA','COMPLETADA')`,
			court, before.Inicio, before.Fin).Scan(&overlaps); err != nil || overlaps != 0 {
			t.Fatalf("turno anterior ocupado: %d, %v", overlaps, err)
		}
		exec(`UPDATE tarifas_franja SET precio_hora=20 WHERE complejo_id=$1`, site)
		request("player", http.MethodPost, path+"/reprogramar", payload(20, 1, 100, 30), http.StatusConflict, nil)
		request("player", http.MethodPost, path+"/reprogramar/cotizar", payload(20, 1, 20, 20), http.StatusOK, &quote)
		if quote.CotizacionReprogramacion == nil || quote.CotizacionReprogramacion.SaldoPendiente != 0 {
			t.Fatalf("cotización inferior al adelanto: %+v", quote)
		}
		request("player", http.MethodPost, path+"/reprogramar", payload(20, 1, 20, 20), http.StatusOK, &moved)
		if moved.Estado != EstadoConfirmada || moved.MontoTotal != 20 || moved.MontoAdelanto != 20 || moved.SaldoPendiente != 0 ||
			len(moved.Comprobantes) != 1 || moved.Comprobantes[0].MontoConciliado == nil || *moved.Comprobantes[0].MontoConciliado != 30 ||
			moved.CodigoQR == nil || *moved.CodigoQR != *before.CodigoQR || moved.ReprogramacionesCount != 2 || moved.ReembolsoPendiente {
			t.Fatalf("integridad económica y ticket: %+v", moved)
		}
		ownerDetail, err := repo.GetDuenoReservaDetail(ctx, site, approvedWithAdvance)
		if err != nil || ownerDetail.AdelantoRecibido != 30 || ownerDetail.SaldoPendiente != 0 {
			t.Fatalf("conciliación del dueño: %+v, %v", ownerDetail, err)
		}
		request("player", http.MethodPost, path+"/reprogramar", payload(21, 2, 20, 20), http.StatusUnprocessableEntity, nil)
		var canceled JugadorReservaDetail
		request("player", http.MethodPost, path+"/cancelar", "", http.StatusOK, &canceled)
		if canceled.Estado != EstadoCancelada || canceled.CodigoQR != nil || canceled.ReembolsoPendiente || len(canceled.Comprobantes) != 1 {
			t.Fatalf("cancelación del turno reprogramado: %+v", canceled)
		}
		request("player", http.MethodPost, path+"/cancelar", "", http.StatusConflict, nil)
		request("player", http.MethodPost, path+"/papelera", "", http.StatusNoContent, nil)
		request("player", http.MethodPost, path+"/restaurar", "", http.StatusNoContent, nil)
		restored, err := service.GetJugadorReservaDetail(ctx, player, approvedWithAdvance)
		if err != nil || restored.Estado != EstadoCancelada || restored.CodigoQR != nil || restored.ReprogramacionesCount != 2 {
			t.Fatalf("restauración alteró el turno: %+v, %v", restored, err)
		}
		var audits, ownerAlerts, receptionAlerts int
		if err := pool.QueryRow(ctx, `SELECT
			(SELECT count(*) FROM reserva_auditoria WHERE reserva_id=$1 AND accion IN ('RESERVA_REPROGRAMADA_JUGADOR','RESERVA_CANCELADA_JUGADOR')),
			(SELECT count(*) FROM notificaciones WHERE reserva_id=$1 AND usuario_id=$2 AND tipo IN ('RESERVA_REPROGRAMADA','RESERVA_CANCELADA')),
			(SELECT count(*) FROM notificaciones WHERE reserva_id=$1 AND usuario_id=$3 AND tipo IN ('RESERVA_REPROGRAMADA','RESERVA_CANCELADA'))`,
			approvedWithAdvance, owner, second).Scan(&audits, &ownerAlerts, &receptionAlerts); err != nil || audits != 3 || ownerAlerts != 3 || receptionAlerts != 3 {
			t.Fatalf("historial y avisos: auditorías=%d dueño=%d recepción=%d error=%v", audits, ownerAlerts, receptionAlerts, err)
		}
		// Dos reservas distintas compiten por una misma cancha y franja.
		competitor := hold(site, court, 22)
		for _, booking := range []uuid.UUID{after, competitor} {
			if err := approve(booking); err != nil {
				t.Fatal(err)
			}
		}
		for _, booking := range []uuid.UUID{after, competitor} {
			go func(booking uuid.UUID) {
				_, err := repo.ReprogramarJugadorTx(ctx, ReprogramarTxInput{ReservaID: booking, JugadorID: &player, ActorID: player,
					NuevoInicio: fixtureDay.Add(23 * time.Hour), NuevoFin: fixtureDay.Add(24 * time.Hour)})
				moves <- err
			}(booking)
		}
		success = 0
		for i := 0; i < 2; i++ {
			if err := <-moves; err == nil {
				success++
			} else if !errors.Is(err, ErrSlotNotAvailable) {
				t.Fatal(err)
			}
		}
		if success != 1 {
			t.Fatalf("solapamiento concurrente: %d confirmaciones", success)
		}

		// Un historial grande no oculta las reservas vigentes y todas siguen paginables.
		exec(`INSERT INTO reservas (complejo_id,cancha_id,jugador_id,estado,rango_horario,terminos_aceptados_at)
			SELECT $1,$2,$3,'CANCELADA',tstzrange($4,$5,'[)'),now() FROM generate_series(1,55)`, site, court, player, before.Inicio, before.Fin)
		page, total, _, err := repo.ListJugadorReservas(ctx, player, ListJugadorReservasFilter{Limit: 50})
		if err != nil || len(page) != 50 || total <= 50 || esEstadoTerminal(page[0].Estado) {
			t.Fatalf("página activa inicial: total=%d error=%v", total, err)
		}
		next, _, _, err := repo.ListJugadorReservas(ctx, player, ListJugadorReservasFilter{Limit: 50, Offset: 50})
		if err != nil || len(page)+len(next) != total {
			t.Fatalf("paginación: %d+%d de %d, error=%v", len(page), len(next), total, err)
		}
	})

}
