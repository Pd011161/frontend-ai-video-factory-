import { useContext, useState } from "react"
import { Loader2, Film, RefreshCw } from "lucide-react"
import type { StoryboardShot } from "@/lib/api"
import { resolveMediaUrl } from "@/lib/api"
import { EditContext, type EditPath } from "@/contexts/EditContext"
import { useVideoPromptGen } from "@/contexts/VideoPromptGenContext"
import { EditableText } from "@/components/EditableText"
import { CopyBtn } from "@/components/CopyBtn"
import { ClickableImg } from "@/components/ClickableImg"
import { JoinBadge, JoinSelect } from "@/components/JoinControls"
import { Button } from "@/components/ui/button"
import { ErrorText } from "@/components/StepChrome"

const SHOT_FIELDS: { key: keyof StoryboardShot; emoji: string; label: string; highlight?: boolean }[] = [
  { key: "motion_description", emoji: "", label: "Motion & Description" },
  { key: "voice_over", emoji: "", label: "Voice Over", highlight: true },
  { key: "on_screen_text", emoji: "", label: "On-Screen Text" },
  { key: "key_message", emoji: "", label: "Key Message" },
]

/** Ported from v1's frontend/src/components/storyboard/StoryboardShotCard.tsx. Scoped down for
 * v2's Step 3 (Storyboard text): v1's card ALSO carried image-generation controls (mode pill,
 * ref-thumbnail strip with per-ref override/upload, QC verdict panel, per-shot prompt regenerate)
 * because v1 generates script+storyboard+images together in one step. v2 splits image/video
 * generation into their own steps (4/6) with their own shot cards already built there — and v2's
 * `StoryboardShot` type has no `image_plan`/`ref_*` fields to draw a ref strip or QC panel from in
 * the first place (that data is ephemeral/dry-run-only in v2, never persisted on the shot). So
 * this card is the read/edit view of the storyboard TEXT: fields, prompt text, and whatever
 * image/video happens to already exist from a later step, with no generate actions of its own. */
