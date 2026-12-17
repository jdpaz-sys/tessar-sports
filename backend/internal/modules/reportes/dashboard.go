package reportes

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	apphttp "github.com/jdpaz-sys/tessar-sports/backend/internal/http"
)

const (
	PeriodoHoy           = "hoy"
	PeriodoUltimos7Dias  = "7d"
	PeriodoEsteMes       = "mes"
	PeriodoMesAnterior   = "mes_anterior"
	PeriodoHistorico     = "historico"
	PeriodoPersonalizado = "personalizado"

	AgrupacionDia = "DIA"
	AgrupacionMes = "MES"

	CategoriaPorCobrarConLlegada    = "CON_LLEGADA"
	CategoriaPorCobrarTurnoAnterior = "TURNO_ANTERIOR"
	CategoriaPorCobrarTurnoHoy      = "TURNO_HOY"
	CategoriaPorCobrarFutura        = "FUTURA"

	maxDashboardCustomDays     = 3660
	maxDailySeriesSpanDays     = 45
	defaultDashboardItemsLimit = 6
	alertaDemoraValidacion     = 30 * time.Minute
)

var mesesCortosLima = [...]string{
	"Ene", "Feb", "Mar", "Abr", "May", "Jun",
	"Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
}

// DashboardPeriodo describe el período económico activo consultado en America/Lima.
type DashboardPeriodo struct {
	Clave       string  `json:"clave"`
	Etiqueta    string  `json:"etiqueta"`
	EsHistorico bool    `json:"es_historico"`
	Desde       *string `json:"desde"`
	Hasta       *string `json:"hasta"`
}

// CobrosRegistradosResumen consolida el dinero efectivamente validado o registrado como cobrado
// según su fecha real de validación/registro (y no según la fecha del partido).
type CobrosRegistradosResumen struct {
	IngresosRecibidosTotal float64 `json:"ingresos_recibidos_total"`
	AdelantosValidados     float64 `json:"adelantos_validados"`
	SaldosCobrados         float64 `json:"saldos_cobrados"`
	OperacionesCount       int     `json:"operaciones_count"`
}

// CobrosHoyResumen expone los cobros registrados hoy en America/Lima junto con la referencia
// explícita de los ingresos correspondientes a los turnos que se juegan hoy.
type CobrosHoyResumen struct {
	Fecha                  string  `json:"fecha"`
	IngresosRecibidosTotal float64 `json:"ingresos_recibidos_total"`
	AdelantosValidados     float64 `json:"adelantos_validados"`
	SaldosCobrados         float64 `json:"saldos_cobrados"`
	OperacionesCount       int     `json:"operaciones_count"`
	IngresosTurnosHoy      float64 `json:"ingresos_turnos_hoy"`
}

// SerieCobroPunto representa un día o mes en la serie temporal de cobros registrados.
type SerieCobroPunto struct {
	Clave     string  `json:"clave"`
	Etiqueta  string  `json:"etiqueta"`
	Total     float64 `json:"total"`
	Adelantos float64 `json:"adelantos"`
	Saldos    float64 `json:"saldos"`
}

// DashboardSerieCobros entrega la evolución temporal real de cobros registrados del período activo.
type DashboardSerieCobros struct {
	Agrupacion string            `json:"agrupacion"`
	Puntos     []SerieCobroPunto `json:"puntos"`
}

// TurnosFinanzasResumen consolida los importes agrupados por fecha del turno deportivo
// (lower(rango_horario)), conciliando 1:1 con el módulo de Reportes.
type TurnosFinanzasResumen struct {
	InasistenciasNoCobradas  float64 `json:"inasistencias_no_cobradas"`
	IngresosConfirmadosTotal float64 `json:"ingresos_confirmados_total"`
	AdelantosValidados       float64 `json:"adelantos_validados"`
	SaldosPactados           float64 `json:"saldos_pactados"`
	SaldosCobrados           float64 `json:"saldos_cobrados"`
	SaldosPorCobrar          float64 `json:"saldos_por_cobrar"`
	ReservasEfectivas        int     `json:"reservas_efectivas"`
	CanceladasConAdelanto    int     `json:"canceladas_con_adelanto"`
}

// PorCobrarTramo agrupa importe pendiente y número de reservas de una categoría operativa.
type PorCobrarTramo struct {
	Monto         float64 `json:"monto"`
	ReservasCount int     `json:"reservas_count"`
}

// ReservaPorCobrarItem resume una reserva con saldo abierto en cancha para acceso directo.
type ReservaPorCobrarItem struct {
	ID               uuid.UUID  `json:"id"`
	Fecha            string     `json:"fecha"`
	Inicio           time.Time  `json:"inicio"`
	Fin              time.Time  `json:"fin"`
	CanchaID         uuid.UUID  `json:"cancha_id"`
	CanchaNombre     string     `json:"cancha_nombre"`
	ClienteNombre    string     `json:"cliente_nombre"`
	Origen           string     `json:"origen"`
	Estado           string     `json:"estado"`
	CheckinAt        *time.Time `json:"checkin_at,omitempty"`
	MontoTotal       float64    `json:"monto_total"`
	AdelantoRecibido float64    `json:"adelanto_recibido"`
	SaldoPactado     float64    `json:"saldo_pactado"`
	SaldoPorCobrar   float64    `json:"saldo_por_cobrar"`
	Categoria        string     `json:"categoria"`
}

// PorCobrarSedeResumen describe todos los saldos actualmente por cobrar en cancha de la sede,
// distinguiendo jugadores con llegada registrada, turnos de hoy, turnos previos sin cerrar y reservas futuras.
type PorCobrarSedeResumen struct {
	TotalMonto       float64                `json:"total_monto"`
	TotalReservas    int                    `json:"total_reservas"`
	ConLlegada       PorCobrarTramo         `json:"con_llegada"`
	TurnosHoy        PorCobrarTramo         `json:"turnos_hoy"`
	TurnosAnteriores PorCobrarTramo         `json:"turnos_anteriores"`
	ReservasFuturas  PorCobrarTramo         `json:"reservas_futuras"`
	Items            []ReservaPorCobrarItem `json:"items"`
}

// AtencionOperativaResumen identifica las operaciones que requieren acción del dueño o recepción.
type AtencionOperativaResumen struct {
	PorValidarCount          int     `json:"por_validar_count"`
	PorValidarDemoradasCount int     `json:"por_validar_demoradas_count"`
	PorValidarMontoDeclarado float64 `json:"por_validar_monto_declarado"`
	CobrosTrasLlegadaCount   int     `json:"cobros_tras_llegada_count"`
	CobrosTrasLlegadaMonto   float64 `json:"cobros_tras_llegada_monto"`
	TurnosPorCerrarCount     int     `json:"turnos_por_cerrar_count"`
	ProximaFechaPorCerrar    *string `json:"proxima_fecha_por_cerrar,omitempty"`
}

