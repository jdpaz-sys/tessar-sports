import { Suspense } from "react";
import { AgendaView } from "@/webapp/features/dueno/operacion/AgendaView";

export default function AgendaPage() {
  return (
    <Suspense fallback={<p role="status" className="text-sm text-slate-700">Cargando agenda…</p>}>
      <AgendaView />
    </Suspense>
  );
}
