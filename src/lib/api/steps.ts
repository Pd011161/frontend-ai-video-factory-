/**
 * The pipeline itself — every /steps/* + /synthesize endpoint, streamed as SSE.
 * Request shapes are hand-synced with app/api/schemas.py; response events are untyped SSE
 * frames (`SseEvent`) since each step emits a different mix of progress/error/result/usage
 * events — callers narrow on `event.type` the same way v1's useStepStream.ts did.
 */
import { api, streamStep, type SseEvent } from "./client"
import type { ScriptConfig, UsageSummary } from "./types"

export type { SseEvent }

export interface SynthesizeRequest {
  topic: string
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
}

export interface ResearchStepRequest {
  topic: string
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
  /** "ใช้ source link เดิม" / manual URLs — reuse these exact reference videos (from a previous
   * research result's `references`, and/or freshly-typed YouTube links) instead of searching
   * again. Skips search/filter/topup entirely. */
  reuse_references?: { title: string; url: string }[] | null
  /** Which of the above (by exact url) to treat as the MASTER reference — the synthesized
   * tutorial builds its core method from this video, with the others contributing supplementary
   * tips only. "" / null = no master (pick whichever single method looks best overall). */
  master_url?: string | null
}

export interface ScriptStepRequest {
  topic: string
  synthesis: string
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
  /** Real host-voice quotes pooled from research's reference videos — see ResearchResult.voice_samples. */
  voice_samples?: string[]
  /** How reference videos' hosts run the show — see ResearchResult.presentation_notes. */
  presentation_notes?: string[]
}

export interface ScriptRegeneratePartRequest {
  topic: string
  synthesis: string
  script: Record<string, unknown>
  part_number: number
  target_duration?: string
  target_scenes?: number | null
  min_shots?: number | null
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
}

export interface StoryboardStepRequest {
  topic: string
  script: Record<string, unknown>
  target_shots?: number | null
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
}

export interface ImagePromptsStepRequest {
  topic: string
  storyboard: Record<string, unknown>
  script?: Record<string, unknown> | null
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
  /** What the user said their own attached reference photos are — the same notes /steps/image sends
   * as `ref_notes`. Without them the per-shot "↻ Prompt" rewrites the prompt blind to refs just
   * attached, so the new text never mentions them. Applies to every shot in the call, which is
   * exact only because the caller sends a one-shot mini storyboard. */
  ref_notes?: string[]
}

export interface ImagesStepRequest {
  topic: string
  storyboard: Record<string, unknown>
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
  /** false = skip shots that already have generated_img ("เฉพาะที่ยังไม่มี"). Default true (regenerate all). */
  regenerate_all?: boolean
}

export interface VideoPromptsStepRequest {
  topic: string
  storyboard: Record<string, unknown>
  use_image_seed?: boolean
  use_last_frame?: boolean
  run_id?: string | null
  script_config?: Partial<ScriptConfig> | null
  // Omni narration voice config (appended verbatim to each prompt_video)
  language?: string
  vo_pace?: number
  tone?: string
  style?: string
  gender?: string     // "female" | "male"
}

export interface ImageStepRequest {
  topic: string
  scene_id: string
  no: number
  prompt_img: string
  on_screen_text?: string
  image_results?: unknown[]
  shot_kind?: "person" | "insert"
  shot?: Record<string, unknown> | null
  prev_shot?: Record<string, unknown> | null
  all_ingredients?: string[]
  ingredient_images?: Record<string, string>
  prev_state_url?: string
  used_ingredients?: string[]
  all_equipment?: string[]
  equipment_images?: Record<string, string>
  extra_refs?: string[]
  /** What each extra ref is, index-aligned with extra_refs. Unlike the edit routes' ref_notes,
   * these reach two readers: the prompt author (which never sees the images) and each ref's
   * manifest label, so the image model can tell several attachments apart. */
  ref_notes?: string[]
  removed_refs?: string[]
  ref_person?: string
  ref_scene?: string
  ref_state?: string
  category?: "food" | "drink" | "other"
  prompt_override?: string | null
  qc_feedback?: string
  /** DB StoryboardShot.id — when set, the generated image is persisted server-side. */
  shot_id?: number | null
  run_id?: string | null
}

