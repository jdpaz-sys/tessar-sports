package suscripciones

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/db"
	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
)

type errorSaaS struct {
	status  int
	code    string
	message string
}

func (e *errorSaaS) Error() string { return e.message }

var (
	errSaaSNoEncontrado       = &errorSaaS{404, "SOLICITUD_O_ARCHIVO_NO_ENCONTRADO", "Solicitud o archivo no encontrado"}
	errSaaSPendiente          = &errorSaaS{409, "SOLICITUD_PENDIENTE_EXISTE", "Ya existe una solicitud pendiente"}
	errSaaSOperacionDuplicada = &errorSaaS{409, "CODIGO_OPERACION_DUPLICADO", "El código de operación ya fue aprobado para este medio de pago"}
	errSaaSProcesada          = &errorSaaS{409, "SOLICITUD_YA_PROCESADA", "La solicitud ya fue procesada"}
	errSaaSNoAprobada         = &errorSaaS{409, "SOLICITUD_NO_APROBADA", "La solicitud debe estar aprobada"}
	errSaaSSoloBoleta         = &errorSaaS{422, "EMISOR_SOLO_BOLETA", "El emisor solo puede emitir boletas"}
	errSaaSSinConfig          = &errorSaaS{422, "PAGO_SAAS_NO_CONFIGURADO", "El emisor o sus medios de cobro aún no están configurados"}
	errSaaSNumero             = &errorSaaS{400, "NUMERO_SUNAT_INVALIDO", "La serie y el correlativo deben corresponder al tipo de comprobante solicitado"}
	errSaaSMultipart          = &errorSaaS{400, "INVALID_MULTIPART", "Envía un formulario multipart/form-data válido"}
	errSaaSArchivoRequerido   = &errorSaaS{400, "ARCHIVO_REQUERIDO", "Envía un archivo en el campo indicado"}
	errSaaSArchivoGrande      = &errorSaaS{413, "ARCHIVO_DEMASIADO_GRANDE", "El archivo no debe superar 5 MiB"}
	errSaaSTipoArchivo        = &errorSaaS{415, "ARCHIVO_NO_ADMITIDO", "El contenido del archivo no corresponde a un formato admitido"}
)

type SaaSHandler struct {
	*Handler
	repo    *PostgresRepository
	storage db.FileStorage
}

func NewSaaSHandler(h *Handler, repo *PostgresRepository, storage db.FileStorage) *SaaSHandler {
	return &SaaSHandler{Handler: h, repo: repo, storage: storage}
}

func (h *SaaSHandler) RegisterDuenoSaaS(dueno chi.Router) {
	dueno.Group(func(r chi.Router) {
		r.Use(saasNoCache)
		r.Post("/complejos", h.crearSede)
		r.Get("/planes", h.planesDueno)
		r.Route("/suscripciones/solicitudes", func(s chi.Router) {
			s.Post("/", h.crearSolicitud)
			s.Get("/", h.historialDueno)
			s.Get("/{solicitudID}/evidencia", h.descarga(true, false))
			s.Get("/{solicitudID}/comprobante-sunat", h.descarga(true, true))
		})
	})
}

func (h *SaaSHandler) RegisterAdminSaaS(admin chi.Router) {
	admin.Group(func(r chi.Router) {
		r.Use(saasNoCache)
		r.Get("/config-pago-saas", h.leerConfig)
		r.Put("/config-pago-saas", h.guardarConfig)
		r.Post("/config-pago-saas/qr", h.guardarQR)
		r.Route("/solicitudes-suscripcion", func(s chi.Router) {
			s.Get("/", h.bandeja)
			s.Get("/{solicitudID}/evidencia", h.descarga(false, false))
			s.Get("/{solicitudID}/comprobante-sunat", h.descarga(false, true))
			s.Post("/{solicitudID}/aprobar", h.aprobar)
			s.Post("/{solicitudID}/rechazar", h.rechazar)
			s.Post("/{solicitudID}/comprobante-sunat", h.registrarSunat)
		})
	})
}

