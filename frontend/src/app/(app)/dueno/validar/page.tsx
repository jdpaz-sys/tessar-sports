import { ClipboardCheck } from "lucide-react";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { ValidarPagosView } from "@/webapp/features/dueno/operacion/ValidarPagosView";

export default function ValidarPagosPage() {
  return (
    <DuenoPageAccess
      operativo
      fallback={
        <DuenoPageLoading
          title="Validar pagos"
          description="Revisión de comprobantes y adelantos"
          icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
        />
      }
    >
      <ValidarPagosView />
    </DuenoPageAccess>
  );
}
