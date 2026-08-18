import { createContext, useContext } from "react"

/** Ported from v1's `menuSync` nonce (frontend/src/contexts/index.ts) — a session-wide counter
 * bumped every time a brand/menu/subject-ref is created, edited, deleted, or the active
 * brand/menu for a run changes. Step4Images compares this against the nonce value it saw the
 * last time images were generated: if it's grown, the currently-displayed images may have been
 * rendered against stale refs/theme/mood and a re-generate is worth considering. v1's version is
 * a doc-level `prompt_config` stamp {menu_id, brand_id}; v2 has no such persisted field, so this
 * mirrors v1's OWN fallback path for unstamped docs (session nonce > 0 → stale) rather than the
 * stamped path, since that's the only piece with no backend/DB analog in v2 today. */
export interface ConfigSync {
  nonce: number
  bump: () => void
}

export const ConfigSyncContext = createContext<ConfigSync>({ nonce: 0, bump: () => {} })

export function useConfigSync(): ConfigSync {
  return useContext(ConfigSyncContext)
}
