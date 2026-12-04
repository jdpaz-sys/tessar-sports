package suscripciones

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io"
	"io/fs"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/db"
	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/complejos"
	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/modules/geo"
)

const archivoMigracionB4 = "000007_autogestion_pago_saas_sunat"

func TestB4ValidacionFiscalYArchivos(t *testing.T) {
	for _, caso := range []struct {
		total, base, igv int64
		tasa             int16
		aplica           bool
	}{{10000, 8475, 1525, 18, true}, {10000, 10000, 0, 0, false},
		{59, 50, 9, 18, true}, {9999999999, 8474576270, 1525423729, 18, true}} {
		base, tasa, igv := calcularIGVSaaS(caso.total, caso.aplica)
		if base != caso.base || tasa != caso.tasa || igv != caso.igv {
			t.Errorf("total %d con IGV %v: base=%d tasa=%d IGV=%d", caso.total, caso.aplica, base, tasa, igv)
		}
	}
	for doc, esperado := range map[string]bool{"20131312955": true, "20131312954": false, "00000000000": false, "12345678": false} {
		if rucValido(doc) != esperado {
			t.Errorf("RUC %q: se esperaba %v", doc, esperado)
		}
	}
	for _, caso := range []struct {
		tipo, doc string
		valido    bool
	}{{"BOLETA", "01234567", true}, {"BOLETA", "1234567a", false}, {"FACTURA", "01234567", false},
		{"FACTURA", "20131312955", true}, {"BOLETA", "20131312955", false}} {
		req := solicitudSaaSInput{PlanID: uuid.New(), Metodo: "YAPE", Codigo: "P1", TipoComprobante: caso.tipo,
			NumDoc: caso.doc, RazonSocial: "Cliente"}
		if err := req.validar(); (err == nil) != caso.valido {
			t.Errorf("%s, %s: %v", caso.tipo, caso.doc, err)
		}
	}

	if !db.IsAllowedPrivatePDF([]byte("%PDF-1.7\n")) || db.IsAllowedPrivatePDF([]byte("X%PDF-1.7")) {
		t.Fatal("firma PDF no validada")
	}
	full := make([]byte, db.MaxImageBytes+1)
	copy(full, "%PDF-")
	if !db.IsAllowedPrivatePDF(full[:db.MaxImageBytes]) || db.IsAllowedPrivatePDF(full) {
		t.Fatal("límite de PDF incorrecto")
	}
}

