package reportes

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	apphttp "github.com/jdpaz-sys/futbol-digibyte-peru/backend/internal/http"
)

func (h *Handler) handleExportarResumen(w http.ResponseWriter, r *http.Request) {
	complejoID, ok := apphttp.TenantIDFromContext(r.Context())
	if !ok {
		apphttp.WriteError(w, http.StatusForbidden, "TENANT_REQUIRED", "Contexto de complejo requerido")
		return
	}

	q := r.URL.Query()
	res, err := h.service.getResumen(r.Context(), complejoID, q.Get("desde"), q.Get("hasta"), true)
	if err != nil {
		h.writeServiceError(w, r, "dueno_reportes_exportar_error", err)
		return
	}
	data, err := resumenCSV(res)
	if err != nil {
		h.writeServiceError(w, r, "dueno_reportes_exportar_error", err)
		return
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="reporte-resumen-%s-a-%s.csv"`, res.Desde, res.Hasta))
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}

func resumenCSV(res ResumenResponse) ([]byte, error) {
	var out bytes.Buffer
	writer := csv.NewWriter(&out)

	decimal := func(value float64) string { return strconv.FormatFloat(value, 'f', 2, 64) }
	rows := [][]string{
		{"seccion", "metrica", "cancha_id", "cancha_nombre", "valor"},
		{"finanzas", "ingresos_confirmados_total", "", "", decimal(res.Finanzas.IngresosConfirmadosTotal)},
		{"finanzas", "adelantos_cobrados", "", "", decimal(res.Finanzas.AdelantosCobrados)},
		{"finanzas", "saldos_cobrados", "", "", decimal(res.Finanzas.SaldosCobrados)},
		{"finanzas", "saldos_pendientes_por_cobrar", "", "", decimal(res.Finanzas.SaldosPendientesPorCobrar)},
		{"finanzas", "reembolsos_pendientes_count", "", "", strconv.Itoa(res.Finanzas.ReembolsosPendientesCount)},
		{"conteos", "total", "", "", strconv.Itoa(res.Conteos.Total)},
	}
	for _, estado := range allEstados {
		rows = append(rows, []string{"por_estado", estado, "", "", strconv.Itoa(res.Conteos.PorEstado[estado])})
	}
	for _, origen := range allOrigenes {
		rows = append(rows, []string{"por_origen", origen, "", "", strconv.Itoa(res.Conteos.PorOrigen[origen])})
	}
	for _, c := range res.OcupacionPorCancha {
		id, nombre := c.CanchaID.String(), safeCSVText(c.CanchaNombre)
		rows = append(rows,
			[]string{"ocupacion_por_cancha", "modalidad", id, nombre, safeCSVText(c.Modalidad)},
			[]string{"ocupacion_por_cancha", "activa", id, nombre, strconv.FormatBool(c.Activa)},
			[]string{"ocupacion_por_cancha", "reservas_efectivas", id, nombre, strconv.Itoa(c.ReservasEfectivas)},
			[]string{"ocupacion_por_cancha", "horas_disponibles", id, nombre, decimal(c.HorasDisponibles)},
			[]string{"ocupacion_por_cancha", "horas_ocupadas", id, nombre, decimal(c.HorasOcupadas)},
			[]string{"ocupacion_por_cancha", "horas_bloqueadas", id, nombre, decimal(c.HorasBloqueadas)},
			[]string{"ocupacion_por_cancha", "tasa_ocupacion_porcentaje", id, nombre, decimal(c.TasaOcupacionPorcentaje)},
		)
	}

	if err := writer.WriteAll(rows); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func safeCSVText(value string) string {
	// Protege también los prefijos precedidos por espacios que una hoja de cálculo puede recortar.
	trimmed := strings.TrimLeft(value, " \u00a0")
	if trimmed != "" && strings.ContainsRune("=+-@\t\r\n", rune(trimmed[0])) {
		return "'" + value
	}
	return value
}
