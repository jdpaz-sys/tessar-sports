import { ImageUp, QrCode } from "lucide-react";
import { useState, type FormEvent } from "react";
import { saveConfigPagoSaas, uploadQrPagoSaas } from "@/webapp/api/adminPagosSaas";
import { resolvePublicMediaUrl } from "@/webapp/api/duenoConfig";
import type { ConfigPagoSaas, ConfigPagoSaasInput, RegimenTributario } from "@/webapp/types/pagosSaas";
import { archivoError, card, ErrorSaas, field, imageTypes, primary, SectionTitle, secondary } from "./pagosSaasUi";

const emisorFields = [
  { key: "emisor_ruc", label: "RUC del emisor", max: 11, numeric: true },
  { key: "emisor_razon_social", label: "Razón social del emisor", max: 200 },
] as const;

const cuentaFields = [
  { key: "titular", label: "Titular", max: 200 },
  { key: "yape_numero", label: "Número Yape", max: 9, numeric: true, pattern: "9[0-9]{8}", title: "Celular peruano de 9 dígitos que empieza con 9" },
  { key: "plin_numero", label: "Número Plin", max: 9, numeric: true, pattern: "9[0-9]{8}", title: "Celular peruano de 9 dígitos que empieza con 9" },
  { key: "banco_nombre", label: "Banco", max: 100 },
  { key: "cuenta_numero", label: "Número de cuenta", max: 30 },
  { key: "cci", label: "CCI", max: 20, numeric: true, pattern: "[0-9]{20}", title: "CCI de 20 dígitos" },
] as const;

const regimenes: Record<RegimenTributario, string> = {
  NRUS: "Nuevo RUS (NRUS)",
  RER: "Régimen Especial (RER)",
  MYPE: "Régimen MYPE Tributario",
  GENERAL: "Régimen General",
};

function configInput(config: ConfigPagoSaas): ConfigPagoSaasInput {
  return {
    emisor_ruc: config.emisor_ruc,
    emisor_razon_social: config.emisor_razon_social,
    regimen_tributario: config.regimen_tributario,
    aplica_igv: config.aplica_igv,
    titular: config.titular,
    yape_numero: config.yape_numero,
    plin_numero: config.plin_numero,
    banco_nombre: config.banco_nombre,
    cuenta_numero: config.cuenta_numero,
    cci: config.cci,
    instrucciones: config.instrucciones,
  };
}