func abrirPostgresB4(t *testing.T) (context.Context, *pgxpool.Pool) {
	t.Helper()
	dsn := os.Getenv("B4_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requiere B4_TEST_DATABASE_URL con PostgreSQL 16 y PostGIS")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	t.Cleanup(cancel)
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("no se pudo conectar al PostgreSQL de integración")
	}
	schemaName := "b4_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	schema := pgx.Identifier{schemaName}.Sanitize()
	t.Cleanup(func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		defer admin.Close(cleanup)
		if _, err := admin.Exec(cleanup, "DROP SCHEMA IF EXISTS "+schema+" CASCADE"); err != nil {
			t.Errorf("limpieza del esquema: %v", err)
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

	migrations := filepath.Join("..", "..", "..", "migrations")
	files, err := filepath.Glob(filepath.Join(migrations, "00000[1-6]*.up.sql"))
	if err != nil || len(files) != 6 {
		t.Fatalf("migraciones iniciales: %v %v", files, err)
	}
	files = append(files, filepath.Join(migrations, archivoMigracionB4+".up.sql"),
		filepath.Join(migrations, archivoMigracionB4+".down.sql"), filepath.Join(migrations, archivoMigracionB4+".up.sql"))
	for i, file := range files {
		sql, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		// Verifica y ejecuta con la misma conexión y search_path.
		conn, err := pool.Acquire(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var local bool
		err = conn.QueryRow(ctx, "SELECT current_schema()::text = $1", schemaName).Scan(&local)
		if err == nil && local {
			_, err = conn.Exec(ctx, string(sql))
		}
		conn.Release()
		if err != nil || !local {
			t.Fatalf("%s en esquema aislado: %v (local=%v)", filepath.Base(file), err, local)
		}
		if i >= 6 {
			var existe bool
			err = pool.QueryRow(ctx, "SELECT to_regclass(current_schema() || '.solicitudes_suscripcion') IS NOT NULL").Scan(&existe)
			if err != nil || existe != (i != 7) {
				t.Fatalf("estado de 000007 tras %s: existe=%v err=%v", filepath.Base(file), existe, err)
			}
			t.Logf("%s ejecutada en %s", filepath.Base(file), schema)
		}
	}
	return ctx, pool
}

type saasCacheTest struct {
	publico *geo.ValkeyCache
	slugs   []string
}

func (c *saasCacheTest) InvalidatePublicComplejo(ctx context.Context, slug string) error {
	c.slugs = append(c.slugs, slug)
	if c.publico != nil {
		return c.publico.InvalidatePublicComplejo(ctx, slug)
	}
	return nil
}

func TestB4FlujoHTTP(t *testing.T) {
	ctx, pool := abrirPostgresB4(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	id := func(sql string, args ...any) uuid.UUID {
		t.Helper()
		var result uuid.UUID
		if err := pool.QueryRow(ctx, sql, args...).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	user := func(role, name string) uuid.UUID {
		return id(`INSERT INTO usuarios (rol, email, password_hash, nombre_completo, telefono)
			VALUES ($1, $2, 'test', $3, '987654321') RETURNING id`, role, name+"@example.test", name)
	}
	slug := "b4-" + uuid.NewString()
	owner, other, staff, admin := user("DUENO", "owner"), user("DUENO", "other"),
		user("RECEPCIONISTA", "staff"), user("SUPER_ADMIN", "admin")
	trial := id(`INSERT INTO planes_suscripcion (codigo,nombre,periodicidad,unidad_duracion,cantidad_duracion,max_complejos)
		VALUES ('B4TRIAL','B4 prueba','PRUEBA','DIAS',14,2) RETURNING id`)
	plan := id(`INSERT INTO planes_suscripcion (codigo,nombre,periodicidad,unidad_duracion,cantidad_duracion,max_complejos,precio)
		VALUES ('B4MENSUAL','B4 mensual','MENSUAL','MESES',1,5,100) RETURNING id`)
	sede := func(owner uuid.UUID, slug, estado string) uuid.UUID {
		return id(`INSERT INTO complejos (dueno_id,plan_actual_id,slug,nombre,estado_suscripcion,suscripcion_vence_at)
			VALUES ($1,$2,$3,$3,$4,date_trunc('second',now()) + interval '5 days') RETURNING id`, owner, trial, slug, estado)
	}
	origin, otherOrigin := sede(owner, slug, EstadoPrueba), sede(other, slug+"-other", EstadoVencida)
	dir := t.TempDir()
	storage, err := db.NewLocalFileStorage(dir)
	if err != nil {
		t.Fatal(err)
	}
	repo := NewRepository(pool)
	cache := &saasCacheTest{}
	if raw := os.Getenv("B4_TEST_VALKEY_URL"); raw != "" {
		cfg, err := redis.ParseURL(raw)
		if err != nil {
			t.Fatal("URL de Valkey de integración inválida")
		}
		client := redis.NewClient(cfg)
		t.Cleanup(func() {
			_ = cache.publico.InvalidatePublicComplejo(context.Background(), slug)
			_ = client.Close()
		})
		cache.publico = geo.NewValkeyCache(client)
	}
	svc := NewService(repo, nil).WithPublicCacheInvalidator(cache, nil)
	saas := NewSaaSHandler(NewHandler(svc, nil), repo, storage)
	media := complejos.NewHandler(complejos.NewService(complejos.NewRepository(pool)).WithStorage(storage), nil)
	users := map[string]apphttp.AuthUser{
		"owner": {UserID: owner, Rol: apphttp.RoleDueno, ComplejoID: &origin},
		"other": {UserID: other, Rol: apphttp.RoleDueno, ComplejoID: &otherOrigin},
		"staff": {UserID: staff, Rol: apphttp.RoleRecepcionista, ComplejoID: &origin},
		"admin": {UserID: admin, Rol: apphttp.RoleSuperAdmin},
	}
	router := apphttp.NewRouter(apphttp.RouterConfig{
		TokenParser: func(token string) (apphttp.AuthUser, error) {
			if actor, ok := users[token]; ok {
				return actor, nil
			}
			return apphttp.AuthUser{}, errors.New("token de prueba inválido")
		},
		TenantChecker: apphttp.NewPostgresTenantChecker(pool),
		MountDueno:    saas.RegisterDuenoSaaS,
		MountAdmin:    saas.RegisterAdminSaaS,
		MountPublic:   media.RegisterPublicRoutes,
	})

	enviar := func(method, path, token, contentType string, body io.Reader) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, body)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", contentType)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		return res
	}
	jsonReq := func(method, path, token, body string) *httptest.ResponseRecorder {
		return enviar(method, path, token, "application/json", strings.NewReader(body))
	}
	esperar := func(res *httptest.ResponseRecorder, status int, code string) {
		t.Helper()
		if res.Code != status || (code != "" && !strings.Contains(res.Body.String(), `"code":"`+code+`"`)) {
			t.Fatalf("HTTP %d, se esperaba %d %s: %s", res.Code, status, code, res.Body)
		}
	}

	leer := func(res *httptest.ResponseRecorder, dst any) {
		t.Helper()
		var payload struct {
			Data json.RawMessage `json:"data"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &payload); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(payload.Data, dst); err != nil {
			t.Fatal(err)
		}
	}
	data := func(res *httptest.ResponseRecorder) map[string]any {
		t.Helper()
		var out map[string]any
		leer(res, &out)
		return out
	}
	var img bytes.Buffer
	if err := png.Encode(&img, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	formReq := func(path, token string, fields map[string]string, campo string, archivo []byte) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		mw := multipart.NewWriter(&body)
		for k, v := range fields {
			if err := mw.WriteField(k, v); err != nil {
				t.Fatal(err)
			}
		}
		if campo != "" {
			f, err := mw.CreateFormFile(campo, "archivo-del-cliente.bin")
			if err != nil {
				t.Fatal(err)
			}
			if _, err := f.Write(archivo); err != nil {
				t.Fatal(err)
			}
		}
		if err := mw.Close(); err != nil {
			t.Fatal(err)
		}
		return enviar(http.MethodPost, path, token, mw.FormDataContentType(), &body)
	}

	const duenoSedes = "/api/v1/dueno/complejos"
	const duenoPlanes = "/api/v1/dueno/planes"
	const duenoSolicitud = "/api/v1/dueno/suscripciones/solicitudes"
	const adminSolicitud = "/api/v1/admin/solicitudes-suscripcion"
	const adminConfig = "/api/v1/admin/config-pago-saas"
	alta := `{"nombre":"Sede adicional","departamento":"Lima","provincia":"Huaura","distrito":"Huacho"}`
	esperar(jsonReq(http.MethodPost, duenoSedes, "other", alta), 422, "SUSCRIPCION_NO_VIGENTE")
	esperar(jsonReq(http.MethodPost, duenoSedes, "staff", alta), 403, "FORBIDDEN")
	esperar(jsonReq(http.MethodGet, duenoPlanes, "staff", ""), 403, "FORBIDDEN")
	esperar(jsonReq(http.MethodGet, adminConfig, "owner", ""), 403, "FORBIDDEN")

	var wg sync.WaitGroup
	resultados := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			resultados <- jsonReq(http.MethodPost, duenoSedes, "owner", alta)
		}()
	}
	wg.Wait()
	close(resultados)
	var nuevaSede map[string]any
	var altas int
	for res := range resultados {
		if res.Code == 201 {
			nuevaSede = data(res)
			altas++
			if nuevaSede["id"] != res.Header().Get("X-Complejo-ID") || nuevaSede["telefono_contacto"] != "987654321" ||
				nuevaSede["estado_suscripcion"] != "PRUEBA" || nuevaSede["plan_actual"].(map[string]any)["id"] != trial.String() {
				t.Fatalf("sede no heredó plan, estado y contacto: %v", nuevaSede)
			}
		} else {
			esperar(res, 422, "LIMITE_PLAN_COMPLEJOS")
		}
	}
	if altas != 1 {
		t.Fatalf("altas concurrentes: %d", altas)
	}
	var venceIgual bool
	if err := pool.QueryRow(ctx, `SELECT a.suscripcion_vence_at = b.suscripcion_vence_at
		FROM complejos a, complejos b WHERE a.id = $1 AND b.id = $2`, origin, nuevaSede["id"]).Scan(&venceIgual); err != nil || !venceIgual {
		t.Fatalf("vigencia heredada: %v, %v", venceIgual, err)
	}
	if h := nuevaSede["historial"].([]any)[0].(map[string]any); h["monto_cobrado"] != float64(0) || h["dias_regalo"] != float64(0) {
		t.Fatalf("historial informativo: %v", h)
	}

	planes := jsonReq(http.MethodGet, duenoPlanes, "owner", "")
	esperar(planes, 200, "")
	oferta := data(planes)
	if oferta["plan_actual_id"] != trial.String() || oferta["solicitud_pendiente"] != nil ||
		oferta["pago_saas"].(map[string]any)["configurado"] != false {
		t.Fatalf("oferta inicial: %v", oferta)
	}
	for _, p := range oferta["planes"].([]any) {
		if p.(map[string]any)["periodicidad"] == "PRUEBA" {
			t.Fatal("se listó un plan de prueba")
		}
	}

	config := func(regimen string) *httptest.ResponseRecorder {
		return jsonReq(http.MethodPut, adminConfig, "admin", `{"emisor_ruc":"20131312955","emisor_razon_social":"Emisor",
			"regimen_tributario":"`+regimen+`","aplica_igv":true,"titular":"Titular","yape_numero":"987654321"}`)
	}
	nrus := config("NRUS")
	esperar(nrus, 200, "")
	if c := data(nrus); c["aplica_igv"] != false || c["configurado"] != true {
		t.Fatalf("configuración NRUS: %v", c)
	}

	subir := func(token, codigo, tipo, doc string, img []byte) *httptest.ResponseRecorder {
		return formReq(duenoSolicitud, token, map[string]string{"plan_id": plan.String(), "metodo_pago_saas": "YAPE",
			"codigo_operacion": codigo, "tipo_comprobante_solicitado": tipo, "cliente_num_doc": doc,
			"cliente_razon_social": "Cliente de prueba"}, "comprobante", img)
	}
	esperar(subir("other", "NRUS-1", "FACTURA", "20131312955", img.Bytes()), 422, "EMISOR_SOLO_BOLETA")
	esperar(subir("other", "NRUS-1", "BOLETA", "12345678", []byte("imagen inválida")), 415, "ARCHIVO_NO_ADMITIDO")
	esperar(subir("other", "NRUS-1", "BOLETA", "12345678", make([]byte, db.MaxImageBytes+1)), 413, "ARCHIVO_DEMASIADO_GRANDE")
	nrusReq := subir("other", "NRUS-1", "BOLETA", "12345678", img.Bytes())
	esperar(nrusReq, 201, "")
	nrusData := data(nrusReq)
	if nrusData["igv_monto"] != float64(0) || nrusData["subtotal_gravado"] != float64(100) {
		t.Fatalf("solicitud NRUS: %v", nrusData)
	}
	nrusPath := adminSolicitud + "/" + nrusData["id"].(string)
	esperar(jsonReq(http.MethodPost, nrusPath+"/rechazar", "admin", `{"motivo_rechazo":"Comprobante ilegible"}`), 200, "")
	esperar(jsonReq(http.MethodPost, nrusPath+"/rechazar", "admin", `{"motivo_rechazo":"Comprobante ilegible"}`), 409, "SOLICITUD_YA_PROCESADA")

	esperar(config("MYPE"), 200, "")
	qr := formReq(adminConfig+"/qr", "admin", nil, "qr", img.Bytes())
	esperar(qr, 200, "")
	qrViejo := data(qr)["qr_url"].(string)
	esperar(jsonReq(http.MethodGet, qrViejo, "owner", ""), 200, "")
	qr = formReq(adminConfig+"/qr", "admin", nil, "qr", img.Bytes())
	esperar(qr, 200, "")
	esperar(jsonReq(http.MethodGet, qrViejo, "owner", ""), 404, "")

	sub := subir("owner", "X7810", "FACTURA", "20131312955", img.Bytes())
	esperar(sub, 201, "")
	s := data(sub)
	sID := s["id"].(string)
	if s["monto_total"] != float64(100) || s["subtotal_gravado"] != 84.75 || s["igv_monto"] != 15.25 || s["igv_tasa"] != float64(18) {
		t.Fatalf("snapshot financiero: %v", s)
	}
	esperar(subir("owner", "OTRO", "FACTURA", "20131312955", img.Bytes()), 409, "SOLICITUD_PENDIENTE_EXISTE")
	entradas, err := os.ReadDir(filepath.Join(dir, filepath.FromSlash(prefijoPrivadoSaaS(owner))))
	if err != nil || len(entradas) != 1 {
		t.Fatalf("queda evidencia huérfana tras rollback: %v, %v", entradas, err)
	}
	otroSub := subir("other", " x7810 ", "BOLETA", "12345678", img.Bytes())
	esperar(otroSub, 201, "")
	otroPath := adminSolicitud + "/" + data(otroSub)["id"].(string)
	estado := jsonReq(http.MethodGet, adminSolicitud+"?estado=POR_VALIDAR&page=1&limit=1", "admin", "")
	esperar(estado, 200, "")
	inbox := data(estado)
	if inbox["total"] != float64(2) || inbox["total_pages"] != float64(2) ||
		inbox["items"].([]any)[0].(map[string]any)["alerta_operacion_duplicada"] != true ||
		inbox["items"].([]any)[0].(map[string]any)["dias_regalo_disponible"] != true {
		t.Fatalf("bandeja: %v", inbox)
	}
	ownerPath := duenoSolicitud + "/" + sID
	adminPath := adminSolicitud + "/" + sID
	esperar(jsonReq(http.MethodGet, ownerPath+"/evidencia", "other", ""), 404, "")
	esperar(jsonReq(http.MethodGet, ownerPath+"/evidencia", "staff", ""), 403, "")
	esperar(jsonReq(http.MethodGet, adminPath+"/evidencia", "admin", ""), 200, "")
	evidencia := jsonReq(http.MethodGet, ownerPath+"/evidencia", "owner", "")
	esperar(evidencia, 200, "")
	if evidencia.Header().Get("Cache-Control") != "private, no-store" || evidencia.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("encabezados de la evidencia: %v", evidencia.Header())
	}
	rutaPrivada := db.PublicMediaURLPrefix + prefijoPrivadoSaaS(owner) + entradas[0].Name()
	esperar(jsonReq(http.MethodGet, rutaPrivada, "owner", ""), 403, "")

	if cache.publico != nil {
		for _, key := range []string{slug, nuevaSede["slug"].(string)} {
			if err := cache.publico.SetPublicComplejo(ctx, key, geo.PublicComplejoFicha{}, time.Minute); err != nil {
				t.Fatal(err)
			}
		}
	}

	exec("UPDATE planes_suscripcion SET precio = 110, activo = false WHERE id = $1", plan)
	aprob := jsonReq(http.MethodPost, adminPath+"/aprobar", "admin", `{"dias_regalo":4,"observaciones":"Pago conciliado"}`)
	esperar(aprob, 200, "")
	aprobada := data(aprob)
	if aprobada["revisado_por"] != admin.String() || aprobada["estado_emision_sunat"] != "PENDIENTE" ||
		aprobada["estado"] != "APROBADA" || aprobada["suscripcion_historial_id"] == nil || aprobada["dias_regalo_otorgados"] != float64(4) {
		t.Fatalf("aprobación: %v", aprobada)
	}
	esperar(jsonReq(http.MethodPost, adminPath+"/aprobar", "admin", ""), 409, "SOLICITUD_YA_PROCESADA")
	esperar(jsonReq(http.MethodPost, otroPath+"/aprobar", "admin", ""), 409, "CODIGO_OPERACION_DUPLICADO")

	var synced, vigencias, cobrado int
	if err := pool.QueryRow(ctx, `SELECT count(*), count(DISTINCT suscripcion_vence_at) FROM complejos
		WHERE dueno_id = $1 AND plan_actual_id = $2 AND estado_suscripcion = 'ACTIVA'`, owner, plan).Scan(&synced, &vigencias); err != nil || synced != 2 || vigencias != 1 {
		t.Fatalf("sincronización de sedes: %d %d %v", synced, vigencias, err)
	}
	if err := pool.QueryRow(ctx, `SELECT monto_cobrado::int FROM suscripciones_historial WHERE id = $1`,
		aprobada["suscripcion_historial_id"]).Scan(&cobrado); err != nil || cobrado != 100 {
		t.Fatalf("historial cobrado: %d %v", cobrado, err)
	}
	if len(cache.slugs) != 2 || !slices.Contains(cache.slugs, slug) || !slices.Contains(cache.slugs, nuevaSede["slug"].(string)) {
		t.Fatalf("invalidación de slugs: %v", cache.slugs)
	}
	if cache.publico != nil {
		for _, key := range cache.slugs {
			item, err := cache.publico.GetPublicComplejo(ctx, key)
			if err != nil || item != nil {
				t.Fatalf("el slug %s sigue en Valkey: %v %v", key, item, err)
			}
		}
	}

	exec("UPDATE planes_suscripcion SET activo = true WHERE id = $1", plan)
	renov := subir("owner", "PRORROGA", "BOLETA", "12345678", img.Bytes())
	esperar(renov, 201, "")
	renovPath := adminSolicitud + "/" + data(renov)["id"].(string) + "/aprobar"
	esperar(jsonReq(http.MethodPost, renovPath, "admin", `{"dias_regalo":1}`), 422, "DIAS_REGALO_SOLO_PRIMERA_COMPRA")
	esperar(jsonReq(http.MethodGet, ownerPath+"/comprobante-sunat", "owner", ""), 404, "")
	pdf := []byte("%PDF-1.7\n%%EOF")
	parms := map[string]string{"comprobante_sunat_numero": "F001-000001"}
	esperar(formReq(adminPath+"/comprobante-sunat", "admin", parms, "pdf", []byte("falso")), 415, "ARCHIVO_NO_ADMITIDO")
	esperar(formReq(adminPath+"/comprobante-sunat", "admin", parms, "pdf", pdf), 200, "")
	pdfRes := jsonReq(http.MethodGet, ownerPath+"/comprobante-sunat", "owner", "")
	esperar(pdfRes, 200, "")
	if !bytes.Equal(pdfRes.Body.Bytes(), pdf) || pdfRes.Header().Get("Content-Type") != "application/pdf" ||
		pdfRes.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("PDF privado incorrecto: %v %s", pdfRes.Header(), pdfRes.Body)
	}
	esperar(jsonReq(http.MethodGet, ownerPath+"/comprobante-sunat", "other", ""), 404, "")
	esperar(jsonReq(http.MethodGet, ownerPath+"/comprobante-sunat", "staff", ""), 403, "")
	var anteriores []string
	if err := filepath.WalkDir(filepath.Join(dir, filepath.FromSlash(prefijoPrivadoSaaS(owner))),
		func(path string, d fs.DirEntry, err error) error {
			if err == nil && !d.IsDir() && strings.HasSuffix(path, ".pdf") {
				anteriores = append(anteriores, path)
			}
			return err
		}); err != nil || len(anteriores) != 1 {
		t.Fatalf("PDF anterior: %v %v", anteriores, err)
	}
	esperar(formReq(adminPath+"/comprobante-sunat", "admin", parms, "pdf", append(pdf, '\n')), 200, "")
	if _, err := os.Stat(anteriores[0]); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("PDF anterior no eliminado: %v", err)
	}

	historial := jsonReq(http.MethodGet, duenoSolicitud, "owner", "")
	esperar(historial, 200, "")
	var historico []map[string]any
	leer(historial, &historico)
	if len(historico) != 2 || historico[1]["tiene_pdf_sunat"] != true || historico[1]["comprobante_sunat_numero"] != "F001-000001" ||
		strings.Contains(historial.Body.String(), "_storage_key") || strings.Contains(historial.Body.String(), "_pdf_key") {
		t.Fatalf("historial: %s", historial.Body)
	}

	var auditados int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM admin_audit WHERE actor_id = $1
		AND entidad IN ('config_pago_saas', 'solicitudes_suscripcion')`, admin).Scan(&auditados); err != nil || auditados < 8 {
		t.Fatalf("auditoría: %d %v", auditados, err)
	}
	if _, err := pool.Exec(ctx, "UPDATE solicitudes_suscripcion SET codigo_operacion = 'MUTADO' WHERE id = $1", sID); err == nil {
		t.Fatal("se permitió mutar la evidencia de pago")
	}

	// Dos dueños pueden enviar la misma operación, pero solo una aprobación puede cobrarla.
	esperar(jsonReq(http.MethodPost, otroPath+"/rechazar", "admin", `{"motivo_rechazo":"Operación ya aprobada"}`), 200, "")
	esperar(jsonReq(http.MethodPost, strings.TrimSuffix(renovPath, "/aprobar")+"/rechazar",
		"admin", `{"motivo_rechazo":"Solicitud de prueba reemplazada"}`), 200, "")
	resultados = make(chan *httptest.ResponseRecorder, 2)
	inicio := make(chan struct{})
	for _, token := range []string{"owner", "other"} {
		res := subir(token, "CONCURRENTE", "BOLETA", "12345678", img.Bytes())
		esperar(res, 201, "")
		path := adminSolicitud + "/" + data(res)["id"].(string) + "/aprobar"
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-inicio
			resultados <- jsonReq(http.MethodPost, path, "admin", `{"comprobante_sunat_numero":"B001-12345678"}`)
		}()
	}
	close(inicio)
	wg.Wait()
	close(resultados)
	var aprobaciones int
	for res := range resultados {
		if res.Code == 200 {
			aprobaciones++
			out := data(res)
			if out["estado_emision_sunat"] != "EMITIDO_MANUAL" || out["comprobante_sunat_numero"] != "B001-12345678" || out["tiene_pdf_sunat"] != false {
				t.Fatalf("emisión al aprobar: %v", out)
			}
		} else {
			esperar(res, 409, "CODIGO_OPERACION_DUPLICADO")
		}
	}
	if aprobaciones != 1 {
		t.Fatalf("aprobaciones de una misma operación: %d", aprobaciones)
	}
}
