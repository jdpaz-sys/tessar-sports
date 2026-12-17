import type { ContextualHelpItem } from "@/webapp/components/planes/ContextualHelp";

export const GUIA_GENERAL_DASHBOARD_ITEMS: readonly ContextualHelpItem[] = [
  {
    title: "Dinero recibido durante el período",
    body: "Son ingresos brutos registrados en la sede. Cada adelanto validado, adelanto externo registrado o cobro en cancha cuenta como un movimiento en su fecha de confirmación.",
  },
  {
    title: "Por cobrar en cancha",
    body: "Es el saldo operativo de toda la sede. Incluye turnos confirmados y llegadas con saldo. El importe no recibido de las inasistencias se consulta en el detalle por fecha del turno.",
  },
  {
    title: "Conciliación por turno",
    body: "El detalle por turno y Reportes agrupan los pagos según la fecha del partido, aunque se hayan recibido otro día. Agenda conserva el importe acordado para pagar en cancha en cada reserva.",
  },
  {
    title: "Adelantos retenidos",
    body: "Los adelantos aprobados que se retienen tras cancelaciones o inasistencias siguen formando parte del dinero recibido.",
  },
];
