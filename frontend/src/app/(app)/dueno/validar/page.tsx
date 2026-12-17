import { Suspense } from "react";
import { ValidarPagosView } from "@/webapp/features/dueno/operacion/ValidarPagosView";

export default function ValidarPagosPage() {
  return (
    <Suspense fallback={<p role="status" className="text-sm text-slate-600">Cargando bandeja de validación…</p>}>
      <ValidarPagosView />
    </Suspense>
  );
}
