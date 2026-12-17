import { CalendarDays } from "lucide-react";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { AgendaView } from "@/webapp/features/dueno/operacion/AgendaView";

export default function AgendaPage() {
  return (
    <DuenoPageAccess
      operativo
      fallback={
        <DuenoPageLoading
          title="Agenda"
          description="Consulta turnos, llegadas y bloqueos · Hora de Lima (UTC−5)"
          icon={<CalendarDays className="size-5" aria-hidden="true" />}
        />
      }
    >
      <AgendaView />
    </DuenoPageAccess>
  );
}