// ActividadDeportivaResumen resume la actividad deportiva de hoy y el volumen confirmado vigente.
type ActividadDeportivaResumen struct {
	TurnosHoyTotal              int `json:"turnos_hoy_total"`
	TurnosHoyCompletados        int `json:"turnos_hoy_completados"`
	TurnosHoyConfirmados        int `json:"turnos_hoy_confirmados"`
	TurnosHoyPorValidar         int `json:"turnos_hoy_por_validar"`
	BloqueosHoy                 int `json:"bloqueos_hoy"`
	ReservasConfirmadasVigentes int `json:"reservas_confirmadas_vigentes"`
}

// ProximaReservaDashboardItem resume un turno próximo o en curso (de hoy o próximos días).
type ProximaReservaDashboardItem struct {
	ID               uuid.UUID `json:"id"`
	Fecha            string    `json:"fecha"`
	EsHoy            bool      `json:"es_hoy"`
	EnCurso          bool      `json:"en_curso"`
	Inicio           time.Time `json:"inicio"`
	Fin              time.Time `json:"fin"`
	CanchaID         uuid.UUID `json:"cancha_id"`
	CanchaNombre     string    `json:"cancha_nombre"`
	CanchaModalidad  string    `json:"cancha_modalidad"`
	ClienteNombre    string    `json:"cliente_nombre"`
	Origen           string    `json:"origen"`
	Estado           string    `json:"estado"`
	MontoTotal       float64   `json:"monto_total"`
	AdelantoRecibido float64   `json:"adelanto_recibido"`
	SaldoPorCobrar   float64   `json:"saldo_por_cobrar"`
	AlertaDemora     bool      `json:"alerta_demora"`
	FaltasComplejo   int       `json:"faltas_complejo"`
	AlertaFaltas     bool      `json:"alerta_faltas"`
}

// OperacionSedeResumen complementa la perspectiva económica con atención y actividad deportiva.
type OperacionSedeResumen struct {
	Atencion         AtencionOperativaResumen      `json:"atencion"`
	Actividad        ActividadDeportivaResumen     `json:"actividad"`
	ProximasReservas []ProximaReservaDashboardItem `json:"proximas_reservas"`
}

// DashboardResponse es el contrato JSON de GET /api/v1/dueno/dashboard (T5.2).
type DashboardResponse struct {
	ComplejoID      uuid.UUID                `json:"complejo_id"`
	ZonaHoraria     string                   `json:"zona_horaria"`
	FechaHoy        string                   `json:"fecha_hoy"`
	GeneradoAt      time.Time                `json:"generado_at"`
	Periodo         DashboardPeriodo         `json:"periodo"`
	CobrosPeriodo   CobrosRegistradosResumen `json:"cobros_periodo"`
	CobrosHistorico CobrosRegistradosResumen `json:"cobros_historico"`
	CobrosHoy       CobrosHoyResumen         `json:"cobros_hoy"`
	SerieCobros     DashboardSerieCobros     `json:"serie_cobros"`
	TurnosPeriodo   TurnosFinanzasResumen    `json:"turnos_periodo"`
	PorCobrar       PorCobrarSedeResumen     `json:"por_cobrar"`
	Operacion       OperacionSedeResumen     `json:"operacion"`
}

// DashboardQueryParams encapsula los cortes temporales normalizados en America/Lima para SQL.
type DashboardQueryParams struct {
	Now           time.Time
	HoyStart      time.Time
	MananaStart   time.Time
	RangeStart    *time.Time
	RangeEnd      *time.Time
	AgruparPorMes bool
	ItemsLimit    int
}

// SerieCobroRaw agrupa una fila agregada desde PostgreSQL para la serie temporal de cobros.
type SerieCobroRaw struct {
	Clave     string
	Total     float64
	Adelantos float64
	Saldos    float64
}

// DashboardRawAggregates contiene las lecturas agregadas crudas desde PostgreSQL.
type DashboardRawAggregates struct {
	CobrosPeriodo     CobrosRegistradosResumen
	CobrosHistorico   CobrosRegistradosResumen
	CobrosHoy         CobrosRegistradosResumen
	SerieRaw          []SerieCobroRaw
	TurnosPeriodo     TurnosFinanzasResumen
	IngresosTurnosHoy float64
	PorCobrar         PorCobrarSedeResumen
	Atencion          AtencionOperativaResumen
	Actividad         ActividadDeportivaResumen
	ProximasReservas  []ProximaReservaDashboardItem
}

func (h *Handler) handleGetDashboard(w http.ResponseWriter, r *http.Request) {
	complejoID, ok := apphttp.TenantIDFromContext(r.Context())
	if !ok {
		apphttp.WriteError(w, http.StatusForbidden, "TENANT_REQUIRED", "Contexto de complejo requerido")
		return
	}

	q := r.URL.Query()
	res, err := h.service.GetDashboard(r.Context(), complejoID, q.Get("periodo"), q.Get("desde"), q.Get("hasta"))
	if err != nil {
		h.writeServiceError(w, r, "dueno_dashboard_error", err)
		return
	}

	w.Header().Set("Cache-Control", "private, no-store")
	apphttp.WriteJSON(w, http.StatusOK, res)
}

type resolvedDashboardPeriod struct {
	periodo       DashboardPeriodo
	desdeTime     *time.Time
	hastaTime     *time.Time
	rangeEndTime  *time.Time
	agruparPorMes bool
}

