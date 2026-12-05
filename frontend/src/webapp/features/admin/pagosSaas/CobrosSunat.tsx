import { Check, ChevronDown, ImageUp, QrCode } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { saveConfigPagoSaas, uploadQrPagoSaas } from "@/webapp/api/adminPagosSaas";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import { PeruPhoneInput } from "@/webapp/components/PeruPhoneInput";
import { ContextualHelp, type ContextualHelpItem } from "@/webapp/components/planes/ContextualHelp";
import { normalizePeruPhone, validatePeruPhoneField } from "@/webapp/lib/peruPhone";
import { ApiClientError } from "@/webapp/types/api";
import type { ConfigPagoSaas, ConfigPagoSaasInput, RegimenTributario } from "@/webapp/types/pagosSaas";
import { archivoError, card, ErrorSaas, field, imageTypes, primary, secondary } from "./pagosSaasUi";

const COBROS_HELP_ITEMS: readonly ContextualHelpItem[] = [
  { body: "Solo configuras esto una vez." },
  { body: "Con Titular + Yape (y tu QR) tus dueños ya pueden enviarte sus pagos." },
  { body: "Tu revisión diaria ocurre en la pestaña Solicitudes de pago." },
];

const regimenes: Record<RegimenTributario, string> = {
  NRUS: "Nuevo RUS (NRUS)",
  RER: "Régimen Especial (RER)",
  MYPE: "Régimen MYPE Tributario",
  GENERAL: "Régimen General",
};

const OTROS_KEYS = new Set([
  "plin_numero",
  "banco_nombre",
  "cuenta_numero",
  "cci",
  "instrucciones",
]);

const SUNAT_KEYS = new Set([
  "emisor_ruc",
  "emisor_razon_social",
  "regimen_tributario",
  "aplica_igv",
]);

function configInput(config: ConfigPagoSaas): ConfigPagoSaasInput {
  return {
    emisor_ruc: config.emisor_ruc,
    emisor_razon_social: config.emisor_razon_social,
    regimen_tributario: config.regimen_tributario,
    aplica_igv: config.aplica_igv,
    titular: config.titular,
    yape_numero: config.yape_numero ? normalizePeruPhone(config.yape_numero) : null,
    plin_numero: config.plin_numero ? normalizePeruPhone(config.plin_numero) : null,
    banco_nombre: config.banco_nombre,
    cuenta_numero: config.cuenta_numero,
    cci: config.cci,
    instrucciones: config.instrucciones,
  };
}

function hasOtrosMedios(values: ConfigPagoSaasInput): boolean {
  return Boolean(
    values.plin_numero?.trim() ||
      values.banco_nombre?.trim() ||
      values.cuenta_numero?.trim() ||
      values.cci?.trim() ||
      values.instrucciones?.trim()
  );
}

function hasDatosSunat(values: ConfigPagoSaasInput): boolean {
  return Boolean(values.emisor_ruc?.trim() || values.emisor_razon_social?.trim());
}

function resumenOtrosMedios(values: ConfigPagoSaasInput): string {
  const parts: string[] = [];
  if (values.plin_numero?.trim()) parts.push("Plin configurado");
  if (values.banco_nombre?.trim()) {
    parts.push(`Banco ${values.banco_nombre.trim()}`);
  } else if (values.cuenta_numero?.trim() || values.cci?.trim()) {
    parts.push("Transferencia configurada");
  }
  if (values.instrucciones?.trim()) parts.push("Instrucciones activas");
  return parts.length > 0 ? parts.join(" · ") : "Sin configurar";
}

function resumenDatosSunat(values: ConfigPagoSaasInput): string {
  const ruc = values.emisor_ruc?.trim();
  const razon = values.emisor_razon_social?.trim();
  if (!ruc && !razon) return "Sin configurar";
  const nrus = values.regimen_tributario === "NRUS";
  const igvTag = !nrus && values.aplica_igv ? "IGV 18%" : "IGV 0%";
  return `${ruc ? `RUC ${ruc}` : razon} · ${values.regimen_tributario} (${igvTag})`;
}

