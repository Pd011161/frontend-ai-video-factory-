import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react"
import { stepsApi, type RefManifestResult, type RefManifestShot } from "@/lib/api/steps"

/** Coalesces the OmniRefStrips' manifest requests into one batched POST per board.
 *
 * Each strip used to call `/steps/video/ref_manifest` for its own single shot, and since Step 5 and
 * Step 6 stay mounted for the run's whole lifetime (App switches tabs with CSS `hidden`), loading a
 * 92-shot run fired 184 simultaneous POSTs — enough to queue the backend and time out a Cloudflare
 * tunnel with "context canceled". The endpoint took a `shots` LIST from day one; the per-shot
 * granularity was purely the caller's.
 *
 * How it works: strips call `request()` instead of fetching. Requests collect for a short window
 * (all 92 strips mount in the same frame, so they all land in the first window) and flush as ONE
 * POST; results land in a version-bumped map the strips subscribe to. A repeat request for the same
 * (shot, refetchKey) that is already answered or in flight is dropped — which also absorbs React
 * StrictMode's double-invoked effects. */

const WINDOW_MS = 150

interface RefManifestApi {
  /** Queue this shot for the next batched fetch. Same (shot_id, key) twice = one fetch. */
  request: (shot: RefManifestShot, key: string) => void
  /** The latest result for a shot, or undefined while it is still pending. */
  get: (shotId: number) => RefManifestResult | undefined
}

const Ctx = createContext<RefManifestApi | null>(null)

export function RefManifestProvider({ children }: { children: ReactNode }) {
  // Results live in a ref (one Map, mutated in place); `version` is the subscription signal that
  // re-renders consumers when a flush lands. Storing the Map in state instead would clone it or
  // fight identity checks for no gain.
  const results = useRef<Map<number, RefManifestResult>>(new Map())
  const answered = useRef<Map<number, string>>(new Map()) // shot_id → refetchKey it was answered/queued under
  const pending = useRef<Map<number, RefManifestShot>>(new Map())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [version, setVersion] = useState(0)

  const flush = async () => {
    timer.current = null
    const batch = [...pending.current.values()]
    pending.current = new Map()
    if (!batch.length) return
    try {
      const res = await stepsApi.refManifest(batch)
      for (const [id, r] of Object.entries(res)) results.current.set(Number(id), r)
    } catch {
      // Failed batch: forget these keys so a later request() may retry, and leave any previous
      // results in place — a transient error should not blank 92 working strips.
      for (const it of batch) answered.current.delete(it.shot_id)
    }
    setVersion((v) => v + 1)
  }

  // A NEW value object per flush is the whole subscription mechanism: context consumers only
  // re-render when the value's identity changes, so a stable object here would batch perfectly
  // and then never show anyone the results.
  const api = useMemo<RefManifestApi>(() => ({
    request: (shot, key) => {
      if (answered.current.get(shot.shot_id) === key) return // already answered or queued under this key
      answered.current.set(shot.shot_id, key)
      pending.current.set(shot.shot_id, shot)
      timer.current ??= setTimeout(flush, WINDOW_MS)
    },
    get: (shotId) => results.current.get(shotId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [version])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

/** Null outside a provider — OmniRefStrip falls back to fetching alone in that case, so a strip
 * rendered somewhere new degrades to the old behaviour instead of breaking. */
export function useRefManifest(): RefManifestApi | null {
  return useContext(Ctx)
}