func saasNoCache(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		next.ServeHTTP(w, r)
	})
}

func (h *SaaSHandler) responder(w http.ResponseWriter, r *http.Request, status int, data any, err error) {
	if err == nil {
		apphttp.WriteJSON(w, status, data)
		return
	}
	var e *errorSaaS
	if errors.As(err, &e) {
		apphttp.WriteError(w, e.status, e.code, e.message)
		return
	}
	h.writeServiceError(w, r, "suscripciones_saas_error", err)
}

func actorSaaS(r *http.Request) uuid.UUID {
	user, _ := apphttp.AuthUserFromContext(r.Context())
	return user.UserID
}

func idSolicitudSaaS(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "solicitudID"))
	if err != nil {
		apphttp.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Identificador de solicitud inválido")
	}
	return id, err == nil
}

func (h *SaaSHandler) crearSede(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Nombre       string  `json:"nombre"`
		Slug         string  `json:"slug"`
		Descripcion  *string `json:"descripcion"`
		Telefono     *string `json:"telefono_contacto"`
		Departamento string  `json:"departamento"`
		Provincia    string  `json:"provincia"`
		Distrito     string  `json:"distrito"`
	}
	if err := apphttp.DecodeJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, 400, "INVALID_JSON", err.Error())
		return
	}
	fields := make(map[string]string)
	for k, v := range map[string]string{"departamento": req.Departamento, "provincia": req.Provincia, "distrito": req.Distrito} {
		if strings.TrimSpace(v) == "" || contieneNulo(v) {
			fields[k] = "Este campo es obligatorio"
		}
	}
	if contieneNulo(req.Nombre) {
		fields["nombre"] = "Contiene caracteres inválidos"
	}
	if req.Descripcion != nil && contieneNulo(*req.Descripcion) {
		fields["descripcion"] = "Contiene caracteres inválidos"
	}
	if len(fields) > 0 {
		apphttp.WriteValidationError(w, "Datos de la sede inválidos", fields)
		return
	}

	actor := actorSaaS(r)
	dueno := actor.String()
	input := CreateComplejoRequest{
		DuenoID: &dueno, Nombre: req.Nombre, Slug: req.Slug, Descripcion: req.Descripcion,
		TelefonoContacto: req.Telefono, Departamento: req.Departamento, Provincia: req.Provincia, Distrito: req.Distrito,
	}
	autoSlug := strings.TrimSpace(req.Slug) == ""
	if autoSlug {
		base := NormalizeSlug(req.Nombre)
		input.Slug = strings.TrimRight(base[:min(120, len(base))], "-")
		if len(input.Slug) < 2 {
			input.Slug = "sede-" + uuid.NewString()
		}
	}
	out, err := h.service.CreateComplejo(r.Context(), actor, input)
	if errors.Is(err, ErrSlugAlreadyExists) && autoSlug {
		base := input.Slug
		input.Slug = strings.TrimRight(base[:min(95, len(base))], "-") + "-" + uuid.NewString()[:24]
		out, err = h.service.CreateComplejo(r.Context(), actor, input)
	}
	if err == nil {
		w.Header().Set("X-Complejo-ID", out.ID.String())
		if w.Header().Get("Access-Control-Allow-Origin") != "" {
			w.Header().Add("Access-Control-Expose-Headers", "X-Complejo-ID")
		}
	}
	h.responder(w, r, http.StatusCreated, out, err)
}