function rucValido(ruc: string) {
  if (!/^(10|15|16|17|20)[0-9]{9}$/.test(ruc)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((total, peso, index) => total + peso * Number(ruc[index]), 0);
  return Number(ruc[10]) === (11 - suma % 11) % 10;
}

type ConfigField = {
  key: Exclude<keyof ConfigPagoSaasInput, "regimen_tributario" | "aplica_igv">;
  label: string;
  max: number;
  numeric?: boolean;
  pattern?: string;
  title?: string;
};

export function CobrosSunat({
  config,
  onConfig,
}: {
  config: ConfigPagoSaas;
  onConfig: (config: ConfigPagoSaas) => void;
}) {
  const [draft, setDraft] = useState(() => configInput(config));
  const [pending, setPending] = useState<"config" | "qr" | null>(null);
  const [configError, setConfigError] = useState<unknown>(null);
  const [qrError, setQrError] = useState<unknown>(null);
  const [configNotice, setConfigNotice] = useState("");
  const [qrNotice, setQrNotice] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [brokenQr, setBrokenQr] = useState<string | null>(null);
  const nrus = draft.regimen_tributario === "NRUS";
  const qrUrl = resolvePublicMediaUrl(config.qr_url);

  function input({ key, label, max, numeric, pattern, title }: ConfigField) {
    return (
      <label key={key} className="grid gap-1.5 text-sm font-medium text-slate-700">
        {label}
        <input
          className={field}
          value={draft[key] ?? ""}
          maxLength={max}
          inputMode={numeric ? "numeric" : undefined}
          pattern={pattern}
          title={title}
          onChange={(event) => {
            setConfigNotice("");
            setDraft({ ...draft, [key]: event.target.value });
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
    const ruc = draft.emisor_ruc?.trim() || null;
    if (ruc && !rucValido(ruc)) {
      setConfigError("Ingresa un RUC de 11 dígitos con prefijo y dígito de control válidos.");
      return;
    }
    setPending("config");
    try {
      const saved = await saveConfigPagoSaas({ ...draft, emisor_ruc: ruc, aplica_igv: !nrus && draft.aplica_igv });
      onConfig(saved);
      setDraft(configInput(saved));
      setConfigNotice("Configuración guardada.");
    } catch (error) {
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

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!qrFile || pending) return;
    const form = event.currentTarget;
    setPending("qr");
    setQrError(null);
    setQrNotice("");
    try {
      onConfig(await uploadQrPagoSaas(qrFile));
      setQrFile(null);
      setBrokenQr(null);
      form.reset();
      setQrNotice("Código QR actualizado.");
    } catch (error) {
      setQrError(error);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-4">
      <p role="status" className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${config.configurado ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900"}`}>
        {config.configurado ? "Lista para recibir pagos" : "Incompleta"}
      </p>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <form onSubmit={save} className={card + " divide-y divide-slate-200"}>
          <fieldset disabled={Boolean(pending)} className="min-w-0 space-y-4 p-4 sm:p-5">
            <SectionTitle>Datos del emisor SUNAT</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              {emisorFields.map(input)}
              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                Régimen tributario
                <select className={field} value={draft.regimen_tributario} onChange={(event) => {
                  const regimen_tributario = event.target.value as RegimenTributario;
                  setConfigNotice("");
                  setDraft({ ...draft, regimen_tributario, aplica_igv: regimen_tributario === "NRUS" ? false : nrus || draft.aplica_igv });
                }}>
                  {Object.entries(regimenes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-3 self-end text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  role="switch"
                  className="size-5 accent-[#124696]"
                  checked={!nrus && draft.aplica_igv}
                  disabled={nrus}
                  onChange={(event) => { setConfigNotice(""); setDraft({ ...draft, aplica_igv: event.target.checked }); }}
                />
                Aplica IGV
              </label>
            </div>
            <p className={`rounded-lg px-3 py-2 text-sm ${nrus ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-600"}`}>
              {nrus
                ? "En Nuevo RUS no se aplica IGV (0%) y los dueños solo podrán solicitar Boleta de Venta."
                : "Ejemplo con IGV al 18%: una base de S/ 100.00 más S/ 18.00 de IGV da un total de S/ 118.00."}
            </p>
          </fieldset>
          <fieldset disabled={Boolean(pending)} className="min-w-0 space-y-4 p-4 sm:p-5">
            <SectionTitle>Cuentas de cobro directo</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2">{cuentaFields.map(input)}</div>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700">
              Instrucciones de pago
              <textarea className={field} value={draft.instrucciones ?? ""} rows={3}
                maxLength={2000} onChange={(event) => {
                  setConfigNotice("");
                  setDraft({ ...draft, instrucciones: event.target.value });
                }} />
              <span className="text-right text-xs text-slate-500">{Array.from(draft.instrucciones ?? "").length} / 2000</span>
            </label>
            {configError != null && <ErrorSaas error={configError} />}
            {configNotice && <p role="status" className="text-sm font-medium text-green-800">{configNotice}</p>}
            <button className={primary} disabled={Boolean(pending)} type="submit">
              {pending === "config" ? "Guardando…" : "Guardar configuración"}
            </button>
          </fieldset>
        </form>
        <form onSubmit={upload} className={card + " space-y-4 p-4 sm:p-5"}>
          <SectionTitle>Código QR</SectionTitle>
          <div className="flex min-h-44 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
            {qrUrl && brokenQr !== qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- La URL pública depende del origen API activo.
              <img src={qrUrl} alt="Código QR de cobro actual" className="h-40 w-40 object-contain" onError={() => setBrokenQr(qrUrl)} />
            ) : (
              <div className="grid justify-items-center gap-2 text-center text-sm text-slate-600">
                <QrCode aria-hidden="true" className="size-8" />
                {qrUrl ? "No se pudo mostrar el QR actual." : "Aún no se ha cargado un QR."}
              </div>
            )}
          </div>
          <label className="group flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-400 p-3 text-center text-sm text-[#124696] focus-within:outline-2 focus-within:outline-[#124696]"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!pending) chooseQr(event.dataTransfer.files[0] ?? null);
            }}>
            <ImageUp aria-hidden="true" className="size-5" />
            <span className="font-semibold">Seleccionar o arrastrar imagen</span>
            <span className="text-xs text-slate-600">JPG, PNG o WebP · hasta 5 MiB</span>
            <input className="sr-only" type="file" accept={imageTypes.join(",")} disabled={Boolean(pending)}
              onChange={(event) => {
                chooseQr(event.target.files?.[0] ?? null);
                event.target.value = "";
              }} />
          </label>
          {qrFile && <p className="break-all text-sm text-slate-700">{qrFile.name}</p>}
          {qrError != null && qrError !== "" && <ErrorSaas error={qrError} />}
          {qrNotice && <p role="status" className="text-sm font-medium text-green-800">{qrNotice}</p>}
          <button className={secondary + " w-full"} type="submit" disabled={!qrFile || Boolean(pending)}>
            {pending === "qr" ? "Subiendo…" : "Subir código QR"}
          </button>
        </form>
      </div>
    </div>
  );
}
