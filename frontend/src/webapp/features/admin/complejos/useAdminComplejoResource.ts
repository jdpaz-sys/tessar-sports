import { useCallback } from "react";
import { buildAdminComplejoDetailKey, getAdminComplejo } from "@/webapp/api/admin";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import { ApiClientError } from "@/webapp/types/api";

export function useAdminComplejoResource(id: string | null) {
  const fetchDetail = useCallback((signal: AbortSignal) => {
    if (!id) {
      throw new ApiClientError({ status: 400, code: "NO_SELECTION", message: "Sin complejo seleccionado" });
    }
    return getAdminComplejo(id, signal);
  }, [id]);

  return useSwrResource(buildAdminComplejoDetailKey(id ?? ""), fetchDetail, { enabled: Boolean(id) });
}