// GetDashboard consolida la situación económica y operativa de la sede activa en America/Lima.
func (s *Service) GetDashboard(ctx context.Context, complejoID uuid.UUID, rawPeriodo, rawDesde, rawHasta string) (DashboardResponse, error) {
	nowLima := s.now().In(limaLocation)
	hoyStart := time.Date(nowLima.Year(), nowLima.Month(), nowLima.Day(), 0, 0, 0, 0, limaLocation)
	mananaStart := hoyStart.AddDate(0, 0, 1)

	resolved, err := resolveDashboardPeriod(hoyStart, rawPeriodo, rawDesde, rawHasta)
	if err != nil {
		return DashboardResponse{}, err
	}

	raw, err := s.repo.GetDashboardAggregates(ctx, complejoID, DashboardQueryParams{
		Now:           nowLima,
		HoyStart:      hoyStart,
		MananaStart:   mananaStart,
		RangeStart:    resolved.desdeTime,
		RangeEnd:      resolved.rangeEndTime,
		AgruparPorMes: resolved.agruparPorMes,
		ItemsLimit:    defaultDashboardItemsLimit,
	})
	if err != nil {
		return DashboardResponse{}, err
	}

	cobrosPeriodo := roundCobrosResumen(raw.CobrosPeriodo)
	cobrosHistorico := roundCobrosResumen(raw.CobrosHistorico)
	cobrosHoyBase := roundCobrosResumen(raw.CobrosHoy)

	turnosSaldosCobrados := round2(raw.TurnosPeriodo.SaldosCobrados)
	turnosSaldosPorCobrar := round2(raw.TurnosPeriodo.SaldosPorCobrar)
	turnosPeriodo := TurnosFinanzasResumen{
		InasistenciasNoCobradas:  round2(raw.TurnosPeriodo.InasistenciasNoCobradas),
		IngresosConfirmadosTotal: round2(raw.TurnosPeriodo.IngresosConfirmadosTotal),
		AdelantosValidados:       round2(raw.TurnosPeriodo.AdelantosValidados),
		SaldosPactados:           round2(turnosSaldosCobrados + turnosSaldosPorCobrar),
		SaldosCobrados:           turnosSaldosCobrados,
		SaldosPorCobrar:          turnosSaldosPorCobrar,
		ReservasEfectivas:        raw.TurnosPeriodo.ReservasEfectivas,
		CanceladasConAdelanto:    raw.TurnosPeriodo.CanceladasConAdelanto,
	}

	porCobrarItems := raw.PorCobrar.Items
	if porCobrarItems == nil {
		porCobrarItems = []ReservaPorCobrarItem{}
	}
	for i := range porCobrarItems {
		porCobrarItems[i].MontoTotal = round2(porCobrarItems[i].MontoTotal)
		porCobrarItems[i].AdelantoRecibido = round2(porCobrarItems[i].AdelantoRecibido)
		porCobrarItems[i].SaldoPactado = round2(porCobrarItems[i].SaldoPactado)
		porCobrarItems[i].SaldoPorCobrar = round2(porCobrarItems[i].SaldoPorCobrar)
	}

	porCobrar := PorCobrarSedeResumen{
		TotalMonto:    round2(raw.PorCobrar.TotalMonto),
		TotalReservas: raw.PorCobrar.TotalReservas,
		ConLlegada: PorCobrarTramo{
			Monto:         round2(raw.PorCobrar.ConLlegada.Monto),
			ReservasCount: raw.PorCobrar.ConLlegada.ReservasCount,
		},
		TurnosHoy: PorCobrarTramo{
			Monto:         round2(raw.PorCobrar.TurnosHoy.Monto),
			ReservasCount: raw.PorCobrar.TurnosHoy.ReservasCount,
		},
		TurnosAnteriores: PorCobrarTramo{
			Monto:         round2(raw.PorCobrar.TurnosAnteriores.Monto),
			ReservasCount: raw.PorCobrar.TurnosAnteriores.ReservasCount,
		},
		ReservasFuturas: PorCobrarTramo{
			Monto:         round2(raw.PorCobrar.ReservasFuturas.Monto),
			ReservasCount: raw.PorCobrar.ReservasFuturas.ReservasCount,
		},
		Items: porCobrarItems,
	}

	atencion := raw.Atencion
	atencion.PorValidarMontoDeclarado = round2(atencion.PorValidarMontoDeclarado)
	atencion.CobrosTrasLlegadaCount = porCobrar.ConLlegada.ReservasCount
	atencion.CobrosTrasLlegadaMonto = porCobrar.ConLlegada.Monto

	proximas := raw.ProximasReservas
	if proximas == nil {
		proximas = []ProximaReservaDashboardItem{}
	}
	for i := range proximas {
		proximas[i].MontoTotal = round2(proximas[i].MontoTotal)
		proximas[i].AdelantoRecibido = round2(proximas[i].AdelantoRecibido)
		proximas[i].SaldoPorCobrar = round2(proximas[i].SaldoPorCobrar)
	}

	serie := buildDashboardSerie(resolved, hoyStart, raw.SerieRaw)

	return DashboardResponse{
		ComplejoID:      complejoID,
		ZonaHoraria:     ZonaHorariaLima,
		FechaHoy:        hoyStart.Format("2006-01-02"),
		GeneradoAt:      nowLima,
		Periodo:         resolved.periodo,
		CobrosPeriodo:   cobrosPeriodo,
		CobrosHistorico: cobrosHistorico,
		CobrosHoy: CobrosHoyResumen{
			Fecha:                  hoyStart.Format("2006-01-02"),
			IngresosRecibidosTotal: cobrosHoyBase.IngresosRecibidosTotal,
			AdelantosValidados:     cobrosHoyBase.AdelantosValidados,
			SaldosCobrados:         cobrosHoyBase.SaldosCobrados,
			OperacionesCount:       cobrosHoyBase.OperacionesCount,
			IngresosTurnosHoy:      round2(raw.IngresosTurnosHoy),
		},
		SerieCobros:   serie,
		TurnosPeriodo: turnosPeriodo,
		PorCobrar:     porCobrar,
		Operacion: OperacionSedeResumen{
			Atencion:         atencion,
			Actividad:        raw.Actividad,
			ProximasReservas: proximas,
		},
	}, nil
}

func roundCobrosResumen(in CobrosRegistradosResumen) CobrosRegistradosResumen {
	return CobrosRegistradosResumen{
		IngresosRecibidosTotal: round2(in.IngresosRecibidosTotal),
		AdelantosValidados:     round2(in.AdelantosValidados),
		SaldosCobrados:         round2(in.SaldosCobrados),
		OperacionesCount:       in.OperacionesCount,
	}
}

