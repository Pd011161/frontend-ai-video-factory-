import { api } from "./client"
import type { ActiveConfig } from "./types"

/** The active brand/menu/director/character pointer for a run — replaces v1's active_config.json
 * (now columns on the Run row; this is just a thin GET/PUT view over them). */
export const activeConfigApi = {
  get: (runId: string) => api.get<ActiveConfig>("/active_config", { run_id: runId }),

  set: (runId: string, fields: { brand_id?: string; menu_id?: string; character_id?: string }) =>
    api.put<ActiveConfig>("/active_config", undefined, { run_id: runId, ...fields }),
}
