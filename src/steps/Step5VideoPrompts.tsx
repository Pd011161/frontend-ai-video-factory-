import { useEffect, useMemo, useState } from "react"
import { Film, Mic } from "lucide-react"
import { charactersApi, runsApi, stepsApi, type CharacterVoice, type StoryboardDocument } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useConfirm } from "@/hooks/useConfirm"
import { useConfigSync } from "@/contexts/ConfigSyncContext"
import { useStepStream } from "@/hooks/useStepStream"
import { useVideoPromptGenApi } from "@/hooks/useVideoPromptGenApi"
import { useReportRunning } from "@/contexts/RunningStepsContext"
import { VideoPromptGenContext } from "@/contexts/VideoPromptGenContext"
import { RefManifestProvider } from "@/contexts/RefManifestContext"
import { GenerateBtn } from "@/components/GenerateBtn"
import { PageHeader } from "@/components/PageHeader"
import { boardContent } from "@/lib/boardContent"
import { SaveDocButton } from "@/components/SaveDocButton"
import { DocVersionBar } from "@/components/DocVersionBar"
import { Section } from "@/components/Section"
import { SceneGroup } from "@/components/SceneGroup"
import { GRID_DENSITY_CLASS, GridDensitySelector, useGridDensity } from "@/components/GridDensity"
import { RunStatus, ProgressLines, ErrorBox, DoneBox } from "@/components/StepChrome"
import { JsonPanel } from "@/components/JsonPanel"
import { VideoPromptShotCard } from "@/components/VideoPromptShotCard"
import { useRefSources } from "@/hooks/useRefSources"
import { FilmstripTimeline } from "@/components/FilmstripTimeline"
import { exportStoryboardHtml } from "@/lib/htmlExport"
import { Card, CardContent } from "@/components/ui/card"

/** Step 5's own scene/shot tree — a grid of VideoPromptShotCard (image + prompt_video first-class,
 * everything else collapsed) instead of reusing Step 3's StoryboardView, which shares the exact
 * same "Storyboard" framing and full-field card v1→v2 both used for the TEXT-editing step. */
function VideoPromptBoard({ doc, topic, gridClassName }: { doc: StoryboardDocument; topic: string; gridClassName: string }) {
  // Images the ref pickers can offer instead of an upload — see useRefSources.
  const { generatedGallery, menuRefs } = useRefSources(doc)
  const totalShots = doc.scenes.reduce((n, s) => n + s.shots.length, 0)
  const doneShots = doc.scenes.reduce((n, s) => n + s.shots.filter((sh) => sh.prompt_video?.trim()).length, 0)
  return (
    <div className="rounded-xl border border-structure/25 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-card/80">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Film size={14} className="text-structure" /> Video Prompts
        </span>
        <span className="text-2xs text-muted-foreground">
          {doneShots}/{totalShots} shots มี prompt_video แล้ว
        </span>
      </div>
      <div className="p-4 space-y-5">
        {doc.scenes.map((scene, si) => (
          <SceneGroup key={scene.scene_id} sceneId={scene.scene_id} sceneName={scene.name} gridClassName={gridClassName}>
              {scene.shots.map((shot, hi) => (
                <VideoPromptShotCard
                  key={shot.no}
                  shot={shot}
                  sceneId={scene.scene_id}
                  topic={topic}
                  path={["scenes", si, "shots", hi]}
                  prevShotId={(shot.join_with_prev === "continuous" || shot.join_with_prev === "match_cut") && hi > 0 ? (scene.shots[hi - 1]?.shot_id ?? null) : null}
                  matchCut={shot.join_with_prev === "match_cut"}
                  generatedGallery={generatedGallery}
                  menuRefs={menuRefs}
                />
              ))}
          </SceneGroup>
        ))}
      </div>
    </div>
  )
}

