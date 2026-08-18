import { createContext, useContext, useEffect } from "react"

export type ReportDone = (step: number, done: boolean) => void

/**
 * Whether a step has actually produced its output — as opposed to whether you are allowed to click
 * it, which is what the step dots used to show.
 *
 * `unlocked` is a single number, "the furthest step you can reach", and the sidebar drew every
 * `n <= unlocked` step with a green check. So reaching Step 4 marked Steps 1-3 done, and Step 4
 * itself went green the moment it became reachable — before a single image existed. The progress
 * map was a map of navigation, not of work.
 *
 * Steps 1, 2, 3 and 5 are done exactly when their document exists, which PipelineWithGate already
 * holds. Steps 4, 6 and 7 depend on state that lives inside the step (how many shots have an image,
 * a clip, a merged file), so they report it themselves through this context — the same shape
 * RunningStepsContext already uses for "is this step streaming".
 */
export const StepDoneContext = createContext<ReportDone>(() => {})

export function useReportDone(step: number, done: boolean) {
  const report = useContext(StepDoneContext)
  useEffect(() => {
    report(step, done)
  }, [report, step, done])
}
