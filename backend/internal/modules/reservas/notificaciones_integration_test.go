package reservas

import (
	"encoding/json"
	"errors"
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
	scope := notificacionScope{ComplejoID: &first, Dueno: true}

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
	pagina := listar(false, true, &notificacionCursor{CreatedAt: inicial.Items[0].CreatedAt, ID: b})
	if len(pagina.Items) != 1 || pagina.Items[0].ID != a {
		t.Fatalf("el cursor perdió el aviso: %+v", pagina)
	}
	if recuperada := actualizar(b, notificacionRestaurar); recuperada.ArchivadaAt != nil || recuperada.Leida {
		t.Fatal("restaurar alteró el estado previo")
	}
	for _, notifID := range []uuid.UUID{c, ajena} {
		if _, err := repo.UpdateNotificacion(ctx, owner, notifID, scope, notificacionLeer); !errors.Is(err, ErrNotificacionNotFound) {
			t.Fatalf("actualización fuera del alcance: %v", err)
		}
	}
	global, err := repo.ListNotificaciones(ctx, owner, ListNotificacionesFilter{
		notificacionScope: notificacionScope{Dueno: true}, Limit: 20,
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
		notificacionScope: notificacionScope{ComplejoID: &second, Dueno: true}, Limit: 1,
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
		MountAuthenticated: handler.RegisterAuthenticatedRoutes,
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