func resolveDashboardPeriod(hoy time.Time, rawPeriodo, rawDesde, rawHasta string) (resolvedDashboardPeriod, error) {
	periodo := strings.ToLower(strings.TrimSpace(rawPeriodo))
	desdeStr := strings.TrimSpace(rawDesde)
	hastaStr := strings.TrimSpace(rawHasta)

	if periodo == "" {
		if desdeStr != "" || hastaStr != "" {
			periodo = PeriodoPersonalizado
		} else {
			periodo = PeriodoEsteMes
		}
	}

	if periodo != PeriodoPersonalizado && (desdeStr != "" || hastaStr != "") {
		return resolvedDashboardPeriod{}, &ValidationError{
			Message: "Parámetros de período inválidos",
			Fields: map[string]string{
				"periodo": "desde y hasta solo se admiten con el período personalizado",
			},
		}
	}

	var (
		etiqueta string
		desde    time.Time
		hasta    time.Time
	)

	switch periodo {
	case PeriodoHoy:
		etiqueta = "Hoy"
		desde = hoy
		hasta = hoy

	case PeriodoUltimos7Dias:
		etiqueta = "Últimos 7 días"
		desde = hoy.AddDate(0, 0, -6)
		hasta = hoy

	case PeriodoEsteMes:
		etiqueta = "Este mes"
		desde = time.Date(hoy.Year(), hoy.Month(), 1, 0, 0, 0, 0, limaLocation)
		hasta = hoy

	case PeriodoMesAnterior:
		etiqueta = "Mes anterior"
		inicioMesActual := time.Date(hoy.Year(), hoy.Month(), 1, 0, 0, 0, 0, limaLocation)
		desde = inicioMesActual.AddDate(0, -1, 0)
		hasta = inicioMesActual.AddDate(0, 0, -1)

	case PeriodoHistorico:
		return resolvedDashboardPeriod{
			periodo: DashboardPeriodo{
				Clave:       PeriodoHistorico,
				Etiqueta:    "Acumulado histórico",
				EsHistorico: true,
			},
			agruparPorMes: true,
		}, nil

	case PeriodoPersonalizado:
		etiqueta = "Período personalizado"
		fields := make(map[string]string)
		if desdeStr == "" {
			fields["desde"] = "desde es obligatorio para un período personalizado"
		} else if d, err := parseFechaLima(desdeStr); err != nil {
			fields["desde"] = "desde debe tener formato válido YYYY-MM-DD"
		} else {
			desde = d
		}

		if hastaStr == "" {
			fields["hasta"] = "hasta es obligatorio para un período personalizado"
		} else if h, err := parseFechaLima(hastaStr); err != nil {
			fields["hasta"] = "hasta debe tener formato válido YYYY-MM-DD"
		} else {
			hasta = h
		}

		if len(fields) > 0 {
			return resolvedDashboardPeriod{}, &ValidationError{
				Message: "Parámetros de rango de fechas inválidos",
				Fields:  fields,
			}
		}
		if desde.After(hasta) {
			return resolvedDashboardPeriod{}, &ValidationError{
				Message: "Parámetros de rango de fechas inválidos",
				Fields:  map[string]string{"hasta": "hasta debe ser mayor o igual a desde"},
			}
		}
		if hasta.After(desde.AddDate(0, 0, maxDashboardCustomDays-1)) {
			return resolvedDashboardPeriod{}, &ValidationError{
				Message: "Parámetros de rango de fechas inválidos",
				Fields: map[string]string{
					"hasta": fmt.Sprintf("el rango personalizado puede abarcar hasta %d días", maxDashboardCustomDays),
				},
			}
		}

	default:
		return resolvedDashboardPeriod{}, &ValidationError{
			Message: "Parámetros de período inválidos",
			Fields: map[string]string{
				"periodo": "periodo inválido (permitidos: hoy, 7d, mes, mes_anterior, historico, personalizado)",
			},
		}
	}

	desdeFmt := desde.Format("2006-01-02")
	hastaFmt := hasta.Format("2006-01-02")
	rangeEnd := hasta.AddDate(0, 0, 1)
	spanDays := calendarDaysBetween(desde, hasta)
	agruparPorMes := spanDays > maxDailySeriesSpanDays

	return resolvedDashboardPeriod{
		periodo: DashboardPeriodo{
			Clave:       periodo,
			Etiqueta:    etiqueta,
			EsHistorico: false,
			Desde:       &desdeFmt,
			Hasta:       &hastaFmt,
		},
		desdeTime:     &desde,
		hastaTime:     &hasta,
		rangeEndTime:  &rangeEnd,
		agruparPorMes: agruparPorMes,
	}, nil
}

func calendarDaysBetween(desde, hasta time.Time) int {
	if desde.After(hasta) {
		return 0
	}
	count := 0
	for d := desde; !d.After(hasta); d = d.AddDate(0, 0, 1) {
		count++
	}
	return count
}

func formatEtiquetaDia(t time.Time) string {
	mesIdx := int(t.Month()) - 1
	mes := ""
	if mesIdx >= 0 && mesIdx < len(mesesCortosLima) {
		mes = mesesCortosLima[mesIdx]
	}
	return fmt.Sprintf("%02d %s", t.Day(), mes)
}

func formatEtiquetaMes(t time.Time) string {
	mesIdx := int(t.Month()) - 1
	mes := ""
	if mesIdx >= 0 && mesIdx < len(mesesCortosLima) {
		mes = mesesCortosLima[mesIdx]
	}
	return fmt.Sprintf("%s %d", mes, t.Year())
}

