import { api, apiOrigin, resolveMediaUrl } from "./client"

/** The narration voice appended to every prompt_video as Omni's `Voice direction:` block. Global
 * config, not per run — and only prompts generated AFTER a change carry it, since the block is
 * frozen into prompt_video at Step 5. */
export interface CharacterVoice {
  language: string
  gender: "female" | "male"
  vo_pace: number
  tone: string
  style: string
}

export interface CharacterMeta {
  name: string
  description: string
  voice: CharacterVoice
}

/** Manual shot media (uploads, re-voice, PDF export), plus the small config-ish endpoints that
 * don't belong to any one aggregate (fixtures, video defaults, reference images). */

export const mediaApi = {
  /** Use a user-uploaded image instead of generating one for this shot. `shotId`/`runId` let the
   * backend persist it as a MediaAsset and point the DB shot row at it, same as a generated image. */
  uploadShotImage: (
    topic: string,
    sceneId: string,
    no: number,
    image: Blob,
    opts?: { shotId?: number | null; runId?: string | null }
  ) =>
    api
      .postBinary<{ scene_id: string; no: number; url: string }>(
        "/steps/image/upload",
        image,
        image.type || "image/png",
        { topic, scene_id: sceneId, no, shot_id: opts?.shotId ?? null, run_id: opts?.runId ?? null }
      )
      .then((r) => ({ ...r, url: resolveMediaUrl(r.url) })),

  /** Replace a shot's generated video with an uploaded file (multipart form). */
  uploadShotVideo: (opts: {
    file: File
    sceneId: string
    no: number
    topic?: string
    oldUrl?: string
    shotId?: number | null
    runId?: string | null
  }) => {
    const form = new FormData()
    form.set("file", opts.file)
    form.set("scene_id", opts.sceneId)
    form.set("no", String(opts.no))
    if (opts.topic) form.set("topic", opts.topic)
    if (opts.oldUrl) form.set("old_url", opts.oldUrl)
    if (opts.shotId != null) form.set("shot_id", String(opts.shotId))
    if (opts.runId) form.set("run_id", opts.runId)
    return fetch(`${apiOrigin()}/api/steps/video_upload`, { method: "POST", body: form })
      .then((res) => res.json() as Promise<{ url: string }>)
      .then((r) => ({ url: resolveMediaUrl(r.url) }))
  },

  /** Re-voice a rendered clip in place. mode "replace" (default) swaps the clip's spoken voice
   * (demucs+STT); "add" overlays narration onto a clip that has NO spoken voice, keeping its
   * music+ambience untouched (no demucs). Returns `spans` — the actual [start,end] window(s) the
   * TTS occupies, for subtitle sync. */
  revoice: (
    req: {
      topic: string
      scene_id: string
      no: number
      video_url: string
      voice_over?: string
      voice_overs?: string[]
      voice?: string
      style?: string
      mode?: "replace" | "add"
    },
    signal?: AbortSignal
  ) => api.post<{ url: string; seconds: number; spans: [number, number][] }>("/revoice", req, undefined, signal),

  /** Render a self-contained export HTML doc to a downloadable PDF (returns the raw blob). */
  exportPdf: async (html: string, filename = "export"): Promise<Blob> => {
    const res = await fetch(`${apiOrigin()}/api/export/pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html, filename }),
    })
    if (!res.ok) throw new Error(`PDF export failed: ${res.status}`)
    return res.blob()
  },

  /** Current video_gen settings (config.yaml) — UI loads these as defaults. */
  videoConfig: () => api.get<Record<string, unknown>>("/steps/video_config"),

  /** Auto-synthesize a narrator voice descriptor from character_desc + the active brand's tone. */
  voiceDesc: (characterDesc: string) => api.post<{ voice_desc: string }>("/voice_desc", { character_desc: characterDesc }),

  kitchenFixtures: {
    get: () => api.get<{ fixtures: string[] }>("/steps/kitchen_fixtures").then((r) => r.fixtures),
    extract: () => api.post<{ fixtures: string[] }>("/steps/kitchen_fixtures/extract").then((r) => r.fixtures),
    set: (fixtures: string[]) => api.put<{ fixtures: string[] }>("/steps/kitchen_fixtures", { fixtures }).then((r) => r.fixtures),
  },

  refs: {
    /** kind: "character" | "scene" — the two fixed generation reference images. */
    upload: (kind: "character" | "scene", image: Blob) =>
      api
        .postBinary<{ kind: string; url: string; bytes: number }>(`/refs/${kind}`, image, image.type || "image/png")
        .then((r) => ({ ...r, url: resolveMediaUrl(r.url) })),
    previewUrl: (kind: "character" | "scene") => `${apiOrigin()}/api/refs/${kind}/preview`,

    /** The host's name, description and narration voice — the text half of the character config,
     * stored on the same row as the photo so they are set once instead of re-typed for every run.
     * GET returns the EFFECTIVE values (config_refs folded over config.yaml), never blanks.
     * PUT takes only the fields being changed; omitted ones are left alone. */
    getCharacterMeta: () => api.get<CharacterMeta>("/refs/character/meta"),
    setCharacterMeta: (patch: Partial<CharacterMeta>) => api.put<CharacterMeta>("/refs/character/meta", patch),
  },
}

export type BumperKind = "intro" | "end_credit"

/** คลิป Intro / End credit ส่วนกลางที่ merge step ต่อหัว-ท้ายให้ — เก็บแบบเดียวกับ refs
 * (config_refs + MediaAsset) แต่เป็นวิดีโอ; อัปโหลดแล้ว backend แปลงเป็น 1280x720/24fps ให้เอง */
export const bumpersApi = {
  status: () => api.get<Record<BumperKind, string | null>>("/bumpers"),
  upload: (kind: BumperKind, video: Blob) =>
    api.postBinary<{ kind: string; url: string; duration: number }>(`/bumpers/${kind}`, video, video.type || "video/mp4"),
  remove: (kind: BumperKind) => api.delete<{ kind: string; deleted: boolean }>(`/bumpers/${kind}`),
  previewUrl: (kind: BumperKind) => `${apiOrigin()}/api/bumpers/${kind}/preview`,
}