export interface ImageEditRequest {
  topic: string
  scene_id: string
  no: number
  shot_id: number
  instruction: string
  /** Extra reference images for THIS edit only — they become "image 2", "image 3", … (image 1 is
   * always the current image being edited). Not persisted. */
  extra_refs?: string[]
  /** What each extra ref is, index-aligned with extra_refs — read only by the instruction author. */
  ref_notes?: string[]
  run_id?: string | null
}

export interface ImageRegionEditRequest {
  topic: string
  scene_id: string
  no: number
  shot_id: number
  instruction: string
  /** "outpaint" — server pads the image to target_width/target_height (transparent border, gpt-image
   * fills it in); "mask" — client-drawn mask_data_url marks the region to regenerate. gpt-image-2 only. */
  mode: "outpaint" | "mask"
  target_width?: number
  target_height?: number
  mask_data_url?: string
  /** Extra refs for THIS edit — sent after the image being edited, so the mask still binds to
   * image 1 ("If you provide multiple input images, the mask will be applied to the first image"). */
  extra_refs?: string[]
  ref_notes?: string[]
  run_id?: string | null
}

export interface ImageCropRequest {
  topic: string
  scene_id: string
  no: number
  shot_id: number
  /** The rectangle to keep, in FRACTIONS of the image (0-1) — the server scales it back up to the
   * image's own pixel size, which only it can read reliably. Always carries the original aspect
   * ratio because the UI derives it from a zoom level applied to the whole frame. */
  x: number
  y: number
  w: number
  h: number
  run_id?: string | null
}

/** Video counterpart of ImageCropRequest — same fraction contract, one static box for the whole
 * clip. Pure ffmpeg server-side, no model. */
export interface VideoCropRequest {
  topic: string
  scene_id: string
  no: number
  shot_id: number
  x: number
  y: number
  w: number
  h: number
  run_id?: string | null
}

/** KEEP segments (seconds, sorted, non-overlapping) — the UI works in cut ranges and sends the
 * complement, so one shape covers "delete this middle part" and "end the clip here". */
export interface VideoTrimRequest {
  topic: string
  scene_id: string
  no: number
  shot_id: number
  segments: { start: number; end: number }[]
  run_id?: string | null
}

export interface VideoStepRequest {
  topic: string
  scene_id: string
  no: number
  prompt_video: string
  shot_kind?: "person" | "insert"
  image_url?: string
  last_image_url?: string
  use_image_seed?: boolean
  use_last_frame?: boolean
  duration_seconds?: number | null
  resolution?: string | null
  aspect_ratio?: string | null
  generate_audio?: boolean | null
  person_generation?: string | null
  /** DB StoryboardShot.id — when set, the generated video is persisted server-side. */
  shot_id?: number | null
  run_id?: string | null
  /** "" (default) = obey config.yaml video_gen.model; "omni" = force THIS shot onto Gemini Omni
   * Flash (multi-ref, reuses the shot's own persisted image refs) regardless of config — lets a
   * storyboard mix Veo and Omni shots. No QC-regen loop on Omni. */
  engine?: "" | "omni"
  /** Omni-only: the PREVIOUS shot's generated_video URL — its clip's actual last frame becomes
   * THIS shot's first frame for real continuity (see backend's _omni_prev_frame_ref). Ignored for
   * engine="" (Veo uses image_url/last_image_url instead). */
  prev_video_url?: string
  match_cut?: boolean
}

export interface VideoEditRequest {
  topic: string
  scene_id: string
  no: number
  shot_id: number
  instruction: string
  extra_refs?: string[]
  run_id?: string | null
}

export interface VideoGroupRequest {
  topic: string
  scene_id: string
  no: number
  prompts: string[]
  image_url?: string
  images?: string[]
  nos?: number[]
  shot_kinds?: string[]
  /** DB StoryboardShot.id per shot (parallel to prompts/nos) — when set, each shot's render
   * (the shared group clip, or its individual fallback) is persisted server-side. */
  shot_ids?: number[]
  run_id?: string | null
  /** "" (default) = Veo extension-chain; "omni" = consecutive shots are bin-packed into batches
   * that fit Omni's real ~10s-per-clip cap, each batch rendering as ONE merged clip. */
  engine?: "" | "omni"
  /** Per-shot voice_over (parallel to prompts) — Omni-only, used to estimate how many shots fit in
   * one clip before rendering (no duration knob to request an exact length). */
  voice_overs?: string[]
}

