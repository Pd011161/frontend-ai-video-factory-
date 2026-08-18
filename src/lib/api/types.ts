/**
 * TS mirrors of the v2 backend's response shapes (app/api/routes.py + app/api/schemas.py).
 * Kept as plain interfaces, hand-synced with the backend — see the migration plan's note on
 * why v2 doesn't share code by reference across the frontend/backend split.
 */

// ─── Script generation config (app/core/config.py ScriptConfig) ────────────
// Every field is optional on the wire (the backend merges it onto its own defaults per request),
// so this stays a Partial<> rather than requiring every field on every step call.

export interface ScriptConfig {
  enabled: boolean
  /** What the topic IS — picks the prompt rule block. "other" = neither food nor drink and gets
   * NO block. Same values as RunType, because the run's type is where this comes from. */
  category: "food" | "drink" | "other"
  // storyboard/voice_desc are deliberately absent, same rule as character_name/character_desc
  // below: no UI sets them and their client value equalled config.yaml's, so sending them only
  // made the backend override itself. Omitting a key is how the server-side value wins.
  include_tools_scene: boolean
  director_id: string
  parts: number
  duration_per_part: string
  target_duration: string
  // "custom" = duration_per_part is a fixed target (hard floor). "source" = derive the target
  // from the reference videos' own pacing (research's `pacing` block) with a soft ±30% guard rail
  // instead — fixes scripts feeling padded when the source material is naturally shorter.
  duration_mode: "source" | "custom"
  source_avg_duration_seconds: number
  source_phase_pct: Partial<Record<"intro" | "prep" | "main" | "finish", number>>
  words_per_part: number
  words_per_second: number
  min_shots_per_part: number
  min_scenes_per_part: number
  // character_name/character_desc are deliberately absent: they moved to the Character config
  // panel (config_refs) and are global, so the client must NOT send them — `_merge_script_config`
  // only overrides fields the request actually set, which is what lets the stored config win.
  theme: string
  mood: string
  material_palette: string
  lighting: string
}

// ─── Document version history (ScriptDocument / StoryboardDocument) ───────
// Every save is a new version — this is what replaces v1's DriveDocBar (manual save/load by a
// Drive-file id): the UI can browse a run's history instead of typing an id to load/overwrite.

export interface DocVersionMeta {
  version: number
  title: string
  is_current: boolean
  created_at: string
  /** Script versions only — the full ScriptConfig actually used to generate this version, so
   * version history shows what settings (duration_mode, director, word targets, ...) produced it. */
  script_config?: Partial<ScriptConfig>
}

// ─── Runs ─────────────────────────────────────────────────────────────────

export interface ResearchPacing {
  avg_duration_seconds: number
  video_count: number
  phase_pct: Partial<Record<"intro" | "prep" | "main" | "finish", number>> | null
  /** True when avg_duration_seconds/phase_pct come from the MASTER reference video's own pacing
   * (explicit or AI-suggested), not an average across every analyzed video. */
  from_master?: boolean
}

export interface ResearchResult {
  topic: string
  synthesis: string
  summaries: string[]
  references: { title: string; url: string }[]
  pacing?: ResearchPacing | null
  /** Real host-voice quotes pooled from the reference videos — grounds Script's voice/tone in an
   * actual cooking video instead of only the prompt's fixed generic gold-standard example. */
  voice_samples?: string[]
  /** How the reference videos' hosts RUN THE SHOW (pacing/transitions/engagement technique) —
   * distinct from voice_samples (WHAT they say). Grounds Script's hook/open-loop/rhythm craft. */
  presentation_notes?: string[]
  /** Structured lists extracted from the synthesis at research time. They seed the run's Menu,
   * which from then on is the authoritative source of the script's production lists — deleting a
   * subject in Manage removes it from the next script generation. */
  ingredients?: string[]
  equipment?: string[]
}

/** Per-category completion, computed fresh from actual documents/shots (not a stored flag) — see
 * backend routes.py's `_run_progress`. Ported from v1's JobPicker (research/script/
 * storyboard_text/storyboard_image/video_prompt/video_result dots read from the Sheet row). */
