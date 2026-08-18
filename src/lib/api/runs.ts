import { api } from "./client"
import type { DocVersionMeta, RegenReport, ResearchResult, Run, RunChildren, ScriptDocument, StoryboardDocument, UsageReport, ShotVideoHistory, VideoRef } from "./types"

/** New in v2 — promotes "the job" to a first-class Run row (replaces v1's implicit
 * Google-Sheet-row-id / active_config.json job pointer). Create one before running any step
 * and pass its id as `run_id` on every subsequent step call to get versioned persistence. */
export const runsApi = {
  create: (topic: string, title = "") => api.post<{ run: Run }>("/runs", { topic, title }).then((r) => r.run),

  list: (limit = 100, offset = 0) => api.get<{ runs: Run[] }>("/runs", { limit, offset }).then((r) => r.runs),

  get: (runId: string) => api.get<{ run: Run }>(`/runs/${encodeURIComponent(runId)}`).then((r) => r.run),

  /** Edit a run's descriptive fields. Send only what changed — omitted keys are left untouched.
   * `id` is not editable: six tables carry it as a foreign key and menus are keyed on it. */
  update: (runId: string, patch: Partial<Pick<Run, "topic" | "title" | "type" | "brand_id" | "character_id">>) =>
    api.patch<{ run: Run }>(`/runs/${encodeURIComponent(runId)}`, patch).then((r) => r.run),

  /** How many rows a delete would take with it — call before showing the confirm dialog. */
  children: (runId: string) =>
    api.get<{ children: RunChildren }>(`/runs/${encodeURIComponent(runId)}/children`).then((r) => r.children),

  /** Permanent: removes the run and its research, script, storyboard, media, usage and history. */
  delete: (runId: string) => api.delete<{ deleted: string }>(`/runs/${encodeURIComponent(runId)}`),

  getResearch: (runId: string) =>
    api
      .get<{ run_id: string; version: number; research: ResearchResult }>(`/runs/${encodeURIComponent(runId)}/research`)
      .then((r) => r),

  getScript: (runId: string) =>
    api
      .get<{ run_id: string; version: number; script: ScriptDocument; script_config?: Record<string, unknown> }>(
        `/runs/${encodeURIComponent(runId)}/script`
      )
      .then((r) => r),

  getStoryboard: (runId: string) =>
    api
      .get<{
        run_id: string
        version: number
        storyboard: StoryboardDocument
        /** Which script version this board was broken down from. */
        script_version?: number | null
      }>(`/runs/${encodeURIComponent(runId)}/storyboard`)
      .then((r) => r),

  listScriptVersions: (runId: string) =>
    api.get<{ versions: DocVersionMeta[] }>(`/runs/${encodeURIComponent(runId)}/script/versions`).then((r) => r.versions),

  getScriptVersion: (runId: string, version: number) =>
    api
      .get<{ version: number; script: ScriptDocument }>(`/runs/${encodeURIComponent(runId)}/script/versions/${version}`)
      .then((r) => r),

  /** Make an old script version current — and with it that script's own storyboard. Storyboards
   * belong to a script version, so the two move together; `storyboard` comes back null when this
   * script was never broken down, which is the same state a script regenerate leaves behind. */
  activateScriptVersion: (runId: string, version: number) =>
    api
      .post<{
        version: number
        script: ScriptDocument
        storyboard_version: number | null
        storyboard: StoryboardDocument | null
      }>(`/runs/${encodeURIComponent(runId)}/script/versions/${version}/activate`, {})
      .then((r) => r),

  listStoryboardVersions: (runId: string) =>
    api.get<{ versions: DocVersionMeta[] }>(`/runs/${encodeURIComponent(runId)}/storyboard/versions`).then((r) => r.versions),

  getStoryboardVersion: (runId: string, version: number) =>
    api
      .get<{ version: number; storyboard: StoryboardDocument }>(`/runs/${encodeURIComponent(runId)}/storyboard/versions/${version}`)
      .then((r) => r),

  /** Make an old version current again — its text AND the images/videos rendered while it was
   * current (every version owns its shot rows, which hold their own asset ids). Unlike
   * getStoryboardVersion, which only reads: anything generated after a plain read still writes
   * against whatever version the server considers current, so browsing history and then hitting
   * Generate wrote renders onto a version the app had already moved past. */
  activateStoryboardVersion: (runId: string, version: number) =>
    api
      .post<{ version: number; storyboard: StoryboardDocument }>(
        `/runs/${encodeURIComponent(runId)}/storyboard/versions/${version}/activate`,
        {}
      )
      .then((r) => r),

  getUsage: (runId: string) => api.get<UsageReport>(`/runs/${encodeURIComponent(runId)}/usage`),

  /** Fire-and-forget: log that the user regenerated/edited/re-uploaded an ALREADY-produced result
   * (never call for a first-time generate — nothing to regenerate yet). Never throws — a failed log
   * call must not interrupt the action the user actually came to do. */
  logRegen: (
    runId: string,
    entry: { step: string; action: string; scene_id?: string; no?: number | null; note?: string }
  ) => {
    api.post(`/runs/${encodeURIComponent(runId)}/regen`, entry).catch(() => {})
  },

  getRegenReport: (runId: string) => api.get<RegenReport>(`/runs/${encodeURIComponent(runId)}/regen_report`),

  /** Save ONE shot's prompt_video in place — no new storyboard version, unlike the bulk
   * /steps/video_prompts call. Used by Step 5's per-shot "↻ Prompt รายช็อต" regenerate (and manual
   * inline edits), which used to only live in the browser tab's memory and vanish on refresh. */
  updateShotPromptVideo: (shotId: number, promptVideo: string, opts?: { targetSeconds?: number | null; source?: string }) =>
    api.put<{ shot_id: number; prompt_video: string; target_seconds: number }>(`/shots/${shotId}/prompt_video`, {
      prompt_video: promptVideo,
      target_seconds: opts?.targetSeconds ?? null,
      source: opts?.source ?? "manual",
    }),

  /** Reference images the user attached to ONE shot for video generation — the video-side
   * equivalent of the image step's extra_refs, persisted because the authored prompt_video cites
   * each one by position tag. Order decides the tags, so a whole-list replace rather than add/remove. */
  listShotVideoRefs: (shotId: number) =>
    api.get<{ shot_id: number; refs: VideoRef[] }>(`/shots/${shotId}/video_refs`).then((r) => r.refs),

  updateShotVideoRefs: (shotId: number, refs: VideoRef[]) =>
    api.put<{ shot_id: number; refs: VideoRef[] }>(`/shots/${shotId}/video_refs`, { refs }).then((r) => r.refs),

  /** Every clip ever rendered for this shot, newest first — the shot itself only remembers the
   * current one and a single step of undo. Clips made before assets carried a shot_id are absent;
   * they cannot be attributed after the fact. */
  listShotVideoHistory: (shotId: number) =>
    api.get<ShotVideoHistory>(`/shots/${shotId}/video_history`),

  /** Point the shot back at an earlier clip. Goes through the same set_shot_video a fresh render
   * uses, so the clip it replaces becomes the undo target — the undo button keeps working. */
  activateShotVideo: (shotId: number, assetId: string) =>
    api.post<{ shot_id: number; current_asset_id: string | null; prev_asset_id: string | null }>(
      `/shots/${shotId}/video_history/${assetId}/activate`),

  // ── Per-step manual save ──────────────────────────────────────────────────────────────────────
  // Persists a UI-edited document as a new current version (server keeps the newest 3). Unchanged
  // content is a no-op (`saved: false`). The storyboard save 409s when an edit would orphan a
  // shot's generated image/video — retry with force=true after the user confirms; the loss list is
  // in `(err as ApiError).body.detail.lost_media` as [{scene_id, no, has_image, has_video}].

  saveResearch: (runId: string, payload: ResearchResult) =>
    api.put<{ run_id: string; version: number; saved: boolean }>(
      `/runs/${encodeURIComponent(runId)}/research`, { payload }),

  saveScript: (runId: string, script: ScriptDocument, scriptConfig?: Record<string, unknown>) =>
    api.put<{ run_id: string; version: number; saved: boolean }>(
      `/runs/${encodeURIComponent(runId)}/script`, { script, script_config: scriptConfig ?? null }),

  saveStoryboard: (runId: string, storyboard: StoryboardDocument, force = false) =>
    api.put<{ run_id: string; version: number; saved: boolean }>(
      `/runs/${encodeURIComponent(runId)}/storyboard`, { storyboard, force }),
}
