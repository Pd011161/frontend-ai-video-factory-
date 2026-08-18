import { useCallback, useEffect, useRef, useState } from "react"
import {
  AlertTriangle,
  Check,
  Clapperboard,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  Radar,
  Sparkles,
  Sun,
  X,
} from "lucide-react"
import { RunProvider, useRun } from "@/contexts/RunContext"
import { RunningStepsContext, type ReportRunning } from "@/contexts/RunningStepsContext"
import { StepDoneContext, type ReportDone } from "@/contexts/StepDoneContext"
import { useDarkMode } from "@/hooks/useDarkMode"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Step1Research } from "@/steps/Step1Research"
import { Step2Script } from "@/steps/Step2Script"
import { Step3Storyboard } from "@/steps/Step3Storyboard"
import { Step4Images } from "@/steps/Step4Images"
import { Step5VideoPrompts } from "@/steps/Step5VideoPrompts"
import { Step6Video } from "@/steps/Step6Video"
import { Step7Merge } from "@/steps/Step7Merge"
import { ManagePanel } from "@/panels/ManagePanel"
import { IntroCreditPanel } from "@/panels/IntroCreditPanel"
import { RunsPanel } from "@/panels/RunsPanel"
import { UsageReportPanel } from "@/panels/UsageReportPanel"
import { PromptsPanel } from "@/panels/PromptsPanel"
import { DirectorsPanel } from "@/panels/DirectorsPanel"
import { RunPicker } from "@/components/RunPicker"
import { useConfirm } from "@/hooks/useConfirm"
import { ErrorText } from "@/components/StepChrome"
import { ImageLightbox } from "@/components/ImageLightbox"
import { LightboxContext, type LightboxItem } from "@/contexts/LightboxContext"
import { ConfigSyncContext } from "@/contexts/ConfigSyncContext"
import { cn } from "@/lib/utils"
import { runsApi, type ResearchResult, type ScriptDocument, type StoryboardDocument } from "@/lib/api"

function RunBar({ anyRunning }: { anyRunning: boolean }) {
  const { run, creating, error, createRun, clearRun } = useRun()
  const [topic, setTopic] = useState("")

  if (run) {
    return (
      <div className="flex items-center gap-2">
        <div className="hidden sm:block text-right leading-tight">
          <div className="text-2xs uppercase tracking-wide text-muted-foreground">Run</div>
          <div className="text-sm font-semibold truncate max-w-[220px]">{run.title || run.topic}</div>
        </div>
        {/* RunPicker is what actually switches runs. This button only DESELECTS, dropping you back
            to the create-a-run form — it was labelled "เปลี่ยน run", which is what the picker
            beside it does, so the two read as duplicates and the label was simply wrong. */}
        <RunPicker disabled={anyRunning} />
        <Button
          variant="ghost"
          size="sm"
          disabled={anyRunning}
          onClick={clearRun}
          title={
            anyRunning
              ? "มีขั้นตอนกำลังรันอยู่ — ออกจาก run ตอนนี้จะทำให้งานที่รันอยู่หยุดกลางคัน"
              : "ล้างการเลือก กลับไปหน้าสร้าง run ใหม่ (ไม่ลบข้อมูล)"
          }
        >
          ออกจาก run
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Input
          className="h-8 w-52"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && topic.trim() && createRun(topic.trim())}
          placeholder="เช่น วิธีทำผัดกะเพรา"
          disabled={creating}
        />
        <Button size="sm" disabled={creating || !topic.trim()} onClick={() => createRun(topic.trim())}>
          {creating ? "กำลังสร้าง..." : "สร้าง Run"}
        </Button>
        <RunPicker disabled={creating} />
      </div>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  )
}

type View = "pipeline" | "runs" | "manage" | "bumpers" | "usage" | "prompts" | "directors"

const PIPELINE_STEPS = [
  { n: 1, label: "Research" },
  { n: 2, label: "Script" },
  { n: 3, label: "Storyboard" },
  { n: 4, label: "Images" },
  { n: 5, label: "Video Prompts" },
  { n: 6, label: "Video" },
  { n: 7, label: "Merge" },
] as const

function StepStatusDot({ state }: { state: "done" | "active" | "idle" | "running" }) {
  if (state === "running") return <Loader2 size={11} className="shrink-0 animate-spin text-info" />
  return (
    <span
      className={cn(
        "inline-block h-2.5 w-2.5 shrink-0 rounded-full",
        state === "active" && "bg-primary animate-pulse",
        state === "done" && "bg-primary/25",
        state === "idle" && "bg-secondary"
      )}
    />
  )
}

