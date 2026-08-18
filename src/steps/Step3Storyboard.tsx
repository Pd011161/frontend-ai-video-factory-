import { useEffect, useState } from "react"
import { runsApi, stepsApi, type ScriptDocument, type StoryboardDocument } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useStepStream } from "@/hooks/useStepStream"
import { useReportRunning } from "@/contexts/RunningStepsContext"
import { GenerateBtn } from "@/components/GenerateBtn"
import { PageHeader } from "@/components/PageHeader"
import { LayoutList } from "lucide-react"
import { DocVersionBar } from "@/components/DocVersionBar"
import { SaveDocButton } from "@/components/SaveDocButton"
import { RunStatus, ProgressLines, ErrorBox, DoneBox } from "@/components/StepChrome"
import { JsonPanel } from "@/components/JsonPanel"
import { StoryboardView } from "@/components/StoryboardView"
import { exportStoryboardHtml } from "@/lib/htmlExport"
import { Card, CardContent } from "@/components/ui/card"


export function Step3Storyboard({
  topic,
  script,
  initialStoryboard,
  scriptVersion,
  onNext,
  onSavedRefresh,
  onRegenerate,
}: {
  topic: string
  script: ScriptDocument
  /** Which script version the run is on. A storyboard belongs to one script version, so when this
   * changes anything held here was built from different text and must be dropped. */
  scriptVersion?: number | null
  /** A storyboard already persisted for this run — shown immediately, display-only (never
   * re-fires onNext on its own). See Step2Script's initialScript for the same rationale. */
  initialStoryboard?: StoryboardDocument | null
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
  const s = useStepStream()
  useReportRunning(3, s.loading)
  const [loadedVersion, setLoadedVersion] = useState<{ version: number; storyboard: StoryboardDocument } | null>(null)
  const [edited, setEdited] = useState<StoryboardDocument | null>(null)
  /** The saved copy read back from the DB after a generate — what this step DISPLAYS. */
  const [saved, setSaved] = useState<{ version: number; storyboard: StoryboardDocument } | null>(null)

  const result = s.events.find((e) => e.type === "step_result")?.data as { storyboard: StoryboardDocument | null } | undefined

  useEffect(() => {
    if (!result?.storyboard) return
    // If this run is persisted, re-fetch the DB-backed copy so each shot carries its `shot_id`
    // (needed by Step 4/6 to persist per-shot renders) — the SSE result itself is a plain
    // pydantic dump with no DB ids yet.
    // It is kept in state, not just handed to onNext: the SSE dump also has no generated_img, so
    // rendering it made every shot show "no image / Pending" right after a generate even though
    // the save had carried the previous version's renders forward — which read as "nothing was
    // saved". The version number rides along so the history bar can show which one is current.
    if (run) {
      runsApi
        .getStoryboard(run.id)
        .then((r) => {
          setSaved({ version: r.version, storyboard: r.storyboard })
          onNext(r.storyboard)
        })
        .catch(() => onNext(result.storyboard!))
    } else {
      onNext(result.storyboard)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  // A board belongs to the script version it was broken down from. When the run moves to another
  // one — a regenerate, or activating an older script — everything held here came from different
  // text. This component stays mounted across that (App only toggles a `hidden` class), and
  // `saved`/`result` outrank the `initialStoryboard` prop App nulls out, so without this the screen
  // kept showing the previous script's board and the step looked untouched.
  useEffect(() => {
    setSaved(null)
    setLoadedVersion(null)
    setEdited(null)
    s.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptVersion])

  useEffect(() => {
    // A version loaded from history already went through /runs/{id}/storyboard/versions/{n},
    // which resolves shot_id + generated_img/video the same way the "current" endpoint does —
    // no re-fetch needed here, unlike the freshly-generated path above.
    if (loadedVersion) onNext(loadedVersion.storyboard)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedVersion])

  const go = async () => {
    if ((await onRegenerate?.()) === false) return
    setLoadedVersion(null)
    setEdited(null)
    setSaved(null)
    s.run((signal) =>
      stepsApi.storyboard({ topic, script: script as unknown as Record<string, unknown>, run_id: run?.id ?? null }, signal)
    )
  }

  const totalShots = script.parts.reduce((n, p) => n + p.scenes.length, 0)
  // `saved` first: it is the same board as `result`, only with the DB's shot ids and carried-over
  // renders attached. `result` remains the fallback for an unsaved run (no run id) and for the
  // moment between the SSE result landing and the read-back returning.
  const shownStoryboard = saved?.storyboard ?? result?.storyboard ?? loadedVersion?.storyboard ?? initialStoryboard
  const displayed = edited ?? shownStoryboard

  useEffect(() => setEdited(null), [shownStoryboard])

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        <PageHeader
          icon={<LayoutList />}
          title="Storyboard"
          status={`จากสคริปต์ "${script.title}" (${totalShots} scenes)`}
          actions={<GenerateBtn loading={s.loading} disabled={false} onClick={() => void go()} onStop={s.cancel} label="Generate Storyboard" />}
        />

        <DocVersionBar
          runId={run?.id ?? null}
          kind="storyboard"
          currentVersion={saved?.version ?? loadedVersion?.version ?? null}
          // A generate writes a new version (and prunes the oldest), so an already-open history
          // list goes stale the moment it finishes — bumping this re-reads it.
          refreshKey={saved?.version ?? 0}
          onLoad={(doc, version) => {
            // Deliberately picking a version outranks the last generate's read-back — without
            // clearing it, `saved` keeps winning in shownStoryboard below and the screen stays on
            // the board that was just superseded.
            setSaved(null)
            setEdited(null)
            setLoadedVersion({ version, storyboard: doc })
          }}
        />

        {run && (
          <SaveDocButton
            dirty={edited != null}
            save={(force) => runsApi.saveStoryboard(run.id, edited!, force)}
            onSaved={() => {
              // the saved doc becomes the working copy downstream — without this, Step 4/5 keep
              // consuming the pre-edit board from App state even though the DB now has the edit
              if (edited) onNext(edited)
              // shownStoryboard resolves saved → result → loadedVersion → initialStoryboard, and
              // the save lands in initialStoryboard (LAST). Clearing `edited` alone dropped the
              // screen back to the pre-edit generate/loaded copy — same revert Step 2 had. All
              // three higher-priority sources are superseded by the save.
              setSaved(null)
              setLoadedVersion(null)
              s.reset()
              setEdited(null)
              onSavedRefresh?.() // fresh shot ids — see App.refreshBoard
            }}
          />
        )}

        <RunStatus s={s} />
        <ProgressLines s={s} />
        {s.error && <ErrorBox>{s.error}</ErrorBox>}

        {displayed && (
          <div className="flex flex-col gap-3">
            <DoneBox>Storyboard พร้อมใช้งาน — {displayed.scenes.reduce((n, sc) => n + sc.shots.length, 0)} shots</DoneBox>
            <JsonPanel
              result={displayed}
              filename={`storyboard_${displayed.title || topic}`}
              getHtml={exportStoryboardHtml}
              onChange={setEdited}
            >
              {(d) => <StoryboardView doc={d} />}
            </JsonPanel>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