func (h *SaaSHandler) planesDueno(w http.ResponseWriter, r *http.Request) {
	sede, _ := apphttp.TenantIDFromContext(r.Context())
	out, err := h.repo.planesSaaS(r.Context(), actorSaaS(r), sede)
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) historialDueno(w http.ResponseWriter, r *http.Request) {
	out, err := h.repo.historialSaaS(r.Context(), actorSaaS(r))
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) crearSolicitud(w http.ResponseWriter, r *http.Request) {
	if !h.parseMultipart(w, r) {
		return
	}
	defer r.MultipartForm.RemoveAll()
	val := func(k string) string { return strings.TrimSpace(r.PostForm.Get(k)) }
	req := solicitudSaaSInput{
		Metodo: strings.ToUpper(val("metodo_pago_saas")), Codigo: val("codigo_operacion"),
		TipoComprobante: strings.ToUpper(val("tipo_comprobante_solicitado")), NumDoc: val("cliente_num_doc"),
		RazonSocial: val("cliente_razon_social"), Direccion: val("cliente_direccion_fiscal"),
	}
	req.PlanID, _ = uuid.Parse(val("plan_id"))
	if err := req.validar(); err != nil {
		h.responder(w, r, 0, nil, err)
		return
	}

	actor := actorSaaS(r)
	sede, _ := apphttp.TenantIDFromContext(r.Context())
	h.subirArchivo(w, r, "comprobante", prefijoPrivadoSaaS(actor), false, false, http.StatusCreated,
		func(key *string, mime string) (json.RawMessage, *string, bool, error) {
			out, commit, err := h.repo.crearSolicitudSaaS(r.Context(), actor, sede, req, *key, mime)
			return out, nil, commit, err
		})
}

func (h *SaaSHandler) leerConfig(w http.ResponseWriter, r *http.Request) {
	out, err := configSaaS(r.Context(), h.repo.pool)
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) guardarConfig(w http.ResponseWriter, r *http.Request) {
	var req configSaaSInput
	if err := apphttp.DecodeJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, 400, "INVALID_JSON", err.Error())
		return
	}
	if err := req.validar(); err != nil {
		h.responder(w, r, 0, nil, err)
		return
	}
	out, err := h.repo.guardarConfigSaaS(r.Context(), actorSaaS(r), req)
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) guardarQR(w http.ResponseWriter, r *http.Request) {
	if !h.parseMultipart(w, r) {
		return
	}
	defer r.MultipartForm.RemoveAll()
	h.subirArchivo(w, r, "qr", "public/saas/", false, false, http.StatusOK,
		func(key *string, _ string) (json.RawMessage, *string, bool, error) {
			return h.repo.guardarQRSaaS(r.Context(), actorSaaS(r), *key)
		})
}

