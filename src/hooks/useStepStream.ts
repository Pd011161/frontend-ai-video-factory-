import { useRef, useState } from "react"
import { ApiError, type SseEvent, type UsageSummary } from "@/lib/api"

/**
 * v1's useStepStream.ts hand-rolled its own SSE-frame parser around a raw `fetch`. In v2 that
 * parsing lives once in the adapter's `streamStep()` (src/lib/api/client.ts) — this hook now
 * just drives whichever async generator a `stepsApi.*` call returns and folds its events into
 * state, so every step component shares one place that knows the event vocabulary.
 */
export interface StepState {
  loading: boolean
  statusLine: string
  progressLines: string[]
  usage: UsageSummary | null
  error: string
  /** Every event this run has seen, in order — step components read the ones they care about
   * (e.g. `events.find(e => e.type === "result")`) instead of this hook special-casing each type. */
  events: SseEvent[]
}

export const STEP_INIT: StepState = { loading: false, statusLine: "", progressLines: [], usage: null, error: "", events: [] }

export function useStepStream() {
  const [s, setS] = useState<StepState>(STEP_INIT)
  const abortRef = useRef<AbortController | null>(null)

  const run = async (streamFn: (signal: AbortSignal) => AsyncGenerator<SseEvent>) => {
    setS({ ...STEP_INIT, loading: true })
    const controller = new AbortController()
    abortRef.current = controller
    try {
      for await (const ev of streamFn(controller.signal)) {
        setS((p) => {
          const next: StepState = { ...p, events: [...p.events, ev] }
          if (ev.type === "status" || ev.type === "progress") next.statusLine = String(ev.message ?? "")
          if (ev.type === "progress") next.progressLines = [...p.progressLines, String(ev.message ?? "")]
          if (ev.type === "usage") next.usage = ev as unknown as UsageSummary
          if (ev.type === "error") next.error = String(ev.message ?? "Unknown error")
          return next
        })
      }
    } catch (e) {
      const message =
        e instanceof Error && e.name === "AbortError"
          ? "หยุดโดยผู้ใช้ (cancelled)"
          : e instanceof ApiError
            ? e.message
            : "Request failed. Ensure the backend is running."
      setS((p) => ({ ...p, error: message }))
    } finally {
      setS((p) => ({ ...p, loading: false, statusLine: "" }))
      abortRef.current = null
    }
  }

  const cancel = () => abortRef.current?.abort()
  /** Forget the last run's events — for when the step's INPUT changed underneath it, so the
   * previous result is about something that no longer applies. Aborts anything in flight first;
   * a stream still writing would otherwise re-populate what was just cleared. */
  const reset = () => {
    abortRef.current?.abort()
    setS(STEP_INIT)
  }
  return { ...s, run, cancel, reset }
}