const NAV_ITEMS: { key: View; label: string; short: string }[] = [
  { key: "pipeline", label: "Pipeline", short: "P" },
  { key: "runs", label: "Runs", short: "R" },
  { key: "manage", label: "Brand / Menu", short: "B" },
  { key: "bumpers", label: "Intro / End credit", short: "I" },
  { key: "prompts", label: "Prompt Templates", short: "T" },
  { key: "directors", label: "Directors", short: "D" },
  { key: "usage", label: "Usage Report", short: "U" },
]

function Sidebar({
  view,
  onView,
  step,
  onStep,
  stepEnabled,
  runningSteps,
  doneSteps,
  collapsed,
  onToggleCollapsed,
}: {
  view: View
  onView: (v: View) => void
  step: number
  onStep: (n: number) => void
  stepEnabled: (n: number) => boolean
  runningSteps: Record<number, boolean>
  doneSteps: Record<number, boolean>
  collapsed: boolean
  onToggleCollapsed: () => void
}) {
  return (
    <aside
      className={cn(
        "shrink-0 border-r bg-card/70 flex flex-col overflow-y-auto transition-[width] duration-150",
        collapsed ? "w-14" : "w-56"
      )}
    >
      <div className={cn("flex items-center border-b p-2", collapsed ? "justify-center" : "justify-end")}>
        <button
          onClick={onToggleCollapsed}
          title={collapsed ? "ขยาย sidebar" : "พับ sidebar"}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
        >
          {collapsed ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
        </button>
      </div>

      <nav className="p-2 flex flex-col gap-1">
        {NAV_ITEMS.map((it) => (
          <button
            key={it.key}
            onClick={() => onView(it.key)}
            title={collapsed ? it.label : undefined}
            className={cn(
              "rounded-md text-sm font-medium transition-colors",
              collapsed ? "flex h-9 w-9 items-center justify-center mx-auto text-xs" : "text-left px-3 py-2",
              view === it.key
                ? "bg-primary/10 text-primary shadow-[inset_2px_0_0_hsl(var(--primary))]"
                : "text-muted-foreground hover:bg-secondary/40"
            )}
          >
            {collapsed ? it.short : it.label}
          </button>
        ))}
      </nav>

      {view === "pipeline" && (
        <>
          {!collapsed && (
            <div className="px-3 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Steps
            </div>
          )}
          <div className={cn("flex flex-col gap-0.5 pb-3", collapsed ? "px-2 pt-1" : "px-3")}>
            {PIPELINE_STEPS.map((st) => {
              const enabled = stepEnabled(st.n)
              const running = !!runningSteps[st.n]
              // "done" means the step produced its output — NOT that it is reachable. `enabled` is
              // `n <= unlocked`, so the old expression marked every earlier step (and the one you
              // had just arrived at) complete before any work happened. See StepDoneContext.
              const dotState = running ? "running" : step === st.n ? "active" : doneSteps[st.n] ? "done" : "idle"
              return (
                <button
                  key={st.n}
                  disabled={!enabled}
                  onClick={() => onStep(st.n)}
                  title={collapsed ? `${st.n}. ${st.label}` : undefined}
                  className={cn(
                    "flex items-center rounded-md text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                    collapsed ? "h-9 w-9 mx-auto justify-center" : "gap-2 px-3 py-1.5",
                    step === st.n
                      ? "bg-secondary text-foreground font-medium shadow-[inset_2px_0_0_hsl(var(--primary))]"
                      : "text-muted-foreground hover:bg-secondary/40"
                  )}
                >
                  {collapsed ? (
                    <StepStatusDot state={dotState} />
                  ) : (
                    <>
                      <StepStatusDot state={dotState} />
                      <span className="font-mono tabular-nums text-xs text-muted-foreground">{st.n}.</span>
                      <span className="flex-1">{st.label}</span>
                      {running && <span className="text-2xs font-medium text-info">Running</span>}
                    </>
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}
    </aside>
  )
}

/** Horizontal step map above the pipeline content — a second, always-visible-at-a-glance nav
 * complementing the sidebar's vertical list (useful once the sidebar is collapsed to an icon rail,
 * and gives a wide-screen "map" of progress the way the analysis doc asked for). */
function HorizontalStepper({
  step,
  onStep,
  stepEnabled,
  runningSteps,
  doneSteps,
}: {
  step: number
  onStep: (n: number) => void
  stepEnabled: (n: number) => boolean
  runningSteps: Record<number, boolean>
  doneSteps: Record<number, boolean>
}) {
  return (
    <div className="mb-4 flex items-center gap-1 overflow-x-auto rounded-xl border bg-card/60 p-2">
      {PIPELINE_STEPS.map((st, i) => {
        const enabled = stepEnabled(st.n)
        const running = !!runningSteps[st.n]
        const active = step === st.n
        const done = !!doneSteps[st.n] && !active
        return (
          <div key={st.n} className="flex items-center">
            <button
              disabled={!enabled}
              onClick={() => onStep(st.n)}
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                active && "bg-primary text-primary-foreground",
                !active && done && "text-foreground hover:bg-secondary/60",
                !active && !done && "text-muted-foreground"
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-2xs",
                  active ? "bg-primary-foreground/20" : done ? "bg-primary/15 text-primary" : "bg-secondary"
                )}
              >
                {running ? <Loader2 size={10} className="animate-spin" /> : done ? <Check size={10} /> : st.n}
              </span>
              {st.label}
            </button>
            {i < PIPELINE_STEPS.length - 1 && <span className="mx-0.5 h-px w-3 shrink-0 bg-border" />}
          </div>
        )
      })}
    </div>
  )
}

/** Floating background-task drawer (Phase 4) — slides in from the right listing every pipeline
 * step currently streaming (runningSteps is already tracked for the sidebar's spinner badge; this
 * just surfaces the same data as a dedicated panel). Read-only + "jump to" for now — cancelling a
 * specific in-flight job lives inside that step's own component (Stop button per shot/step), App
 * doesn't hold handles to those AbortControllers, so this drawer doesn't attempt a global cancel. */
function TaskDrawer({
  open,
  onClose,
  runningSteps,
  onJump,
}: {
  open: boolean
  onClose: () => void
  runningSteps: Record<number, boolean>
  onJump: (n: number) => void
}) {
  const active = PIPELINE_STEPS.filter((st) => runningSteps[st.n])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[105] flex justify-end bg-black/40 backdrop-blur-[2px]" onClick={onClose}>
      <div className="flex h-full w-full max-w-sm flex-col gap-3 border-l bg-card p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b pb-3">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Radar size={15} className="text-primary" /> งานที่กำลังรันเบื้องหลัง
          </span>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-secondary/60">
            <X size={14} />
          </button>
        </div>
        {active.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่มีงานกำลังรันอยู่ตอนนี้</p>
        ) : (
          <div className="flex flex-col gap-2">
            {active.map((st) => (
              <button
                key={st.n}
                onClick={() => {
                  onJump(st.n)
                  onClose()
                }}
                className="flex items-center justify-between rounded-lg border bg-secondary/30 px-3 py-2.5 text-left hover:bg-secondary/50"
              >
                <span className="flex items-center gap-2 text-sm">
                  <Loader2 size={13} className="animate-spin text-info" />
                  ขั้นตอนที่ {st.n}: {st.label}
                </span>
                <span className="text-2xs text-muted-foreground">ไปที่หน้านี้ →</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function App() {
  return (
    <RunProvider>
      <AppShell />
    </RunProvider>
  )
}

function AppShell() {
  const { run } = useRun()
  const [dark, setDark] = useDarkMode()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("ui.sidebarCollapsed") === "1")
  useEffect(() => localStorage.setItem("ui.sidebarCollapsed", sidebarCollapsed ? "1" : "0"), [sidebarCollapsed])
  // Phase 1 (layout analysis): full-width by default — the old hard max-w-7xl lock wasted ~40% of
  // a wide-screen desktop as empty side margins. Kept as a toggle (not forced) so a user who prefers
  // a narrower reading-width column can switch back.
  const [wideMode, setWideMode] = useState(() => localStorage.getItem("ui.wideMode") !== "0")
  useEffect(() => localStorage.setItem("ui.wideMode", wideMode ? "1" : "0"), [wideMode])
  const [view, setView] = useState<View>("pipeline")
  const [step, setStep] = useState(1)
  const [unlocked, setUnlocked] = useState(1)
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null)
  const openLightbox = (items: LightboxItem[], index: number) => setLightbox({ items, index })
  const [configNonce, setConfigNonce] = useState(0)
  const bumpConfigNonce = () => setConfigNonce((n) => n + 1)

  // Tracks which pipeline steps are actively generating — drives the sidebar spinner/"Running"
  // badge and the background-activity banner below. Ported from v1's runningSteps/RunningContext:
  // since PipelineWithGate now mounts all six steps at once (hidden via CSS, not unmounted) when
  // the user switches tabs, an in-flight SSE stream keeps running and this is what surfaces that.
  const [runningSteps, setRunningSteps] = useState<Record<number, boolean>>({})
  const reportRunning = useCallback((n: number, v: boolean) => {
    setRunningSteps((prev) => (prev[n] === v ? prev : { ...prev, [n]: v }))
  }, [])
  // Which steps have actually produced their output. Separate from `unlocked` (= how far you may
  // navigate) on purpose — see StepDoneContext.
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({})
  const reportDone = useCallback<ReportDone>((n, v) => {
    setDoneSteps((prev) => (prev[n] === v ? prev : { ...prev, [n]: v }))
  }, [])
  const [pendingNavStep, setPendingNavStep] = useState<number | null>(null)
  const [taskDrawerOpen, setTaskDrawerOpen] = useState(false)

  // A different run may already have data further along the pipeline (or none at all) — don't
  // carry the previous run's unlocked-step/running state across a switch. PipelineWithGate below
  // is remounted via `key={run?.id}` at the same time, so its own hydration effect re-runs fresh.
  useEffect(() => {
    setStep(1)
    setUnlocked(1)
    setRunningSteps({})
    setDoneSteps({})
    setPendingNavStep(null)
  }, [run?.id])

  const stepEnabled = (n: number) => n <= unlocked

  // Central nav gate for both sidebar tab clicks and each step's own onNext auto-advance — mirrors
  // v1's triggerNavigation: if the step you're LEAVING is still generating, ask first instead of
  // silently navigating away (the stream keeps running in the background either way; this is just
  // a heads-up so the user knows before they lose sight of it).
  const triggerNavigation = useCallback(
    (target: number) => {
      if (runningSteps[step] && step !== target) {
        setPendingNavStep(target)
      } else {
        setStep(target)
      }
    },
    [runningSteps, step]
  )
  const confirmNavigation = () => {
    if (pendingNavStep !== null) {
      setStep(pendingNavStep)
      setPendingNavStep(null)
    }
  }
  const cancelNavigation = () => setPendingNavStep(null)

  const anyRunning = Object.values(runningSteps).some(Boolean)

  return (
    <ConfigSyncContext.Provider value={{ nonce: configNonce, bump: bumpConfigNonce }}>
    <LightboxContext.Provider value={openLightbox}>
      <div className="h-screen flex flex-col bg-background text-foreground">
        <header className="h-14 shrink-0 border-b bg-card/95 backdrop-blur flex items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Clapperboard size={15} className="text-primary" />
            </div>
            <div className="flex items-center gap-1.5">
              {/* The app's only h1 — CardTitle is h3, so this anchors the outline. */}
              <h1 className="font-semibold text-sm">AI Video Factory</h1>
              <Sparkles size={12} className="text-muted-foreground" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <RunBar anyRunning={anyRunning} />
            <Button
              variant="ghost"
              size="icon"
              className="relative"
              onClick={() => setTaskDrawerOpen(true)}
              title="งานที่กำลังรันเบื้องหลัง"
            >
              <Radar size={16} className={anyRunning ? "animate-pulse text-primary" : ""} />
              {anyRunning && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setWideMode((w) => !w)}
              title={wideMode ? "จำกัดความกว้าง (Comfortable width)" : "ขยายพื้นที่เต็มจอ (Wide screen)"}
            >
              {wideMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setDark(!dark)} title="Toggle dark mode">
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </Button>
          </div>
        </header>

        <div className="flex-1 flex min-h-0">
          <Sidebar
            view={view}
            onView={setView}
            step={step}
            onStep={(n) => {
              triggerNavigation(n)
              setUnlocked((u) => Math.max(u, n))
            }}
            stepEnabled={stepEnabled}
            runningSteps={runningSteps}
            doneSteps={doneSteps}
            collapsed={sidebarCollapsed}
            onToggleCollapsed={() => setSidebarCollapsed((c) => !c)}
          />
          <main className="flex-1 overflow-y-auto p-6">
            {anyRunning && (
              <div className="sticky top-0 z-40 -mx-6 -mt-6 mb-4 flex items-center justify-between gap-2 border-b border-primary/20 bg-primary/10 px-6 py-2 text-xs text-primary backdrop-blur-md">
                <span className="flex items-center gap-2">
                  <Loader2 size={13} className="animate-spin" />
                  <span>
                    กำลังรัน<strong>ขั้นตอนที่ {Object.keys(runningSteps).filter((k) => runningSteps[Number(k)]).join(", ")}</strong>{" "}
                    อยู่เบื้องหลัง คุณสามารถสลับหน้าเพื่อทำงานอื่นต่อได้ตามปกติ
                  </span>
                </span>
                <span className="rounded bg-primary/5 px-2 py-0.5 font-mono text-2xs text-muted-foreground">
                  Background Active
                </span>
              </div>
            )}
            <div className={wideMode ? "w-full" : "mx-auto max-w-7xl"}>
              {/* Same fix as the step tabs: stays mounted (hidden via CSS) instead of unmounting
                  when the user switches to Manage/Prompts/Directors/Usage — otherwise a step still
                  generating in the background would get silently dropped the moment you go check
                  something else, exactly like the old per-step unmount bug. */}
              <div className={view === "pipeline" ? "" : "hidden"}>
                {/* One step nav at a time. Both were drawn at once — the same seven steps, the same
                    states, twice on screen — which is exactly the duplication the stepper's own
                    comment says it exists to avoid. It is the fallback for a collapsed rail, so it
                    appears only when the rail is collapsed. */}
                {sidebarCollapsed && (
                  <HorizontalStepper
                    step={step}
                    onStep={(n) => {
                      triggerNavigation(n)
                      setUnlocked((u) => Math.max(u, n))
                    }}
                    stepEnabled={stepEnabled}
                    runningSteps={runningSteps}
                    doneSteps={doneSteps}
                  />
                )}
                <PipelineWithGate
                  key={run?.id ?? "none"}
                  step={step}
                  onUnlock={(n) => setUnlocked((u) => Math.max(u, n))}
                  // Regenerating a step invalidates everything after it, so this is the one place
                  // `unlocked` moves DOWN. Also pulls the user back if they are standing on a tab
                  // that just became unreachable.
                  onRelock={(n) => {
                    setUnlocked((u) => Math.min(u, n))
                    setStep((s) => Math.min(s, n))
                  }}
                  reportRunning={reportRunning}
                  reportDone={reportDone}
                />
              </div>
              {view === "runs" && <RunsPanel />}
              {view === "manage" && <ManagePanel />}
              {view === "bumpers" && <IntroCreditPanel />}
              {view === "prompts" && <PromptsPanel />}
              {view === "directors" && <DirectorsPanel />}
              {view === "usage" && (
                <UsageReportPanel
                  onJumpToShot={(stepNum, idPrefix, sceneId, no) => {
                    setView("pipeline")
                    triggerNavigation(stepNum)
                    setUnlocked((u) => Math.max(u, stepNum))
                    // The target step's card is already mounted (hidden via CSS, see
                    // PipelineWithGate) — it just needs a tick to become visible before scrollIntoView
                    // has a real layout box to scroll to.
                    window.setTimeout(() => {
                      const el = document.getElementById(`${idPrefix}-${sceneId}-${no}`)
                      if (!el) return
                      el.scrollIntoView({ behavior: "smooth", block: "center" })
                      el.classList.add("ring-2", "ring-primary", "ring-offset-2")
                      window.setTimeout(() => el.classList.remove("ring-2", "ring-primary", "ring-offset-2"), 1400)
                    }, 100)
                  }}
                />
              )}
            </div>
          </main>
        </div>

        {lightbox && (
          <ImageLightbox
            items={lightbox.items}
            index={lightbox.index}
            onIndexChange={(i) => setLightbox((prev) => (prev ? { ...prev, index: i } : prev))}
            onClose={() => setLightbox(null)}
          />
        )}

        <TaskDrawer
          open={taskDrawerOpen}
          onClose={() => setTaskDrawerOpen(false)}
          runningSteps={runningSteps}
          onJump={(n) => {
            setView("pipeline")
            triggerNavigation(n)
            setUnlocked((u) => Math.max(u, n))
          }}
        />

        {pendingNavStep !== null && (
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={cancelNavigation}
          >
            <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start gap-3.5 border-b pb-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warning/10 text-warning">
                  <AlertTriangle size={20} />
                </span>
                <div>
                  <h3 className="text-base font-bold">ขั้นตอนที่ {step} กำลังรันประมวลผลอยู่!</h3>
                  <p className="mt-0.5 text-2xs text-muted-foreground">
                    ระบบจะทำการรันงานนี้ทิ้งไว้ในเบื้องหลังจนเสร็จสิ้น และอัปเดตผลลัพธ์ให้คุณโดยอัตโนมัติ
                  </p>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground/90">
                คุณสามารถเลือกสลับหน้าได้ทันทีเพื่อไปทำงานอื่น หรือกดยกเลิกหากต้องการรอประมวลผลให้เสร็จสิ้นที่หน้านี้
              </p>
              <div className="flex items-center justify-end gap-2.5 border-t pt-3">
                <Button variant="outline" size="sm" onClick={cancelNavigation}>
                  ยกเลิก (รอต่อ)
                </Button>
                <Button
                  size="sm"
                  className="bg-warning text-white hover:bg-warning"
                  onClick={confirmNavigation}
                >
                  ตกลง (สลับหน้า)
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </LightboxContext.Provider>
    </ConfigSyncContext.Provider>
  )
}

/** Wraps Pipeline so App's sidebar can unlock the next step tab as each step's onNext fires,
 * without App owning all four document states itself. Also hydrates from whatever the SELECTED
 * run already has persisted (GET /runs/{id}/script, /storyboard) — so picking an existing run
 * unlocks its finished steps instead of always starting blank at Research. */
function PipelineWithGate({
  step,
  onUnlock,
  onRelock,
  reportRunning,
  reportDone,
}: {
  step: number
  onUnlock: (n: number) => void
  /** Re-lock every step after `n` — see resetFrom below. */
  onRelock: (n: number) => void
  reportRunning: ReportRunning
  reportDone: ReportDone
}) {
  const { run } = useRun()
  const [research, setResearch] = useState<ResearchResult | null>(null)
  const [script, setScript] = useState<ScriptDocument | null>(null)
  const [storyboard, setStoryboard] = useState<StoryboardDocument | null>(null)
  const [storyboardWithPrompts, setStoryboardWithPrompts] = useState<StoryboardDocument | null>(null)
  // Live board lifted from Step 6 (carries generated_video + session transition edits) → fed to Step 7 Merge.
  const [videoBoard, setVideoBoard] = useState<StoryboardDocument | null>(null)
  /** Which script version the run is on. Storyboards belong to a script version, so Step 3 uses
   * this to know its board became irrelevant and must be re-read (or regenerated). */
  const [scriptVersion, setScriptVersion] = useState<number | null>(null)
  // script_config persisted with the run's current script — Step 2 hydrates its panel from this
  // so a save sends back the run's real knobs, not the panel defaults.
  const [runScriptConfig, setRunScriptConfig] = useState<Record<string, unknown> | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  /** True while this run's script is gone from the app but still in the database — drives Step 2's
   * "recover it from the version bar" hint. Set by resetFrom, cleared as soon as a script is back. */
  const [scriptCleared, setScriptCleared] = useState(false)

  // Steps 1/2/3/5 are done exactly when their document exists, and 4/6 when every shot in that
  // document has an image / a clip — all of which lives right here. Only Step 7 is genuinely
  // step-internal (a merged file is session state with no document), so it reports itself through
  // StepDoneContext.
  useEffect(() => reportDone(1, !!research), [reportDone, research])
  useEffect(() => reportDone(2, !!script), [reportDone, script])
  useEffect(() => { if (script) setScriptCleared(false) }, [script])
  useEffect(() => reportDone(3, !!storyboard), [reportDone, storyboard])
  useEffect(() => reportDone(5, !!storyboardWithPrompts), [reportDone, storyboardWithPrompts])
  // 4 and 6 read the same documents one level deeper — every shot has an image / a clip. Derived
  // here rather than reported from inside the step so an already-finished run shows its real
  // progress the moment it is selected, without having to open all seven tabs first.
  useEffect(() => {
    const shots = storyboard?.scenes.flatMap((sc) => sc.shots) ?? []
    reportDone(4, shots.length > 0 && shots.every((sh) => !!sh.generated_img))
  }, [reportDone, storyboard])
  useEffect(() => {
    const shots = (videoBoard ?? storyboardWithPrompts)?.scenes.flatMap((sc) => sc.shots) ?? []
    reportDone(6, shots.length > 0 && shots.every((sh) => !!sh.generated_video))
  }, [reportDone, videoBoard, storyboardWithPrompts])

  /** Steps the user has actually opened at least once.
   *
   * "Stays mounted" (below) is what keeps an in-flight SSE stream alive across tab switches — but a
   * stream can only START from a step you have opened, so mounting a step you have NEVER opened buys
   * nothing and costs a lot: Step 6 renders one `<video>` per shot, so an 85-shot run had 85 clips
   * (plus three filmstrips' worth of thumbnails) in the DOM while the user was still on Research.
   * Deferring the FIRST mount keeps the survive-navigation guarantee intact; nothing is ever
   * unmounted once opened. */
  const visited = useRef(new Set<number>())
  visited.current.add(step)
  const seen = (n: number) => visited.current.has(n)

  /** Throw away everything produced AFTER step `n`, because step `n` is being regenerated.
   *
   * Without this the later steps kept serving their old documents. Steps 6 and 7 read a separate
   * lane (`storyboardWithPrompts` → `videoBoard`) whose only feed is Step 5's
   * `if (doneCount > 0) onNext(board)` — and a regenerated storyboard has no prompt_video at all,
   * so doneCount is 0 and that bridge never fires. Step 6 went on showing the pre-regenerate
   * scenes and Step 7 would happily merge clips from them, with every step tab still green.
   */
  const resetFrom = (n: number) => {
    // n=1 (research re-run) is the only caller that reaches this line — the script itself was
    // written from the synthesis being replaced, so it goes too. Nothing is lost from the database;
    // both documents are still reachable through their version bars.
    if (n <= 1) { setScriptCleared(!!script); setScript(null); setScriptVersion(null); setRunScriptConfig(null) }
    if (n <= 2) setStoryboard(null)
    if (n <= 3) setStoryboardWithPrompts(null)
    if (n <= 5) setVideoBoard(null)
    onRelock(n + 1)
  }

  /** Ask before resetFrom throws work off the screen — but only when there is work to throw.
   *
   * Every regenerate button reached resetFrom directly, with no warning, and Step 1's fires on all
   * four of its entry points (Generate, Enter in the topic field, "วิเคราะห์ URL", "สังเคราะห์ใหม่").
   * So re-running research to fix a typo silently blanked Steps 2-7 and re-locked navigation.
   * Nothing is deleted server-side — the point of the dialog is to say so, since the version bar is
   * the way back and nothing on screen pointed at it.
   *
   * This lives here rather than in the steps because "what is about to be lost" is exactly the
   * state this component holds. Returns false when the user backs out, which is the step's cue to
   * do nothing at all — not even clear its own draft.
   */
  const confirmReset = async (n: number, willLose: string): Promise<boolean> => {
    const hasDownstream = n <= 1 ? !!script || !!storyboard : n <= 2 ? !!storyboard : !!storyboardWithPrompts
    if (hasDownstream) {
      const ok = await confirm({
        message: `${willLose}\n\nข้อมูลเดิมไม่ถูกลบออกจากฐานข้อมูล — กู้คืนได้จาก "ประวัติเวอร์ชัน" ใน Step 2/3`,
        choices: [{ value: "go", label: "ทำต่อ" }],
        destructive: false,
      })
      if (!ok) return false
    }
    resetFrom(n)
    return true
  }

  /** Make `doc` THE storyboard everywhere — including the Step 6/7 lane.
   *
   * Every path that hands the app a whole board goes through here: the run-load read-back,
   * Step 3's generate, and Step 3's "ใช้เวอร์ชันนี้". The last one is why this exists: it used to
   * update only `storyboard`, so after switching to storyboard v3 Step 7 kept merging v8's clips
   * (its lane — `videoBoard ?? storyboardWithPrompts` — was never touched; resetFrom only runs on
   * an explicit REgenerate). One adopter instead of per-caller copies that drift apart.
   */
  const adoptBoard = (doc: StoryboardDocument) => {
    setStoryboard(doc)
    onUnlock(4)
    onUnlock(5)
    // Step 6's session edits (transitions, fresh clips) belong to the board being walked away from.
    setVideoBoard(null)
    const hasPrompts = doc.scenes.some((sc) => sc.shots.some((sh) => sh.prompt_video.trim()))
    setStoryboardWithPrompts(hasPrompts ? doc : null)
    if (hasPrompts) {
      onUnlock(6)
      onUnlock(7)
    } else {
      onRelock(5) // no prompt_video yet → 6/7 lock until Step 5 runs (5 = highest reachable tab)
    }
  }

  /** Re-adopt the board FROM THE SERVER after a successful save. Every save creates brand-new shot
   * rows, so the ids the page holds go stale the moment it completes — and a later render reported
   * with a stale id used to land on a superseded version and vanish on the next save (run V.4.2
   * lost 7 images this way). The backend now redirects such writes, but fresh ids stop the problem
   * at the source — and the refetch also brings back any render the server persisted while the
   * connection was down. Best-effort: the save itself already succeeded, so a failed refetch just
   * leaves the old (still content-identical) copy on screen. */
  const refreshBoard = async () => {
    if (!run) return
    try {
      const r = await runsApi.getStoryboard(run.id)
      adoptBoard(r.storyboard)
    } catch {
      /* keep the local copy */
    }
  }

  useEffect(() => {
    if (!run) return
    runsApi
      .getResearch(run.id)
      .then((r) => {
        setResearch(r.research)
        onUnlock(2)
      })
      .catch(() => {}) // no research persisted for this run yet — fine, Step 1 stays the entry point

    runsApi
      .getScript(run.id)
      .then((r) => {
        setScript(r.script)
        setScriptVersion(r.version)
        // The knobs that produced this script. Without them Step 2 saved DEFAULT_SCRIPT_CONFIG
        // back with every edit, which defeated the server's no-op guard — a save with unchanged
        // text still minted a version, and a new script version detaches the storyboard.
        setRunScriptConfig(r.script_config ?? null)
        onUnlock(3)
      })
      .catch(() => {}) // no script persisted for this run yet — fine, Step 1 stays the entry point

    runsApi
      .getStoryboard(run.id)
      .then((r) => adoptBoard(r.storyboard))
      // 404 = the current script has never been broken down (normal right after a script
      // regenerate). Steps 4-7 simply stay locked until Step 3 produces one.
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id])

  // Every step below mounts as soon as its data-gate is satisfied and STAYS mounted — visibility
  // toggles via a `hidden` class instead of unmount/remount on tab switch (ported from v1's
  // App.tsx, which does the same with a CSS class over a fixed set of always-rendered steps).
  // This is what lets a step's in-flight SSE stream survive navigating to a different tab instead
  // of being silently dropped when its component unmounts mid-request.
  return (
    <RunningStepsContext.Provider value={reportRunning}>
    <StepDoneContext.Provider value={reportDone}>
      <div className={step === 1 ? "" : "hidden"}>
        <Step1Research
          initialResearch={research}
          onNext={(result) => {
            setResearch(result)
            onUnlock(2)
          }}
          onRegenerate={() =>
            confirmReset(1, "ค้นคว้าใหม่จะล้าง Script / Storyboard / รูป / คลิป ออกจากหน้าจอ และล็อก Step 3-7 กลับ")
          }
        />
      </div>
      {(research || script) && seen(2) && (
        <div className={step === 2 ? "" : "hidden"}>
          <Step2Script
            topic={research?.topic ?? script?.title ?? run?.topic ?? ""}
            synthesis={research?.synthesis ?? ""}
            initialScript={script}
            initialScriptConfig={runScriptConfig}
            scriptCleared={scriptCleared}
            pacing={research?.pacing}
            voiceSamples={research?.voice_samples}
            presentationNotes={research?.presentation_notes}
            onNext={(doc) => {
              setScript(doc)
              onUnlock(3)
            }}
            onRegenerate={() => confirmReset(2, "สร้างสคริปต์ใหม่จะล้าง Storyboard / รูป / คลิป ออกจากหน้าจอ")}
            onScriptVersionActivated={(version, board) => {
              // Switching script versions switches storyboards with it — the server already moved
              // `is_current`; this mirrors it so Steps 3-7 don't keep the other script's work.
              resetFrom(2)
              setScriptVersion(version)
              setStoryboard(board)
              if (board) onUnlock(4)
            }}
          />
        </div>
      )}
      {script && seen(3) && (
        <div className={step === 3 ? "" : "hidden"}>
          <Step3Storyboard
            topic={research?.topic ?? script.title}
            script={script}
            initialStoryboard={storyboard}
            scriptVersion={scriptVersion}
            onNext={adoptBoard}
            onSavedRefresh={refreshBoard}
            onRegenerate={() => confirmReset(3, "สร้าง Storyboard ใหม่จะล้าง Video Prompts / คลิป ออกจากหน้าจอ")}
          />
        </div>
      )}
      {storyboard && seen(4) && (
        <div className={step === 4 ? "" : "hidden"}>
          <Step4Images
            topic={research?.topic ?? script?.title ?? ""}
            storyboard={storyboard}
            onSavedRefresh={refreshBoard}
            onNext={(doc) => {
              setStoryboard(doc)
              onUnlock(5)
            }}
          />
        </div>
      )}
      {storyboard && seen(5) && (
        <div className={step === 5 ? "" : "hidden"}>
          <Step5VideoPrompts
            topic={research?.topic ?? script?.title ?? ""}
            storyboard={storyboard}
            onSavedRefresh={refreshBoard}
            onNext={(doc) => {
              setStoryboardWithPrompts(doc)
              onUnlock(6)
              onUnlock(7)
            }}
            // Step 5 asks its own "เขียนทับทั้งหมด" question before it gets here, and
            // storyboardWithPrompts is set whenever it has run — routing this through confirmReset
            // would mean two dialogs for one click.
            onRegenerate={() => resetFrom(5)}
          />
        </div>
      )}
      {storyboardWithPrompts && seen(6) && (
        <div className={step === 6 ? "" : "hidden"}>
          <Step6Video topic={research?.topic ?? script?.title ?? ""} storyboard={storyboardWithPrompts} onBoardChange={setVideoBoard} onSavedRefresh={refreshBoard} />
        </div>
      )}
      {storyboardWithPrompts && seen(7) && (
        <div className={step === 7 ? "" : "hidden"}>
          <Step7Merge topic={research?.topic ?? script?.title ?? ""} storyboard={videoBoard ?? storyboardWithPrompts} />
        </div>
      )}
      {confirmDialog}
    </StepDoneContext.Provider>
    </RunningStepsContext.Provider>
  )
}