export interface MergeRequest {
  topic: string
  video_urls: string[]
  transitions?: string[]
  captions?: string[]
  effects?: Array<{ speed?: number; ken_burns?: boolean }>
  run_id?: string | null
  /** true = ต่อคลิปตามลำดับดิบๆ ข้ามทุกชั้นเสริม (transition/fade/color/subtitle/effect) — ใช้
   * normalized-concat แทน copy-concat กันปัญหาคลิปคละ resolution/codec + เสียงเลื่อนสะสม */
  raw?: boolean
  burn_subtitles?: boolean   // "subtitle ทั้งเรื่อง" — burn captions into the merged video
  /** ต่อคลิป Intro นำหน้า + End credit ปิดท้าย (จากหน้า config Intro / End credit) —
   * ไม่ได้ตั้ง config ไว้ = ข้ามเงียบๆ จึง default true ได้ */
  include_bumpers?: boolean
}

export interface SubtitleRequest {
  video_url: string
  text: string
  scene_id?: string
  no?: number
  start?: number | null
  end?: number | null
}
export interface SubtitleResult { url: string; start: number; end: number; source: string; seconds: number }

export interface RefManifestShot {
  shot_id: number
  prev_shot_id?: number | null   // prev shot whose clip's last frame becomes this FIRST_FRAME (continuous) or IMAGE_REF (match_cut)
  match_cut?: boolean
}
export interface RefManifestEntry {
  tag: string          // "<FIRST_FRAME>@Image1" | "<IMAGE_REF_0>@Image2" …
  kind: string         // prev | still | person | kitchen | ingredient | …
  role_desc: string    // short human label (Thai)
  url: string | null   // thumbnail URL; null = pending (FIRST_FRAME waiting for prev render)
  pending: boolean
  label?: string
}
export interface RefManifestResult {
  items: RefManifestEntry[]
  /** the saved prompt_video was authored against a DIFFERENT ref set (usually join_with_prev was
   * changed afterwards, shifting every <IMAGE_REF_k>) — its body now names the wrong images */
  stale: boolean
}