func buildDashboardSerie(resolved resolvedDashboardPeriod, hoy time.Time, raw []SerieCobroRaw) DashboardSerieCobros {
	byKey := make(map[string]SerieCobroRaw, len(raw))
	for _, item := range raw {
		byKey[item.Clave] = item
	}

	if !resolved.agruparPorMes && resolved.desdeTime != nil && resolved.hastaTime != nil {
		puntos := make([]SerieCobroPunto, 0, calendarDaysBetween(*resolved.desdeTime, *resolved.hastaTime))
		for d := *resolved.desdeTime; !d.After(*resolved.hastaTime); d = d.AddDate(0, 0, 1) {
			key := d.Format("2006-01-02")
			item := byKey[key]
			puntos = append(puntos, SerieCobroPunto{
				Clave:     key,
				Etiqueta:  formatEtiquetaDia(d),
				Total:     round2(item.Total),
				Adelantos: round2(item.Adelantos),
				Saldos:    round2(item.Saldos),
			})
		}
		return DashboardSerieCobros{
			Agrupacion: AgrupacionDia,
			Puntos:     puntos,
		}
	}

	// Agrupación mensual (período histórico o rango personalizado > 45 días).
	if !resolved.periodo.EsHistorico && resolved.desdeTime != nil && resolved.hastaTime != nil {
		startMonth := time.Date(resolved.desdeTime.Year(), resolved.desdeTime.Month(), 1, 0, 0, 0, 0, limaLocation)
		endMonth := time.Date(resolved.hastaTime.Year(), resolved.hastaTime.Month(), 1, 0, 0, 0, 0, limaLocation)
		monthsCount := (endMonth.Year()-startMonth.Year())*12 + int(endMonth.Month()-startMonth.Month()) + 1
		puntos := make([]SerieCobroPunto, 0, monthsCount)
		for m := startMonth; !m.After(endMonth); m = m.AddDate(0, 1, 0) {
			key := m.Format("2006-01")
			item := byKey[key]
			puntos = append(puntos, SerieCobroPunto{
				Clave:     key,
				Etiqueta:  formatEtiquetaMes(m),
				Total:     round2(item.Total),
				Adelantos: round2(item.Adelantos),
				Saldos:    round2(item.Saldos),
			})
		}
		return DashboardSerieCobros{
			Agrupacion: AgrupacionMes,
			Puntos:     puntos,
		}
	}

	if len(raw) == 0 {
		return DashboardSerieCobros{
			Agrupacion: AgrupacionMes,
			Puntos:     []SerieCobroPunto{},
		}
	}

	firstMonth, errFirst := time.ParseInLocation("2006-01", raw[0].Clave, limaLocation)
	lastMonth := time.Date(hoy.Year(), hoy.Month(), 1, 0, 0, 0, 0, limaLocation)
	if lastRaw, errLast := time.ParseInLocation("2006-01", raw[len(raw)-1].Clave, limaLocation); errLast == nil && lastRaw.After(lastMonth) {
		lastMonth = lastRaw
	}

	if errFirst == nil {
		monthsSpan := (lastMonth.Year()-firstMonth.Year())*12 + int(lastMonth.Month()-firstMonth.Month()) + 1
		if monthsSpan >= 1 && monthsSpan <= 12 {
			puntos := make([]SerieCobroPunto, 0, monthsSpan)
			for m := firstMonth; !m.After(lastMonth); m = m.AddDate(0, 1, 0) {
				key := m.Format("2006-01")
				item := byKey[key]
				puntos = append(puntos, SerieCobroPunto{
					Clave:     key,
					Etiqueta:  formatEtiquetaMes(m),
					Total:     round2(item.Total),
					Adelantos: round2(item.Adelantos),
					Saldos:    round2(item.Saldos),
				})
			}
			return DashboardSerieCobros{
				Agrupacion: AgrupacionMes,
				Puntos:     puntos,
			}
		}
	}

	// Si el historial supera 12 meses, expone todos los meses con movimiento real en orden cronológico.
	puntos := make([]SerieCobroPunto, 0, len(raw))
	for _, item := range raw {
		etiqueta := item.Clave
		if m, err := time.ParseInLocation("2006-01", item.Clave, limaLocation); err == nil {
			etiqueta = formatEtiquetaMes(m)
		}
		puntos = append(puntos, SerieCobroPunto{
			Clave:     item.Clave,
			Etiqueta:  etiqueta,
			Total:     round2(item.Total),
			Adelantos: round2(item.Adelantos),
			Saldos:    round2(item.Saldos),
		})
	}
	return DashboardSerieCobros{
		Agrupacion: AgrupacionMes,
		Puntos:     puntos,
	}
}

