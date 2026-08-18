import { useRef, useState } from "react"
import { runsApi, stepsApi, type StoryboardDocument, type StoryboardShot } from "@/lib/api"
import type { VideoPromptGenApi, VideoPromptGenState } from "@/contexts/VideoPromptGenContext"

/** Per-shot prompt_video regen — a "mini" one-shot storyboard through the SAME batch endpoint,
 * mirroring v1's genVideoPromptOne. run_id is deliberately omitted: the real endpoint persists a
 * new storyboard VERSION on every call when a run_id is given (see routes.py step_video_prompts)
 * — sending that for a single throwaway shot would spam the run's version history with
 * one-shot-only storyboards. The bulk "Generate Video Prompts" call is what persists a version.
 *
 * Lives here rather than in Step 5 because Step 6 needs the same regen: changing a shot's
 * join_with_prev there re-orders its image refs, which strands the prompt authored against the old
 * order (see OmniRefStrip's stale badge). */
export function useVideoPromptGenApi(
  board: StoryboardDocument,
  topic: string,
  runId: string | null
): VideoPromptGenApi {
  const [rows, setRows] = useState<Record<string, VideoPromptGenState>>({})
  const aborts = useRef<Map<string, AbortController>>(new Map())
  const key = (sid: string, no: number) => `${sid}#${no}`

  const generate = async (sh: StoryboardShot, sid: string): Promise<string | null> => {
    if (sh.prompt_video?.trim() && runId) {
      runsApi.logRegen(runId, { step: "video_prompt", action: "regenerate", scene_id: sid, no: sh.no })
    }
    const scene = board.scenes.find((sc) => sc.scene_id === sid)
    const mini = {
      title: board.title,
      ingredients: board.ingredients ?? [],
      equipment: board.equipment ?? [],
      production: board.production ?? {},
      scenes: [{ scene_id: sid, name: scene?.name ?? "", transition_in: scene?.transition_in ?? "", music: scene?.music ?? "", shots: [sh] }],
    }
    const k = key(sid, sh.no)
    const ac = new AbortController()
    aborts.current.set(k, ac)
    setRows((r) => ({ ...r, [k]: { loading: true, error: "" } }))
    let out: string | null = null
    let err = ""
    try {
      for await (const ev of stepsApi.videoPrompts(
        // No voice fields: the backend reads them from the global Character config. Step 6 used to
        // pass `() => ({})` here and silently got the hardcoded defaults instead of whatever Step 5
        // had set, so a prompt regenerated from Step 6 carried a different voice block.
        { topic, storyboard: mini, run_id: null },
        ac.signal
      )) {
        if (ev.type === "step_result") {
          const data = ev.data as { storyboard?: StoryboardDocument }
          out = data?.storyboard?.scenes?.[0]?.shots?.[0]?.prompt_video ?? null
        } else if (ev.type === "error") {
          err = String(ev.message ?? "Request failed")
        }
      }
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "AbortError") err = err || "Request failed."
    } finally {
      aborts.current.delete(k)
      setRows((r) => ({ ...r, [k]: { loading: false, error: err } }))
    }
    return out
  }

  return {
    generate,
    status: (sid, no) => rows[key(sid, no)],
    stop: (sid, no) => aborts.current.get(key(sid, no))?.abort(),
  }
}
