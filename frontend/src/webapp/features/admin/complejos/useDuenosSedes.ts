import { ADMIN_CACHE_KEYS, listAdminComplejos } from "@/webapp/api/admin";
import { useSwrResource } from "@/webapp/api/useSwrResource";
import type { DuenoResumen } from "@/webapp/types/admin";

export interface DuenoConSedes extends DuenoResumen {
  sedes: number;
}

async function listarDuenosSedes(signal: AbortSignal): Promise<DuenoConSedes[]> {
  const duenos = new Map<string, DuenoConSedes>();
  const sedesContadas = new Set<string>();
  let page = 1;
  let totalPages: number;
  do {
    const respuesta = await listAdminComplejos({ page, limit: 100 }, signal);
    for (const { id, dueno } of respuesta.items) {
      if (!id || !dueno.id || sedesContadas.has(id)) continue;
      sedesContadas.add(id);

      const actual = duenos.get(dueno.id);
      if (actual) actual.sedes += 1;
      else duenos.set(dueno.id, { ...dueno, sedes: 1 });
    }
    totalPages = respuesta.total_pages;
    page += 1;
  } while (page <= totalPages);

  return [...duenos.values()].sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo, "es-PE"));
}

export function useDuenosSedes(enabled: boolean) {
  return useSwrResource(`${ADMIN_CACHE_KEYS.complejosPrefix}:duenos`, listarDuenosSedes, { enabled });
}