export const stepsApi = {
  synthesize: (req: SynthesizeRequest, signal?: AbortSignal) => streamStep("/synthesize", req, signal),
  /** Per-shot Omni image-ref manifest (tags + thumbnail URLs) for the Step5 check panel. */
  refManifest: (shots: RefManifestShot[]) =>
    api.post<Record<string, RefManifestResult>>("/steps/video/ref_manifest", { shots }),
  research: (req: ResearchStepRequest, signal?: AbortSignal) => streamStep("/steps/research", req, signal),
  script: (req: ScriptStepRequest, signal?: AbortSignal) => streamStep("/steps/script", req, signal),
  scriptRegeneratePart: (req: ScriptRegeneratePartRequest, signal?: AbortSignal) =>
    streamStep("/steps/script/regenerate_part", req, signal),
  storyboard: (req: StoryboardStepRequest, signal?: AbortSignal) => streamStep("/steps/storyboard", req, signal),
  imagePrompts: (req: ImagePromptsStepRequest, signal?: AbortSignal) => streamStep("/steps/image_prompts", req, signal),
  images: (req: ImagesStepRequest, signal?: AbortSignal) => streamStep("/steps/images", req, signal),
  videoPrompts: (req: VideoPromptsStepRequest, signal?: AbortSignal) => streamStep("/steps/video_prompts", req, signal),
  image: (req: ImageStepRequest, signal?: AbortSignal) => streamStep("/steps/image", req, signal),
  imageEdit: (req: ImageEditRequest, signal?: AbortSignal) => streamStep("/steps/image/edit", req, signal),
  /** Polish a rough image-edit note into one clear prompt. `refNotes` describes the attached refs
   * in order so the result can cite them as "image 2", "image 3", … */
  imageEditPrompt: (instruction: string, originalDesc = "", refNotes: string[] = [], mode = "") =>
    api.post<{ instruction: string }>("/steps/image/edit_prompt", {
      instruction,
      original_desc: originalDesc,
      ref_notes: refNotes,
      mode,
    }),
  imageEditRegion: (req: ImageRegionEditRequest, signal?: AbortSignal) => streamStep("/steps/image/edit_region", req, signal),
  /** Reframe a shot's image: keep the selected rectangle, scaled back to the same pixel size.
   * A plain POST, not a stream — no model is called, so there is nothing to report progress on. */
  imageCrop: (req: ImageCropRequest) => api.post<{ scene_id: string; no: number; url: string }>("/steps/image/crop", req),
  videoCrop: (req: VideoCropRequest) => api.post<{ scene_id: string; no: number; url: string }>("/steps/video/crop", req),
  videoTrim: (req: VideoTrimRequest) =>
    api.post<{ scene_id: string; no: number; url: string; duration: number }>("/steps/video/trim", req),
  /** Rewrite a shot's FULL image prompt so it fixes what was wrong with the render it produced.
   * Returns the new prompt only — nothing is generated or saved, so the user reads it before
   * pressing Generate. Not to be confused with imageEdit, which repaints the existing picture and
   * leaves the prompt as wrong as it was. */
  imageRevisePrompt: (fullPrompt: string, feedback: string) =>
    api.post<{ full_prompt: string }>("/steps/image/revise_prompt", { full_prompt: fullPrompt, feedback }),
  video: (req: VideoStepRequest, signal?: AbortSignal) => streamStep("/steps/video", req, signal),
  videoEdit: (req: VideoEditRequest, signal?: AbortSignal) => streamStep("/steps/video/edit", req, signal),
  /** Polish a rough edit note into a short Omni instruction ("golden rule": short beats long).
   * `refs` are the descriptions of the images attached to THIS turn, in order — they let the author
   * cite <IMAGE_REF_0>, <IMAGE_REF_1>, … by what each image actually is. */
  videoEditPrompt: (instruction: string, refs: { description: string }[] = []) =>
    api.post<{ instruction: string }>("/steps/video/edit_prompt", { instruction, refs }),
  /** Swap the shot's clip back to the one it replaced (press again to redo). */
  /** Put back the image this shot's current one replaced. Symmetric — pressing it again redoes. */
  imageUndo: (shotId: number) => api.post<{ url: string; has_prev: boolean }>("/steps/image/undo", { shot_id: shotId }),
  videoUndo: (shotId: number) => api.post<{ url: string; has_prev: boolean }>("/steps/video/undo", { shot_id: shotId }),
  videoGroup: (req: VideoGroupRequest, signal?: AbortSignal) => streamStep("/steps/video_group", req, signal),
  merge: (req: MergeRequest, signal?: AbortSignal) => streamStep("/steps/merge", req, signal),
  /** Burn ONE clip's caption, timed to the speech window (per-clip subtitle). */
  subtitle: (req: SubtitleRequest) => api.post<SubtitleResult>("/steps/video/subtitle", req),

  /** Dry-run: resolve which reference images a shot WILL use, without generating — plain
   * request/response (not SSE), unlike every other step here. */
  imagePlan: (req: ImageStepRequest) =>
    api.post<{ scene_id: string; no: number; image_plan: Record<string, unknown>; usage: UsageSummary }>(
      "/steps/image_plan",
      req
    ),

  /** The "✨ auto" button on the เสียงพากย์ (voice_desc) field — synthesizes a narrator voice
   * descriptor from character_desc + the active brand's vo_tone. Plain request/response. */
  voiceDesc: (characterDesc: string) => api.post<{ voice_desc: string }>("/voice_desc", { character_desc: characterDesc }),
}

/** Drain an SSE step to completion, collecting every event — convenience for callers that don't
 * need live progress (e.g. tests, or a non-streaming UI). Rejects on the first `{type:"error"}`. */
export async function collectStep(gen: AsyncGenerator<SseEvent>): Promise<SseEvent[]> {
  const events: SseEvent[] = []
  for await (const event of gen) {
    events.push(event)
    if (event.type === "error") {
      throw new Error(typeof event.message === "string" ? event.message : "Step failed")
    }
  }
  return events
}
