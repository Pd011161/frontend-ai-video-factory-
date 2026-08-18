import { api } from "./client"
import type { CostRate } from "./types"

/** Editable $/unit rates the Usage Report's cost estimate is computed from (global, not per-run —
 * provider list prices don't vary by run). Seeded server-side from a pricing snapshot on first
 * read; editing here takes effect on the next Usage Report load, no code deploy needed when a
 * provider changes its price. See backend app/services/cost_estimate.py's module docstring. */
export const costRatesApi = {
  list: () => api.get<{ rates: CostRate[] }>("/cost_rates").then((r) => r.rates),
  update: (key: string, value: number) => api.put<CostRate>(`/cost_rates/${encodeURIComponent(key)}`, { value }),
}
