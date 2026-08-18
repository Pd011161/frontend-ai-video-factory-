import { useContext, useState } from "react"
import { ChevronDown, ChevronUp, Loader2, RefreshCw, ImageIcon, Clapperboard } from "lucide-react"
import type { StoryboardShot } from "@/lib/api"
import { resolveMediaUrl, runsApi } from "@/lib/api"
import { EditContext, type EditPath } from "@/contexts/EditContext"
import { useRun } from "@/contexts/RunContext"
import { useVideoPromptGen } from "@/contexts/VideoPromptGenContext"
import { EditableText } from "@/components/EditableText"
import { CopyBtn } from "@/components/CopyBtn"
import { ClickableImg } from "@/components/ClickableImg"
import { JoinBadge, JoinSelect } from "@/components/JoinControls"
import { OmniRefStrip } from "@/components/OmniRefStrip"
import type { GeneratedRefItem } from "@/components/RefPickerModal"
import { ErrorText } from "@/components/StepChrome"

/** Step 5's OWN shot card — image and prompt_video side by side as the two things this step is
 * actually about, everything else (motion/voice_over/on_screen_text/key_message/prompt_img)
 * collapsed under a disclosure. Built to stop Step 5 from just being Step 3's StoryboardShotCard
 * reused (same fields, same "Storyboard" framing, prompt_video buried at the bottom) — per the
 * layout analysis doc's "redundant layout / lack of image-text association" finding. */