func (h *SaaSHandler) bandeja(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	estado := strings.ToUpper(strings.TrimSpace(q.Get("estado")))
	page, limit := 1, 20
	fields := make(map[string]string)
	if estado != "" && estado != "POR_VALIDAR" && estado != "APROBADA" && estado != "RECHAZADA" {
		fields["estado"] = "Estado inválido"
	}
	for _, p := range []struct {
		key     string
		dest    *int
		maximum int
	}{{"page", &page, 2_147_483_647}, {"limit", &limit, 100}} {
		if s := q.Get(p.key); s != "" {
			n, err := strconv.Atoi(s)
			if err != nil || n < 1 || n > p.maximum {
				fields[p.key] = "Debe ser un entero entre 1 y " + strconv.Itoa(p.maximum)
			} else {
				*p.dest = n
			}
		}
	}
	if len(fields) > 0 {
		apphttp.WriteValidationError(w, "Filtros inválidos", fields)
		return
	}
	out, err := h.repo.bandejaSaaS(r.Context(), estado, page, limit)
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) aprobar(w http.ResponseWriter, r *http.Request) {
	id, ok := idSolicitudSaaS(w, r)
	if !ok {
		return
	}
	var req struct {
		DiasRegalo    *int    `json:"dias_regalo"`
		Observaciones *string `json:"observaciones"`
		Numero        *string `json:"comprobante_sunat_numero"`
	}
	if err := apphttp.DecodeOptionalJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, 400, "INVALID_JSON", err.Error())
		return
	}
	fields := make(map[string]string)
	dias := validarDiasRegalo(req.DiasRegalo, fields)
	obs, obsErr := sanitizeOptionalText(req.Observaciones, 2000)
	if obsErr != "" {
		fields["observaciones"] = obsErr
	} else if obs != nil && contieneNulo(*obs) {
		fields["observaciones"] = "Contiene caracteres inválidos"
	}
	if len(fields) > 0 {
		apphttp.WriteValidationError(w, "Datos de aprobación inválidos", fields)
		return
	}
	if req.Numero != nil {
		numero := strings.TrimSpace(*req.Numero)
		req.Numero = &numero
	}

	out, slugs, err := h.repo.aprobarSaaS(r.Context(), id, actorSaaS(r), dias, obs, req.Numero)
	if err == nil {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 2*time.Second)
		h.service.invalidateCache(ctx)
		cancel()
		for _, slug := range slugs {
			h.service.invalidatePublicSlug(r.Context(), slug)
		}
	}
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) rechazar(w http.ResponseWriter, r *http.Request) {
	id, ok := idSolicitudSaaS(w, r)
	if !ok {
		return
	}
	var req struct {
		Motivo string `json:"motivo_rechazo"`
	}
	if err := apphttp.DecodeJSON(w, r, &req); err != nil {
		apphttp.WriteError(w, 400, "INVALID_JSON", err.Error())
		return
	}
	motivo := strings.TrimSpace(req.Motivo)
	if n := utf8.RuneCountInString(motivo); n < 5 || n > 300 || contieneNulo(motivo) {
		apphttp.WriteValidationError(w, "Motivo de rechazo inválido", map[string]string{"motivo_rechazo": "Debe tener entre 5 y 300 caracteres válidos"})
		return
	}
	out, err := h.repo.rechazarSaaS(r.Context(), id, actorSaaS(r), motivo)
	h.responder(w, r, http.StatusOK, out, err)
}

func (h *SaaSHandler) registrarSunat(w http.ResponseWriter, r *http.Request) {
	id, ok := idSolicitudSaaS(w, r)
	if !ok || !h.parseMultipart(w, r) {
		return
	}
	defer r.MultipartForm.RemoveAll()
	numero := strings.TrimSpace(r.PostForm.Get("comprobante_sunat_numero"))
	if !serieSunat.MatchString(numero) {
		h.responder(w, r, 0, nil, errSaaSNumero)
		return
	}
	var dueno uuid.UUID
	err := h.repo.pool.QueryRow(r.Context(), `SELECT dueno_id FROM solicitudes_suscripcion WHERE id = $1`, id).Scan(&dueno)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errSaaSNoEncontrado
	}
	if err != nil {
		h.responder(w, r, 0, nil, err)
		return
	}
	h.subirArchivo(w, r, "pdf", prefijoPrivadoSaaS(dueno), true, true, http.StatusOK,
		func(key *string, _ string) (json.RawMessage, *string, bool, error) {
			return h.repo.registrarSunatSaaS(r.Context(), id, numero, key)
		})
}

func (h *SaaSHandler) descarga(esDueno, pdf bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := idSolicitudSaaS(w, r)
		if !ok {
			return
		}
		var dueno *uuid.UUID
		if esDueno {
			actor := actorSaaS(r)
			dueno = &actor
		}
		key, mime, err := h.repo.archivoSolicitudSaaS(r.Context(), id, dueno, pdf)
		if err != nil {
			h.responder(w, r, 0, nil, err)
			return
		}
		f, err := h.storage.Open(r.Context(), key)
		if errors.Is(err, db.ErrObjectNotFound) {
			err = errSaaSNoEncontrado
		}
		if err != nil {
			h.responder(w, r, 0, nil, err)
			return
		}
		defer f.Close()

		nombre := map[string]string{"application/pdf": "comprobante-sunat.pdf", "image/jpeg": "evidencia.jpg",
			"image/png": "evidencia.png", "image/webp": "evidencia.webp"}[mime]
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Content-Disposition", `attachment; filename="`+nombre+`"`)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if _, err := io.Copy(w, f); err != nil {
			h.logger.Warn("suscripciones_saas_descarga_interrumpida", slog.String("solicitud_id", id.String()))
		}
	}
}