export interface RunProgress {
  research: boolean
  script: boolean
  storyboard: boolean
  image: boolean
  video_prompt: boolean
  video: boolean
}

/** What a run is about. Deliberately the same vocabulary as `ScriptConfig["category"]` so a run's
 * type can seed Step 2's food/drink choice with no translation in between. `""` = not set. */
export type RunType = "" | "food" | "drink" | "other"

/** The one place these are spelled in Thai — RunsPanel's dropdown and Step 2's toggle both read
 * from here, so the two can never drift apart. */
export const RUN_TYPE_LABELS: Record<Exclude<RunType, "">, string> = {
  food: "อาหาร",
  drink: "เครื่องดื่ม",
  other: "ไม่ใช่",
}

export interface Run {
  id: string
  topic: string
  title: string
  status: string
  type: RunType
  /** Free text, blank until something needs it — nothing in the pipeline reads it yet. */
  avatar: string
  brand_id: string | null
  menu_id: string | null
  /** Which host this run is made with. null = never chosen → the default character is used. */
  character_id: string | null
  director_prompt_id: string | null
  progress?: RunProgress
}

/** What a delete would take with it, keyed by table name — shown before confirming. */
export type RunChildren = Record<string, number>

// ─── Script / Storyboard documents ─────────────────────────────────────────

export interface ProductionSpec {
  character_name: string
  character_desc: string
  theme: string
  mood: string
  material_palette: string
  lighting: string
  dish_appearance: string
  ingredients: string[]
  equipment: string[]
  parts_count: number
  duration_per_part: string
}

export interface SceneEntry {
  scene_id: string
  name: string
  transition: string
  scene_kind?: string
  timecode_start: string
  timecode_end: string
  shot_type: string
  visual_direction: string
  voice_over: string
  on_screen_text: string
  key_message: string
  music: string
}

export interface ScriptPart {
  number: number
  title: string
  description: string
  duration: string
  scenes: SceneEntry[]
}

export interface PartOverview {
  number: number
  title: string
  summary: string
}

export interface ScriptDocument {
  title: string
  production: ProductionSpec
  overview: PartOverview[]
  parts: ScriptPart[]
}

export interface ImageElement {
  subject: string
  query: string
  candidates: string[]
}

/** One reference image the user attached to a shot for VIDEO generation. `note` is their own words
 * for what it is — it reaches both the prompt author (which never sees the picture) and the image's
 * rule line in the rendered prompt. */
export interface VideoRef {
  url: string
  note: string
  /** "user" = a ref the user attached. "person" / "kitchen" = their answer for that AUTO ref slot:
   * a url replaces it, an empty url removes it, no row at all leaves the automatic rule alone. */
  kind: string
}

/** One clip ever rendered for a shot. The shot points at only two of these (current + one step of
 * undo); the rest are reachable through GET /shots/{id}/video_history because clip keys carry a
 * timestamp, so nothing was overwritten. `refs_used` is what that render was made from. */
export interface ShotVideoClip {
  id: string
  url: string
  status: string
  duration_seconds: number | null
  created_at: string
  refs_used: { kind: string; label: string; url: string; tag: string }[]
}

export interface ShotVideoHistory {
  shot_id: number
  current_asset_id: string | null
  prev_asset_id: string | null
  clips: ShotVideoClip[]
}

export interface RefUsed {
  kind: string
  label: string
  url: string
  source: string
}

/** Dynamic image-gen plan for one shot — persisted on the shot after it's generated so the UI can
 * show which refs were actually used without a separate dry-run call (mirrors v1: the ref strip
 * reads straight off `shot.image_plan`, no "click Preview first" step for an already-generated shot). */
