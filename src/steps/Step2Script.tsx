import { useEffect, useRef, useState } from "react"
import { brandsApi, charactersApi, runsApi, stepsApi, type Brand, type ResearchPacing, type ScriptConfig, type ScriptDocument, type StoryboardDocument } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useConfigSync } from "@/contexts/ConfigSyncContext"
import { useStepStream } from "@/hooks/useStepStream"
import { useReportRunning } from "@/contexts/RunningStepsContext"
import { GenerateBtn } from "@/components/GenerateBtn"
import { PageHeader } from "@/components/PageHeader"
import { ScrollText } from "lucide-react"
import { DocVersionBar } from "@/components/DocVersionBar"
import { SaveDocButton } from "@/components/SaveDocButton"
import { ScriptSettings, DEFAULT_SCRIPT_CONFIG } from "@/components/ScriptSettings"
import { RunStatus, ProgressLines, ErrorBox, DoneBox } from "@/components/StepChrome"
import { JsonPanel } from "@/components/JsonPanel"
import { ScriptDocView } from "@/components/ScriptDocView"
import { exportScriptHtml } from "@/lib/htmlExport"
import { Card, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"

export function Step2Script({
  topic,
  synthesis,
  initialScript,
  initialScriptConfig,
  scriptCleared,
  pacing,
  voiceSamples,
  presentationNotes,
  onNext,
  onRegenerate,
  onScriptVersionActivated,
}: {
  topic: string
  synthesis: string
  /** A script already persisted for this run (e.g. loaded when the user picks an existing run) —
   * shown immediately without requiring a fresh generate/history-load click. Display-only: it
   * never re-fires onNext, so re-selecting the same run doesn't loop the step forward. */
  initialScript?: ScriptDocument | null
  /** The script_config persisted with the run's current script. Hydrated into the panel once per
   * run so a save sends back the run's REAL knobs — the panel used to send its defaults, which
   * defeated the server's no-op guard: a save with unchanged text still minted a version, and a
   * new script version detaches the storyboard. */
  initialScriptConfig?: Record<string, unknown> | null
  /** App threw this run's script off the screen (research re-run). Turns on the "it is still in the
   * database, recover it from the version bar" hint — the only pointer back. */
  scriptCleared?: boolean
  /** Research's pacing summary (Step 1) — feeds ScriptSettings' duration_mode="source" option. */
  pacing?: ResearchPacing | null
  /** Real host-voice quotes from research's reference videos — grounds the generated voice_over's
   * tone in an actual cooking video instead of only the prompt's fixed generic example. */
  voiceSamples?: string[]
  /** How the reference videos' hosts run the show — grounds the generated hook/pacing/open-loop
   * craft in what real reference videos on this topic actually do. */
  presentationNotes?: string[]
  onNext: (doc: ScriptDocument) => void
  /** Fired when a NEW generate starts (not on an edit/save): everything downstream was derived
   * from the script being replaced, so the app drops it rather than let a later step keep serving
   * a document built from text that no longer exists. */
  /** Return `false` to cancel: App asks before it throws Steps N+1.. off the screen (see
   * confirmReset in App.tsx), and a cancelled generate must leave this step completely untouched. */
  onRegenerate?: () => void | boolean | Promise<boolean>
  /** The user switched the run to an older script version. The server moved the storyboard with it
   * (a board belongs to one script version) — `storyboard` is that script's own, or null when it
   * was never broken down. */
  onScriptVersionActivated?: (version: number, storyboard: StoryboardDocument | null) => void
}) {
  const { run } = useRun()
  const { nonce: configNonce } = useConfigSync()
  const s = useStepStream()
  useReportRunning(2, s.loading)
  const [synthesisText, setSynthesisText] = useState(synthesis)
  const [loadedVersion, setLoadedVersion] = useState<{ version: number; script: ScriptDocument } | null>(null)
  const [scriptConfig, setScriptConfig] = useState<ScriptConfig>(DEFAULT_SCRIPT_CONFIG)
  const [edited, setEdited] = useState<ScriptDocument | null>(null)
  const [savedVersion, setSavedVersion] = useState(0)   // bumps DocVersionBar's refreshKey after a save
  // The run's active brand, only so Script Settings can show which of its four look fields the
  // brand will override. `configNonce` re-reads it after BrandPanel saves.
  const [brand, setBrand] = useState<Brand | null>(null)

  useEffect(() => setSynthesisText(synthesis), [synthesis])

  // Hydrate the settings panel from the run's persisted config, once per run (keyed on the object
  // arriving, not deep-compared: App refetches it only on run switch). Merged over the defaults so
  // fields added after the config was saved keep their default.
  const hydratedConfigRun = useRef<string | null>(null)
  useEffect(() => {
    if (!initialScriptConfig || !run?.id || hydratedConfigRun.current === run.id) return
    hydratedConfigRun.current = run.id
    setScriptConfig((c) => ({ ...c, ...(initialScriptConfig as Partial<ScriptConfig>) }))
  }, [initialScriptConfig, run?.id])

  // A new synthesis means this step's INPUT changed underneath it, so the script shown here was
  // written from research that no longer exists. `s.reset()` is what clears it: the displayed
  // script comes from the last run's events (`generated` below), which nothing else touches until
  // the next generate — App clearing its own `script` is not enough to make it disappear.
  //
  // Skipped on the first render, where `synthesis` merely arrived (picking a run loads its
  // research and its script together); only a CHANGE means the input moved. Step 3 needs no such
  // guard because its `scriptVersion` starts null and the effect is a no-op on mount.
  const seenSynthesis = useRef<string | null>(null)
  useEffect(() => {
    if (seenSynthesis.current !== null && seenSynthesis.current !== synthesis) {
      setLoadedVersion(null)
      setEdited(null)
      s.reset()
    }
    seenSynthesis.current = synthesis
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synthesis])

  useEffect(() => {
    if (!run?.brand_id) {
      setBrand(null)
      return
    }
    brandsApi.get(run.brand_id).then(setBrand).catch(() => setBrand(null))
  }, [run?.brand_id, configNonce])

  // THIS RUN's character, shown read-only in Script Settings — its own, or the default one when it
  // never chose. Keyed on run.character_id as well as configNonce, so switching the run's character
  // (here or on the Runs page) updates the preview without a reload.
  const [character, setCharacter] = useState<{ name: string; description: string } | null>(null)
  useEffect(() => {
    if (!run?.id) return setCharacter(null)
    charactersApi.forRun(run.id).then(setCharacter).catch(() => setCharacter(null))
  }, [run?.id, run?.character_id, configNonce])

  // The run's type IS the category. Keyed on run.type (not run.id) so editing it on the Runs page
  // takes effect here without a reload — the chips are read-only whenever this fires, so there is
  // no user edit to stomp on. Only "" (never typed) has nothing to inherit; the chips unlock there
  // and the config default stands. Nothing here writes back to the run.
  //
  // The backend reads run.type on its own now (_merge_script_config), so this is what the panel
  // DISPLAYS rather than the only way the value travels — a run typed on the Runs page reaches
  // every step even if this step is never opened.
  useEffect(() => {
    const t = run?.type
    if (t === "food" || t === "drink" || t === "other") setScriptConfig((c) => ({ ...c, category: t }))
  }, [run?.type])

  const generated = s.events.find((e) => e.type === "step_result")?.data as { script: ScriptDocument | null } | undefined
  const activeScript = generated?.script ?? loadedVersion?.script
  const script = activeScript ?? initialScript
  const shown = edited ?? script

  useEffect(() => setEdited(null), [script])

  // Only a freshly-generated/loaded script advances the pipeline — editing it afterwards (`edited`)
  // must not re-fire onNext, same rationale as Step1Research's result/edited split.
  useEffect(() => {
    if (activeScript) onNext(activeScript)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScript])

  const go = async () => {
    if (!synthesisText.trim()) return
    if ((await onRegenerate?.()) === false) return
    if (script && run?.id) runsApi.logRegen(run.id, { step: "script", action: "regenerate" })
    setLoadedVersion(null)
    s.run((signal) =>
      stepsApi.script(
        {
          topic,
          synthesis: synthesisText.trim(),
          run_id: run?.id ?? null,
          // "source" mode's numbers are derived HERE, from the live pacing, not stored in the form.
          // They used to be copied into scriptConfig when the mode button was clicked, so a later
          // research run left the panel showing one figure while the request carried another.
          script_config: {
            ...scriptConfig,
            source_avg_duration_seconds:
              scriptConfig.duration_mode === "source" ? pacing?.avg_duration_seconds ?? 0 : 0,
            source_phase_pct: scriptConfig.duration_mode === "source" ? pacing?.phase_pct ?? {} : {},
          },
          voice_samples: voiceSamples ?? [],
          presentation_notes: presentationNotes ?? [],
        },
        signal
      )
    )
  }

  return (
    <Card>
      <CardContent className="pt-6">
        {/* Split-pane (layout analysis doc, Phase 2): left = synthesis input + voice/tone settings,
           right = the generated script, scrollable side by side instead of stacked. Stacks to one
           column under lg. */}
        <PageHeader icon={<ScrollText />} title="Script" status="เขียนสคริปต์จาก synthesis — ปรับตั้งค่าซ้ายมือ ผลอยู่ขวา" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-4">
            <div>
              <label className="mb-1.5 block text-xs text-muted-foreground">Synthesis (จาก Step 1 หรือแก้ไขเอง)</label>
              <Textarea rows={8} value={synthesisText} onChange={(e) => setSynthesisText(e.target.value)} disabled={s.loading} />
            </div>

            <ScriptSettings config={scriptConfig} onChange={setScriptConfig} disabled={s.loading} pacing={pacing}
                            brand={brand} character={character} runType={run?.type} />

            <div className="flex justify-end">
              <GenerateBtn loading={s.loading} disabled={!synthesisText.trim()} onClick={() => void go()} onStop={s.cancel} label="Generate Script" />
            </div>

            <DocVersionBar
              runId={run?.id ?? null}
              kind="script"
              refreshKey={savedVersion}
              currentVersion={generated?.script ? null : loadedVersion?.version ?? null}
              onLoad={(doc, version) => setLoadedVersion({ version, script: doc })}
              onActivate={(version, _doc, storyboard) => onScriptVersionActivated?.(version, storyboard)}
            />

            {run && (
              <SaveDocButton
                dirty={edited != null}
                save={() => runsApi.saveScript(run.id, edited!, scriptConfig as unknown as Record<string, unknown>)}
                onSaved={(v) => {
                  // the saved script becomes the working copy — Step 3 otherwise keeps the pre-edit one
                  if (edited) onNext(edited)
                  // The displayed doc resolves generated → loadedVersion → initialScript, and the
                  // save lands in initialScript (LAST). Clearing `edited` alone dropped the screen
                  // back to the pre-edit generate result still sitting in the stream — the page
                  // looked like it reverted while the DB had the edit. Both higher-priority
                  // sources are superseded by the save, so clear them too.
                  setLoadedVersion(null)
                  s.reset()
                  setEdited(null)
                  setSavedVersion(v)
                }}
              />
            )}

            <RunStatus s={s} />
            <ProgressLines s={s} />
            {s.error && <ErrorBox>{s.error}</ErrorBox>}
          </div>

          <div className="min-w-0">
            {/* The one place that says where the old script went. Re-running research (or editing
                the synthesis) blanks this column on purpose — nothing is deleted server-side, but
                until now nothing on screen pointed at the version bar that brings it back.
                App owns the flag because App is what cleared it: a Step-2-local signal keyed on the
                synthesis changing misses the case that needs the hint most — research that fails or
                is cancelled AFTER the reset, where the script is gone but the synthesis never
                moved. An inline synthesis edit does not set it (App keeps its copy, `shown` stays
                filled) and a brand-new run never sets it either. */}
            {!shown && scriptCleared && (
              <div className="rounded-md border border-info/30 bg-info/10 px-3 py-2 text-xs leading-relaxed text-info">
                ต้นทาง (research / synthesis) เปลี่ยน จึงล้างสคริปต์ในหน้านี้ — <strong>สคริปต์เดิมยังอยู่ในฐานข้อมูล</strong>{" "}
                เปิด “ประวัติเวอร์ชัน” ทางซ้ายแล้วกด “ใช้เวอร์ชันนี้” เพื่อกู้คืน (จะได้ storyboard ของสคริปต์นั้นกลับมาด้วย)
              </div>
            )}
            {shown && (
              <div className="flex flex-col gap-3">
                <DoneBox>สคริปต์พร้อมใช้งาน — {shown.title}</DoneBox>
                <JsonPanel result={shown} filename={`script_${shown.title || topic}`} getHtml={exportScriptHtml} onChange={setEdited}>
                  {(d) => <ScriptDocView doc={d} rawMarkdown="" />}
                </JsonPanel>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