export function Step5VideoPrompts({
  topic,
  storyboard,
  onNext,
  onSavedRefresh,
  onRegenerate,
}: {
  topic: string
  storyboard: StoryboardDocument
  onNext: (storyboard: StoryboardDocument) => void
  /** Refetch the board from the server after a save — every save mints new shot ids. */
  onSavedRefresh?: () => void
  /** Fired when a NEW generate starts (not on an edit/save): everything downstream was derived
   * from the document being replaced, so the app drops it rather than let a later step keep
   * serving results built from content that no longer exists. */
  /** Return `false` to cancel: App asks before it throws Steps N+1.. off the screen (see
   * confirmReset in App.tsx), and a cancelled generate must leave this step completely untouched. */
  onRegenerate?: () => void | boolean | Promise<boolean>
}) {
  const { run } = useRun()
  const [confirm, confirmDialog] = useConfirm()
  const { nonce: configNonce } = useConfigSync()
  const s = useStepStream()
  useReportRunning(5, s.loading)
  const [board, setBoard] = useState(storyboard)
  const [gridDensity, setGridDensity] = useGridDensity("ui.step5GridDensity")
  const [voiceOpen, setVoiceOpen] = useState(false)
  // last board handed to saveStoryboard — this step's onNext feeds storyboardWithPrompts, not the
  // `storyboard` prop, so prop identity never flips back after a save and can't clear the dirty flag
  const [savedBoard, setSavedBoard] = useState<StoryboardDocument | null>(null)
  const dirty = useMemo(
    () => boardContent(board) !== boardContent(savedBoard ?? storyboard),
    [board, savedBoard, storyboard]
  )
  // The narration voice appended to each prompt_video's Voice direction block. Read-only here: it
  // belongs to THIS RUN's character, so this step only shows what generation will use. Re-reads
  // when the run's character changes or the Character panel saves.
  const [voice, setVoice] = useState<Partial<CharacterVoice> | null>(null)
  useEffect(() => {
    if (!run?.id) return setVoice(null)
    charactersApi.forRun(run.id).then((c) => setVoice(c?.voice ?? null)).catch(() => setVoice(null))
  }, [run?.id, run?.character_id, configNonce])

  // Same stale-copy guard as Step 4 (see its comment): a same-row prop copy must not wipe the
  // prompts this step regenerated or hand-edited locally — they are already persisted per shot.
  // Different shot_ids (a deliberately loaded other version) still replace everything.
  useEffect(() => {
    setBoard((prev) => ({
      ...storyboard,
      scenes: storyboard.scenes.map((sc) => {
        const prevSc = prev.scenes.find((p) => p.scene_id === sc.scene_id)
        return {
          ...sc,
          shots: sc.shots.map((sh) => {
            const prevSh = prevSc?.shots.find((p) => p.shot_id != null && p.shot_id === sh.shot_id)
            return prevSh?.prompt_video?.trim() && prevSh.prompt_video !== sh.prompt_video
              ? { ...sh, prompt_video: prevSh.prompt_video, target_seconds: prevSh.target_seconds || sh.target_seconds }
              : sh
          }),
        }
      }),
    }))
  }, [storyboard])

  const result = s.events.find((e) => e.type === "step_result")?.data as { storyboard: StoryboardDocument | null } | undefined

  useEffect(() => {
    if (!result?.storyboard) return
    // Carry over shot_id like Step 4 — the video-prompts pydantic dump doesn't have it either.
    const withIds: StoryboardDocument = {
      ...result.storyboard,
      scenes: result.storyboard.scenes.map((sc, si) => ({
        ...sc,
        shots: sc.shots.map((sh, hi) => ({ ...sh, shot_id: board.scenes[si]?.shots[hi]?.shot_id ?? sh.shot_id })),
      })),
    }
    setBoard(withIds)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  // Forward every board change (bulk generate, per-shot "↻ Prompt รายช็อต", manual inline edits) to
  // the parent, not just the bulk generate — per-shot regen used to only update THIS component's
  // local `board`, so Step 6 (which reads the parent's separately-held `storyboardWithPrompts`
  // state) never saw it until the whole board was regenerated. Guarded on doneCount so mounting
  // with an empty board (before any prompt exists yet) doesn't prematurely unlock Step 6.
  useEffect(() => {
    if (doneCount > 0) onNext(board)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board])

  const go = async () => {
    const hasExisting = board.scenes.some((sc) => sc.shots.some((sh) => sh.prompt_video?.trim()))
    if (hasExisting) {
      const ok = await confirm({
        message: "storyboard นี้มี prompt_video อยู่แล้ว (อาจแก้มือไว้)\nการ generate ใหม่จะเขียนทับทุก shot",
        choices: [{ value: "go", label: "เขียนทับทั้งหมด", variant: "destructive" as const }],
      })
      if (!ok) return
    }
    if (hasExisting && run?.id) runsApi.logRegen(run.id, { step: "video_prompt", action: "regenerate_all" })
    onRegenerate?.()
    s.run((signal) =>
      stepsApi.videoPrompts(
        {
          topic,
          storyboard: board as unknown as Record<string, unknown>,
          run_id: run?.id ?? null,
        },
        signal
      )
    )
  }

  const vpCtx = useVideoPromptGenApi(board, topic, run?.id ?? null)

  const allShots = board.scenes.flatMap((sc) => sc.shots)
  const doneCount = allShots.filter((sh) => sh.prompt_video?.trim()).length

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
      {confirmDialog}
        <PageHeader
          icon={<Film />}
          title="Video Prompts"
          status={`${doneCount}/${allShots.length} shots มี prompt_video แล้ว`}
          actions={
            <GenerateBtn loading={s.loading} disabled={false} onClick={go} onStop={s.cancel} label="Generate Video Prompts" />
          }
          toolbar={<GridDensitySelector value={gridDensity} onChange={setGridDensity} />}
        />
        {/* Read-only: the voice is global config now (Brand / Menu ▸ Character), so this shows
            what generation will actually use instead of being a second place to set the same
            thing. Same amber-badge idiom as Script Settings' brand overrides. */}
        {/* Read-only and identical for every shot, so it costs ~200px of the fold to say something
            the user only checks once. Collapsed by default. */}
        <Section
          icon={<Mic size={13} />}
          title="Voice config"
          badge={voice ? `${voice.language} · ${voice.gender}` : undefined}
          open={voiceOpen}
          onToggle={() => setVoiceOpen((v) => !v)}
        >
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {([["Language", voice?.language], ["Voice gender", voice?.gender],
               ["Speaking pace (words/sec)", voice ? String(voice.vo_pace) : ""],
               ["Tone", voice?.tone], ["Style", voice?.style]] as const).map(([label, value], i) => (
              <div key={label} className={`text-xs space-y-1 ${i >= 3 ? "sm:col-span-2" : ""}`}>
                <span className="text-muted-foreground">{label}</span>
                <span className="block rounded bg-warning/10 px-2 py-1 text-2xs leading-snug text-warning">
                  {value || "—"}
                </span>
              </div>
            ))}
          </div>
          <p className="text-2xs text-muted-foreground">
            ใช้ค่าจาก <strong>Character config</strong> (แก้ได้ที่หน้า Brand / Menu ▸ Character) — ใช้กับทุก run ·
            prompt ที่ generate ไปแล้ว freeze ค่าเสียงไว้ ต้อง generate ใหม่ถึงจะเปลี่ยน
          </p>
        </div>
        </Section>

        <p className="text-2xs text-muted-foreground -mt-2">
          regenerate prompt_video ทุก shot — แก้ inline หรือกด ↻ Prompt รายช็อตในการ์ดได้
        </p>

        <RunStatus s={s} />
        <ProgressLines s={s} />
        {s.error && <ErrorBox>{s.error}</ErrorBox>}

        {run && (
          <SaveDocButton
            // reference inequality over-triggers on media/prompt patches; harmless — the server
            // dedupes on the text projection and answers saved:false for a no-op
            // Compared by CONTENT, not object identity: this step rebuilds `board` on every prop sync
            // and every finished render, so an identity check reported unsaved edits on a board nobody
            // had touched — and saving it changed nothing, which read as a broken button. Same text
            // projection the server dedupes on (see lib/boardContent), so the two cannot disagree.
            dirty={dirty}
            save={(force) => runsApi.saveStoryboard(run.id, board, force)}
            onSaved={() => {
              setSavedBoard(board)
              onNext(board)
              onSavedRefresh?.() // fresh shot ids — see App.refreshBoard
            }}
          />
        )}

        {/* Storyboard history, reachable from here as well as Step 3 — this step and Step 6 are
            where a bad board is usually noticed, and going back two steps to switch version was the
            only way. "โหลด" only reads a version into the page; "ใช้เวอร์ชันนี้" moves the run's
            current pointer (and its renders) with it. */}
        <DocVersionBar
          runId={run?.id ?? null}
          kind="storyboard"
          currentVersion={null}
          onLoad={(doc) => {
            setBoard(doc)
            onNext(doc)
          }}
        />

        {doneCount > 0 && <DoneBox>สร้าง Video Prompts แล้ว — {doneCount}/{allShots.length} shots</DoneBox>}

        <JsonPanel result={board} filename={`video_prompts_${board.title || topic}`} getHtml={exportStoryboardHtml} onChange={setBoard}>
          {(d) => (
            <VideoPromptGenContext.Provider value={vpCtx}>
              {/* One batched ref_manifest POST for the whole board instead of one per strip. */}
              <RefManifestProvider>
                <VideoPromptBoard doc={d} topic={topic} gridClassName={GRID_DENSITY_CLASS[gridDensity]} />
              </RefManifestProvider>
            </VideoPromptGenContext.Provider>
          )}
        </JsonPanel>

        <FilmstripTimeline
          items={board.scenes.flatMap((sc) =>
            sc.shots.map((sh) => ({
              id: `shot-vp-${sc.scene_id}-${sh.no}`,
              label: `${sc.scene_id}.${sh.no}`,
              src: sh.generated_img,
              statusColor: sh.prompt_video?.trim() ? "bg-success" : undefined,
            }))
          )}
        />
      </CardContent>
    </Card>
  )
}