func (h *SaaSHandler) parseMultipart(w http.ResponseWriter, r *http.Request) bool {
	r.Body = http.MaxBytesReader(w, r.Body, db.MaxImageBytes+(64<<10))
	if err := r.ParseMultipartForm(256 << 10); err != nil {
		var limite *http.MaxBytesError
		kind := errSaaSMultipart
		if errors.As(err, &limite) {
			kind = errSaaSArchivoGrande
		}
		h.responder(w, r, 0, nil, kind)
		return false
	}
	return true
}

func archivoSaaS(r *http.Request, campo string, pdf, opcional bool) ([]byte, string, string, error) {
	n := len(r.MultipartForm.File[campo])
	if n == 0 && opcional {
		return nil, "", "", nil
	}
	if n != 1 {
		return nil, "", "", errSaaSArchivoRequerido
	}
	f, header, err := r.FormFile(campo)
	if err != nil {
		return nil, "", "", err
	}
	defer f.Close()
	if header.Size > db.MaxImageBytes {
		return nil, "", "", errSaaSArchivoGrande
	}
	data, err := io.ReadAll(io.LimitReader(f, db.MaxImageBytes+1))
	if err != nil {
		return nil, "", "", err
	}
	if len(data) > db.MaxImageBytes {
		return nil, "", "", errSaaSArchivoGrande
	}
	if pdf {
		if db.IsAllowedPrivatePDF(data) {
			return data, "application/pdf", ".pdf", nil
		}
	} else if mime, ext, ok := db.DetectAllowedImageMIME(data); ok {
		return data, mime, ext, nil
	}
	return nil, "", "", errSaaSTipoArchivo
}

func prefijoPrivadoSaaS(dueno uuid.UUID) string {
	return "private/saas/" + dueno.String() + "/"
}

type vincularArchivoSaaS func(key *string, mime string) (json.RawMessage, *string, bool, error)

func (h *SaaSHandler) subirArchivo(w http.ResponseWriter, r *http.Request, campo, prefijo string, pdf, opcional bool, status int, vincular vincularArchivoSaaS) {
	data, mime, ext, err := archivoSaaS(r, campo, pdf, opcional)
	if err != nil {
		h.responder(w, r, 0, nil, err)
		return
	}
	var key *string
	if data != nil {
		nueva := prefijo + uuid.NewString() + ext
		key = &nueva
		if err := h.storage.Save(r.Context(), nueva, mime, bytes.NewReader(data)); err != nil {
			h.borrarArchivo(r.Context(), key)
			h.responder(w, r, 0, nil, err)
			return
		}
	}
	out, anterior, alConfirmar, err := vincular(key, mime)
	switch {
	case err == nil:
		h.borrarArchivo(r.Context(), anterior)
	case !alConfirmar || rollbackConfirmadoSaaS(err):
		h.borrarArchivo(r.Context(), key)
	case key != nil:
		h.logger.Warn("suscripciones_saas_commit_indeterminado", slog.String("storage_key", *key))
	}
	h.responder(w, r, status, out, err)
}

func rollbackConfirmadoSaaS(err error) bool {
	var pgErr *pgconn.PgError
	return errors.Is(err, pgx.ErrTxCommitRollback) || (errors.As(err, &pgErr) && pgErr.Severity == "ERROR")
}

func (h *SaaSHandler) borrarArchivo(ctx context.Context, key *string) {
	if key == nil {
		return
	}
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	if err := h.storage.Delete(cleanup, *key); err != nil {
		h.logger.Warn("suscripciones_saas_borrado_fallido", slog.String("storage_key", *key), slog.String("error", err.Error()))
	}
}
