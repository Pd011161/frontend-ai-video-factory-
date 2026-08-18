import { useRef, useState } from "react"
import { runsApi, stepsApi, type StoryboardDocument, type StoryboardShot } from "@/lib/api"
import type { ImagePromptGenApi } from "@/contexts/ImagePromptGenContext"
import type { VideoPromptGenState } from "@/contexts/VideoPromptGenContext"

/** Per-shot prompt_img regen — a "mini" one-shot storyboard through the SAME batch endpoint, the
 * twin of useVideoPromptGenApi. The backend node was written expecting exactly this: its
 * dish_state recompute is guarded by `if len(flat) > 1` precisely because a one-shot payload has
 * no timeline to recompute from (nodes.py image_prompts), so the shot keeps the dish_state it
 * already carries — which is why the shot is sent back whole rather than as bare text.
 *
 * run_id is deliberately omitted for the same reason as the video twin: /steps/image_prompts
 * persists a new storyboard VERSION on every call when given one (routes.py step_image_prompts),
 * and retention keeps only 3 — a few single-shot regens would evict the real board.
 *
 * The mini board must carry `production`: without it (and without `script`) the route refuses with
 * "Need the Script (Step 2)".
 */
export function useImagePromptGenApi(
  board: StoryboardDocument,
  topic: string,
  runId: string | null,
  /** Notes for the refs the user attached to the shot being regenerated — read at call time so the
   * rewritten prompt can mention them (see ImagePromptsStepRequest.ref_notes). */
  refNotesOf?: (sceneId: string, no: number) => string[]
): ImagePromptGenApi {
  const [rows, setRows] = useState<Record<string, VideoPromptGenState>>({})
  const aborts = useRef<Map<string, AbortController>>(new Map())
  const key = (sid: string, no: number) => `${sid}#${no}`

  const generate = async (sh: StoryboardShot, sid: string): Promise<string | null> => {
    if (sh.prompt_img?.trim() && runId) {
      runsApi.logRegen(runId, { step: "image_prompt", action: "regenerate", scene_id: sid, no: sh.no })
    }
    const scene = board.scenes.find((sc) => sc.scene_id === sid)
    const mini = {
      title: board.title,
      ingredients: board.ingredients ?? [],
      equipment: board.equipment ?? [],
      production: board.production ?? {},
      scenes: [{ scene_id: sid, name: scene?.name ?? "", shots: [sh] }],
    }
    const k = key(sid, sh.no)
    const ac = new AbortController()
    aborts.current.set(k, ac)
    setRows((r) => ({ ...r, [k]: { loading: true, error: "" } }))
    let out: string | null = null
    let err = ""
    try {
      for await (const ev of stepsApi.imagePrompts({ topic, storyboard: mini, run_id: null, ref_notes: refNotesOf?.(sid, sh.no) ?? [] }, ac.signal)) {
        if (ev.type === "step_result") {
          const data = ev.data as { storyboard?: StoryboardDocument }
          out = data?.storyboard?.scenes?.[0]?.shots?.[0]?.prompt_img ?? null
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