export interface ShotImagePlan {
  image_generate_type?: string
  refs_used?: RefUsed[]
  /** The EXACT text the image model received on the last render — prompt_img + the on-screen-text
   * rules + the provider's ref-role wrapper (nodes.py assemble_full_prompt). Persisted on the plan
   * row, so it survives a reload; also arrives fresh on the live per-shot Generate SSE event and
   * the /steps/image_plan dry-run. "" for shots last rendered before the column existed. Edit it
   * and send it back as ImageStepRequest.prompt_override to have it used verbatim. */
  full_prompt?: string
  /** Classifier verdict: this shot transforms the food (cutting, frying, mixing). Step 4 reads it
   * to build the per-shot reuse chain — the latest is_process shot's image becomes the NEXT shot's
   * dish-state ref, exactly the walk the bulk node does server-side (nodes.py generate_images). */
  is_process?: boolean
  qc_passed?: boolean
  qc_issues?: string[]
  /** Only present on the LIVE SSE event right after a per-shot Generate (POST /steps/image) — the
   * backend computes it (nodes.py's _qc_generate) but it's not a persisted ShotImagePlan field, so
   * it's gone again after a page reload or after a bulk "Generate All" run. Attach it via
   * ImageStepRequest.qc_feedback on the next regen to have the model fix exactly what QC flagged. */
  qc_feedback?: string
}

export interface StoryboardShot {
  no: number
  time: string
  motion_description: string
  voice_over: string
  on_screen_text: string
  key_message: string
  shot_kind: "person" | "insert"
  join_with_prev: "continuous" | "match_cut" | "dissolve" | "cut" | "j_cut" | "l_cut"
  screen_direction: "left" | "right" | "neutral" | ""
  prompt_img: string
  prompt_full: string
  dish_state: string
  prompt_video: string
  /** Clip length in seconds the prompt author sized this shot at (4-10, Omni's real range), or 0 on
   * a board authored before it existed. Omni has no duration parameter — this is what the prompt
   * asks for, and what group renders pack against. */
  target_seconds: number
  speed: number
  ken_burns: boolean
  ingredient_refs: string[]
  equipment_refs: string[]
  image_subjects: string[]
  /** Resolved S3 URL, or "" — replaces v1's plain string field of the same name. */
  generated_img: string
  /** Resolved S3 URL, or "" — replaces v1's plain string field of the same name. */
  generated_video: string
  /** DB StoryboardShot.id — pass back as `shot_id` on /steps/image and /steps/video so the
   * render gets persisted via MediaAssetRepo/StoryboardRepo instead of only living client-side. */
  shot_id: number
  image_plan?: ShotImagePlan
  /** true once this shot has an open Omni edit conversation (see /steps/video/edit) — the next
   * edit call continues it (no re-upload); a from-scratch render clears it. */
  omni_chain?: boolean
  /** true when a clip this one replaced is still around — one step of undo is available. */
  has_prev_video?: boolean
  /** An image this one replaced still exists → Step 4 shows its undo button. */
  has_prev_image?: boolean
  /** The image was re-rendered AFTER this clip was made, so the clip animates a picture that no
   * longer exists. Re-rendering one shot's image deliberately keeps its clip (it may still be
   * fine) — this is how the UI flags the ones worth re-rendering. */
  video_stale?: boolean
}

export interface StoryboardScene {
  scene_id: string
  name: string
  transition_in: string
  music: string
  shots: StoryboardShot[]
}

export interface StoryboardDocument {
  title: string
  ingredients: string[]
  equipment: string[]
  production: Record<string, unknown>
  scenes: StoryboardScene[]
}

// ─── Brands / scenes ────────────────────────────────────────────────────────

export interface BrandScene {
  id: number
  name: string
  /** WHEN to pick this scene ("ขั้นตอนที่ต้องใช้เตาแก๊ส เช่น การทอด") — read by the shot classifier. */
  desc: string
  /** HOW the scene is composed: camera angle, what sits in the fore/background, where the host
   * belongs, what surfaces are free for props. Read by the image-prompt author, which is text-only
   * and never sees the photo — without it the model placed the host beside the hob, not behind it.
   * Kept apart from `desc` so scene-selection criteria and geometry don't contaminate each other. */
  layout: string
  /** Resolved S3 URL, or "" — same shape v1 returned inline. */
  image: string
  image_asset_id: string | null
  default: boolean
}

export interface Brand {
  id: string
  name: string
  tagline: string
  platform_style: string
  theme: string
  mood: string
  material_palette: string
  lighting: string
  editing_style: string
  vo_tone: string
  music: string
  camera_movement: string
  words_per_second: number
  scenes: BrandScene[]
}

