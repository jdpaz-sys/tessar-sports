"use client";

import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Lock,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { SITE_CONFIG } from "@/shared/site-config";
import { MICRO_CLICK } from "./CelebracionDeportiva";
import { PUBLIC_INTRO_LEGAL_ENTRY_SCRIPT } from "./publicIntroSession";
import { PublicLegalLink } from "./PublicLegalLink";
import { PublicShell } from "./PublicShell";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#124696]";

interface LegalSection {
  id: string;
  number: string;
  title: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

const TERMINOS_SECTIONS: readonly LegalSection[] = [
  {
    id: "rol-tecnologico",
    number: "01",
    title: "Identificación y rol exclusivamente tecnológico de la plataforma",
    paragraphs: [
      "Tessar Sports (desarrollada y operada por Tessar Studio en la República del Perú) pone a disposición de jugadores y establecimientos afiliados una plataforma tecnológica de consulta de disponibilidad horaria en vivo, separación temporal de turnos, envío de constancias de pago y emisión de pases digitales con código QR.",
      "Tessar Sports NO es propietaria, arrendadora, administradora ni operadora física de las canchas deportivas publicadas, ni actúa como entidad financiera, pasarela recaudadora, billetera en custodia ni comisionista sobre el importe de las reservas. El contrato de alquiler temporal de espacio deportivo se celebra de forma directa y exclusiva entre el Jugador (consumidor) y el Complejo Deportivo Afiliado titular del recinto.",
    ],
  },
  {
    id: "pago-directo",
    number: "02",
    title: "Pago directo al complejo deportivo y comprobantes tributarios",
    paragraphs: [
      "Todo abono por concepto de adelanto o tarifa total del turno se realiza sin intermediarios, directamente desde la billetera digital o cuenta bancaria del Jugador (Yape, Plin o transferencia bancaria / CCI) hacia las cuentas oficiales configuradas por cada Complejo Deportivo.",
      "Antes de ejecutar cualquier transferencia, el Jugador debe verificar en su aplicativo bancario que el nombre del titular coincida con el informado en la ventana de reserva. Al percibir el íntegro del pago de manera directa, el Complejo Deportivo es el único proveedor obligado a emitir la Boleta de Venta o Factura Electrónica correspondiente conforme a la normativa de la SUNAT.",
    ],
  },
  {
    id: "validacion-administrador",
    number: "03",
    title: "Bloqueo temporal (Hold) y confirmación sujeta a validación del administrador",
    paragraphs: [
      "Al elegir un horario disponible, el sistema otorga un bloqueo temporal preventivo (por ejemplo, 10 minutos según las reglas operativas de cada sede) con la única finalidad de que el Jugador realice el abono directo y adjunte la captura legible junto con el número o código de operación.",
    ],
    bullets: [
      "El registro del comprobante coloca la solicitud en estado «Por validar» y no equivale a una confirmación automática.",
      "La reserva queda perfeccionada y confirmada únicamente cuando el administrador o recepcionista autorizado del Complejo Deportivo verifica el ingreso efectivo de los fondos en sus cuentas y aprueba la operación, activando el Ticket QR de ingreso.",
      "Si el plazo del bloqueo temporal vence sin haberse adjuntado el comprobante, el turno se libera automáticamente para otros deportistas.",
      "El envío de capturas falsas, editadas, duplicadas, ilegibles o por importes menores al requerido faculta al Complejo Deportivo a rechazar de inmediato la solicitud, liberar la cancha y restringir preventivamente la cuenta infractora, sin perjuicio de las acciones civiles o penales previstas en la legislación peruana.",
    ],
  },
  {
    id: "politica-no-devolucion",
    number: "04",
    title: "Política de no devolución para jugadores y salvaguardas legales (Ley N.° 29571)",
    paragraphs: [
      "En cumplimiento del deber de información previa, veraz y destacada previsto en el Artículo 2 del Código de Protección y Defensa del Consumidor (Ley N.° 29571), se informa expresamente que el alquiler de cancha constituye un servicio recreativo sujeto a fecha y franja horaria determinadas, cuyo bloqueo impide ofrecer dicho espacio a otros usuarios.",
      "Por ello, una vez validado el comprobante o confirmada la reserva, RIGE UNA POLÍTICA ESTRICTA DE NO DEVOLUCIÓN sobre los adelantos o pagos realizados cuando medie desistimiento unilateral, cancelación fuera de ventana, tardanza, equipo incompleto, lluvia ligera o inasistencia («No-Show») atribuible al Jugador.",
      "Salvaguarda de derechos irrenunciables del consumidor (Artículos 50 y 97 de la Ley N.° 29571 — INDECOPI): Lo dispuesto en el párrafo anterior no limita ni excluye los derechos legales del consumidor cuando la inejecución del turno obedezca a causa imputable exclusivamente al Complejo Deportivo (tales como cierre intempestivo del local, indisponibilidad operativa de la cancha o doble asignación atribuible al recinto) o a eventos extraordinarios de caso fortuito o fuerza mayor debidamente acreditados que impidan la prestación. En tales supuestos legales, el Complejo Deportivo receptor del pago gestionará directamente con el Jugador la reprogramación sin recargo de común acuerdo o la devolución íntegra del monto abonado.",
    ],
  },
  {
    id: "reprogramacion-puntualidad",
    number: "05",
    title: "Reprogramaciones, puntualidad, saldo en puerta e inasistencias (No-Show)",
    paragraphs: [
      "Toda solicitud voluntaria de cambio de horario debe gestionarse respetando la ventana mínima de anticipación publicada por el Complejo Deportivo antes de reservar (por ejemplo, 24 horas antes del inicio), encontrándose sujeta a evaluación del recinto, disponibilidad de canchas de igual o mayor tarifa y al límite operativo máximo de la plataforma.",
    ],
    bullets: [
      "El Jugador titular y su grupo deben presentarse en recepción al menos 10 minutos antes del inicio del partido, mostrar su Ticket QR y cancelar el 100% del saldo pendiente antes de ingresar al campo.",
      "El partido finaliza puntualmente a la hora pactada aun cuando los jugadores hayan ingresado con retraso.",
      "No presentarse al turno confirmado se registra como inasistencia («No-Show») sin derecho a reembolso. Acumular cuatro (4) o más inasistencias en un establecimiento habilita la exigencia automática de pago adelantado obligatorio en futuras reservas.",
    ],
  },
  {
    id: "conducta-cuenta",
    number: "06",
    title: "Cuenta personal, uso de instalaciones y prohibición de prácticas engañosas",
    paragraphs: [
      "El registro como Jugador requiere datos reales y actualizados (nombre completo, correo electrónico y número celular WhatsApp peruano), así como la aceptación libre, expresa e informada de estos términos sin casillas premarcadas (conforme al Decreto Legislativo N.° 1729).",
      "Durante su permanencia en el recinto, los asistentes deben utilizar calzado deportivo apto para la superficie de juego (prohibido el uso de toperoles metálicos en grass sintético), abstenerse de ingresar bebidas alcohólicas o sustancias ilícitas y mantener una conducta respetuosa. El titular de la reserva responde solidariamente ante el Complejo Deportivo por daños materiales causados a redes, arcos, luminarias, cercos o superficie por los integrantes de su grupo.",
    ],
  },
  {
    id: "reclamos-jurisdiccion",
    number: "07",
    title: "Atención de reclamos, Libro de Reclamaciones y legislación aplicable",
    paragraphs: [
      "Cualquier disconformidad o reclamo vinculado a la calidad de la cancha, atención presencial, validación de transferencias o emisión de comprobantes de pago debe presentarse directamente ante el Complejo Deportivo prestador del servicio, el cual mantiene su respectivo Libro de Reclamaciones conforme a la Ley N.° 29571 y normas reglamentarias.",
      "Las consultas técnicas vinculadas exclusivamente a la disponibilidad operativa del portal web son atendidas a través de los canales oficiales de Tessar Studio. Los presentes Términos y Condiciones se rigen íntegramente por las leyes de la República del Perú, sometiéndose cualquier controversia a la competencia del INDECOPI y de los jueces y tribunales peruanos competentes.",
    ],
  },
];

const PRIVACIDAD_SECTIONS: readonly LegalSection[] = [
  {
    id: "responsable-marco",
    number: "01",
    title: "Identificación del responsable y marco normativo (Ley N.° 29733)",
    paragraphs: [
      "La presente Política de Privacidad regula el tratamiento de los datos personales recopilados a través de Tessar Sports (desarrollada y operada por Tessar Studio, con domicilio en la República del Perú), en estricto cumplimiento de la Ley N.° 29733 — Ley de Protección de Datos Personales, su Reglamento actualizado mediante Decreto Supremo N.° 016-2024-JUS y los lineamientos de la Autoridad Nacional de Protección de Datos Personales (ANPD — Ministerio de Justicia y Derechos Humanos).",
      "Respecto de los datos operativos trasladados a un Complejo Deportivo con motivo de una solicitud de reserva o pago directo, dicho establecimiento asume la condición de responsable independiente para la validación del abono, control de acceso en puerta y emisión de comprobantes tributarios.",
    ],
  },
  {
    id: "datos-recopilados",
    number: "02",
    title: "Datos personales recopilados: carácter obligatorio y facultativo",
    paragraphs: [
      "De acuerdo con el Artículo 18 de la Ley N.° 29733, informamos de forma transparente qué datos son indispensables para prestar el servicio y cuáles son opcionales:",
    ],
    bullets: [
      "Datos obligatorios del Jugador al registrarse y reservar: nombre completo, correo electrónico, número celular de contacto (+51), contraseña almacenada únicamente bajo hash criptográfico irreversible (Argon2id), fecha/versión de aceptación de términos, historial de reservas, asistencias/inasistencias y evidencias de pago subidas (imagen del comprobante y código de operación).",
      "Datos obligatorios de Dueños y Administradores de Complejos: datos de identidad y contacto comercial, ubicación geográfica de la sede, cuentas receptoras de cobro publicadas y, cuando soliciten suscripción SaaS con Boleta o Factura, tipo/número de documento (DNI o RUC), razón social y dirección fiscal.",
      "Datos facultativos: inicio de sesión mediante proveedor Google autorizado por el usuario, publicación de reseñas verificadas tras completar un partido y activación voluntaria de avisos Web Push en el navegador.",
      "Consecuencias de no proporcionarlos: la navegación por el catálogo público (/explorar) es libre y anónima; sin embargo, la negativa a suministrar los datos obligatorios impide crear una cuenta, validar comprobantes de pago o emitir el Ticket QR de ingreso.",
    ],
  },
  {
    id: "finalidades",
    number: "03",
    title: "Finalidades determinadas, explícitas y lícitas del tratamiento",
    paragraphs: [
      "Los datos personales recopilados se utilizan exclusivamente para las siguientes finalidades vinculadas a la ejecución de la relación contractual y operativa:",
    ],
    bullets: [
      "Autenticar de forma segura al usuario según su rol (Jugador, Dueño, Recepcionista o Superadministrador) y resguardar la integridad de su sesión.",
      "Gestionar bloqueos temporales de horario, cotizaciones, aplicación de cupones, generación de códigos QR de check-in y avisos en la bandeja de notificaciones (/api/v1/notificaciones).",
      "Poner a disposición exclusiva del Complejo Deportivo elegido el nombre, teléfono de contacto, horario separado y comprobante de pago adjunto para su verificación y atención en cancha.",
      "Prevenir fraudes con comprobantes adulterados, controlar el umbral operativo de inasistencias y habilitar calificaciones únicamente sobre reservas efectivamente completadas.",
      "Cero spam comercial: no comercializamos, alquilamos ni cedemos bases de datos personales a terceros para fines publicitarios no autorizados.",
    ],
  },
  {
    id: "destinatarios-flujo",
    number: "04",
    title: "Destinatarios, encargados de tratamiento y flujo transfronterizo",
    paragraphs: [
      "Tus datos de reserva solo se comparten con el Complejo Deportivo específico en el que solicitas un turno. Adicionalmente, para la operación técnica del servicio (alojamiento en servidores seguros, bases de datos y despacho de notificaciones push cifradas mediante protocolos estándar W3C VAPID), podemos emplear infraestructura tecnológica en la nube cuyos centros de datos pueden ubicarse fuera del territorio peruano.",
      "Todo eventual flujo transfronterizo de datos se realiza únicamente para el soporte técnico de la plataforma bajo cláusulas y estándares de seguridad compatibles con el Artículo 15 de la Ley N.° 29733. Fuera de ello, solo se entregará información ante mandato expreso y motivado de autoridad judicial o administrativa peruana competente.",
    ],
  },
  {
    id: "conservacion-seguridad",
    number: "05",
    title: "Plazo de conservación y medidas de seguridad técnicas y legales",
    paragraphs: [
      "Conservamos los datos personales mientras la cuenta del titular permanezca activa y, una vez concluida la relación o finalizada cada operación, únicamente durante los plazos de prescripción legal, tributaria, contable y de protección al consumidor vigentes en el Perú. Los avisos operativos de la bandeja de notificaciones se depuran automáticamente cumplida su ventana de retención operativa (30 días).",
    ],
    bullets: [
      "Comunicaciones cifradas extremo a extremo mediante HTTPS/TLS y contraseñas protegidas con Argon2id.",
      "Aislamiento estricto de evidencias de pago: las capturas de comprobantes nunca se exponen en rutas públicas abiertas; su visualización exige sesión autenticada y verificación de pertenencia a la reserva o al complejo.",
      "Uso exclusivo de cookies técnicas HttpOnly de sesión y almacenamiento local funcional mínimo (como conservar temporalmente el turno elegido mientras inicias sesión), sin rastreadores invasivos de terceros.",
    ],
  },
  {
    id: "derechos-arco",
    number: "06",
    title: "Ejercicio gratuito de Derechos ARCO y tutela ante la ANPD",
    paragraphs: [
      "Como titular de tus datos personales, la Ley N.° 29733 te garantiza en todo momento el ejercicio gratuito de tus derechos de Información, Acceso, Rectificación, Cancelación (supresión) y Oposición (Derechos ARCO), así como la revocatoria de consentimientos facultativos.",
      "Puedes actualizar directamente tu nombre y teléfono desde la sección «Mi cuenta» (/cuenta), o remitir una solicitud detallada indicando tu nombre completo, correo registrado, documento de identidad y petición concreta a través del canal oficial de atención publicado por Tessar Studio en este portal. Atenderemos tu solicitud dentro de los plazos máximos fijados por el Decreto Supremo N.° 016-2024-JUS (veinte [20] días hábiles para solicitudes de acceso y diez [10] días hábiles para rectificación, cancelación u oposición).",
      "Si consideras que tu solicitud ARCO no ha sido atendida oportunamente o conforme a ley, tienes expedito el derecho de acudir en vía de reclamación ante la Autoridad Nacional de Protección de Datos Personales (ANPD) del Ministerio de Justicia y Derechos Humanos (www.gob.pe/anpd).",
    ],
  },
];

export function LegalDocumentView({
  kind,
}: {
  kind: "terminos" | "privacidad";
}) {
  const isTerminos = kind === "terminos";
  const sections = isTerminos ? TERMINOS_SECTIONS : PRIVACIDAD_SECTIONS;

  return (
    <PublicShell>
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 md:py-9 lg:px-8">
        <script dangerouslySetInnerHTML={{ __html: PUBLIC_INTRO_LEGAL_ENTRY_SCRIPT }} />
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/explorar"
            prefetch={false}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full text-sm font-bold text-[#124696] hover:underline ${focus} ${MICRO_CLICK}`}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Volver a explorar complejos</span>
          </Link>

          <nav
            aria-label="Documentos legales"
            className="inline-flex rounded-full border border-slate-200/90 bg-white p-1 shadow-2xs"
          >
            <PublicLegalLink
              href="/terminos"
              prefetch={false}
              aria-current={isTerminos ? "page" : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors ${focus} ${
                isTerminos
                  ? "bg-[#0B2239] text-white"
                  : "text-slate-600 hover:text-[#0B2239]"
              }`}
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Términos</span>
            </PublicLegalLink>
            <PublicLegalLink
              href="/privacidad"
              prefetch={false}
              aria-current={!isTerminos ? "page" : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors ${focus} ${
                !isTerminos
                  ? "bg-[#0B2239] text-white"
                  : "text-slate-600 hover:text-[#0B2239]"
              }`}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Privacidad</span>
            </PublicLegalLink>
          </nav>
        </div>

        {/* Cabecera editorial limpia */}
        <header className="rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-[0_8px_28px_-16px_rgba(11,34,57,0.12)] sm:p-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#124696]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] px-3 py-1">
              {isTerminos ? (
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isTerminos
                  ? "Marco legal Perú · Ley N.° 29571 (INDECOPI)"
                  : "Protección de Datos · Ley N.° 29733 y D.S. N.° 016-2024-JUS"}
              </span>
            </span>
            <span className="tabular-nums rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
              Versión vigente v1.0
            </span>
          </div>

          <h1 className="mt-3.5 text-2xl leading-tight font-extrabold tracking-tight text-[#0B2239] sm:text-3xl lg:text-4xl">
            {isTerminos
              ? "Términos y Condiciones de Uso"
              : "Política de Privacidad y Datos Personales"}
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
            {isTerminos
              ? `Reglas claras y transparentes aplicables al uso de ${SITE_CONFIG.name}, la reserva de turnos deportivos y el pago directo a los complejos afiliados en territorio peruano.`
              : `Información clara, previa y detallada sobre cómo recopilamos, resguardamos y tratamos tus datos personales en ${SITE_CONFIG.name}, y cómo ejercer tus derechos ARCO sin costo.`}
          </p>

          {/* Resumen ejecutivo de lectura rápida */}
          {isTerminos ? (
            <div className="mt-5 grid gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-4 sm:grid-cols-3">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[#16A34A]"
                    aria-hidden="true"
                  />
                  <span>Rol tecnológico</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Conectamos tu reserva con el complejo; no captamos ni retenemos
                  el dinero de los jugadores.
                </p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-[#124696]"
                    aria-hidden="true"
                  />
                  <span>Pago directo y validación</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Pagas directo al complejo (Yape, Plin o banco) y tu QR se activa
                  cuando su administrador valida el abono.
                </p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                  <ShieldAlert
                    className="h-4 w-4 shrink-0 text-[#F59E0B]"
                    aria-hidden="true"
                  />
                  <span>Política de no devolución</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  No aplican devoluciones por inasistencia o desistimiento del
                  jugador, salvo incumplimiento imputable al complejo.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-5 grid gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-4 sm:grid-cols-3">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-[#16A34A]"
                    aria-hidden="true"
                  />
                  <span>Mínimos datos necesarios</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Solo pedimos los datos indispensables para validar tu reserva y
                  emitir tu pase QR.
                </p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                  <Lock
                    className="h-4 w-4 shrink-0 text-[#124696]"
                    aria-hidden="true"
                  />
                  <span>Comprobantes privados</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Tus capturas de pago están protegidas bajo acceso autenticado y
                  nunca en enlaces públicos.
                </p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2239]">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[#16A34A]"
                    aria-hidden="true"
                  />
                  <span>Derechos ARCO gratuitos</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Accede, rectifica, cancela u oponte al uso de tus datos conforme
                  a la Ley N.° 29733.
                </p>
              </div>
            </div>
          )}
        </header>

        {/* Cuerpo articulado */}
        <div className="mt-5 space-y-4">
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-heading`}
              className="scroll-mt-24 rounded-[22px] border border-slate-200/80 bg-white p-5 sm:p-7"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="tabular-nums rounded-lg bg-[#EFF6FF] px-2 py-0.5 text-xs font-extrabold text-[#124696]">
                  {section.number}
                </span>
                <h2
                  id={`${section.id}-heading`}
                  className="text-base leading-snug font-extrabold text-[#0B2239] sm:text-lg"
                >
                  {section.title}
                </h2>
              </div>

              <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
                {section.paragraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}

                {section.bullets && section.bullets.length > 0 && (
                  <ul className="space-y-2 rounded-2xl bg-[#F8FAFC] p-4 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {section.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#124696]"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </div>

        {/* Tarjeta de enlace cruzado y soporte */}
        <section
          aria-label="Documentos complementarios y contacto"
          className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-slate-200/85 bg-white p-5 sm:p-6"
        >
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-extrabold text-[#0B2239]">
              {isTerminos
                ? "¿Deseas revisar cómo protegemos tu información personal?"
                : "¿Deseas consultar las condiciones operativas de reserva?"}
            </p>
            <p className="text-xs text-slate-600 sm:text-sm">
              Disponible en todo momento sin necesidad de iniciar sesión.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <PublicLegalLink
              href={isTerminos ? "/privacidad" : "/terminos"}
              prefetch={false}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0B2239] px-5 text-xs font-bold text-white hover:bg-[#124696] sm:text-sm ${focus} ${MICRO_CLICK}`}
            >
              <span>
                {isTerminos
                  ? "Leer Política de Privacidad"
                  : "Leer Términos y Condiciones"}
              </span>
            </PublicLegalLink>
            <Link
              href="/explorar"
              prefetch={false}
              className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-xs font-bold text-[#0B2239] hover:bg-slate-50 sm:text-sm ${focus} ${MICRO_CLICK}`}
            >
              Ir a Explorar
            </Link>
          </div>
        </section>
      </main>
    </PublicShell>
  );
}