export function StoryboardShotCard({
  shot,
  path = [],
  sceneId,
  compact = false,
}: {
  shot: StoryboardShot
  path?: EditPath
  /** Needed only to key the per-shot video-prompt regenerate (VideoPromptGenContext) — Step 3/4
   * render this card without it since neither has a per-shot action keyed by scene+no. */
  sceneId?: string
  compact?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const update = useContext(EditContext)
  const editable = update != null
  const vidPromptGen = useVideoPromptGen()
  const vps = vidPromptGen && sceneId ? vidPromptGen.status(sceneId, shot.no) : undefined
  if (compact && !expanded) {
    const isDone = !!shot.generated_img
    // Same status-edge card language as Steps 4/5/6 (design.md): success token, not raw palette,
    // so the edge inverts with the theme.
    const borderColor = isDone ? "border-l-success" : "border-l-muted-foreground/30"
    const statusText = isDone ? "Done" : "Pending"
    const statusColor = isDone ? "text-success bg-success/10" : "text-muted-foreground bg-secondary/50"

    return (
      <div
        className={`border border-l-4 rounded-xl ${borderColor} bg-card px-4 py-3 flex items-center justify-between gap-4 text-xs transition-colors hover:border-muted-foreground/40`}
      >
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <span className="font-bold text-xs text-structure bg-structure/10 px-2.5 py-1 rounded-full shrink-0">No. {shot.no}</span>
          <div className="shrink-0 flex items-center gap-1">
            {editable ? <JoinSelect shot={shot} path={path} /> : <JoinBadge join={shot.join_with_prev} />}
          </div>
          {shot.generated_img ? (
            <img
              src={resolveMediaUrl(shot.generated_img)}
              alt=""
              className="w-20 h-10 object-cover rounded border bg-black/20 shrink-0" loading="lazy" decoding="async"
            />
          ) : (
            <div className="w-20 h-10 bg-secondary/35 rounded border flex items-center justify-center text-2xs shrink-0 text-muted-foreground/60 font-medium">
              no image
            </div>
          )}
          <span className={`px-2.5 py-0.5 rounded text-2xs font-semibold shrink-0 ${statusColor}`}>{statusText}</span>
          <div className="flex flex-col gap-0.5 min-w-0 flex-1">
            <p className="truncate text-foreground font-semibold text-xs" title={shot.voice_over}>
              {shot.voice_over || <span className="italic opacity-45 text-muted-foreground font-normal">(ไม่มีเสียงพากย์)</span>}
            </p>
            <p className="truncate text-2xs text-muted-foreground/65 mt-1" title={shot.motion_description}>
              {shot.motion_description}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button onClick={() => setExpanded(true)} variant="outline" className="h-8 px-3 text-xs font-semibold">
            แก้ไข
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="border rounded-xl overflow-hidden bg-card">
      <div className="flex items-center justify-between px-4 py-2 bg-structure/5 border-b">
        <span className="flex items-center gap-2">
          <span className="text-2xs font-bold text-structure bg-structure/10 px-2 py-0.5 rounded-full">No. {shot.no}</span>
          <span className="text-2xs text-muted-foreground/80 font-medium ml-1">join:</span>
          {editable ? <JoinSelect shot={shot} path={path} /> : <JoinBadge join={shot.join_with_prev} />}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-2xs bg-secondary text-muted-foreground px-2 py-0.5 rounded shrink-0">
            ⏱ <EditableText value={shot.time} path={[...path, "time"]} />
          </span>
          {compact && (
            <Button onClick={() => setExpanded(false)} variant="ghost" className="h-6 px-2 text-2xs text-muted-foreground hover:text-foreground">
              ย่อ
            </Button>
          )}
        </span>
      </div>

      {shot.generated_img && (
        <div className="border-b">
          <div className="flex justify-center bg-black/5 dark:bg-white/5 p-2">
            <ClickableImg src={resolveMediaUrl(shot.generated_img)} alt={`shot ${shot.no}`} className="max-w-[320px] h-auto border-0 bg-transparent mx-auto" />
          </div>
        </div>
      )}

      <div className="divide-y">
        {SHOT_FIELDS.map((f) => {
          const val = shot[f.key] as string
          if (!val && !editable) return null
          return (
            <div
              key={f.key}
              className={["grid grid-cols-[150px_minmax(0,1fr)] text-sm", f.highlight ? "bg-warning/5]" : ""].join(" ")}
            >
              <div className="px-4 py-2.5 text-xs text-muted-foreground font-medium flex items-start gap-1.5 border-r bg-secondary/10">
                <span className="shrink-0">{f.emoji}</span>
                <span>{f.label}</span>
                {f.highlight && (
                  <span className="text-warning shrink-0" title="ฟิลด์หลัก — ใช้พากย์เสียงจริง" aria-label="ฟิลด์หลัก">
                    ★
                  </span>
                )}
              </div>
              <div className={["px-4 py-2.5 leading-relaxed whitespace-pre-line", f.highlight ? "font-medium text-foreground" : "text-foreground/85"].join(" ")}>
                <EditableText value={val} path={[...path, f.key]} multiline />
              </div>
            </div>
          )
        })}

        {/* The image prompt lives in Step 4 only now — one place to read, edit, regen and revise
            it, instead of two drifting copies (the "รูปผิดตรงไหน?" revise flow moved there too,
            where the full prompt can actually be fetched). */}
        {(shot.prompt_video || (vidPromptGen && sceneId)) && (
          <div className="grid grid-cols-[150px_minmax(0,1fr)] text-sm bg-structure/[0.04]">
            <div className="px-4 py-2.5 text-xs text-muted-foreground font-medium flex items-start gap-1.5 border-r bg-secondary/10">
              <Film size={12} className="shrink-0 text-muted-foreground" />
              <span>Prompt Video</span>
            </div>
            <div className="px-4 py-2.5 flex items-start gap-2">
              <code className="flex-1 text-[12px] leading-relaxed text-foreground/80 font-mono">
                <EditableText value={shot.prompt_video} path={[...path, "prompt_video"]} multiline />
              </code>
              {vidPromptGen && sceneId && (
                <button
                  onClick={async () => {
                    if (vps?.loading) {
                      vidPromptGen.stop(sceneId, shot.no)
                      return
                    }
                    const p = await vidPromptGen.generate(shot, sceneId)
                    if (p != null) update?.([...path, "prompt_video"], p)
                  }}
                  title={vps?.loading ? "หยุด regenerate prompt_video ช็อตนี้" : "regenerate prompt_video เฉพาะช็อตนี้"}
                  className={`shrink-0 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs transition-colors ${vps?.loading ? "text-destructive border-destructive/40" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {vps?.loading ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />} Prompt
                </button>
              )}
              {shot.prompt_video && <CopyBtn text={shot.prompt_video} />}
            </div>
          </div>
        )}
        {vps?.error && <ErrorText className="px-4 py-1 bg-structure/[0.04]">{vps.error}</ErrorText>}

        {shot.generated_video && (
          <div className="p-3 bg-black/5 dark:bg-white/5">
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            {/* metadata only — one per shot, and hidden steps keep loading (see VideoPromptShotCard). */}
            <video src={resolveMediaUrl(shot.generated_video)} controls preload="metadata" className="w-full max-h-72 rounded-lg" />
          </div>
        )}
      </div>
    </div>
  )
}
