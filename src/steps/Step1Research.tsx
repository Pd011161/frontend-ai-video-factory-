import { useEffect, useState } from "react"
import { FlaskConical, Search, X } from "lucide-react"
import { runsApi, stepsApi, type ResearchResult, type ScriptConfig } from "@/lib/api"
import { SaveDocButton } from "@/components/SaveDocButton"
import { useRun } from "@/contexts/RunContext"
import { useStepStream } from "@/hooks/useStepStream"
import { useReportRunning } from "@/contexts/RunningStepsContext"
import { GenerateBtn } from "@/components/GenerateBtn"
import { PageHeader } from "@/components/PageHeader"
import { RunStatus, ProgressLines, ErrorBox, DoneBox } from "@/components/StepChrome"
import { JsonPanel } from "@/components/JsonPanel"
import { SourcesPanel, type VideoRef } from "@/components/SourcesPanel"
import { AnalysisPanel, type AnalysisVideo } from "@/components/AnalysisPanel"
import { SynthesisCard } from "@/components/SynthesisCard"
import { exportResearchHtml } from "@/lib/htmlExport"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

/** Reconstructs the same live-streaming preview state v1's useStepStream tracked
 * (refs/analysisVideos/synthesis) from v2's generic SseEvent log — the backend already emits the
 * identical "references"/"analyzing"/"analyzed"/"result" events v1 relied on, v2's frontend just
 * never read them before. */
function useLiveResearchPreview(events: { type: string; [k: string]: unknown }[]) {
  let refs: VideoRef[] = []
  let synthesis = ""
  const videoStatus = new Map<number, "pending" | "done" | "error">()
  let analyzingVideos: VideoRef[] = []
  let autoMaster: { url: string; title: string; reason: string } | null = null

  for (const ev of events) {
    if (ev.type === "references") refs = ev.videos as VideoRef[]
    if (ev.type === "analyzing") {
      analyzingVideos = ev.videos as VideoRef[]
      videoStatus.clear()
      analyzingVideos.forEach((_, i) => videoStatus.set(i, "pending"))
    }
    if (ev.type === "analyzed") videoStatus.set(ev.index as number, ev.success ? "done" : "error")
    if (ev.type === "result") synthesis = String(ev.content ?? "")
    // AI-suggested master reference (when the user didn't hand-pick one) — see nodes.py's synthesize().
    if (ev.type === "master_suggested") {
      autoMaster = { url: String(ev.url ?? ""), title: String(ev.title ?? ""), reason: String(ev.reason ?? "") }
    }
  }

  const analysisVideos: AnalysisVideo[] = analyzingVideos.map((v, i) => ({ ...v, status: videoStatus.get(i) ?? "pending" }))
  return { refs, analysisVideos, synthesis, autoMaster }
}

