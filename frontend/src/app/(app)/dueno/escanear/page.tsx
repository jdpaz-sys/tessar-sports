import { Suspense } from "react";
import { EscanearReservaView } from "@/webapp/features/dueno/operacion/EscanearReservaView";

export default function EscanearReservaPage() {
  return (
    <Suspense fallback={<p role="status" className="text-sm text-slate-600">Cargando recepción…</p>}>
      <EscanearReservaView />
    </Suspense>
  );
}
