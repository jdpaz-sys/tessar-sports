package suscripciones

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

type solicitudSaaSInput struct {
	PlanID                                   uuid.UUID
	Metodo, Codigo, TipoComprobante, TipoDoc string
	NumDoc, RazonSocial, Direccion           string
}

var (
	patronRUC     = regexp.MustCompile(`^(10|15|16|17|20)[0-9]{9}$`)
	patronDNI     = regexp.MustCompile(`^[0-9]{8}$`)
	patronCelular = regexp.MustCompile(`^9[0-9]{8}$`)
	patronCCI     = regexp.MustCompile(`^[0-9]{20}$`)
	serieSunat    = regexp.MustCompile(`^[FB][A-Z0-9]{3}-[0-9]{1,8}$`)
)

func rucValido(ruc string) bool {
	if !patronRUC.MatchString(ruc) {
		return false
	}
	var sum int
	for i, peso := range []int{5, 4, 3, 2, 7, 6, 5, 4, 3, 2} {
		sum += int(ruc[i]-'0') * peso
	}
	return int(ruc[10]-'0') == (11-sum%11)%10
}

func numeroSunatValido(numero, tipo string) bool {
	return serieSunat.MatchString(numero) && ((numero[0] == 'F') == (tipo == "FACTURA"))
}

func contieneNulo(s string) bool { return strings.ContainsRune(s, 0) }

func (r *solicitudSaaSInput) validar() error {
	fields := make(map[string]string)
	if r.PlanID == uuid.Nil {
		fields["plan_id"] = "Ingresa un UUID válido"
	}
	switch r.Metodo {
	case "YAPE", "PLIN", "TRANSFERENCIA":
	default:
		fields["metodo_pago_saas"] = "Usa YAPE, PLIN o TRANSFERENCIA"
	}
	if n := utf8.RuneCountInString(r.Codigo); n == 0 || n > 80 || strings.ContainsFunc(r.Codigo, unicode.IsControl) {
		fields["codigo_operacion"] = "Ingresa de 1 a 80 caracteres sin controles"
	}
	switch r.TipoComprobante {
	case "FACTURA":
		r.TipoDoc = "RUC"
		if !rucValido(r.NumDoc) {
			fields["cliente_num_doc"] = "Ingresa un RUC válido"
		}
	case "BOLETA":
		r.TipoDoc = "DNI"
		if !patronDNI.MatchString(r.NumDoc) {
			fields["cliente_num_doc"] = "Ingresa un DNI de ocho dígitos"
		}
	default:
		fields["tipo_comprobante_solicitado"] = "Usa FACTURA o BOLETA"
	}
	if n := utf8.RuneCountInString(r.RazonSocial); n == 0 || n > 200 || contieneNulo(r.RazonSocial) {
		fields["cliente_razon_social"] = "Ingresa de 1 a 200 caracteres válidos"
	}
	if utf8.RuneCountInString(r.Direccion) > 300 || contieneNulo(r.Direccion) {
		fields["cliente_direccion_fiscal"] = "Ingresa hasta 300 caracteres válidos"
	}
	if len(fields) > 0 {
		return &ValidationError{Message: "Datos de solicitud inválidos", Fields: fields}
	}
	return nil
}

type configSaaSInput struct {
	RUC           *string `json:"emisor_ruc"`
	RazonSocial   *string `json:"emisor_razon_social"`
	Regimen       string  `json:"regimen_tributario"`
	AplicaIGV     *bool   `json:"aplica_igv"`
	Titular       *string `json:"titular"`
	Yape          *string `json:"yape_numero"`
	Plin          *string `json:"plin_numero"`
	Banco         *string `json:"banco_nombre"`
	Cuenta        *string `json:"cuenta_numero"`
	CCI           *string `json:"cci"`
	Instrucciones *string `json:"instrucciones"`
}

func (r *configSaaSInput) validar() error {
	fields := make(map[string]string)
	r.Regimen = strings.ToUpper(defaultIfBlank(r.Regimen, "MYPE"))
	switch r.Regimen {
	case "NRUS":
		aplica := false
		r.AplicaIGV = &aplica
	case "RER", "MYPE", "GENERAL":
		if r.AplicaIGV == nil {
			aplica := true
			r.AplicaIGV = &aplica
		}
	default:
		fields["regimen_tributario"] = "Usa NRUS, RER, MYPE o GENERAL"
	}

	for _, f := range []struct {
		key string
		val **string
		max int
	}{{"emisor_ruc", &r.RUC, 11}, {"emisor_razon_social", &r.RazonSocial, 200}, {"titular", &r.Titular, 200},
		{"yape_numero", &r.Yape, 9}, {"plin_numero", &r.Plin, 9}, {"banco_nombre", &r.Banco, 100},
		{"cuenta_numero", &r.Cuenta, 30}, {"cci", &r.CCI, 20}, {"instrucciones", &r.Instrucciones, 2000}} {
		val, msg := sanitizeOptionalText(*f.val, f.max)
		*f.val = val
		if msg != "" {
			fields[f.key] = msg
		} else if val != nil && contieneNulo(*val) {
			fields[f.key] = "Contiene caracteres inválidos"
		}
	}

	if r.RUC != nil && !rucValido(*r.RUC) {
		fields["emisor_ruc"] = "Ingresa un RUC válido"
	}
	if r.Yape != nil && !patronCelular.MatchString(*r.Yape) {
		fields["yape_numero"] = "Ingresa un celular peruano de nueve dígitos"
	}
	if r.Plin != nil && !patronCelular.MatchString(*r.Plin) {
		fields["plin_numero"] = "Ingresa un celular peruano de nueve dígitos"
	}
	if r.CCI != nil && !patronCCI.MatchString(*r.CCI) {
		fields["cci"] = "Ingresa un CCI de veinte dígitos"
	}
	if len(fields) > 0 {
		return &ValidationError{Message: "Configuración de cobro inválida", Fields: fields}
	}
	return nil
}
