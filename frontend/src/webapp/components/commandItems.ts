import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coins,
  FileCheck2,
  House,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  Plus,
  Receipt,
  ScanLine,
  Settings,
  ShieldCheck,
  Tag,
  TicketPercent,
  UserCog,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { ESCANEAR_ROUTE, VALIDAR_ROUTE } from "@/webapp/features/auth/loginRedirect";
import type { UserRole } from "@/webapp/types/auth";
import type { SedeDueno } from "@/webapp/types/duenoPlan";

export interface CommandActionItem {
  id: string;
  group: string;
  label: string;
  subtitle: string;
  icon: LucideIcon;
  keywords: string;
  href?: string;
  onSelect?: () => void;
  /** Segunda tecla tras presionar `G` en escritorio (ej. `A` para `G` -> `A`). */
  chordKey?: string;
  badge?: number;
  isCurrent?: boolean;
}

export interface BuildRoleCommandsParams {
  rol: UserRole | null | undefined;
  pathname: string;
  pendientesValidar?: number;
  sedes?: readonly SedeDueno[];
  sedeActivaId?: string;
  onSelectSede?: (sedeId: string) => void;
}

export function normalizeCommandSearch(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Construye los comandos y atajos filtrados estrictamente por rol (CIA):
 * - RECEPCIONISTA jamás recibe rutas de Config, Mi Plan, Reportes, Sedes ni Admin (cero llamadas 403).
 * - DUENO recibe operación, gestión, pestañas de /dueno/config y cambio rápido de sede.
 * - SUPER_ADMIN recibe exclusivamente vistas y acciones de administración SaaS.
 */
export function buildRoleCommands({
  rol,
  pathname,
  pendientesValidar = 0,
  sedes,
  sedeActivaId,
  onSelectSede,
}: BuildRoleCommandsParams): CommandActionItem[] {
  if (rol === "RECEPCIONISTA") {
    return [
      {
        id: "rec-validar",
        group: "Operación en puerta",
        label: "Validar pagos pendientes",
        subtitle: "Revisar comprobantes Yape, Plin o transferencia",
        icon: CheckCircle2,
        keywords: "validar pagos comprobantes yape plin pendientes aprobar",
        href: VALIDAR_ROUTE,
        chordKey: "V",
        badge: pendientesValidar > 0 ? pendientesValidar : undefined,
        isCurrent: pathname === VALIDAR_ROUTE,
      },
      {
        id: "rec-escanear",
        group: "Operación en puerta",
        label: "Escáner QR de ingreso",
        subtitle: "Verificar pase QR del jugador en recepción",
        icon: ScanLine,
        keywords: "escaner qr camara puerta ingreso checkin pase codigo",
        href: ESCANEAR_ROUTE,
        chordKey: "E",
        isCurrent: pathname === ESCANEAR_ROUTE,
      },
      {
        id: "rec-agenda",
        group: "Operación en puerta",
        label: "Agenda diaria de canchas",
        subtitle: "Ver turnos del día y saldos por cobrar",
        icon: CalendarDays,
        keywords: "agenda turnos hoy horarios canchas partidos",
        href: "/dueno/agenda",
        chordKey: "A",
        isCurrent: pathname === "/dueno/agenda",
      },
      {
        id: "rec-nueva-externa",
        group: "Acciones rápidas",
        label: "Nueva reserva externa",
        subtitle: "Registrar turno de cliente presencial o por llamada",
        icon: Plus,
        keywords: "nueva reserva externa turno alquiler puerta telefono efectivo",
        href: "/dueno/agenda?nueva=externa",
        chordKey: "N",
      },
      {
        id: "rec-cuenta",
        group: "Cuenta",
        label: "Mi cuenta y contraseña",
        subtitle: "Actualizar datos personales o cambiar clave",
        icon: UserCog,
        keywords: "cuenta perfil contrasena clave sesion",
        href: "/cuenta",
        chordKey: "U",
        isCurrent: pathname === "/cuenta",
      },
    ];
  }

  if (rol === "DUENO") {
    const items: CommandActionItem[] = [
      {
        id: "dueno-nueva-externa",
        group: "Acciones rápidas",
        label: "Nueva reserva externa",
        subtitle: "Registrar alquiler presencial o telefónico en agenda",
        icon: Plus,
        keywords: "nueva reserva externa turno cliente puerta efectivo llamada",
        href: "/dueno/agenda?nueva=externa",
        chordKey: "N",
      },
      {
        id: "dueno-validar",
        group: "Operación diaria",
        label: "Validar pagos pendientes",
        subtitle: "Aprobar o rechazar comprobantes de adelanto",
        icon: CheckCircle2,
        keywords: "validar pagos comprobantes yape plin pendientes aprobar",
        href: VALIDAR_ROUTE,
        chordKey: "V",
        badge: pendientesValidar > 0 ? pendientesValidar : undefined,
        isCurrent: pathname === VALIDAR_ROUTE,
      },
      {
        id: "dueno-escanear",
        group: "Operación diaria",
        label: "Escáner QR en puerta",
        subtitle: "Controlar ingreso y saldos en cancha",
        icon: ScanLine,
        keywords: "escaner qr camara puerta checkin ingreso pase",
        href: ESCANEAR_ROUTE,
        chordKey: "E",
        isCurrent: pathname === ESCANEAR_ROUTE,
      },
      {
        id: "dueno-agenda",
        group: "Operación diaria",
        label: "Agenda del día",
        subtitle: "Turnos por cancha, cobros en puerta y bloqueos",
        icon: CalendarDays,
        keywords: "agenda turnos hoy partidos bloqueo mantenimiento cancha",
        href: "/dueno/agenda",
        chordKey: "A",
        isCurrent: pathname === "/dueno/agenda",
      },
      {
        id: "dueno-inicio",
        group: "Gestión del complejo",
        label: "Inicio del complejo",
        subtitle: "Resumen operativo del día o checklist de publicación",
        icon: House,
        keywords: "inicio resumen panel hoy checklist publicar estado",
        href: "/dueno",
        chordKey: "I",
        isCurrent: pathname === "/dueno",
      },
      {
        id: "dueno-reportes",
        group: "Gestión del complejo",
        label: "Reportes e ingresos (CSV)",
        subtitle: "Finanzas confirmadas, ocupación por cancha y exportación",
        icon: BarChart3,
        keywords: "reportes ingresos finanzas ocupacion csv excel estadisticas",
        href: "/dueno/reportes",
        chordKey: "R",
        isCurrent: pathname === "/dueno/reportes",
      },
      {
        id: "dueno-config",
        group: "Gestión del complejo",
        label: "Configuración del complejo",
        subtitle: "Reglas, canchas, horarios, tarifas, cobros y equipo",
        icon: Settings,
        keywords: "configuracion ajustes complejo sede parametros",
        href: "/dueno/config",
        chordKey: "C",
        isCurrent: pathname === "/dueno/config",
      },
      {
        id: "dueno-plan",
        group: "Gestión del complejo",
        label: "Mi Plan y suscripción",
        subtitle: "Vigencia, límites de sedes y renovación de suscripción",
        icon: Receipt,
        keywords: "plan suscripcion renovar pago factura boleta vigencia",
        href: "/dueno/plan",
        chordKey: "P",
        isCurrent: pathname === "/dueno/plan",
      },
    ];

    if (sedes && sedes.length > 1 && onSelectSede) {
      for (const sede of sedes) {
        const activa = sede.id === sedeActivaId;
        items.push({
          id: `dueno-sede-${sede.id}`,
          group: "Cambiar sede activa",
          label: sede.nombre,
          subtitle: activa
            ? `Sede activa · ${sede.publicado ? "Publicado" : "En configuración"}`
            : `Cambiar a esta sede · ${sede.publicado ? "Publicado" : "En configuración"}`,
          icon: Building2,
          keywords: `cambiar sede complejo sucursal ${sede.nombre}`,
          onSelect: () => onSelectSede(sede.id),
          isCurrent: activa,
        });
      }
    }

    items.push(
      {
        id: "cfg-perfil",
        group: "Ir directo a Configuración",
        label: "Reglas de reserva y Términos legales",
        subtitle: "Adelanto, 4+ faltas (No-Show), teléfono y contrato del jugador",
        icon: FileCheck2,
        keywords: "reglas adelanto porcentaje terminos legal indecopi no show faltas telefono perfil",
        href: "/dueno/config?tab=perfil",
      },
      {
        id: "cfg-cobros",
        group: "Ir directo a Configuración",
        label: "Métodos de cobro (Yape, Plin y QR)",
        subtitle: "Números de destino, QR y cuentas bancarias directas",
        icon: Wallet,
        keywords: "cobros yape plin transferencia qr bcp bbva interbank scotiabank cci",
        href: "/dueno/config?tab=cobros",
      },
      {
        id: "cfg-tarifas",
        group: "Ir directo a Configuración",
        label: "Tarifas por cancha y horario",
        subtitle: "Precios en Soles (S/) para turnos de día, noche u hora muerta",
        icon: Coins,
        keywords: "tarifas precios soles hora dia noche promocion",
        href: "/dueno/config?tab=tarifas",
      },
      {
        id: "cfg-horarios",
        group: "Ir directo a Configuración",
        label: "Horarios de atención semanal",
        subtitle: "Apertura y cierre de lunes a domingo",
        icon: Clock,
        keywords: "horarios apertura cierre lunes domingo semana",
        href: "/dueno/config?tab=horarios",
      },
      {
        id: "cfg-canchas",
        group: "Ir directo a Configuración",
        label: "Canchas y superficies",
        subtitle: "Administrar canchas 5v5, 7v7, grass sintético o losa",
        icon: LayoutGrid,
        keywords: "canchas grass sintetico modalidad 5v5 6v6 7v7 futsal voley",
        href: "/dueno/config?tab=canchas",
      },
      {
        id: "cfg-ubicacion",
        group: "Ir directo a Configuración",
        label: "Ubicación GPS y dirección",
        subtitle: "Coordenadas en el mapa, dirección escrita y referencias",
        icon: MapPin,
        keywords: "ubicacion mapa gps direccion referencias distrito coordenadas",
        href: "/dueno/config?tab=ubicacion",
      },
      {
        id: "cfg-fotos",
        group: "Ir directo a Configuración",
        label: "Galería de fotos",
        subtitle: "Foto de portada e imágenes de tus instalaciones",
        icon: ImageIcon,
        keywords: "fotos galeria imagenes portada complejo",
        href: "/dueno/config?tab=fotos",
      },
      {
        id: "cfg-cupones",
        group: "Ir directo a Configuración",
        label: "Cupones de descuento",
        subtitle: "Códigos promocionales por porcentaje o monto en Soles",
        icon: TicketPercent,
        keywords: "cupones descuento promocion codigo campana",
        href: "/dueno/config?tab=cupones",
      },
      {
        id: "cfg-recepcionistas",
        group: "Ir directo a Configuración",
        label: "Equipo de recepcionistas",
        subtitle: "Accesos acotados para personal en puerta",
        icon: ShieldCheck,
        keywords: "recepcionistas personal puerta cuentas acceso",
        href: "/dueno/config?tab=recepcionistas",
      },
      {
        id: "dueno-cuenta",
        group: "Cuenta",
        label: "Mi cuenta y seguridad",
        subtitle: "Datos del titular y cambio de contraseña",
        icon: UserCog,
        keywords: "cuenta perfil clave contrasena sesion",
        href: "/cuenta",
        chordKey: "U",
        isCurrent: pathname === "/cuenta",
      }
    );

    return items;
  }

  if (rol === "SUPER_ADMIN") {
    return [
      {
        id: "admin-nuevo-complejo",
        group: "Acciones rápidas",
        label: "Registrar nuevo complejo",
        subtitle: "Alta de complejo deportivo, dueño y suscripción inicial",
        icon: Plus,
        keywords: "nuevo crear registrar complejo sede dueno alta",
        href: "/admin/complejos?nuevo=1",
        chordKey: "N",
      },
      {
        id: "admin-nuevo-plan",
        group: "Acciones rápidas",
        label: "Crear nuevo plan comercial",
        subtitle: "Configurar precio, vigencia y cuotas operativas",
        icon: Tag,
        keywords: "nuevo crear plan precio suscripcion",
        href: "/admin/planes?nuevo=1",
      },
      {
        id: "admin-resumen",
        group: "Administración SaaS",
        label: "Resumen ejecutivo",
        subtitle: "Indicadores globales de complejos, reservas e ingresos",
        icon: LayoutGrid,
        keywords: "resumen inicio metricas kpi ingresos dashboard",
        href: "/admin",
        chordKey: "I",
        isCurrent: pathname === "/admin",
      },
      {
        id: "admin-complejos",
        group: "Administración SaaS",
        label: "Complejos deportivos",
        subtitle: "Directorio, renovaciones, estados y sedes adicionales",
        icon: Building2,
        keywords: "complejos sedes duenos renovar estado suscripcion",
        href: "/admin/complejos",
        chordKey: "C",
        isCurrent: pathname === "/admin/complejos",
      },
      {
        id: "admin-planes",
        group: "Administración SaaS",
        label: "Planes de suscripción",
        subtitle: "Catálogo de planes activos y archivados",
        icon: Tag,
        keywords: "planes tarifas catalogo precios",
        href: "/admin/planes",
        chordKey: "P",
        isCurrent: pathname === "/admin/planes",
      },
      {
        id: "admin-pagos-solicitudes",
        group: "Administración SaaS",
        label: "Pagos SaaS — Solicitudes por validar",
        subtitle: "Conciliar abonos de dueños y emitir comprobantes",
        icon: Receipt,
        keywords: "pagos saas solicitudes validar aprobar comprobantes abonos",
        href: "/admin/pagos-saas?tab=solicitudes",
        chordKey: "S",
        isCurrent: pathname === "/admin/pagos-saas",
      },
      {
        id: "admin-pagos-cobros",
        group: "Administración SaaS",
        label: "Cobros y SUNAT (Yape / Plin / RUC)",
        subtitle: "Configurar cuentas recaudadoras, código QR y régimen IGV",
        icon: Wallet,
        keywords: "cobros sunat yape plin qr ruc igv banco cci factura boleta",
        href: "/admin/pagos-saas?tab=cobros",
      },
      {
        id: "admin-cuenta",
        group: "Cuenta",
        label: "Mi cuenta Super Admin",
        subtitle: "Seguridad de sesión y contraseña",
        icon: UserCog,
        keywords: "cuenta perfil admin clave contrasena",
        href: "/cuenta",
        chordKey: "U",
        isCurrent: pathname === "/cuenta",
      },
    ];
  }

  return [];
}