export function Step1Research({
  onNext,
  onRegenerate,
  initialResearch,
}: {
  onNext: (result: ResearchResult) => void
  /** Fired when a NEW research run starts — every downstream document was derived from the
   * research being replaced, so the app drops them rather than let Steps 2-7 keep serving a script
   * and clips built from sources that no longer exist. Same contract as Step 2/3/5.
   *
   * Deliberately NOT fired when the user saves an inline edit: tweaking a sentence of the synthesis
   * should not throw away a finished script. */
  /** Return `false` to cancel: App asks before it throws Steps N+1.. off the screen (see
   * confirmReset in App.tsx), and a cancelled generate must leave this step completely untouched. */
  onRegenerate?: () => void | boolean | Promise<boolean>
  /** Research already persisted for this run (e.g. loaded when the user picks an existing run) —
   * shown immediately, display-only. See Step2Script's initialScript for the same rationale. */
  initialResearch?: ResearchResult | null
}) {
  const { run } = useRun()
  const s = useStepStream()
  useReportRunning(1, s.loading)
  const [topic, setTopic] = useState(initialResearch?.topic ?? "")
  const [edited, setEdited] = useState<ResearchResult | null>(null)

  useEffect(() => {
    if (initialResearch) setTopic(initialResearch.topic)
  }, [initialResearch])

  const result = (s.events.find((e) => e.type === "step_result")?.data as ResearchResult | undefined) ?? undefined
  const shown = result ?? initialResearch ?? undefined
  const data = edited ?? shown
  const live = useLiveResearchPreview(s.events)

  useEffect(() => setEdited(null), [shown])
  const [resultMasterUrl, setResultMasterUrl] = useState("")
  // Pre-select the AI-suggested master (if any) so the user sees/can override it with one click,
  // instead of having to notice the suggestion and manually re-pick the same video.
  useEffect(() => setResultMasterUrl(live.autoMaster?.url ?? ""), [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  // Only a freshly-GENERATED result advances the pipeline (unlocks + jumps to Step 2), matching
  // v1's separation of "save downstream" from navigation — editing a field afterwards (`edited`)
  // must not re-trigger onStep(2) and yank the user away from the step they're still editing.
  useEffect(() => {
    if (result) onNext(result)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  // Rough duration/episode plan set BEFORE research runs — for topics that already have a fixed
  // episode count & length (a known series format), so Synthesis scopes its content to that budget
  // instead of gathering freely and forcing Script to pad/compress it later (duration drift).
  const [customDuration, setCustomDuration] = useState(false)
  const [parts, setParts] = useState(1)
  const [durMin, setDurMin] = useState("06:00")
  const [durMax, setDurMax] = useState("06:30")
  const researchScriptConfig = (): Partial<ScriptConfig> | null =>
    customDuration ? { duration_mode: "custom", parts, duration_per_part: `${durMin}-${durMax}` } : null

  const go = async (reuseReferences?: { title: string; url: string }[], masterUrlArg?: string) => {
    if (!topic.trim()) return
    // Ask FIRST, and touch nothing before the answer — backing out of the dialog used to still
    // clear the user's inline synthesis edit.
    if ((await onRegenerate?.()) === false) return
    setEdited(null)
    s.run((signal) =>
      stepsApi.research(
        {
          topic: topic.trim(),
          run_id: run?.id ?? null,
          reuse_references: reuseReferences ?? null,
          master_url: masterUrlArg ?? null,
          script_config: researchScriptConfig(),
        },
        signal
      )
    )
  }

  const existingRefs = initialResearch?.references?.filter((r) => r.url.trim()) ?? []

  // Manual source control — paste your own YouTube links (mix freely with the run's existing
  // refs) and optionally mark ONE as the MASTER: the synthesized tutorial builds its core method
  // from that video specifically, using the others only for supplementary tips.
  const [manualUrls, setManualUrls] = useState<{ title: string; url: string }[]>([])
  const [masterUrl, setMasterUrl] = useState("")
  const [newUrl, setNewUrl] = useState("")

  const addUrl = () => {
    const url = newUrl.trim()
    if (!url || manualUrls.some((u) => u.url === url)) return
    setManualUrls((prev) => [...prev, { title: "", url }])
    setNewUrl("")
  }
  const removeUrl = (url: string) => {
    setManualUrls((prev) => prev.filter((u) => u.url !== url))
    if (masterUrl === url) setMasterUrl("")
  }
  const loadExistingRefs = () => setManualUrls(existingRefs.map((r) => ({ title: r.title, url: r.url })))
  const analyzeManual = () => {
    if (manualUrls.length === 0) return
    void go(manualUrls, masterUrl || undefined)
  }

  return (
    <div className="flex flex-col gap-0">
    <PageHeader icon={<FlaskConical />} title="Research" status="ค้นคว้าหัวข้อ + แหล่งอ้างอิง ก่อนเขียนสคริปต์" />
    <Card>
      <CardContent className="pt-6">
        {/* Split-pane (layout analysis doc, Phase 2): left = topic + manual-source setup, right =
           live/finished research output — so results sit BESIDE the setup instead of below it,
           no more scrolling past the whole input form to see what came back. Stacks to one column
           under lg (setup first, output below) — same as before on narrow screens. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              <Input
                className="flex-1"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void go()}
                placeholder="ป้อนหัวข้อในการวิจัย เช่น วิธีทำผัดกะเพรา..."
                disabled={s.loading}
              />
              <GenerateBtn loading={s.loading} disabled={!topic.trim()} onClick={() => void go()} onStop={s.cancel} />
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <label className="flex items-center gap-1.5 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={customDuration}
                  disabled={s.loading}
                  onChange={(e) => setCustomDuration(e.target.checked)}
                />
                กำหนดจำนวนตอน/ความยาวต่อตอนไว้ล่วงหน้า (เช่น ซีรีส์ที่รู้จำนวนตอนแล้ว)
              </label>
              {customDuration && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-2xs text-muted-foreground">จำนวนตอน</span>
                    <Input
                      type="number"
                      min={1}
                      className="h-8 text-xs"
                      value={parts}
                      disabled={s.loading}
                      onChange={(e) => setParts(Number(e.target.value) || 1)}
                    />
                  </label>
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="text-2xs text-muted-foreground">ความยาวต่อตอน (mm:ss - mm:ss)</span>
                    <div className="flex items-center gap-1.5">
                      <Input className="h-8 text-xs" value={durMin} disabled={s.loading} onChange={(e) => setDurMin(e.target.value)} />
                      <span className="text-muted-foreground">–</span>
                      <Input className="h-8 text-xs" value={durMax} disabled={s.loading} onChange={(e) => setDurMax(e.target.value)} />
                    </div>
                  </label>
                </div>
              )}
              {customDuration && (
                <p className="text-2xs text-muted-foreground">
                  ระบบจะสังเคราะห์เนื้อหาให้พอดีกับกรอบเวลานี้ตั้งแต่ขั้น Research — ไม่เก็บเนื้อหามาเกินจำเป็นแล้วค่อยตัด/เติมทีหลังตอนเขียน Script
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium">แหล่งอ้างอิงเอง — ระบุ YouTube link เอง หรือใช้ของเดิม แล้วเลือก Master ได้ (ไม่บังคับ)</span>
                {existingRefs.length > 0 && (
                  <button
                    type="button"
                    disabled={s.loading}
                    onClick={loadExistingRefs}
                    className="text-2xs text-primary underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    โหลด source link เดิม ({existingRefs.length})
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <Input
                  className="h-8 flex-1 text-xs"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      addUrl()
                    }
                  }}
                  placeholder="วาง YouTube link ที่นี่..."
                  disabled={s.loading}
                />
                <Button type="button" variant="outline" size="sm" disabled={s.loading || !newUrl.trim()} onClick={addUrl}>
                  + เพิ่ม
                </Button>
              </div>

              {manualUrls.length > 0 && (
                <div className="space-y-1">
                  {manualUrls.map((u) => (
                    <div key={u.url} className="flex items-center gap-2 rounded border px-2 py-1 text-xs">
                      <label
                        className="flex shrink-0 items-center gap-1"
                        title='ตั้งเป็น Master — AI จะยึดคลิปนี้เป็นหลัก แล้วเสริมทริค/คำแนะนำจากคลิปอื่นเข้ามาประยุกต์'
                      >
                        <input
                          type="radio"
                          name="master-video"
                          checked={masterUrl === u.url}
                          onChange={() => setMasterUrl(u.url)}
                          disabled={s.loading}
                        />
                        Master
                      </label>
                      <span className="flex-1 truncate" title={u.url}>
                        {u.title || u.url}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeUrl(u.url)}
                        disabled={s.loading}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  {masterUrl && (
                    <button
                      type="button"
                      disabled={s.loading}
                      onClick={() => setMasterUrl("")}
                      className="text-2xs text-muted-foreground underline-offset-2 hover:underline"
                    >
                      ล้างการเลือก Master
                    </button>
                  )}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={s.loading || manualUrls.length === 0 || !topic.trim()}
                onClick={analyzeManual}
              >
                <Search size={13} />
                วิเคราะห์วิดีโอที่เลือก ({manualUrls.length}){masterUrl && " — มี Master"}
              </Button>
            </div>

            <RunStatus s={s} />
            <ProgressLines s={s} />
            {s.error && <ErrorBox>{s.error}</ErrorBox>}
          </div>

          <div className="flex flex-col gap-3 min-w-0">
            {/* Gated on `!result` (this run's FRESH generation), not `!data` — `data` falls back to
               `initialResearch` (a previously persisted result for this run), which stays truthy for
               the run's whole duration when regenerating on a run that already has research. Gating
               on `data` hid this entire live view (per-video analyzing status, streaming synthesis)
               during every regenerate-on-existing-run, showing only the generic RunStatus/ProgressLines
               text instead — exactly the "log ไม่ครบเหมือนตอนสร้างใหม่" bug. */}
            {!result && live.refs.length > 0 && <SourcesPanel refs={live.refs} />}
            {!result && live.analysisVideos.length > 0 && <AnalysisPanel videos={live.analysisVideos} />}
            {!result && live.synthesis && <SynthesisCard content={live.synthesis} />}

            {data && (
              <div className="flex flex-col gap-3">
                <DoneBox>ค้นคว้าเสร็จสิ้น — หัวข้อ: {data.topic}</DoneBox>

                {run && (
                  <SaveDocButton
                    dirty={edited != null}
                    save={() => runsApi.saveResearch(run.id, edited!)}
                    onSaved={() => {
                      // the saved doc becomes the working copy — Step 2's synthesis otherwise stays pre-edit
                      if (edited) onNext(edited)
                      setEdited(null)
                    }}
                  />
                )}

                {data.pacing && (
                  <p className="text-xs text-muted-foreground">
                    ⏱{" "}
                    {data.pacing.from_master
                      ? "อ้างอิงจังหวะเวลาจากวิดีโอ Master โดยตรง — "
                      : `อ้างอิงจังหวะเวลาเฉลี่ยจาก ${data.pacing.video_count} วิดีโอ — `}
                    {Math.floor(data.pacing.avg_duration_seconds / 60)}:{String(data.pacing.avg_duration_seconds % 60).padStart(2, "0")} นาที
                    {data.pacing.from_master ? "" : " ต่อวิดีโอ"} (ใช้กำหนด "ตามต้นฉบับ" ได้ใน Script settings ขั้นต่อไป)
                  </p>
                )}

                {(data.voice_samples?.length ?? 0) > 0 && (
                  <div className="rounded-md border bg-secondary/10 p-2 text-xs text-muted-foreground">
                    <p className="mb-1 font-medium">🎙 ตัวอย่างน้ำเสียงจริงจากวิดีโออ้างอิง (ใช้กำหนดโทนของ script ขั้นต่อไป):</p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {data.voice_samples!.map((q, i) => (
                        <li key={i} className="italic">
                          "{q}"
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(data.references?.length ?? 0) > 1 && (
                  <div className="space-y-1.5 rounded-md border p-3">
                    <p className="text-xs font-medium">
                      เลือก Master จากวิดีโอที่วิเคราะห์แล้ว — AI จะยึดคลิปนี้เป็นสูตร/วิธีทำหลักทั้งหมด แล้วเสริมทริคเล็กๆ
                      น้อยๆ จากคลิปอื่นแทนการผสมสูตรจากหลายคลิปเอง
                    </p>
                    {live.autoMaster && (
                      <p className="text-2xs text-primary">
                        🎯 AI แนะนำอัตโนมัติ: {live.autoMaster.title || live.autoMaster.url}
                        {live.autoMaster.reason && ` — ${live.autoMaster.reason}`} (เลือกวิดีโออื่นแทนได้ถ้าไม่เห็นด้วย)
                      </p>
                    )}
                    <div className="space-y-1">
                      {data.references.map((r) => (
                        <label key={r.url} className="flex items-center gap-2 text-xs">
                          <input
                            type="radio"
                            name="result-master-video"
                            checked={resultMasterUrl === r.url}
                            disabled={s.loading}
                            onChange={() => setResultMasterUrl(r.url)}
                          />
                          <span className="truncate" title={r.url}>
                            {r.title || r.url}
                          </span>
                        </label>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={s.loading || !resultMasterUrl}
                      onClick={() => void go(data.references, resultMasterUrl)}
                    >
                      <Search size={13} />
                      สังเคราะห์ใหม่โดยใช้ Master ที่เลือก
                    </Button>
                  </div>
                )}

                {(data.presentation_notes?.length ?? 0) > 0 && (
                  <div className="rounded-md border bg-secondary/10 p-2 text-xs text-muted-foreground">
                    <p className="mb-1 font-medium">🎬 การดำเนินรายการจากวิดีโออ้างอิง (จังหวะ/การเปิด-ปิด/เทคนิคดึงความสนใจ — ใช้กำหนด hook และจังหวะของ script):</p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {data.presentation_notes!.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <JsonPanel
                  result={data}
                  filename={`research_${data.topic}`}
                  getHtml={exportResearchHtml}
                  onChange={(d) => setEdited(d)}
                >
                  {(d) => (
                    <div className="flex flex-col gap-3">
                      {(d.references?.length ?? 0) > 0 && <SourcesPanel refs={d.references} path={["references"]} />}
                      <SynthesisCard content={d.synthesis ?? ""} path={["synthesis"]} />
                    </div>
                  )}
                </JsonPanel>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
    </div>
  )
}