export function VideoPromptShotCard({ shot, path, sceneId, topic, prevShotId = null, matchCut, generatedGallery, menuRefs }: { shot: StoryboardShot; path: EditPath; sceneId: string; topic: string; prevShotId?: number | null; matchCut?: boolean; generatedGallery?: GeneratedRefItem[]; menuRefs?: { url: string; label: string }[] }) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [showFull, setShowFull] = useState(false)
  const { run } = useRun()
  const update = useContext(EditContext)
  const vidPromptGen = useVideoPromptGen()
  const vps = vidPromptGen?.status(sceneId, shot.no)
  const hasPrompt = !!shot.prompt_video?.trim()

  const regenPrompt = async () => {
    if (!vidPromptGen) return
    if (vps?.loading) {
      vidPromptGen.stop(sceneId, shot.no)
      return
    }
    const p = await vidPromptGen.generate(shot, sceneId)
    if (p != null) {
      update?.([...path, "prompt_video"], p)
      // The generate call itself deliberately skips persisting (it reuses the bulk endpoint with
      // run_id omitted, see useVideoPromptGenApi's comment) — without this it only ever lived in
      // this tab's memory: gone on refresh, never visible in Step 6 until the whole board was
      // regenerated via the bulk button.
      if (shot.shot_id != null) runsApi.updateShotPromptVideo(shot.shot_id, p).catch(() => {})
    }
  }

  return (
    <div
      id={`shot-vp-${sceneId}-${shot.no}`}
      className={`rounded-xl border overflow-hidden bg-card ${hasPrompt ? "border-l-4 border-l-success" : "border-l-4 border-l-muted-foreground/25"}`}
    >
      <div className="flex items-center justify-between px-3 py-2 bg-secondary/20 border-b">
        <span className="flex items-center gap-2">
          <span className="text-2xs font-bold text-structure bg-structure/10 px-2 py-0.5 rounded-full">No. {shot.no}</span>
          {update ? <JoinSelect shot={shot} path={path} /> : <JoinBadge join={shot.join_with_prev} />}
        </span>
        <span className="font-mono text-2xs bg-secondary text-muted-foreground px-2 py-0.5 rounded">{shot.time}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <div className="bg-black/5 dark:bg-white/5 flex items-center justify-center p-2">
          {shot.generated_img ? (
            <ClickableImg
              src={resolveMediaUrl(shot.generated_img)}
              alt={`shot ${shot.no}`}
              className="w-full aspect-video sm:aspect-square object-cover rounded-md"
            />
          ) : (
            <div className="w-full aspect-video sm:aspect-square rounded-md bg-secondary/30 flex items-center justify-center text-2xs text-muted-foreground/60">
              no image
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-y-1">
            <span className="flex items-center gap-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Clapperboard size={12} /> Prompt Video
            </span>
            <div className="flex items-center gap-1.5">
              {vidPromptGen && (
                <button
                  onClick={regenPrompt}
                  title={vps?.loading ? "หยุด regenerate prompt_video ช็อตนี้" : "regenerate prompt_video เฉพาะช็อตนี้"}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs transition-colors ${vps?.loading ? "text-destructive border-destructive/40" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {vps?.loading ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />} Prompt
                </button>
              )}
              {shot.prompt_video && (
                <button
                  type="button"
                  onClick={() => setShowFull((v) => !v)}
                  title={showFull ? "ย่อ prompt" : "ดู prompt เต็ม"}
                  className={`rounded border px-1.5 py-0.5 text-2xs transition-colors ${showFull ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
                >
                  {showFull ? "สั้น" : "ครบ"}
                </button>
              )}
              {shot.prompt_video && <CopyBtn text={shot.prompt_video} />}
            </div>
          </div>
          {/* The single tallest thing in this step: prompt_video is the Omni prompt PLUS the
              appended voice/on-screen/duration blocks, routinely 15-30 rendered lines. Clamped by
              default so a scene's worth of cards fits on screen; EditableText renders a plain
              <span> in read mode, so the clamp belongs here and the component stays untouched. */}
          {/* "ครบ" used to grow the card to the prompt's full 30+ lines; now it opens to the same
              fixed window Step 6's editor uses (~8 rows) and the text scrolls inside it.
              `block` lives ONLY in the expanded branch: line-clamp needs display:-webkit-box, and a
              standalone `block` utility overrides it — which silently killed the clamp on every
              card and let one open prompt stretch the whole scene row past 20,000px. */}
          <code className={`rounded-md bg-secondary/30 px-2 py-1.5 text-body leading-relaxed text-foreground/85 font-mono whitespace-pre-line${showFull ? " block max-h-56 overflow-y-auto" : " line-clamp-3"}`}>
            <EditableText
              value={shot.prompt_video}
              path={[...path, "prompt_video"]}
              multiline
              onCommit={(v) => {
                // Same persistence the ↻ regen button gets — a hand-typed prompt used to live only
                // in this tab's memory and vanish on refresh.
                if (shot.shot_id != null) runsApi.updateShotPromptVideo(shot.shot_id, v).catch(() => {})
              }}
            />
          </code>
          {vps?.error && <ErrorText>{vps.error}</ErrorText>}

          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="mt-1 flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-foreground"
          >
            {detailsOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            รายละเอียดช็อต (motion / voice over / on-screen text)
          </button>
        </div>
      </div>

      {detailsOpen && (
        <div className="divide-y border-t text-xs">
          {([
            ["", "Motion & Description", "motion_description"],
            ["", "Voice Over", "voice_over"],
            ["", "On-Screen Text", "on_screen_text"],
            ["", "Key Message", "key_message"],
          ] as const).map(([emoji, label, key]) => {
            const val = shot[key] as string
            if (!val && !update) return null
            return (
              <div key={key} className="grid grid-cols-[130px_minmax(0,1fr)]">
                <div className="px-3 py-2 text-muted-foreground font-medium flex items-start gap-1.5 border-r bg-secondary/10">
                  <span className="shrink-0">{emoji}</span>
                  <span>{label}</span>
                </div>
                <div className="px-3 py-2 leading-relaxed whitespace-pre-line text-foreground/85">
                  <EditableText value={val} path={[...path, key]} multiline />
                </div>
              </div>
            )
          })}
          <div className="grid grid-cols-[130px_minmax(0,1fr)] bg-info/[0.03]">
            <div className="px-3 py-2 text-muted-foreground font-medium flex items-start gap-1.5 border-r bg-secondary/10">
              <span className="shrink-0">🪄</span>
              <span>Prompt Image</span>
            </div>
            <code className="px-3 py-2 leading-relaxed text-foreground/70 font-mono whitespace-pre-line">
              <EditableText value={shot.prompt_img} path={[...path, "prompt_img"]} multiline />
            </code>
          </div>
        </div>
      )}

      {shot.generated_video && (
        <div className="p-2.5 border-t bg-black/5 dark:bg-white/5">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          {/* metadata only: this card renders once per shot, and every step stays mounted
              (App hides them with display:none, which does NOT stop media loading). */}
          <video src={resolveMediaUrl(shot.generated_video)} controls preload="metadata" className="w-full max-h-52 rounded-md" />
        </div>
      )}

      <div className="px-3 pb-3">
        <details className="group">
          <summary className="cursor-pointer list-none text-2xs text-muted-foreground hover:text-foreground">
            <ImageIcon size={12} /> Image refs (Omni)
          </summary>
        <OmniRefStrip
          shotId={shot.shot_id ?? null}
          prevShotId={prevShotId}
          matchCut={matchCut}
          refetchKey={shot.prompt_video}
          onRegenerate={vidPromptGen ? regenPrompt : undefined}
          regenerating={!!vps?.loading}
          topic={topic}
          sceneId={sceneId}
          no={shot.no}
          runId={run?.id ?? null}
          generatedGallery={generatedGallery}
          menuRefs={menuRefs}
        />
        </details>
      </div>
    </div>
  )
}
