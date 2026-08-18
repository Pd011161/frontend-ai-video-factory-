import { createContext, useContext, useEffect } from "react"

export type ReportRunning = (step: number, running: boolean) => void

/**
 * Ported from v1's RunningContext — lets each pipeline step report whether it's actively
 * generating up to the shared `runningSteps` map App.tsx owns. Drives the sidebar's spinner
 * badge and the "running in background" banner. v2 mounts all six steps at once (hidden via CSS,
 * see PipelineWithGate in App.tsx) instead of unmounting on tab switch, so an in-flight SSE
 * stream survives navigating away — this context is what makes that visible to the user.
 */
export const RunningStepsContext = createContext<ReportRunning>(() => {})

export function useReportRunning(step: number, running: boolean) {
  const report = useContext(RunningStepsContext)
  useEffect(() => {
    report(step, running)
  }, [report, step, running])
}
