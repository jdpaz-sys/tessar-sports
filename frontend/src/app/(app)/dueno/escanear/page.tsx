import { QrCode } from "lucide-react";
import { DuenoPageAccess, DuenoPageLoading } from "@/webapp/features/dueno/components/DuenoPageAccess";
import { EscanearReservaView } from "@/webapp/features/dueno/operacion/EscanearReservaView";

export default function EscanearReservaPage() {
  return (
    <DuenoPageAccess
      operativo
      fallback={
        <DuenoPageLoading
          title="Recepción QR"
          description="Atiende la llegada del jugador y registra cobros en cancha cuando corresponda."
          icon={<QrCode className="size-5" aria-hidden="true" />}
        />
      }
    >
      <EscanearReservaView />
    </DuenoPageAccess>
  );
}