// GetDashboardAggregates ejecuta consultas agregadas aisladas por complejo_id en PostgreSQL.
func (r *PostgresRepository) GetDashboardAggregates(ctx context.Context, complejoID uuid.UUID, params DashboardQueryParams) (DashboardRawAggregates, error) {
	var out DashboardRawAggregates

	// Los importes, la serie y las listas deben observar el mismo estado de los cobros.
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error iniciando lectura del dashboard: %w", err)
	}
	defer tx.Rollback(ctx)

	// 1. Cobros efectivamente registrados por fecha de validación / registro (periodo, histórico y hoy).
	const eventosCobroCTE = `
		WITH eventos_cobro AS (
			SELECT
				c.monto_conciliado::numeric(12,2) AS monto,
				'ADELANTO'::text AS tipo,
				COALESCE(c.validado_at, c.created_at) AS registrado_at
			FROM comprobantes_pago c
			INNER JOIN reservas r
				ON r.id = c.reserva_id AND r.complejo_id = c.complejo_id
			WHERE c.complejo_id = $1
			  AND c.estado_revision = 'APROBADO'
			  AND r.origen = 'APP'
			  AND COALESCE(c.monto_conciliado, 0) > 0
			UNION ALL
			SELECT
				COALESCE(r.monto_adelanto_externo_cobrado, r.monto_adelanto)::numeric(12,2) AS monto,
				'ADELANTO'::text AS tipo,
				r.created_at AS registrado_at
			FROM reservas r
			WHERE r.complejo_id = $1
			  AND r.origen = 'EXTERNA'
			  AND COALESCE(r.monto_adelanto_externo_cobrado, r.monto_adelanto) > 0
			UNION ALL
			SELECT
				r.saldo_pendiente::numeric(12,2) AS monto,
				'SALDO'::text AS tipo,
				r.saldo_pagado_at AS registrado_at
			FROM reservas r
			WHERE r.complejo_id = $1
			  AND r.origen IN ('APP', 'EXTERNA')
			  AND r.saldo_pagado_at IS NOT NULL
			  AND r.saldo_pendiente > 0
		)`

	const cobrosResumenSQL = eventosCobroCTE + `
		SELECT
			COALESCE(SUM(monto) FILTER (
				WHERE ($2::timestamptz IS NULL OR registrado_at >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR registrado_at < $3::timestamptz)
			), 0)::float8,
			COALESCE(SUM(monto) FILTER (
				WHERE tipo = 'ADELANTO'
				  AND ($2::timestamptz IS NULL OR registrado_at >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR registrado_at < $3::timestamptz)
			), 0)::float8,
			COALESCE(SUM(monto) FILTER (
				WHERE tipo = 'SALDO'
				  AND ($2::timestamptz IS NULL OR registrado_at >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR registrado_at < $3::timestamptz)
			), 0)::float8,
			COUNT(*) FILTER (
				WHERE ($2::timestamptz IS NULL OR registrado_at >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR registrado_at < $3::timestamptz)
			)::int,
			COALESCE(SUM(monto), 0)::float8,
			COALESCE(SUM(monto) FILTER (WHERE tipo = 'ADELANTO'), 0)::float8,
			COALESCE(SUM(monto) FILTER (WHERE tipo = 'SALDO'), 0)::float8,
			COUNT(*)::int,
			COALESCE(SUM(monto) FILTER (
				WHERE registrado_at >= $4::timestamptz AND registrado_at < $5::timestamptz
			), 0)::float8,
			COALESCE(SUM(monto) FILTER (
				WHERE tipo = 'ADELANTO'
				  AND registrado_at >= $4::timestamptz AND registrado_at < $5::timestamptz
			), 0)::float8,
			COALESCE(SUM(monto) FILTER (
				WHERE tipo = 'SALDO'
				  AND registrado_at >= $4::timestamptz AND registrado_at < $5::timestamptz
			), 0)::float8,
			COUNT(*) FILTER (
				WHERE registrado_at >= $4::timestamptz AND registrado_at < $5::timestamptz
			)::int
		FROM eventos_cobro`

	if err := tx.QueryRow(ctx, cobrosResumenSQL,
		complejoID,
		params.RangeStart,
		params.RangeEnd,
		params.HoyStart,
		params.MananaStart,
	).Scan(
		&out.CobrosPeriodo.IngresosRecibidosTotal,
		&out.CobrosPeriodo.AdelantosValidados,
		&out.CobrosPeriodo.SaldosCobrados,
		&out.CobrosPeriodo.OperacionesCount,
		&out.CobrosHistorico.IngresosRecibidosTotal,
		&out.CobrosHistorico.AdelantosValidados,
		&out.CobrosHistorico.SaldosCobrados,
		&out.CobrosHistorico.OperacionesCount,
		&out.CobrosHoy.IngresosRecibidosTotal,
		&out.CobrosHoy.AdelantosValidados,
		&out.CobrosHoy.SaldosCobrados,
		&out.CobrosHoy.OperacionesCount,
	); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error consultando cobros registrados del dashboard: %w", err)
	}

	// 2. Serie temporal de cobros registrados del período activo.
	const cobrosSerieSQL = eventosCobroCTE + `
		SELECT
			CASE
				WHEN $4::boolean THEN to_char(date_trunc('month', registrado_at AT TIME ZONE 'America/Lima'), 'YYYY-MM')
				ELSE to_char((registrado_at AT TIME ZONE 'America/Lima')::date, 'YYYY-MM-DD')
			END AS clave,
			COALESCE(SUM(monto), 0)::float8,
			COALESCE(SUM(monto) FILTER (WHERE tipo = 'ADELANTO'), 0)::float8,
			COALESCE(SUM(monto) FILTER (WHERE tipo = 'SALDO'), 0)::float8
		FROM eventos_cobro
		WHERE ($2::timestamptz IS NULL OR registrado_at >= $2::timestamptz)
		  AND ($3::timestamptz IS NULL OR registrado_at < $3::timestamptz)
		GROUP BY 1
		ORDER BY 1 ASC`

	serieRows, err := tx.Query(ctx, cobrosSerieSQL,
		complejoID,
		params.RangeStart,
		params.RangeEnd,
		params.AgruparPorMes,
	)
	if err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error consultando serie de cobros del dashboard: %w", err)
	}
	defer serieRows.Close()

	for serieRows.Next() {
		var pt SerieCobroRaw
		if err := serieRows.Scan(&pt.Clave, &pt.Total, &pt.Adelantos, &pt.Saldos); err != nil {
			return DashboardRawAggregates{}, fmt.Errorf("error escaneando serie de cobros del dashboard: %w", err)
		}
		out.SerieRaw = append(out.SerieRaw, pt)
	}
	if err := serieRows.Err(); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error iterando serie de cobros del dashboard: %w", err)
	}

	// 3. Finanzas agrupadas por fecha del turno deportivo (concilia 1:1 con Reportes).
	const turnosFinanzasSQL = `
		SELECT
			COALESCE(SUM(p.adelanto + s.saldo) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
			), 0)::float8,
			COALESCE(SUM(p.adelanto) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
			), 0)::float8,
			COALESCE(SUM(s.saldo) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
			), 0)::float8,
			COALESCE(SUM(r.saldo_pendiente) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
				  AND ` + saldoAbiertoSQL + `
			), 0)::float8,
			COALESCE(SUM(` + inasistenciaNoCobradaSQL + `) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
				  AND r.estado = 'NO_SHOW' AND r.origen IN ('APP', 'EXTERNA')
			), 0)::float8,
			COUNT(*) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
				  AND r.estado IN ('CONFIRMADA', 'COMPLETADA')
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
			)::int,
			COUNT(*) FILTER (
				WHERE ($2::timestamptz IS NULL OR lower(r.rango_horario) >= $2::timestamptz)
				  AND ($3::timestamptz IS NULL OR lower(r.rango_horario) < $3::timestamptz)
				  AND r.estado IN ('CANCELADA', 'NO_SHOW')
				  AND p.adelanto > 0
			)::int,
			COALESCE(SUM(p.adelanto + s.saldo) FILTER (
				WHERE lower(r.rango_horario) >= $4::timestamptz
				  AND lower(r.rango_horario) < $5::timestamptz
			), 0)::float8
		FROM reservas r
` + finanzasTurnoJoins + `
		WHERE r.complejo_id = $1
		  AND (
			  ($2::timestamptz IS NULL AND $3::timestamptz IS NULL)
			  OR (lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz)
			  OR (lower(r.rango_horario) >= $4::timestamptz AND lower(r.rango_horario) < $5::timestamptz)
		  )`

	if err := tx.QueryRow(ctx, turnosFinanzasSQL,
		complejoID,
		params.RangeStart,
		params.RangeEnd,
		params.HoyStart,
		params.MananaStart,
	).Scan(
		&out.TurnosPeriodo.IngresosConfirmadosTotal,
		&out.TurnosPeriodo.AdelantosValidados,
		&out.TurnosPeriodo.SaldosCobrados,
		&out.TurnosPeriodo.SaldosPorCobrar,
		&out.TurnosPeriodo.InasistenciasNoCobradas,
		&out.TurnosPeriodo.ReservasEfectivas,
		&out.TurnosPeriodo.CanceladasConAdelanto,
		&out.IngresosTurnosHoy,
	); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error consultando finanzas por turno del dashboard: %w", err)
	}

	// 4. Saldos actualmente por cobrar en cancha en toda la sede.
	const porCobrarResumenSQL = `
		SELECT
			COALESCE(SUM(r.saldo_pendiente), 0)::float8,
			COUNT(*)::int,
			COALESCE(SUM(r.saldo_pendiente) FILTER (WHERE r.estado = 'COMPLETADA' AND ` + asistenciaRegistradaSQL + `), 0)::float8,
			COUNT(*) FILTER (WHERE r.estado = 'COMPLETADA' AND ` + asistenciaRegistradaSQL + `)::int,
			COALESCE(SUM(r.saldo_pendiente) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND lower(r.rango_horario) >= $2::timestamptz
				  AND lower(r.rango_horario) < $3::timestamptz
			), 0)::float8,
			COUNT(*) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND lower(r.rango_horario) >= $2::timestamptz
				  AND lower(r.rango_horario) < $3::timestamptz
			)::int,
			COALESCE(SUM(r.saldo_pendiente) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND lower(r.rango_horario) < $2::timestamptz
			), 0)::float8,
			COUNT(*) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND lower(r.rango_horario) < $2::timestamptz
			)::int,
			COALESCE(SUM(r.saldo_pendiente) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND lower(r.rango_horario) >= $3::timestamptz
			), 0)::float8,
			COUNT(*) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND lower(r.rango_horario) >= $3::timestamptz
			)::int
		FROM reservas r
		WHERE r.complejo_id = $1
		  AND ` + saldoAbiertoSQL + `
		  AND r.saldo_pendiente > 0`

	if err := tx.QueryRow(ctx, porCobrarResumenSQL,
		complejoID,
		params.HoyStart,
		params.MananaStart,
	).Scan(
		&out.PorCobrar.TotalMonto,
		&out.PorCobrar.TotalReservas,
		&out.PorCobrar.ConLlegada.Monto,
		&out.PorCobrar.ConLlegada.ReservasCount,
		&out.PorCobrar.TurnosHoy.Monto,
		&out.PorCobrar.TurnosHoy.ReservasCount,
		&out.PorCobrar.TurnosAnteriores.Monto,
		&out.PorCobrar.TurnosAnteriores.ReservasCount,
		&out.PorCobrar.ReservasFuturas.Monto,
		&out.PorCobrar.ReservasFuturas.ReservasCount,
	); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error consultando saldos por cobrar del dashboard: %w", err)
	}

	limit := params.ItemsLimit
	if limit <= 0 {
		limit = defaultDashboardItemsLimit
	}

	if out.PorCobrar.TotalReservas > 0 {
		const porCobrarItemsSQL = `
			SELECT
				r.id,
				lower(r.rango_horario),
				upper(r.rango_horario),
				r.cancha_id,
				ca.nombre,
				COALESCE(NULLIF(btrim(u.nombre_completo), ''), NULLIF(btrim(r.cliente_externo_nombre), ''), 'Jugador reservado'),
				r.origen,
				r.estado,
				r.checkin_at,
				r.monto_total::float8,
				CASE
					WHEN r.origen = 'EXTERNA' THEN COALESCE(r.monto_adelanto_externo_cobrado, r.monto_adelanto)
					WHEN r.origen = 'APP' THEN COALESCE((
						SELECT SUM(c.monto_conciliado) FROM comprobantes_pago c
						WHERE c.reserva_id = r.id AND c.complejo_id = r.complejo_id AND c.estado_revision = 'APROBADO'
					), 0)
					ELSE 0
				END::float8,
				r.saldo_pendiente::float8,
				CASE
					WHEN r.estado = 'COMPLETADA' AND ` + asistenciaRegistradaSQL + ` THEN 'CON_LLEGADA'
					WHEN lower(r.rango_horario) < $2::timestamptz THEN 'TURNO_ANTERIOR'
					WHEN lower(r.rango_horario) < $3::timestamptz THEN 'TURNO_HOY'
					ELSE 'FUTURA'
				END
			FROM reservas r
			INNER JOIN canchas ca ON ca.id = r.cancha_id AND ca.complejo_id = r.complejo_id
			LEFT JOIN usuarios u ON u.id = r.jugador_id
			WHERE r.complejo_id = $1
			  AND ` + saldoAbiertoSQL + `
			  AND r.saldo_pendiente > 0
			ORDER BY
				CASE
					WHEN r.estado = 'COMPLETADA' AND ` + asistenciaRegistradaSQL + ` THEN 1
					WHEN lower(r.rango_horario) < $2::timestamptz THEN 2
					WHEN lower(r.rango_horario) < $3::timestamptz THEN 3
					ELSE 4
				END ASC,
				lower(r.rango_horario) ASC,
				r.id ASC
			LIMIT $4`

		pcRows, err := tx.Query(ctx, porCobrarItemsSQL, complejoID, params.HoyStart, params.MananaStart, limit)
		if err != nil {
			return DashboardRawAggregates{}, fmt.Errorf("error listando reservas por cobrar del dashboard: %w", err)
		}
		defer pcRows.Close()

		for pcRows.Next() {
			var (
				item            ReservaPorCobrarItem
				inicioDB, finDB time.Time
				checkinAt       *time.Time
			)
			if err := pcRows.Scan(
				&item.ID,
				&inicioDB,
				&finDB,
				&item.CanchaID,
				&item.CanchaNombre,
				&item.ClienteNombre,
				&item.Origen,
				&item.Estado,
				&checkinAt,
				&item.MontoTotal,
				&item.AdelantoRecibido,
				&item.SaldoPactado,
				&item.Categoria,
			); err != nil {
				return DashboardRawAggregates{}, fmt.Errorf("error escaneando reserva por cobrar del dashboard: %w", err)
			}
			iniLima := inicioDB.In(limaLocation)
			item.Fecha = iniLima.Format("2006-01-02")
			item.Inicio = iniLima
			item.Fin = finDB.In(limaLocation)
			if checkinAt != nil {
				c := checkinAt.In(limaLocation)
				item.CheckinAt = &c
			}
			item.SaldoPorCobrar = item.SaldoPactado
			out.PorCobrar.Items = append(out.PorCobrar.Items, item)
		}
		if err := pcRows.Err(); err != nil {
			return DashboardRawAggregates{}, fmt.Errorf("error iterando reservas por cobrar del dashboard: %w", err)
		}
	}

	// 5. Atención inmediata y resumen de actividad deportiva.
	const operacionResumenSQL = `
		SELECT
			COUNT(*) FILTER (WHERE r.estado = 'POR_VALIDAR')::int,
			COUNT(*) FILTER (
				WHERE r.estado = 'POR_VALIDAR'
				  AND r.por_validar_desde IS NOT NULL
				  AND r.por_validar_desde < ($4::timestamptz - interval '30 minutes')
			)::int,
			COALESCE(SUM((
				SELECT cp.monto_declarado FROM comprobantes_pago cp
				WHERE cp.reserva_id = r.id AND cp.complejo_id = r.complejo_id AND cp.estado_revision = 'PENDIENTE'
				ORDER BY cp.created_at DESC LIMIT 1
			)) FILTER (WHERE r.estado = 'POR_VALIDAR'), 0)::float8,
			COUNT(*) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
				  AND upper(r.rango_horario) <= $4::timestamptz
				  AND upper(r.rango_horario) >= ($4::timestamptz - interval '48 hours')
			)::int,
			to_char(MIN(lower(r.rango_horario) AT TIME ZONE 'America/Lima') FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
				  AND upper(r.rango_horario) <= $4::timestamptz
				  AND upper(r.rango_horario) >= ($4::timestamptz - interval '48 hours')
			), 'YYYY-MM-DD'),
			COUNT(*) FILTER (
				WHERE lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz
				  AND r.estado IN ('CONFIRMADA', 'COMPLETADA')
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
			)::int,
			COUNT(*) FILTER (
				WHERE lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz
				  AND r.estado = 'COMPLETADA'
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
			)::int,
			COUNT(*) FILTER (
				WHERE lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz
				  AND r.estado = 'CONFIRMADA'
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
			)::int,
			COUNT(*) FILTER (
				WHERE lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz
				  AND r.estado = 'POR_VALIDAR'
			)::int,
			COUNT(*) FILTER (
				WHERE lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz
				  AND r.estado = 'CONFIRMADA'
				  AND r.origen = 'BLOQUEO_MANTENIMIENTO'
			)::int,
			COUNT(*) FILTER (
				WHERE r.estado = 'CONFIRMADA'
				  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
				  AND upper(r.rango_horario) > $4::timestamptz
			)::int
		FROM reservas r
		WHERE r.complejo_id = $1
		  AND (
			  r.estado IN ('POR_VALIDAR', 'CONFIRMADA')
			  OR (r.estado = 'COMPLETADA' AND lower(r.rango_horario) >= $2::timestamptz AND lower(r.rango_horario) < $3::timestamptz)
		  )`

	if err := tx.QueryRow(ctx, operacionResumenSQL,
		complejoID,
		params.HoyStart,
		params.MananaStart,
		params.Now,
	).Scan(
		&out.Atencion.PorValidarCount,
		&out.Atencion.PorValidarDemoradasCount,
		&out.Atencion.PorValidarMontoDeclarado,
		&out.Atencion.TurnosPorCerrarCount,
		&out.Atencion.ProximaFechaPorCerrar,
		&out.Actividad.TurnosHoyTotal,
		&out.Actividad.TurnosHoyCompletados,
		&out.Actividad.TurnosHoyConfirmados,
		&out.Actividad.TurnosHoyPorValidar,
		&out.Actividad.BloqueosHoy,
		&out.Actividad.ReservasConfirmadasVigentes,
	); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error consultando resumen operativo del dashboard: %w", err)
	}

	// 6. Próximos turnos y solicitudes vigentes (en curso, resto de hoy y próximos días).
	const proximasReservasSQL = `
		SELECT
			r.id,
			lower(r.rango_horario),
			upper(r.rango_horario),
			r.cancha_id,
			ca.nombre,
			ca.modalidad,
			COALESCE(NULLIF(btrim(u.nombre_completo), ''), NULLIF(btrim(r.cliente_externo_nombre), ''), 'Jugador reservado'),
			r.origen,
			r.estado,
			r.monto_total::float8,
			CASE
				WHEN r.origen = 'EXTERNA' THEN COALESCE(r.monto_adelanto_externo_cobrado, r.monto_adelanto)
				WHEN r.origen = 'APP' THEN COALESCE((
					SELECT SUM(c.monto_conciliado) FROM comprobantes_pago c
					WHERE c.reserva_id = r.id AND c.complejo_id = r.complejo_id AND c.estado_revision = 'APROBADO'
				), 0)
				ELSE 0
			END::float8,
			CASE
				WHEN r.estado = 'CONFIRMADA' AND r.saldo_pagado_at IS NULL THEN r.saldo_pendiente::float8
				ELSE 0::float8
			END,
			r.por_validar_desde,
			CASE WHEN r.estado = 'POR_VALIDAR' THEN COALESCE(f.faltas_count, 0) ELSE 0 END,
			CASE WHEN r.estado = 'POR_VALIDAR' THEN COALESCE(f.faltas_count >= 4, false) ELSE false END
		FROM reservas r
		INNER JOIN canchas ca ON ca.id = r.cancha_id AND ca.complejo_id = r.complejo_id
		LEFT JOIN usuarios u ON u.id = r.jugador_id
		LEFT JOIN jugador_faltas_complejo f ON f.jugador_id = r.jugador_id AND f.complejo_id = r.complejo_id
		WHERE r.complejo_id = $1
		  AND r.estado IN ('CONFIRMADA', 'POR_VALIDAR')
		  AND r.origen <> 'BLOQUEO_MANTENIMIENTO'
		  AND upper(r.rango_horario) > $2::timestamptz
		ORDER BY lower(r.rango_horario) ASC, r.id ASC
		LIMIT $3`

	proxRows, err := tx.Query(ctx, proximasReservasSQL, complejoID, params.Now, limit)
	if err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error listando próximas reservas del dashboard: %w", err)
	}
	defer proxRows.Close()

	hoyFmt := params.HoyStart.Format("2006-01-02")
	for proxRows.Next() {
		var (
			item            ProximaReservaDashboardItem
			inicioDB, finDB time.Time
			porValidarDesde *time.Time
		)
		if err := proxRows.Scan(
			&item.ID,
			&inicioDB,
			&finDB,
			&item.CanchaID,
			&item.CanchaNombre,
			&item.CanchaModalidad,
			&item.ClienteNombre,
			&item.Origen,
			&item.Estado,
			&item.MontoTotal,
			&item.AdelantoRecibido,
			&item.SaldoPorCobrar,
			&porValidarDesde,
			&item.FaltasComplejo,
			&item.AlertaFaltas,
		); err != nil {
			return DashboardRawAggregates{}, fmt.Errorf("error escaneando próxima reserva del dashboard: %w", err)
		}
		iniLima := inicioDB.In(limaLocation)
		finLima := finDB.In(limaLocation)
		item.Fecha = iniLima.Format("2006-01-02")
		item.EsHoy = item.Fecha == hoyFmt
		item.EnCurso = !params.Now.Before(iniLima) && params.Now.Before(finLima)
		item.Inicio = iniLima
		item.Fin = finLima
		if item.Estado == EstadoPorValidar && porValidarDesde != nil {
			item.AlertaDemora = params.Now.Sub(*porValidarDesde) > alertaDemoraValidacion
		}
		out.ProximasReservas = append(out.ProximasReservas, item)
	}
	if err := proxRows.Err(); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error iterando próximas reservas del dashboard: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return DashboardRawAggregates{}, fmt.Errorf("error cerrando lectura del dashboard: %w", err)
	}

	return out, nil
}