function rucValido(ruc: string): boolean {
  if (!/^(10|15|16|17|20)[0-9]{9}$/.test(ruc)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((total, peso, index) => total + peso * Number(ruc[index]), 0);
  return Number(ruc[10]) === ((11 - (suma % 11)) % 10);
}

type TextFieldKey = Exclude<keyof ConfigPagoSaasInput, "regimen_tributario" | "aplica_igv">;

interface FieldSpec {
  key: TextFieldKey;
  label: string;
  max: number;
  placeholder?: string;
  numeric?: boolean;
}

const otrosFields: readonly FieldSpec[] = [
  { key: "plin_numero", label: "Número Plin", max: 9, numeric: true, placeholder: "Ej. 987654321" },
  { key: "banco_nombre", label: "Banco", max: 100, placeholder: "Ej. BCP, Interbank, BBVA" },
  { key: "cuenta_numero", label: "Número de cuenta", max: 30, placeholder: "Cuenta corriente o ahorros" },
  { key: "cci", label: "CCI (20 dígitos)", max: 20, numeric: true, placeholder: "Código interbancario de 20 dígitos" },
];

const emisorFields: readonly FieldSpec[] = [
  { key: "emisor_ruc", label: "RUC del emisor", max: 11, numeric: true, placeholder: "11 dígitos (10 o 20...)" },
  { key: "emisor_razon_social", label: "Razón social", max: 200, placeholder: "Nombre o razón social registrada" },
];

export function CobrosSunat({
  config,
  onConfig,
}: {
  config: ConfigPagoSaas;
  onConfig: (config: ConfigPagoSaas) => void;
}) {
  const otrosPanelId = useId();
  const sunatPanelId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formValues, setFormValues] = useState(() => configInput(config));
  const [openOtros, setOpenOtros] = useState(() => hasOtrosMedios(config));
  const [openSunat, setOpenSunat] = useState(() => hasDatosSunat(config));
  const [pending, setPending] = useState<"config" | "qr" | null>(null);
  const [configError, setConfigError] = useState<unknown>(null);
  const [qrError, setQrError] = useState<unknown>(null);
  const [configNotice, setConfigNotice] = useState("");
  const [qrNotice, setQrNotice] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [brokenQr, setBrokenQr] = useState<string | null>(null);

  const nrus = formValues.regimen_tributario === "NRUS";
  const qrUrl = resolvePublicMediaUrl(config.qr_url);

  function renderTextInput({ key, label, max, numeric, placeholder }: FieldSpec) {
    if (key === "yape_numero" || key === "plin_numero") {
      return (
        <div key={key} className="grid gap-1.5 text-sm font-medium text-slate-700">
          <label htmlFor={`saas-${key}`}>{label}</label>
          <PeruPhoneInput
            id={`saas-${key}`}
            value={formValues[key] ?? ""}
            disabled={Boolean(pending)}
            onChange={(cleanDigits) => {
              setConfigNotice("");
              setFormValues((prev) => ({
                ...prev,
                [key]: cleanDigits || null,
              }));
            }}
          />
        </div>
      );
    }

    return (
      <label key={key} className="grid gap-1.5 text-sm font-medium text-slate-700">
        <span>{label}</span>
        <input
          className={field + (numeric ? " tabular-nums" : "")}
          value={formValues[key] ?? ""}
          maxLength={max}
          placeholder={placeholder}
          inputMode={numeric ? "numeric" : undefined}
          onChange={(event) => {
            setConfigNotice("");
            setFormValues({ ...formValues, [key]: event.target.value });
          }}
        />
      </label>
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setConfigError(null);
    setConfigNotice("");

    const yape = normalizePeruPhone(formValues.yape_numero);
    const yapeErr = validatePeruPhoneField(yape);
    if (yapeErr) {
      setConfigError(`Número Yape: ${yapeErr}`);
      return;
    }

    const plin = normalizePeruPhone(formValues.plin_numero);
    const plinErr = validatePeruPhoneField(plin);
    if (plinErr) {
      setOpenOtros(true);
      setConfigError(`Número Plin: ${plinErr}`);
      return;
    }

    const cci = formValues.cci?.trim() ?? "";
    if (cci && !/^[0-9]{20}$/.test(cci)) {
      setOpenOtros(true);
      setConfigError("El CCI debe contener exactamente 20 dígitos numéricos.");
      return;
    }

    const ruc = formValues.emisor_ruc?.trim() || null;
    if (ruc && !rucValido(ruc)) {
      setOpenSunat(true);
      setConfigError("Ingresa un RUC de 11 dígitos con prefijo y dígito de control válidos.");
      return;
    }

    setPending("config");
    try {
      const saved = await saveConfigPagoSaas({
        ...formValues,
        emisor_ruc: ruc,
        aplica_igv: !nrus && formValues.aplica_igv,
      });
      onConfig(saved);
      setFormValues(configInput(saved));
      setConfigNotice("Configuración guardada correctamente.");
    } catch (error) {
      if (error instanceof ApiClientError) {
        const errorKeys = Object.keys(error.details);
        if (errorKeys.some((k) => OTROS_KEYS.has(k))) setOpenOtros(true);
        if (errorKeys.some((k) => SUNAT_KEYS.has(k))) setOpenSunat(true);
      }
      setConfigError(error);
    } finally {
      setPending(null);
    }
  }

  function chooseQr(file: File | null) {
    setQrNotice("");
    const error = file ? archivoError(file, imageTypes) : "";
    setQrError(error);
    setQrFile(error ? null : file);
  }

  async function uploadQr() {
    if (!qrFile || pending) return;
    setPending("qr");
    setQrError(null);
    setQrNotice("");
    try {
      const updated = await uploadQrPagoSaas(qrFile);
      onConfig(updated);
      setQrFile(null);
      setBrokenQr(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setQrNotice("Código QR actualizado.");
    } catch (error) {
      setQrError(error);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cabecera de pestaña con estado y ayuda contextual no invasiva */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-[#0B2239] sm:text-xl">
            Cobros y SUNAT
          </h2>
          <ContextualHelp
            label="Cómo funciona la configuración de Cobros y SUNAT"
            heading="Configuración única de recaudación"
            items={COBROS_HELP_ITEMS}
          />
        </div>

        <p
          role="status"
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            config.configurado
              ? "bg-green-50 text-green-800 ring-1 ring-green-200"
              : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
          }`}
        >
          {config.configurado ? "Lista para recibir pagos" : "Pendiente de configurar"}
        </p>
      </div>

      <form onSubmit={save} noValidate className="space-y-4">
        {/* Tarjeta principal obligatoria: mínimo primero */}
        <section
          aria-labelledby="cobros-rapidos-heading"
          className={card + " overflow-hidden"}
        >
          <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:px-5">
            <h3 id="cobros-rapidos-heading" className="text-base font-bold text-[#0B2239]">
              Configuración rápida (obligatoria para cobrar)
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
              Completa estos 3 datos esenciales para habilitar pagos inmediatos a tus dueños.
            </p>
          </div>

          <div className="grid items-start gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
            <fieldset disabled={Boolean(pending)} className="min-w-0 space-y-4">
              {renderTextInput({
                key: "titular",
                label: "Titular de la cuenta",
                max: 200,
                placeholder: "Ej. Inversiones Deportivas SAC o Juan Pérez",
              })}

              <div className="space-y-1">
                {renderTextInput({
                  key: "yape_numero",
                  label: "Número Yape",
                  max: 9,
                  numeric: true,
                  placeholder: "Ej. 999888777",
                })}
                <p className="text-xs text-slate-500">
                  Celular peruano de 9 dígitos que empieza con 9.
                </p>
              </div>
            </fieldset>

            {/* Bloque QR integrado en armonía desktop y apilado cómodo en 390px */}
            <div
              role="group"
              aria-labelledby="cobros-qr-heading"
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 id="cobros-qr-heading" className="text-sm font-bold text-[#0B2239]">
                  Código QR
                </h4>
                {qrUrl && brokenQr !== qrUrl && (
                  <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-800">
                    Activo
                  </span>
                )}
              </div>

              <div className="flex min-h-40 items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
                {qrUrl && brokenQr !== qrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- La URL pública depende del origen API activo.
                  <img
                    src={qrUrl}
                    alt="Código QR de cobro actual"
                    className="h-36 w-36 object-contain"
                    onError={() => setBrokenQr(qrUrl)}
                  />
                ) : (
                  <div className="grid justify-items-center gap-1.5 text-center text-xs text-slate-600">
                    <QrCode aria-hidden="true" className="size-8 text-slate-400" />
                    <span>
                      {qrUrl ? "No se pudo mostrar el QR actual." : "Aún no se ha cargado un QR."}
                    </span>
                  </div>
                )}
              </div>

              <label
                className="group flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-400 bg-white px-3 py-2.5 text-center text-xs text-[#124696] transition-colors hover:border-[#124696] hover:bg-slate-50 focus-within:outline-2 focus-within:outline-[#124696]"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!pending) chooseQr(event.dataTransfer.files[0] ?? null);
                }}
              >
                <ImageUp aria-hidden="true" className="size-4.5" />
                <span className="font-semibold">Seleccionar o arrastrar QR</span>
                <span className="text-[11px] text-slate-500">
                  JPG, PNG o WebP · hasta 5 MiB
                </span>
                <input
                  ref={fileInputRef}
                  className="sr-only"
                  type="file"
                  accept={imageTypes.join(",")}
                  disabled={Boolean(pending)}
                  onChange={(event) => {
                    chooseQr(event.target.files?.[0] ?? null);
                    event.target.value = "";
                  }}
                />
              </label>

              {qrFile && (
                <p className="break-all rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
                  Seleccionado: {qrFile.name}
                </p>
              )}
              {qrError != null && qrError !== "" && <ErrorSaas error={qrError} />}
              {qrNotice && (
                <p role="status" className="flex items-center gap-1.5 text-xs font-semibold text-green-800">
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                  <span>{qrNotice}</span>
                </p>
              )}

              <button
                type="button"
                onClick={() => void uploadQr()}
                disabled={!qrFile || Boolean(pending)}
                className={
                  (qrFile ? primary : secondary) + " w-full"
                }
              >
                {pending === "qr" ? "Subiendo QR…" : "Subir código QR"}
              </button>
            </div>
          </div>
        </section>

        {/* Acordeón 1: Otros medios de cobro · Opcional */}
        <section className={card + " overflow-hidden"}>
          <button
            type="button"
            aria-expanded={openOtros}
            aria-controls={otrosPanelId}
            onClick={() => setOpenOtros((prev) => !prev)}
            className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:px-5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[#0B2239] sm:text-base">
                  Otros medios de cobro (Plin y transferencia bancaria)
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Opcional
                </span>
              </div>
              {!openOtros && (
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {resumenOtrosMedios(formValues)}
                </p>
              )}
            </div>
            <ChevronDown
              aria-hidden="true"
              className={`size-5 shrink-0 text-slate-500 transition-transform ${
                openOtros ? "rotate-180 text-[#124696]" : ""
              }`}
            />
          </button>

          {openOtros && (
            <fieldset
              id={otrosPanelId}
              disabled={Boolean(pending)}
              className="min-w-0 space-y-4 border-t border-slate-200 p-4 sm:p-5"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {otrosFields.map(renderTextInput)}
              </div>

              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                <span>Instrucciones de pago</span>
                <textarea
                  className={field}
                  value={formValues.instrucciones ?? ""}
                  rows={3}
                  maxLength={2000}
                  placeholder="Ej. Enviar captura nítida donde se aprecie fecha, hora y número de operación."
                  onChange={(event) => {
                    setConfigNotice("");
                    setFormValues({ ...formValues, instrucciones: event.target.value });
                  }}
                />
                <span className="text-right text-xs tabular-nums text-slate-500">
                  {Array.from(formValues.instrucciones ?? "").length} / 2000
                </span>
              </label>
            </fieldset>
          )}
        </section>

        {/* Acordeón 2: Datos tributarios del emisor (SUNAT) · Opcional */}
        <section className={card + " overflow-hidden"}>
          <button
            type="button"
            aria-expanded={openSunat}
            aria-controls={sunatPanelId}
            onClick={() => setOpenSunat((prev) => !prev)}
            className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#124696] sm:px-5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[#0B2239] sm:text-base">
                  Datos tributarios del emisor (SUNAT)
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Opcional
                </span>
              </div>
              {!openSunat && (
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {resumenDatosSunat(formValues)}
                </p>
              )}
            </div>
            <ChevronDown
              aria-hidden="true"
              className={`size-5 shrink-0 text-slate-500 transition-transform ${
                openSunat ? "rotate-180 text-[#124696]" : ""
              }`}
            />
          </button>

          {openSunat && (
            <fieldset
              id={sunatPanelId}
              disabled={Boolean(pending)}
              className="min-w-0 space-y-4 border-t border-slate-200 p-4 sm:p-5"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {emisorFields.map(renderTextInput)}

                <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                  <span>Régimen tributario</span>
                  <select
                    className={field}
                    value={formValues.regimen_tributario}
                    onChange={(event) => {
                      const regimen_tributario = event.target.value as RegimenTributario;
                      setConfigNotice("");
                      setFormValues({
                        ...formValues,
                        regimen_tributario,
                        aplica_igv:
                          regimen_tributario === "NRUS"
                            ? false
                            : nrus || formValues.aplica_igv,
                      });
                    }}
                  >
                    {Object.entries(regimenes).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex min-h-11 items-center gap-3 self-end rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    role="switch"
                    className="size-5 accent-[#124696] disabled:cursor-not-allowed"
                    checked={!nrus && formValues.aplica_igv}
                    disabled={nrus}
                    onChange={(event) => {
                      setConfigNotice("");
                      setFormValues({ ...formValues, aplica_igv: event.target.checked });
                    }}
                  />
                  <span>Aplica IGV (18%)</span>
                </label>
              </div>

              <p
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm ${
                  nrus
                    ? "border-amber-200 bg-amber-50 text-amber-950"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                {nrus
                  ? "En Nuevo RUS el IGV es 0% (S/ 0.00) y los dueños solo podrán solicitar Boleta de Venta con DNI."
                  : formValues.aplica_igv
                    ? "Los precios de tus planes ya incluyen IGV (18%). Ejemplo: un plan de S/ 100.00 se desglosa en S/ 84.75 de base gravada + S/ 15.25 de IGV."
                    : "IGV desactivado (0% · S/ 0.00). Si activas IGV (18%), los precios de tus planes ya lo incluyen: un plan de S/ 100.00 se desglosa en S/ 84.75 de base gravada + S/ 15.25 de IGV."}
              </p>
            </fieldset>
          )}
        </section>

        {/* Barra de guardado global */}
        <div className={card + " space-y-3 p-4 sm:p-5"}>
          {configError != null && <ErrorSaas error={configError} />}
          {configNotice && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-800"
            >
              <Check className="size-4 shrink-0" aria-hidden="true" />
              <span>{configNotice}</span>
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Guarda los cambios de tus cuentas y parámetros SUNAT con un solo clic.
            </p>
            <button
              className={primary + " w-full sm:w-auto sm:px-5"}
              disabled={Boolean(pending)}
              type="submit"
            >
              {pending === "config" ? "Guardando…" : "Guardar configuración"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
