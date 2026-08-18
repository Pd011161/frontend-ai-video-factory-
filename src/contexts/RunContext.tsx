import { createContext, useContext, useState, type ReactNode } from "react"
import { runsApi, type Run } from "@/lib/api"

/**
 * New in v2 — a run is now a real DB row (see RunRepo), not an implicit Google-Sheet row id.
 * This context holds the currently-selected run so every step component can pass its `run_id`
 * to the adapter and get its result persisted (ScriptRepo/StoryboardRepo versioning) instead of
 * only living in browser state like v1.
 */
interface RunContextValue {
  run: Run | null
  creating: boolean
  error: string
  createRun: (topic: string) => Promise<void>
  /** Switch to an existing run (e.g. picked from RunPicker) without creating a new one. */
  selectRun: (run: Run) => void
  clearRun: () => void
  /** Patch fields on the current run in local state — used after activeConfigApi.set() so the
   * brand/menu/director panels can show which one is active for this run without a re-fetch. */
  patchRun: (patch: Partial<Run>) => void
}

const RunContext = createContext<RunContextValue | null>(null)

export function RunProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState<Run | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")

  const createRun = async (topic: string) => {
    setCreating(true)
    setError("")
    try {
      const created = await runsApi.create(topic)
      setRun(created)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create run")
    } finally {
      setCreating(false)
    }
  }

  const selectRun = (picked: Run) => {
    setError("")
    setRun(picked)
  }

  const clearRun = () => setRun(null)

  const patchRun = (patch: Partial<Run>) => setRun((r) => (r ? { ...r, ...patch } : r))

  return (
    <RunContext.Provider value={{ run, creating, error, createRun, selectRun, clearRun, patchRun }}>{children}</RunContext.Provider>
  )
}

export function useRun(): RunContextValue {
  const ctx = useContext(RunContext)
  if (!ctx) throw new Error("useRun() must be used inside <RunProvider>")
  return ctx
}