export interface BrandSummary {
  id: string
  name: string
  n_scenes: number
}

// ─── Menus / subject refs ───────────────────────────────────────────────────

export type SubjectRefKind = "ingredient" | "equipment"

export interface SubjectRef {
  id: number
  name: string
  kind: SubjectRefKind
  /** Resolved S3 URL, or "" — same shape v1 returned inline. */
  image: string
  image_asset_id: string | null
}

export interface Menu {
  id: string
  name: string
  subject_refs: SubjectRef[]
}

export interface MenuSummary {
  id: string
  name: string
  n_refs: number
}

// ─── Director prompts ───────────────────────────────────────────────────────

export const DIRECTOR_SECTION_KEYS = [
  "tone_mood",
  "pacing_editing",
  "shots_framing",
  "narrative_vo",
  "hook_cta",
  "graphics_text_music",
  "do_dont",
] as const

export type DirectorSectionKey = (typeof DIRECTOR_SECTION_KEYS)[number]

export interface DirectorMeta {
  id: string
  title: string
  source_url: string
  source_title: string
  created_at: string
  summary: string
}

/** Every section is free-text EXCEPT `do_dont`, which the backend returns as a structured
 * {do: string[], dont: string[]} object instead of a string. */
export interface DirectorPrompt extends DirectorMeta {
  sections: Partial<Record<Exclude<DirectorSectionKey, "do_dont">, string>> & {
    do_dont?: { do: string[]; dont: string[] }
  }
}

// ─── Prompt templates ────────────────────────────────────────────────────────

export interface PromptTemplate {
  name: string
  group: string
  text: string
  is_overridden: boolean
  placeholders: string[]
}

// ─── Active config (per-run brand/menu/director pointer) ───────────────────

export interface ActiveConfig {
  brand_id: string
  menu_id: string
  director_id: string
}

// ─── Usage (SSE per-call summary, emitted during a step) ───────────────────

export interface AgentUsage {
  input: number
  output: number
  total: number
  calls: number
  duration_ms: number
}

export interface UsageSummary {
  agents: Record<string, AgentUsage>
  totals: AgentUsage
}

// ─── Usage report (durable, queried after the fact — GET /runs/{id}/usage) ─
// New in v2 — replaces v1's POST /report/usage_xlsx (a one-off Drive-uploaded Excel workbook
// built from ephemeral SSE-only usage). v2 persists one row per step call, so this is a real
// queryable report instead of a file that has to be regenerated to see updated numbers.

export interface UsageBucket {
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  duration_ms: number
  calls: number
  /** Best-effort estimate ONLY (see UsageReport.cost_disclaimer) — never a real invoice. */
  estimated_cost_usd: number
}

export interface UsageRecordRow {
  step: string
  agent: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  duration_ms: number
  created_at: string
}

/** One editable $/unit figure the cost estimate is computed from — see costRatesApi. */
export interface CostRate {
  key: string
  label: string
  unit: string
  value: number
  /** The pricing-snapshot value this rate was seeded from — null for a rate added after that
   * snapshot. Shown as a hint next to the editable value so an edit is never a dead end. */
  default_value: number | null
  updated_at: string
}

export interface UsageReport {
  run_id: string
  records: UsageRecordRow[]
  totals: UsageBucket
  by_step: Record<string, UsageBucket>
  by_agent: Record<string, UsageBucket>
  /** Always show alongside any cost number — see app/services/cost_estimate.py's module docstring
   * on the backend for why this is an estimate, not an invoice. */
  cost_disclaimer: string
  usd_to_thb_rate: number
}

/** "How much did the AI need fixing" — counts of user-initiated regenerate/edit/upload-replace
 * actions on ALREADY-produced results, grouped by step/action, plus the shots hit most often. */
export interface RegenReportEvent {
  step: string
  action: string
  scene_id: string
  no: number | null
  note: string
  created_at: string
}

export interface RegenReportShot {
  scene_id: string
  no: number
  count: number
  steps: Record<string, number>
}

export interface RegenReport {
  run_id: string
  total: number
  by_step: Record<string, number>
  by_action: Record<string, number>
  top_shots: RegenReportShot[]
  events: RegenReportEvent[]
}
