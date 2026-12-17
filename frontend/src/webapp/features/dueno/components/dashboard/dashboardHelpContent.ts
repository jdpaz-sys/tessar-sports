import type { ContextualHelpItem } from "@/webapp/components/planes/ContextualHelp";

export const GUIA_GENERAL_DASHBOARD_ITEMS: readonly ContextualHelpItem[] = [
  {
    title: "Ingresos registrados",
    body: "Son ingresos brutos. Incluyen los adelantos de la app en su fecha de validación, los externos en su fecha de registro y los saldos en su fecha de cobro. Los comprobantes por validar todavía no forman parte del total.",
  },
  {
    title: "Por cobrar en cancha",
    body: "Es el importe pendiente de cobro de la sede, independientemente del período elegido. La lista distingue las llegadas registradas, los turnos de hoy, los anteriores y los futuros.",
  },
  {
    title: "Conciliación por turno",
    body: "El detalle por turno y Reportes usan la fecha del partido. En una reserva de S/ 100 con S/ 60 de adelanto, el importe restante acordado sigue siendo S/ 40 después del cobro. El pendiente de cobro pasa a S/ 0.",
  },
  {
    title: "Adelantos retenidos",
    body: "Los adelantos aprobados que se retienen tras cancelaciones o inasistencias siguen en ingresos. La papelera personal del jugador conserva los movimientos de la sede.",
  },
];
