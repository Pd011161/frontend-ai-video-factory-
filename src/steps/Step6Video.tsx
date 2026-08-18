import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  AlertTriangle,
  Download,
  Film,
  History,
  Loader2,
  MessageSquare,
  Mic,
  Scissors,
  Sparkles,
  Undo2,
  Redo2,
  Upload,
  X,
  ImageIcon,
} from "lucide-react"
import { ApiError, mediaApi, resolveMediaUrl, runsApi, stepsApi, type ShotVideoHistory, type StoryboardDocument, type StoryboardShot } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"

// QC is retired (2026-08): the backend no longer runs it (config.yaml output_qc.enabled=false).
// This hides the stored-verdict banner and the "+แก้ QC" re-render path. Code kept — flip this
// (and the yaml) to bring the feature back.
const QC_UI = false
import { useConfirm } from "@/hooks/useConfirm"
import { useVideoPromptGenApi } from "@/hooks/useVideoPromptGenApi"
import { useReportRunning } from "@/contexts/RunningStepsContext"
import { OmniRefStrip } from "@/components/OmniRefStrip"
import { useRefSources } from "@/hooks/useRefSources"
import { RefManifestProvider } from "@/contexts/RefManifestContext"
import { JoinSelect } from "@/components/JoinControls"
import { EditContext } from "@/contexts/EditContext"
import { setAtPath } from "@/lib/editPath"
import { ErrorBox } from "@/components/StepChrome"
import { ExportPdfButton } from "@/components/ExportPdfButton"
import { SaveDocButton } from "@/components/SaveDocButton"
import { DocVersionBar } from "@/components/DocVersionBar"
import { VideoModal, ExpandVideoBtn } from "@/components/VideoModal"
import { PageHeader } from "@/components/PageHeader"
import { boardContent } from "@/lib/boardContent"
import { FilmstripTimeline } from "@/components/FilmstripTimeline"
import { exportStoryboardHtml } from "@/lib/htmlExport"
import { Button } from "@/components/ui/button"
import { GenerateBtn } from "@/components/GenerateBtn"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { useModal } from "@/hooks/useModal"
import { Section } from "@/components/Section"
import { SceneGroup } from "@/components/SceneGroup"
import { GRID_DENSITY_CLASS, GridDensitySelector, useGridDensity } from "@/components/GridDensity"

// Omni has no duration knob — the real length comes from the rendered clip. Before the <video>
// metadata loads, estimate from voice_over word count (same ~150wpm heuristic the backend bin-packer uses).
const WORDS_PER_SECOND = 2.5
function estimateOmniSeconds(voiceOver: string): number {
  const words = (voiceOver || "").trim().split(/\s+/).filter(Boolean).length
  return words ? Math.max(2, words / WORDS_PER_SECOND) : 3
}

interface RowState {
  loading: boolean
  status: string
  error: string
  dur?: number
  qcPassed?: boolean
  qcIssues?: string[]
  qcSuggestedPrompt?: string
  useQcFeedback?: boolean
  /** Bumped whenever this shot's clip is replaced in place (revoice, re-render, subtitle burn) — the
   * backend overwrites it at the SAME url, so the <video> element needs a cache-busting change (both
   * a fresh `key` and a `?t=` query) to reload instead of continuing to show the already-loaded
   * source. Also drives the NEXT shot's ref-strip refetch: its prev-frame thumbnail comes from this
   * clip and is likewise served from a fixed url. */
  revoiceTick?: number
  /** The url the last undo produced. The swap is symmetric, so the button never disappears — after
   * one press it REDOES, and a label still reading "go back" would be lying. Compared against the
   * shot's current clip, so anything that replaces it resets the label on its own. */
  undoneTo?: string
  /** Per-card collapsible section state — kept in `rows` so it's addressable by shot key like
   * everything else here, not separate local state per card. */
  revoiceOpen?: boolean
  subtitleOpen?: boolean
  editOpen?: boolean
  trimOpen?: boolean
  /** Clip-history panel. The list is fetched when it is first opened, never on mount — an
   * 85-shot board would otherwise fire 85 requests just to render the page. */
  refsOpen?: boolean
  promptOpen?: boolean
  historyOpen?: boolean
  history?: ShotVideoHistory | null
  historyBusy?: boolean
}

/** Re-voice a rendered clip in place: keeps the ambience, swaps the Veo voice for TTS. */
function RevoiceControl({
  topic,
  sceneId,
  no,
  videoUrl,
  defaultText,
  onRevoiced,
}: {
  topic: string
  sceneId: string
  no: number
  videoUrl: string
  defaultText: string
  onRevoiced: () => void
}) {
  const { run } = useRun()
  const [voiceOver, setVoiceOver] = useState(defaultText)
  const [mode, setMode] = useState<"replace" | "add">("replace")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const go = async () => {
    if (!voiceOver.trim() || !videoUrl) return
    if (run?.id) runsApi.logRegen(run.id, { step: "revoice", action: mode === "add" ? "revoice_add" : "revoice_replace", scene_id: sceneId, no })
    setBusy(true)
    setError("")
    const ac = new AbortController()
    abortRef.current = ac
    try {
      const r = await mediaApi.revoice({ topic, scene_id: sceneId, no, video_url: videoUrl, voice_over: voiceOver.trim(), mode }, ac.signal)
      setDone(r.seconds)
      onRevoiced()
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "AbortError") {
        setError(e instanceof ApiError ? e.message : "Revoice failed")
      }
    } finally {
      abortRef.current = null
      setBusy(false)
    }
  }
  const stop = () => abortRef.current?.abort()

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs text-muted-foreground">
          {mode === "add" ? "ใส่พากย์ทับ (เก็บเพลง/เสียงบรรยากาศเดิม)" : "แก้เสียงพากย์ (ใช้เสียงเดิม TTS ทับ)"}
        </label>
        <div className="flex gap-1 text-2xs">
          <button
            type="button"
            onClick={() => setMode("replace")}
            className={`rounded-full px-2 py-0.5 border ${mode === "replace" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            แทนที่เสียงเดิม
          </button>
          <button
            type="button"
            onClick={() => setMode("add")}
            title="ใช้กับคลิปที่ยังไม่มีเสียงพูด — ไม่รัน demucs เก็บเพลง/เสียงฉากเดิมไว้ครบ"
            className={`rounded-full px-2 py-0.5 border ${mode === "add" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            ใส่พากย์ทับ
          </button>
        </div>
      </div>
      <div className="flex gap-2">
        <Input className="flex-1" value={voiceOver} onChange={(e) => setVoiceOver(e.target.value)} disabled={busy} />
        {busy ? (
          <Button variant="destructive" size="sm" onClick={stop}>
            <X size={13} /> หยุด
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={!voiceOver.trim()} onClick={go}>
            <Mic size={13} />
            {mode === "add" ? "ใส่พากย์" : "ใส่เสียงพากย์ใหม่"}
          </Button>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {done != null && !error && <p className="text-2xs text-success">✓ พากย์เสียงเสร็จสิ้น ({done}s)</p>}
    </div>
  )
}

/** Burn a caption into the shot's clip, timed to where speech actually happens (whisper VAD) —
 * appears on speech-onset, clears when the line ends. Overwrites the clip in place (same URL). */
function SubtitleControl({
  sceneId, no, videoUrl, defaultText, onDone,
}: { sceneId: string; no: number; videoUrl: string; defaultText: string; onDone: () => void }) {
  const [text, setText] = useState(defaultText)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [note, setNote] = useState("")

  const go = async () => {
    if (!text.trim() || !videoUrl) return
    setBusy(true); setError(""); setNote("")
    try {
      const r = await stepsApi.subtitle({ video_url: videoUrl, text: text.trim(), scene_id: sceneId, no })
      setNote(r.source === "whole_clip"
        ? `ไม่พบเสียงพูด — ขึ้นทั้งคลิป (${r.start}s→${r.end}s)`
        : `ซับตามช่วงพูด ${r.start}s→${r.end}s`)
      onDone()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Subtitle failed")
    } finally { setBusy(false) }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex items-center gap-1 text-xs text-muted-foreground"><MessageSquare size={12} /> เบิร์นซับลงคลิป (ขึ้นตามช่วงที่พูด)</label>
      <div className="flex gap-2">
        <Input className="flex-1" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} placeholder="ข้อความซับ" />
        <Button variant="outline" size="sm" disabled={busy || !text.trim()} onClick={go}>
          <MessageSquare size={13} /> {busy ? "กำลังเบิร์น…" : "Subtitle"}
        </Button>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {note && !error && <p className="text-2xs text-success">✓ {note}</p>}
    </div>
  )
}

/** Ready-made instructions for the most common tweaks — English because this text IS what Omni
 * receives (the ✨ polish step only exists to turn a rough Thai note INTO something like these). */
const EDIT_PRESETS = [
  "Make the camera move slower and smoother.",
  "Remove all on-screen text.",
  "Make the lighting warmer and softer.",
  "Hold the final frame steady, no drift.",
]

/** A reference image attached to ONE edit turn. `description` never reaches Omni — it goes to the
 * instruction author so it can write "…the hat <IMAGE_REF_0>" instead of guessing what was attached. */
interface EditRef {
  url: string
  description: string
}

/** Conversational video edit (Omni Interactions API) — short text instruction applied to the shot's
 * EXISTING clip. First turn sends the clip; every later turn continues the SAME conversation
 * (omni_chain), so the model remembers what it already changed — no re-upload, no losing context. */
function VideoEditModal({
  topic,
  sceneId,
  no,
  shotId,
  videoUrl,
  chained,
  onEdited,
  onClose,
}: {
  topic: string
  sceneId: string
  no: number
  shotId: number
  videoUrl: string
  chained: boolean
  onEdited: (url: string) => void
  onClose: () => void
}) {
  const { run } = useRun()
  const [instruction, setInstruction] = useState("")
  const [busy, setBusy] = useState(false)
  const [polishing, setPolishing] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)
  const [refs, setRefs] = useState<EditRef[]>([])
  const [addingRef, setAddingRef] = useState(false)
  const refFileRef = useRef<HTMLInputElement>(null)
  // the clip shown in here follows each edit, so you can watch the result and immediately say what
  // to fix next — the whole point of keeping the conversation open
  const [currentUrl, setCurrentUrl] = useState(videoUrl)
  const [turn, setTurn] = useState(0)

  const { ref: modalRef, dialogProps } = useModal(onClose, { label: "แก้ไขคลิปด้วย AI" })

  const polish = async () => {
    if (!instruction.trim()) return
    setPolishing(true)
    setError("")
    try {
      // descriptions go along so the author can cite <IMAGE_REF_k> by what the image actually is
      const r = await stepsApi.videoEditPrompt(instruction.trim(), refs.map((x) => ({ description: x.description })))
      if (r.instruction) setInstruction(r.instruction)
    } catch {
      // best-effort — leave the instruction as typed
    } finally {
      setPolishing(false)
    }
  }

  const onRefFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setAddingRef(true)
    try {
      const r = await mediaApi.uploadShotImage(topic, sceneId, no, file, {})
      setRefs((prev) => [...prev, { url: r.url, description: "" }])
    } catch {
      setError("อัปโหลด ref ไม่สำเร็จ")
    } finally {
      setAddingRef(false)
    }
  }

  const abortRef = useRef<AbortController | null>(null)
  const go = async () => {
    if (!instruction.trim()) return
    if (run?.id) runsApi.logRegen(run.id, { step: "video", action: chained ? "edit_continue" : "edit", scene_id: sceneId, no })
    setBusy(true)
    setError("")
    setDone(false)
    setStatus("")
    const ac = new AbortController()
    abortRef.current = ac
    try {
      for await (const ev of stepsApi.videoEdit(
        {
          topic, scene_id: sceneId, no, shot_id: shotId, instruction: instruction.trim(),
          extra_refs: refs.map((x) => x.url),
          run_id: run?.id ?? null,   // without it the edit's cost + asset aren't attributed to the run
        },
        ac.signal
      )) {
        if (ev.type === "status") setStatus(String(ev.message ?? ""))
        else if (ev.type === "video_edited") {
          const url = String(ev.url ?? "")
          setDone(true)
          setInstruction("")
          // refs deliberately survive: this modal stays open so the next turn can build on the
          // result, and clearing forced a re-upload of the same images every round
          if (url) setCurrentUrl(url)
          setTurn((t) => t + 1)
          onEdited(url)
        } else if (ev.type === "error") setError(String(ev.message ?? ""))
      }
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "AbortError") setError("Request failed")
    } finally {
      abortRef.current = null
      setBusy(false)
      setStatus("")
    }
  }
  const stop = () => abortRef.current?.abort()

  return createPortal(
    <div
      ref={modalRef}
      {...dialogProps}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-3 overflow-y-auto rounded-xl bg-background p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b pb-3">
          <div className="leading-tight">
            <p className="text-sm font-bold">
              แก้ไขคลิปด้วย AI (Omni) — ช็อต {sceneId}.{no}
            </p>
            <p className="text-2xs text-muted-foreground">
              {chained
                ? "ต่อบทสนทนาเดิม — Omni จำได้ว่าแก้อะไรไปแล้ว สั่งต่อได้เลย"
                : "สั่งสั้นๆ ว่าจะเปลี่ยนอะไร — ไม่ต้องบรรยายฉากซ้ำ Omni เห็นคลิปอยู่แล้ว"}
            </p>
          </div>
          <button
            onClick={onClose}
            title="ปิด"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border hover:bg-secondary"
          >
            <X size={14} />
          </button>
        </div>

        {currentUrl && (
          <div className="rounded-xl border overflow-hidden bg-black">
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video key={turn} src={`${resolveMediaUrl(currentUrl)}${turn ? `?t=${turn}` : ""}`} controls className="w-full max-h-[45vh]" />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          className="flex-1"
          placeholder="เช่น ซูมเข้าช้าลง / ใส่หมวกใน <IMAGE_REF_0> ให้คนในคลิป"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={busy}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy || polishing || !instruction.trim()}
          onClick={polish}
          title="ให้ AI เรียบเรียง instruction ให้สั้น/คมขึ้นก่อนส่ง"
        >
          {polishing ? "..." : "✨"}
        </Button>
        {busy ? (
          <Button variant="destructive" size="sm" onClick={stop}>
            <X size={13} /> {status || "หยุด"}
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={!instruction.trim()} onClick={go}>
            <Sparkles size={13} />
            {chained ? "แก้ต่อ" : "แก้ไขคลิป"}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {EDIT_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy}
            onClick={() => setInstruction(p)}
            className="rounded-full border px-2 py-0.5 text-2xs text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors disabled:opacity-50"
          >
            {p}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-1.5">
        {refs.map((r, i) => (
          <div key={r.url} className="w-28 shrink-0 space-y-1">
            <div className="relative h-9 w-full overflow-hidden rounded border">
              <img src={resolveMediaUrl(r.url)} alt="ref" className="block h-full w-full object-cover" loading="lazy" decoding="async" />
              <span className="absolute left-0.5 top-0.5 rounded bg-black/60 px-1 text-2xs font-mono text-white">
                &lt;IMAGE_REF_{i}&gt;
              </span>
              <button
                type="button"
                onClick={() => setRefs((prev) => prev.filter((_, idx) => idx !== i))}
                title="เอา ref นี้ออก"
                className="absolute right-0.5 top-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X size={7} />
              </button>
            </div>
            <textarea
              value={r.description}
              onChange={(e) =>
                setRefs((prev) => prev.map((x, idx) => (idx === i ? { ...x, description: e.target.value } : x)))
              }
              rows={2}
              placeholder="คืออะไร / ใช้ยังไง"
              title="เช่น 'หมวกฟาง ใส่ให้คนในคลิป' — ใช้ตอนกด ✨ ให้ AI เขียนคำสั่งอ้างรูปนี้ได้ถูก"
              disabled={busy}
              className="w-full resize-none rounded border bg-background px-1 py-0.5 text-2xs leading-tight"
            />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-6 px-2 text-2xs"
          disabled={addingRef || busy}
          onClick={() => refFileRef.current?.click()}
        >
          <Upload size={10} />
          {addingRef ? "กำลังอัปโหลด..." : "เพิ่ม ref"}
        </Button>
        <input ref={refFileRef} type="file" accept="image/*" className="hidden" onChange={onRefFilePicked} />
      </div>
      {refs.length > 0 && (
        <p className="text-2xs text-muted-foreground leading-tight">
          พิมพ์อ้าง &lt;IMAGE_REF_0&gt; ในคำสั่งได้ตรงตามป้ายบนรูป
        </p>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {done && !error && <p className="text-2xs text-success">✓ แก้ไขคลิปเสร็จสิ้น — ดูผลด้านบนแล้วสั่งแก้ต่อได้เลย</p>}
        </div>
      </div>
    </div>,
    document.body
  )
}


const fmtSec = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`

/** Local (ffmpeg-only, no model) clip editing: a crop/zoom reframe like the image side's, and
 * time-range cutting — delete unwanted spans, or end the clip early. Both persist through
 * set_shot_video on the backend, so the existing one-step undo button covers them. */
function VideoTrimCropModal({
  topic,
  sceneId,
  no,
  shotId,
  videoUrl,
  onDone,
  onClose,
}: {
  topic: string
  sceneId: string
  no: number
  shotId: number
  videoUrl: string
  onDone: (url: string) => void
  onClose: () => void
}) {
  const { run } = useRun()
  const [mode, setMode] = useState<"crop" | "trim">("crop")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const { ref: modalRef, dialogProps } = useModal(onClose, { label: "ครอป/ตัดคลิป" })

  // ── crop — same math as Step 4's RegionEditModal: the box is a fraction of the frame with
  // w=h=1/zoom, so it carries the original aspect ratio by construction and can't squash.
  const [cropZoom, setCropZoom] = useState(1)
  const [cropPos, setCropPos] = useState({ x: 0, y: 0 })
  const cropDrag = useRef<{ mx: number; my: number; px: number; py: number } | null>(null)
  const cropBox = () => {
    const size = 1 / cropZoom
    const max = 1 - size
    return { x: Math.min(Math.max(cropPos.x, 0), max), y: Math.min(Math.max(cropPos.y, 0), max), size }
  }
  const onCropDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const b = cropBox()
    cropDrag.current = { mx: e.clientX, my: e.clientY, px: b.x, py: b.y }
  }
  const onCropMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = cropDrag.current
    if (!d) return
    const rect = e.currentTarget.getBoundingClientRect()
    setCropPos({ x: d.px + (e.clientX - d.mx) / rect.width, y: d.py + (e.clientY - d.my) / rect.height })
  }

  // ── trim — the user marks CUT ranges; the request sends the complement (keep segments).
  const vidRef = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  const [cuts, setCuts] = useState<{ a: number; b: number }[]>([])
  const [pendingIn, setPendingIn] = useState<number | null>(null)

  /** Complement of the (merged) cut ranges over [0, duration]. */
  const keepSegments = () => {
    const merged: { a: number; b: number }[] = []
    for (const c of [...cuts].sort((p, q) => p.a - q.a)) {
      const last = merged[merged.length - 1]
      if (last && c.a <= last.b) last.b = Math.max(last.b, c.b)
      else merged.push({ ...c })
    }
    const keep: { start: number; end: number }[] = []
    let t = 0
    for (const c of merged) {
      if (c.a - t > 0.05) keep.push({ start: t, end: c.a })
      t = Math.max(t, c.b)
    }
    if (duration - t > 0.05) keep.push({ start: t, end: duration })
    return keep
  }
  const keptSec = keepSegments().reduce((s, k) => s + (k.end - k.start), 0)

  const seekTo = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const t = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1) * duration
    if (vidRef.current) vidRef.current.currentTime = t
    setCurrent(t)
  }

  const apply = async () => {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      if (run?.id) runsApi.logRegen(run.id, { step: "video", action: mode, scene_id: sceneId, no })
      if (mode === "crop") {
        const b = cropBox()
        const r = await stepsApi.videoCrop({
          topic, scene_id: sceneId, no, shot_id: shotId,
          x: b.x, y: b.y, w: b.size, h: b.size, run_id: run?.id ?? null,
        })
        onDone(r.url)
      } else {
        const r = await stepsApi.videoTrim({
          topic, scene_id: sceneId, no, shot_id: shotId,
          segments: keepSegments(), run_id: run?.id ?? null,
        })
        onDone(r.url)
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "ไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const b = cropBox()
  const canApply = mode === "crop" ? cropZoom > 1 : cuts.length > 0 && keptSec >= 0.2
  const src = resolveMediaUrl(videoUrl)

  return createPortal(
    <div
      ref={modalRef}
      {...dialogProps}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-3 overflow-y-auto rounded-xl bg-background p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b pb-3">
          <div className="leading-tight">
            <p className="text-sm font-bold">ครอป/ตัดคลิป — ช็อต {sceneId}.{no}</p>
            <p className="text-2xs text-muted-foreground">
              ตัดต่อในเครื่อง (ffmpeg) — ไม่เรียก AI ไม่มีค่าใช้จ่าย · ย้อนกลับได้ 1 ก้าวด้วยปุ่มย้อนคลิป
            </p>
          </div>
          <button onClick={onClose} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-secondary">
            <X size={14} />
          </button>
        </div>

        <div className="flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMode("crop")}
            className={`rounded-full px-3 py-1 border ${mode === "crop" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            ครอป (เลื่อน/ซูม)
          </button>
          <button
            type="button"
            onClick={() => setMode("trim")}
            className={`rounded-full px-3 py-1 border ${mode === "trim" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            ตัดช่วงเวลา
          </button>
        </div>

        {mode === "crop" ? (
          <>
            <div
              className="relative select-none overflow-hidden rounded-lg"
              onMouseMove={onCropMove}
              onMouseUp={() => (cropDrag.current = null)}
              onMouseLeave={() => (cropDrag.current = null)}
            >
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video src={src} autoPlay loop muted playsInline className="block w-full" />
              {cropZoom > 1 && (
                <>
                  <div
                    className="pointer-events-none absolute inset-0 bg-black/60"
                    style={{
                      clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${b.x * 100}% ${b.y * 100}%, ${b.x * 100}% ${(b.y + b.size) * 100}%, ${(b.x + b.size) * 100}% ${(b.y + b.size) * 100}%, ${(b.x + b.size) * 100}% ${b.y * 100}%, ${b.x * 100}% ${b.y * 100}%)`,
                    }}
                  />
                  <div
                    className="absolute cursor-move border-2 border-primary"
                    style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.size * 100}%`, height: `${b.size * 100}%` }}
                    onMouseDown={onCropDown}
                  />
                </>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="shrink-0 text-muted-foreground">ซูม {cropZoom.toFixed(1)}×</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.1}
                value={cropZoom}
                onChange={(e) => setCropZoom(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <p className="text-2xs text-muted-foreground leading-tight">
              เลื่อน slider เพื่อซูม แล้วลากกรอบเลือกบริเวณ — ใช้ทุกเฟรมทั้งคลิป ขนาดวิดีโอเท่าเดิม
              (ซูมมากภาพจะนุ่มลงตามส่วน)
            </p>
          </>
        ) : (
          <>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
              ref={vidRef}
              src={src}
              controls
              playsInline
              className="block w-full rounded-lg"
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
            />
            {/* timeline: click to seek; red spans = ranges marked for deletion */}
            <div className="relative h-4 w-full cursor-pointer rounded bg-secondary" onClick={seekTo}>
              {cuts.map((c, i) => (
                <div
                  key={i}
                  className="absolute top-0 h-full rounded bg-destructive/70"
                  style={{ left: `${(c.a / (duration || 1)) * 100}%`, width: `${((c.b - c.a) / (duration || 1)) * 100}%` }}
                />
              ))}
              {pendingIn != null && (
                <div
                  className="absolute top-0 h-full bg-warning/60"
                  style={{
                    left: `${(Math.min(pendingIn, current) / (duration || 1)) * 100}%`,
                    width: `${(Math.abs(current - pendingIn) / (duration || 1)) * 100}%`,
                  }}
                />
              )}
              <div className="absolute top-0 h-full w-0.5 bg-foreground" style={{ left: `${(current / (duration || 1)) * 100}%` }} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-2xs">
              <span className="font-mono text-muted-foreground">{fmtSec(current)} / {fmtSec(duration)}</span>
              {pendingIn == null ? (
                <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs" disabled={busy || !duration} onClick={() => setPendingIn(current)}>
                  เริ่มตัดตรงนี้
                </Button>
              ) : (
                <>
                  <Button
                    type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs"
                    disabled={busy || Math.abs(current - pendingIn) < 0.05}
                    onClick={() => {
                      setCuts((p) => [...p, { a: Math.min(pendingIn, current), b: Math.max(pendingIn, current) }])
                      setPendingIn(null)
                    }}
                  >
                    ตัดถึงตรงนี้ ({fmtSec(pendingIn)} → {fmtSec(current)})
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs" onClick={() => setPendingIn(null)}>
                    ยกเลิก
                  </Button>
                </>
              )}
              <Button
                type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs"
                disabled={busy || !duration || duration - current < 0.05}
                onClick={() => setCuts((p) => [...p, { a: current, b: duration }])}
                title="ตัดตั้งแต่ตำแหน่งนี้จนจบคลิปทิ้ง"
              >
                ให้คลิปจบตรงนี้
              </Button>
            </div>
            {cuts.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {cuts.map((c, i) => (
                  <span key={i} className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-2xs">
                    ตัด {fmtSec(c.a)}–{fmtSec(c.b)}
                    <button type="button" onClick={() => setCuts((p) => p.filter((_, idx) => idx !== i))} title="เอาช่วงตัดนี้ออก">
                      <X size={9} />
                    </button>
                  </span>
                ))}
                <span className="px-1 py-0.5 text-2xs text-muted-foreground">เหลือ {keptSec.toFixed(1)}s</span>
              </div>
            )}
            <p className="text-2xs text-muted-foreground leading-tight">
              เล่น/เลื่อนไปตำแหน่งที่ต้องการ แล้วกดปุ่มเพื่อทำเครื่องหมายช่วงที่จะตัดทิ้ง (แดง) — ตัดได้หลายช่วง
            </p>
          </>
        )}

        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="button" className="h-8 text-xs font-semibold" disabled={busy || !canApply} onClick={apply}>
          {busy ? (
            <><Loader2 size={13} className="animate-spin" /> กำลังประมวลผล...</>
          ) : mode === "crop" ? (
            "ครอปคลิป"
          ) : (
            "ตัดคลิป"
          )}
        </Button>
      </div>
    </div>,
    document.body
  )
}


export function Step6Video({ topic, storyboard, onBoardChange, onSavedRefresh }: { topic: string; storyboard: StoryboardDocument; onBoardChange?: (b: StoryboardDocument) => void; onSavedRefresh?: () => void }) {
  const { run } = useRun()
  const [confirm, confirmDialog] = useConfirm()
  const [board, setBoard] = useState(storyboard)
  // Images the ref pickers can offer instead of an upload — see useRefSources.
  const { generatedGallery, menuRefs } = useRefSources(board)
  // last board persisted via the save button — this step lifts to videoBoard, not the `storyboard`
  // prop, so prop identity never flips back after a save and can't clear the dirty flag by itself
  const [savedBoard, setSavedBoard] = useState<StoryboardDocument | null>(null)
  const dirty = useMemo(
    () => boardContent(board) !== boardContent(savedBoard ?? storyboard),
    [board, savedBoard, storyboard]
  )
  const [rows, setRows] = useState<Record<string, RowState>>({})
  const [uploadRows, setUploadRows] = useState<Record<string, { loading: boolean; error: string }>>({})
  const [vidBatch, setVidBatch] = useState({ running: false, done: 0, total: 0 })
  const [revBatch, setRevBatch] = useState({ running: false, done: 0, total: 0 })
  const [subBatch, setSubBatch] = useState({ running: false, done: 0, total: 0 })
  const [expandedVideo, setExpandedVideo] = useState<string | null>(null)
  const [gridDensity, setGridDensity] = useGridDensity("ui.step6GridDensity")
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingUpload = useRef<{ sceneId: string; no: number; oldUrl: string } | null>(null)
  const vidAbort = useRef<Map<string, AbortController>>(new Map())
  const vidBatchStopped = useRef(false)

  // Step 5 now forwards EVERY board edit upward (not just its bulk generate), so this can fire
  // after the user already rendered videos here in Step 6 — a plain overwrite would blow away
  // locally-rendered generated_img/generated_video with the video-less copy Step 5 knows about.
  // Merge instead: take the incoming prop's text fields (prompt_video etc, matched by scene_id+no)
  // but keep whatever media this component already has for that shot.
  useEffect(() => {
    setBoard((prev) => ({
      ...storyboard,
      scenes: storyboard.scenes.map((sc) => {
        const prevSc = prev.scenes.find((p) => p.scene_id === sc.scene_id)
        return {
          ...sc,
          shots: sc.shots.map((sh) => {
            const prevSh = prevSc?.shots.find((p) => p.no === sh.no)
            return prevSh
              ? { ...sh, generated_img: prevSh.generated_img, generated_video: prevSh.generated_video, omni_chain: prevSh.omni_chain }
              : sh
          }),
        }
      }),
    }))
  }, [storyboard])

  // Lift the live board (with freshly-rendered generated_video + session transition edits) up to
  // the parent so the Merge step (Step 7) renders from exactly what's shown here.
  useEffect(() => {
    onBoardChange?.(board)
  }, [board, onBoardChange])

  const key = (sceneId: string, no: number) => `${sceneId}#${no}`

  const patchShotVideo = (sceneId: string, no: number, url: string) => {
    setBoard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((sc) =>
        sc.scene_id !== sceneId ? sc : { ...sc, shots: sc.shots.map((sh) => (sh.no === no ? { ...sh, generated_video: url } : sh)) }
      ),
    }))
    // Regenerate/upload-replace renders the new clip to the SAME s3_key as before (deterministic
    // filename), so `generated_video` is often the identical URL string pre/post-render — the
    // <video src> attribute never changes, and the browser keeps showing its cached OLD bytes even
    // though the file on disk/S3 was overwritten ("gen ใหม่แต่โชว์ video เดิม"). Bumping this tick
    // (already used to cache-bust after revoice) on every successful video write forces a reload
    // regardless of whether the URL text itself happened to change.
    if (url) {
      const k = key(sceneId, no)
      setRows((r) => ({ ...r, [k]: { ...r[k], revoiceTick: (r[k]?.revoiceTick ?? 0) + 1 } }))
    }
  }
  const patchOmniChain = (sceneId: string, no: number, chained: boolean) => {
    setBoard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((sc) =>
        sc.scene_id !== sceneId ? sc : { ...sc, shots: sc.shots.map((sh) => (sh.no === no ? { ...sh, omni_chain: chained } : sh)) }
      ),
    }))
  }
  const patchShotPrompt = (sceneId: string, no: number, promptVideo: string) => {
    setBoard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((sc) =>
        sc.scene_id !== sceneId ? sc : { ...sc, shots: sc.shots.map((sh) => (sh.no === no ? { ...sh, prompt_video: promptVideo } : sh)) }
      ),
    }))
  }

  // Per-shot prompt_video regen — Step 6 owns the join_with_prev dropdown, and changing it re-orders
  // the shot's Omni image refs, stranding the prompt authored against the old order. Voice config
  // has no UI here, so the request omits it and the backend's defaults (which match Step 5's initial
  // values) apply.
  const vpCtx = useVideoPromptGenApi(board, topic, run?.id ?? null)
  const regenPrompt = async (sceneId: string, sh: StoryboardShot) => {
    if (vpCtx.status(sceneId, sh.no)?.loading) { vpCtx.stop(sceneId, sh.no); return }
    const p = await vpCtx.generate(sh, sceneId)
    if (p == null) return
    patchShotPrompt(sceneId, sh.no, p)
    if (sh.shot_id != null) runsApi.updateShotPromptVideo(sh.shot_id, p).catch(() => {})
  }

  /** Swap the shot back to the clip this one replaced. Symmetric — pressing again redoes. The
   * backend also drops the Omni edit conversation (it belonged to the version we stepped away
   * from), so mirror that locally or the card would keep offering "แก้ต่อ". */
  const undoVideo = async (sceneId: string, no: number, shotId: number | null) => {
    if (shotId == null) return
    const k = key(sceneId, no)
    try {
      const r = await stepsApi.videoUndo(shotId)
      patchShotVideo(sceneId, no, r.url)
      patchOmniChain(sceneId, no, false)
      setBoard((prev) => ({
        ...prev,
        scenes: prev.scenes.map((sc) =>
          sc.scene_id !== sceneId ? sc : { ...sc, shots: sc.shots.map((sh) => (sh.no === no ? { ...sh, has_prev_video: r.has_prev } : sh)) }
        ),
      }))
      setRows((rr) => ({
        ...rr,
        [k]: {
          ...rr[k],
          revoiceTick: (rr[k]?.revoiceTick ?? 0) + 1,
          error: "",
          undoneTo: rr[k]?.undoneTo && rr[k]?.undoneTo === r.url ? "" : r.url,
        },
      }))
    } catch (e) {
      setRows((rr) => ({ ...rr, [k]: { ...rr[k], error: e instanceof Error ? e.message : "ย้อนคลิปไม่สำเร็จ" } }))
    }
  }

  /** Open/close the clip-history panel, loading it the first time it is opened. */
  const toggleHistory = async (sceneId: string, no: number, shotId: number | null) => {
    const k = key(sceneId, no)
    const wasOpen = !!rows[k]?.historyOpen
    setRows((r) => ({ ...r, [k]: { ...r[k], historyOpen: !wasOpen } }))
    if (wasOpen || shotId == null) return
    setRows((r) => ({ ...r, [k]: { ...r[k], historyBusy: true } }))
    try {
      const h = await runsApi.listShotVideoHistory(shotId)
      setRows((r) => ({ ...r, [k]: { ...r[k], history: h, historyBusy: false, error: "" } }))
    } catch (e) {
      setRows((r) => ({ ...r, [k]: { ...r[k], historyBusy: false, error: e instanceof Error ? e.message : "โหลดประวัติคลิปไม่สำเร็จ" } }))
    }
  }

  /** Switch the shot to an older clip. Same follow-up as undoVideo: the omni edit conversation
   * belonged to the clip being replaced, and the <video> serves a fixed url so it needs the tick
   * to reload rather than keep showing the frame it already has. */
  const useHistoryClip = async (sceneId: string, no: number, shotId: number | null, clip: { id: string; url: string }) => {
    if (shotId == null) return
    const k = key(sceneId, no)
    try {
      await runsApi.activateShotVideo(shotId, clip.id)
      patchShotVideo(sceneId, no, clip.url)
      patchOmniChain(sceneId, no, false)
      const h = await runsApi.listShotVideoHistory(shotId)
      setRows((r) => ({ ...r, [k]: { ...r[k], history: h, revoiceTick: (r[k]?.revoiceTick ?? 0) + 1, error: "" } }))
    } catch (e) {
      setRows((r) => ({ ...r, [k]: { ...r[k], error: e instanceof Error ? e.message : "สลับคลิปไม่สำเร็จ" } }))
    }
  }

  const allShots = board.scenes.flatMap((sc) => sc.shots.map((sh) => ({ sc, sh })))

  const stopVid = (k: string) => vidAbort.current.get(k)?.abort()
  const stopVideos = () => {
    vidBatchStopped.current = true
    vidAbort.current.forEach((c) => c.abort())
    vidAbort.current.clear()
  }
  // vidBatch.running matters: between two sequential renders no ROW is loading, so without it the
  // stop button and the app-level "work in progress" banner both blinked out mid-batch.
  const anyVideoRunning =
    vidBatch.running || revBatch.running || subBatch.running || Object.values(rows).some((r) => r.loading)
  useReportRunning(6, anyVideoRunning)

  const genOne = async (
    sceneId: string,
    no: number,
    promptVideo: string,
    shot: StoryboardShot,
    prevVideoUrl = "",
    matchCut = false,
  ) => {
    if (shot.generated_video && run?.id) {
      runsApi.logRegen(run.id, { step: "video", action: "regenerate", scene_id: sceneId, no })
    }
    const k = key(sceneId, no)
    setRows((r) => ({ ...r, [k]: { ...(r[k] ?? {}), loading: true, status: "Submitting…", error: "" } }))
    const ac = new AbortController()
    vidAbort.current.set(k, ac)
    try {
      for await (const ev of stepsApi.video(
        {
          topic,
          scene_id: sceneId,
          no,
          prompt_video: promptVideo,
          shot_kind: shot.shot_kind,
          image_url: shot.generated_img,
          use_image_seed: !!shot.generated_img,
          aspect_ratio: "16:9",
          shot_id: shot.shot_id ?? null,
          run_id: run?.id ?? null,
          engine: "omni",
          prev_video_url: prevVideoUrl,
          match_cut: matchCut,
        },
        ac.signal
      )) {
        if (ev.type === "status") setRows((r) => ({ ...r, [k]: { ...r[k], status: String(ev.message ?? "") } }))
        else if (ev.type === "qc_retry")
          setRows((r) => ({ ...r, [k]: { ...r[k], status: `QC ไม่ผ่าน (${(ev.issues as string[] | undefined)?.join(" · ") ?? ""}) → render ใหม่ ${ev.attempt}/${ev.max_regens}` } }))
        else if (ev.type === "video_generated") {
          patchShotVideo(sceneId, no, String(ev.url))
          setRows((r) => ({
            ...r,
            [k]: {
              ...r[k],
              // a re-render overwrites the clip at the SAME url, exactly like a revoice does — without
              // the bump the <video> keeps playing the old take, and the NEXT shot's ref strip keeps
              // showing the old last frame
              revoiceTick: (r[k]?.revoiceTick ?? 0) + 1,
              qcPassed: ev.qc_passed !== false,
              qcIssues: (ev.qc_issues as string[]) ?? [],
              qcSuggestedPrompt: (ev.qc_suggested_prompt as string) ?? "",
              useQcFeedback: r[k]?.useQcFeedback ?? true,
            },
          }))
        } else if (ev.type === "error") setRows((r) => ({ ...r, [k]: { ...r[k], error: String(ev.message ?? "") } }))
      }
    } catch (e) {
      setRows((r) => ({ ...r, [k]: { ...r[k], error: e instanceof Error && e.name === "AbortError" ? "หยุดโดยผู้ใช้" : "Request failed" } }))
    } finally {
      vidAbort.current.delete(k)
      setRows((r) => ({ ...r, [k]: { ...r[k], loading: false, status: "" } }))
    }
  }

  const revoiceOne = async (sceneId: string, no: number, videoUrl: string, voiceOver: string, voiceOvers: string[] = []) => {
    // Registered in the SAME vidAbort map video-gen uses, so both stopVid(k) (per-row) and
    // stopVideos() (the batch "หยุดเรนเดอร์ทั้งหมด" button) can actually cancel a revoice call —
    // mediaApi.revoice previously had NO abort support at all, so pressing stop mid-batch did
    // nothing (the backend kept running/billing every queued revoice regardless).
    const k = key(sceneId, no)
    const ac = new AbortController()
    vidAbort.current.set(k, ac)
    try {
      await mediaApi.revoice({ topic, scene_id: sceneId, no, video_url: videoUrl, voice_over: voiceOver, voice_overs: voiceOvers }, ac.signal)
    } finally {
      vidAbort.current.delete(k)
    }
    setRows((r) => ({ ...r, [k]: { ...r[k], revoiceTick: (r[k]?.revoiceTick ?? 0) + 1 } }))
  }

  const triggerUpload = (sceneId: string, no: number, oldUrl: string) => {
    pendingUpload.current = { sceneId, no, oldUrl }
    fileInputRef.current?.click()
  }
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !pendingUpload.current) return
    e.target.value = ""
    const { sceneId, no, oldUrl } = pendingUpload.current
    pendingUpload.current = null
    const k = key(sceneId, no)
    const shot = allShots.find((x) => x.sc.scene_id === sceneId && x.sh.no === no)?.sh
    setUploadRows((r) => ({ ...r, [k]: { loading: true, error: "" } }))
    try {
      const r = await mediaApi.uploadShotVideo({ file, sceneId, no, topic, oldUrl, shotId: shot?.shot_id ?? null, runId: run?.id ?? null })
      if (oldUrl && run?.id) runsApi.logRegen(run.id, { step: "video", action: "upload_replace", scene_id: sceneId, no })
      patchShotVideo(sceneId, no, r.url)
      setUploadRows((rr) => ({ ...rr, [k]: { loading: false, error: "" } }))
    } catch (err) {
      setUploadRows((rr) => ({ ...rr, [k]: { loading: false, error: err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ" } }))
    }
  }

  const haveVideos = allShots.some(({ sh }) => sh.generated_video)

  const buildJobs = (regen: boolean) => {
    const jobs: (() => Promise<void>)[] = []
    allShots.forEach(({ sc, sh }, i) => {
      if (sh.generated_video && !regen) return
      if (!sh.prompt_video) return
      const prev = allShots[i - 1]
      // continuous/match_cut → chain from the previous same-scene clip's last frame
      const prevVideoUrl = (sh.join_with_prev === "continuous" || sh.join_with_prev === "match_cut") && prev && prev.sc.scene_id === sc.scene_id ? prev.sh.generated_video : ""
      jobs.push(() => genOne(sc.scene_id, sh.no, sh.prompt_video, sh, prevVideoUrl, sh.join_with_prev === "match_cut"))
    })
    return jobs
  }

  const generateAllVideos = async () => {
    // This used to be two window.confirms in a row, and the first one had no way out: OK meant
    // "re-render every shot" and Cancel meant "render the missing ones" — both spend money, and
    // there was no third answer for "actually, neither". One dialog, three real answers, and the
    // cost estimate is on the buttons rather than in a second prompt the user has to reach.
    let regen = false
    if (haveVideos) {
      const missing = buildJobs(false).length
      const all = buildJobs(true).length
      const est = (n: number) => Math.ceil(((n * 6) / 60) * 1.5)
      const pick = await confirm({
        message: `บางช็อตมีวิดีโอแล้ว — จะเรนเดอร์แบบไหน?\nOmni คิดค่าใช้จ่ายต่อคลิป`,
        choices: [
          ...(missing
            ? [{ value: "missing", label: `เฉพาะที่ยังไม่มี (${missing} คลิป)`,
                 hint: `~${est(missing)} นาที`, variant: "default" as const }]
            : []),
          { value: "all", label: `ทับใหม่ทั้งหมด (${all} คลิป)`,
            hint: `~${est(all)} นาที · ของเดิมหายทั้งหมด`, variant: "destructive" as const },
        ],
      })
      if (!pick) return
      regen = pick === "all"
    }
    const jobs = buildJobs(regen)
    if (!jobs.length) return
    if (!haveVideos) {
      const estMin = Math.ceil(((jobs.length * 6) / 60) * 1.5)
      const ok = await confirm({
        message: `จะเรนเดอร์ ${jobs.length} คลิป — Omni คิดค่าใช้จ่ายต่อคลิป`,
        choices: [{ value: "go", label: "เรนเดอร์", hint: `~${estMin} นาที` }],
      })
      if (!ok) return
    }
    vidBatchStopped.current = false
    setVidBatch({ running: true, done: 0, total: jobs.length })
    for (const job of jobs) {
      if (vidBatchStopped.current) break
      await job()
      setVidBatch((b) => ({ ...b, done: b.done + 1 }))
    }
    setVidBatch((b) => ({ ...b, running: false }))
  }

  const revoiceVos = (sh: StoryboardShot): string[] => {
    return sh.voice_over.trim() ? [sh.voice_over] : []
  }
  const revoiceEligible = (sh: StoryboardShot) => !!sh.generated_video && revoiceVos(sh).length > 0
  const haveRevoiceable = allShots.some(({ sh }) => revoiceEligible(sh))
  const revoiceAll = async () => {
    const jobs = allShots
      .filter(({ sh }) => revoiceEligible(sh))
      .map(({ sc, sh }) => () => {
        const vos = revoiceVos(sh)
        return revoiceOne(sc.scene_id, sh.no, sh.generated_video, vos.join(" "), vos.length > 1 ? vos : [])
      })
    if (!jobs.length) return
    vidBatchStopped.current = false
    setRevBatch({ running: true, done: 0, total: jobs.length })
    for (const job of jobs) {
      // This check was MISSING before — stopVideos() set the flag and aborted the current job's
      // fetch, but the loop kept firing every remaining job regardless, so a "stop" mid-revoice-all
      // only cancelled the ONE in-flight call and let the rest run (and bill TTS) uninterrupted.
      if (vidBatchStopped.current) break
      try {
        await job()
      } catch (e) {
        if (!(e instanceof Error) || e.name !== "AbortError") throw e
        break   // aborted (stopVideos) — stop the batch instead of surfacing an error
      }
      setRevBatch((b) => ({ ...b, done: b.done + 1 }))
    }
    setRevBatch({ running: false, done: 0, total: 0 })
  }

  // Burn a caption into every rendered clip that has a voice_over, timed to its speech window — the
  // one-click "all" companion to the per-shot 💬 button. stepsApi.subtitle is a plain POST (no
  // AbortSignal), so a mid-batch stop can only skip the remaining jobs, not cancel the in-flight one.
  const subtitleEligible = (sh: StoryboardShot) => !!sh.generated_video && !!sh.voice_over.trim()
  const haveSubtitleable = allShots.some(({ sh }) => subtitleEligible(sh))
  const subtitleAll = async () => {
    const jobs = allShots
      .filter(({ sh }) => subtitleEligible(sh))
      .map(({ sc, sh }) => async () => {
        await stepsApi.subtitle({ video_url: sh.generated_video, text: sh.voice_over.trim(), scene_id: sc.scene_id, no: sh.no })
        const k = key(sc.scene_id, sh.no)
        setRows((r) => ({ ...r, [k]: { ...r[k], revoiceTick: (r[k]?.revoiceTick ?? 0) + 1 } }))
      })
    if (!jobs.length) return
    vidBatchStopped.current = false
    setSubBatch({ running: true, done: 0, total: jobs.length })
    for (const job of jobs) {
      if (vidBatchStopped.current) break
      try {
        await job()
      } catch {
        break
      }
      setSubBatch((b) => ({ ...b, done: b.done + 1 }))
    }
    setSubBatch({ running: false, done: 0, total: 0 })
  }

  return (
    // RefManifestProvider: one batched ref_manifest POST for all this board's strips, not one each.
    <RefManifestProvider>
    <div className="flex flex-col gap-4">
      {confirmDialog}
      <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={handleFileChange} />

      {/* PageHeader pattern (design.md): no station card — the header sits on the canvas, one
          filled CTA (the paid render), everything else quiet. Tools live in the toolbar row. */}
      <PageHeader
        icon={<Film />}
        title="Video"
        status={`${board.scenes.reduce((n, sc) => n + sc.shots.filter((sh) => sh.generated_video).length, 0)}/${board.scenes.reduce((n, sc) => n + sc.shots.length, 0)} ช็อตมีคลิปแล้ว`}
        actions={
          <>
            {anyVideoRunning && (
              <Button onClick={stopVideos} variant="destructive" size="sm" className="gap-1.5">
                <X size={14} /> หยุดเรนเดอร์ทั้งหมด
              </Button>
            )}
            <Button
              onClick={revoiceAll}
              disabled={revBatch.running || !haveRevoiceable}
              variant="outline"
              size="sm"
              className="gap-1.5"
              title={!haveRevoiceable ? "ไม่มีช็อตที่มีทั้งวิดีโอและ voice over ให้พากย์" : "แทนเสียงพูดด้วย TTS ทุกช็อตที่มี voice over"}
            >
              {revBatch.running ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> พากย์เสียง {revBatch.done}/{revBatch.total}…
                </>
              ) : (
                <>
                  <Mic size={14} /> พากย์เสียงทั้งหมด
                </>
              )}
            </Button>
            <Button
              onClick={subtitleAll}
              disabled={subBatch.running || !haveSubtitleable}
              variant="outline"
              size="sm"
              className="gap-1.5"
              title={!haveSubtitleable ? "ไม่มีช็อตที่มีทั้งวิดีโอและ voice over ให้เบิร์นซับ" : "เบิร์นซับตามช่วงพูดทุกช็อตที่มี voice over"}
            >
              {subBatch.running ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> เบิร์นซับ {subBatch.done}/{subBatch.total}…
                </>
              ) : (
                <>
                  <MessageSquare size={14} /> เบิร์นซับทั้งหมด
                </>
              )}
            </Button>
            <Button onClick={generateAllVideos} disabled={vidBatch.running || anyVideoRunning} size="sm" className="gap-1.5">
              {vidBatch.running ? (
                <>
                  {/* Thai in the body, English only for nav/step names and technical terms — this
                      one button flipped languages depending on its own state. */}
                  <Loader2 size={14} className="animate-spin" /> กำลังเรนเดอร์ {vidBatch.done}/{vidBatch.total}…
                </>
              ) : (
                <>
                  <Sparkles size={14} /> เรนเดอร์วิดีโอทั้งหมด
                </>
              )}
            </Button>
          </>
        }
        toolbar={
          <>
            <GridDensitySelector value={gridDensity} onChange={setGridDensity} />
            <ExportPdfButton getHtml={() => exportStoryboardHtml(board)} filename={`storyboard_${board.title || topic}`} />
          </>
        }
      />

      {run && (
        <SaveDocButton
          // Compared by CONTENT, not object identity: this step rebuilds `board` on every prop sync
          // and every finished render, so an identity check reported unsaved edits on a board nobody
          // had touched — and saving it changed nothing, which read as a broken button. Same text
          // projection the server dedupes on (see lib/boardContent), so the two cannot disagree.
          dirty={dirty}
          save={(force) => runsApi.saveStoryboard(run.id, board, force)}
          onSaved={() => { setSavedBoard(board); onSavedRefresh?.() }}
        />
      )}

      {/* Storyboard history — same reason as Step 5: a board switch is usually decided while
          looking at the clips, and Step 3 was the only place offering it. Loading a version here
          also feeds Step 7, through the onBoardChange effect above. */}
      <DocVersionBar
        runId={run?.id ?? null}
        kind="storyboard"
        currentVersion={null}
        onLoad={(doc) => setBoard(doc)}
      />

      <EditContext.Provider value={(path, value) => setBoard((prev) => setAtPath(prev, path, value))}>
      {board.scenes.map((sc, sceneIdx) => {
        return (
          <SceneGroup
            key={sc.scene_id}
            sceneId={sc.scene_id}
            sceneName={`${sc.shots.length} shots`}
            gridClassName={GRID_DENSITY_CLASS[gridDensity]}
          >
            {sc.shots.map((sh, hi) => {
                const k = key(sc.scene_id, sh.no)
                const rs = rows[k]
                const shotIdx = allShots.findIndex((x) => x.sc.scene_id === sc.scene_id && x.sh.no === sh.no)
                const prevShotForOmni = allShots[shotIdx - 1]
                // continuous/match_cut → chain from the previous same-scene clip's last frame
                const prevVideoUrl = (sh.join_with_prev === "continuous" || sh.join_with_prev === "match_cut") && prevShotForOmni && prevShotForOmni.sc.scene_id === sc.scene_id ? prevShotForOmni.sh.generated_video : ""
                // The prev clip's url is fixed per shot, so a re-render leaves it unchanged — its tick
                // is what actually says "that clip is a different take now".
                const prevTick = prevShotForOmni ? rows[key(prevShotForOmni.sc.scene_id, prevShotForOmni.sh.no)]?.revoiceTick ?? 0 : 0
                const refStripKey = `${prevVideoUrl}#${prevTick}#${sh.prompt_video}`
                const attachFb = QC_UI && !!(rs?.qcPassed === false && rs?.qcSuggestedPrompt && rs?.useQcFeedback !== false)
                const tick = rs?.revoiceTick ?? 0
                const videoSrc = sh.generated_video ? `${resolveMediaUrl(sh.generated_video)}${tick ? `?t=${tick}` : ""}` : ""

                return (
                  <Card
                    id={`shot-video-${sc.scene_id}-${sh.no}`}
                    key={k}
                    // Same status-edge card language as Steps 4 and 5 (design.md).
                    className={`border-l-4 ${sh.generated_video ? "border-l-success hover:border-structure/40" : "border-l-muted-foreground/25"}`}
                  >
                    <CardContent className="flex flex-col gap-3 pt-6">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-2xs font-black text-structure bg-structure/10 border border-structure/25 px-2.5 py-1 rounded-lg font-mono">
                            {sc.scene_id}.{sh.no}
                          </span>
                          {sh.shot_kind && <span className="text-2xs text-muted-foreground px-2 py-0.5 rounded bg-secondary border capitalize">{sh.shot_kind}</span>}
                        </div>
                        <JoinSelect shot={sh} path={["scenes", sceneIdx, "shots", hi]} />
                      </div>

                      <Section
                        icon={<ImageIcon size={13} />}
                        title="Image refs (Omni)"
                        open={!!rs?.refsOpen}
                        onToggle={() => setRows((r) => ({ ...r, [k]: { ...r[k], refsOpen: !r[k]?.refsOpen } }))}
                      >
                      <OmniRefStrip
                        shotId={sh.shot_id ?? null}
                        prevShotId={
                          (sh.join_with_prev === "continuous" || sh.join_with_prev === "match_cut") && prevShotForOmni && prevShotForOmni.sc.scene_id === sc.scene_id
                            ? (prevShotForOmni.sh.shot_id ?? null)
                            : null
                        }
                        matchCut={sh.join_with_prev === "match_cut"}
                        refetchKey={refStripKey}
                        onRegenerate={() => regenPrompt(sc.scene_id, sh)}
                        regenerating={!!vpCtx.status(sc.scene_id, sh.no)?.loading}
                        topic={topic}
                        sceneId={sc.scene_id}
                        no={sh.no}
                        runId={run?.id ?? null}
                        generatedGallery={generatedGallery}
                        menuRefs={menuRefs}
                      />
                      </Section>

                      <Section
                        icon={<Film size={13} />}
                        title="prompt_video"
                        badge={sh.prompt_video ? `${sh.prompt_video.length} ตัวอักษร` : "ยังไม่มี"}
                        open={!!rs?.promptOpen}
                        onToggle={() => setRows((r) => ({ ...r, [k]: { ...r[k], promptOpen: !r[k]?.promptOpen } }))}
                      >
                      <Textarea
                        value={sh.prompt_video}
                        onChange={(e) => patchShotPrompt(sc.scene_id, sh.no, e.target.value)}
                        onBlur={(e) => {
                          // Hand-typed prompt lives only in this tab until persisted — the regen
                          // button already saves via updateShotPromptVideo, typing never did.
                          if (sh.shot_id != null) runsApi.updateShotPromptVideo(sh.shot_id, e.target.value).catch(() => {})
                        }}
                        placeholder="— ยังไม่มี prompt_video (ย้อนทำ Step 5 ก่อน) หรือพิมพ์สดได้เลย —"
                        rows={8}
                        className="text-body font-mono"
                      />
                      </Section>

                      {sh.generated_video ? (
                        <div className="flex flex-col gap-2">
                          {/* Reset to a loading placeholder instead of leaving the OLD clip playing
                             while a re-render is in flight — otherwise "เรนเดอร์ช็อตนี้ใหม่" looked
                             like it did nothing until the new clip popped in a minute or two later. */}
                          {rs?.loading ? (
                            <div className="flex aspect-video w-full items-center justify-center gap-1.5 rounded-xl border bg-black/80 text-2xs text-white/70">
                              <Loader2 size={13} className="animate-spin text-primary" />
                              <span>กำลังเรนเดอร์คลิปใหม่...</span>
                            </div>
                          ) : (
                            <div className="relative rounded-xl border overflow-hidden bg-black">
                              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                              <video
                                key={tick}
                                src={videoSrc}
                                controls
                                // Headers only. This renders once per shot and App keeps every step
                                // mounted behind display:none, which does not stop media loading —
                                // without this the whole board's clips download in the background.
                                // Must stay "metadata", not "none": onLoadedMetadata below is what
                                // fills in the real duration.
                                preload="metadata"
                                // Capped: a 16:9 clip in a one-column density filled most of the
                                // viewport, pushing every control below the fold.
                                className="w-full max-h-56 rounded-xl bg-black/20"
                                onLoadedMetadata={(e) => {
                                  const dur = e.currentTarget.duration
                                  setRows((r) => ({ ...r, [k]: { ...r[k], dur } }))
                                }}
                              />
                              <ExpandVideoBtn onClick={() => setExpandedVideo(videoSrc)} />
                            </div>
                          )}
                          <div className="flex items-center justify-between text-2xs text-muted-foreground font-mono">
                            <span>
                              {rs?.dur
                                ? `${rs.dur.toFixed(1)}s`
                                : sh.target_seconds
                                  ? `~${sh.target_seconds.toFixed(1)}s (ตั้งไว้)`
                                  : `~${estimateOmniSeconds(sh.voice_over).toFixed(1)}s (ประมาณ)`}
                            </span>
                            <span>16:9</span>
                          </div>

                          {/* Re-rendering one shot's image deliberately leaves its clip alone — the
                             clip may still be usable, and dropping it would throw away a paid
                             render on a guess. This says which ones the image moved out from
                             under, so the choice is the operator's. */}
                          {sh.video_stale && sh.generated_video && (
                            <div className="flex items-center gap-2 rounded border border-warning/40 bg-warning/10 px-2 py-1">
                              <span className="text-2xs leading-tight text-warning">
                                ⚠ รูปของช็อตนี้ถูกสร้างใหม่หลังคลิป — คลิปยังเป็นภาพเก่า ควรเรนเดอร์ใหม่
                              </span>
                            </div>
                          )}
                          {QC_UI && rs?.qcPassed === false && (
                            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 space-y-2">
                              <p className="text-2xs text-destructive font-semibold flex items-center gap-1.5">
                                <AlertTriangle size={13} /> ช็อตนี้ตรวจ QC ไม่ผ่าน: {(rs.qcIssues ?? []).join(" · ") || "—"}
                              </p>
                              {rs.qcSuggestedPrompt && (
                                <div className="space-y-1.5">
                                  <label className="flex items-center gap-2 text-2xs cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={rs.useQcFeedback !== false}
                                      onChange={(e) => setRows((r) => ({ ...r, [k]: { ...r[k], useQcFeedback: e.target.checked } }))}
                                      className="rounded"
                                    />
                                    แนบคำแนะนำของ QC ตอนเรนเดอร์ใหม่
                                  </label>
                                  <details className="text-2xs text-muted-foreground">
                                    <summary className="cursor-pointer hover:text-foreground">ดู Prompt ปรับปรุงที่เสนอ</summary>
                                    <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border bg-secondary/30 p-2 font-mono text-2xs">{rs.qcSuggestedPrompt}</pre>
                                  </details>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Same two-row button layout as Step 4's shot card: the primary action
                              fills the row with its icon-only companions beside it, secondary tools
                              go in a 2-up grid below. This row used to be bare text links with no
                              chrome at all, which read as caption text rather than as controls. */}
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-1">
                              <GenerateBtn
                                loading={!!rs?.loading}
                                disabled={false}
                                onClick={() => genOne(sc.scene_id, sh.no, attachFb ? rs!.qcSuggestedPrompt! : sh.prompt_video, sh, prevVideoUrl, sh.join_with_prev === "match_cut")}
                                onStop={() => stopVid(k)}
                                label={attachFb ? "เรนเดอร์ใหม่ (+แก้ QC)" : "เรนเดอร์ช็อตนี้ใหม่"}
                                className="flex-1 h-8 text-xs font-semibold"
                              />
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 w-8 shrink-0 p-0"
                                onClick={() => triggerUpload(sc.scene_id, sh.no, sh.generated_video)}
                                disabled={uploadRows[k]?.loading}
                                title={uploadRows[k]?.loading ? "กำลังอัปโหลด…" : "อัปโหลดคลิปแทนที่ช็อตนี้"}
                              >
                                {uploadRows[k]?.loading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                              </Button>
                              <Button asChild variant="outline" size="sm" className="h-8 w-8 shrink-0 p-0" title="ดาวน์โหลดคลิปนี้">
                                <a href={`/api/download?url=${encodeURIComponent(resolveMediaUrl(sh.generated_video))}`}>
                                  <Download size={13} />
                                </a>
                              </Button>
                            </div>
                            {(sh.shot_id != null || sh.has_prev_video) && (
                              <div className="grid grid-cols-2 gap-1">
                                {sh.shot_id != null && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-2xs px-1.5 truncate"
                                    onClick={() => setRows((r) => ({ ...r, [k]: { ...r[k], editOpen: true } }))}
                                    title={
                                      sh.omni_chain
                                        ? "แก้ไขคลิปต่อในบทสนทนา Omni เดิมของช็อตนี้"
                                        : "เปิดหน้าต่างแก้ไขคลิปด้วย Omni — แยกจากส่วน generate ของช็อตนี้"
                                    }
                                  >
                                    <Sparkles size={12} /> {sh.omni_chain ? "แก้ต่อด้วย AI" : "แก้ไขด้วย AI"}
                                  </Button>
                                )}
                                {sh.shot_id != null && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-2xs px-1.5 truncate"
                                    onClick={() => setRows((r) => ({ ...r, [k]: { ...r[k], trimOpen: true } }))}
                                    title="ครอป/เลื่อน/ซูมเฟรม หรือตัดช่วงเวลาทิ้ง — ทำในเครื่อง ไม่เรียก AI"
                                  >
                                    <Scissors size={12} /> ครอป/ตัดคลิป
                                  </Button>
                                )}
                                {sh.has_prev_video && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-2xs px-1.5 truncate col-span-2"
                                    onClick={() => undoVideo(sc.scene_id, sh.no, sh.shot_id ?? null)}
                                    disabled={rs?.loading}
                                    title={
                                      rs?.undoneTo && rs.undoneTo === sh.generated_video
                                        ? "กลับไปคลิปที่เพิ่งแทนที่ไป — ระบบจำได้ก้าวเดียว"
                                        : "สลับกลับไปคลิปที่ถูกแทนที่ (กดอีกครั้ง = กลับมาเหมือนเดิม) — ระบบจำได้ก้าวเดียว, ไม่ครอบคลุม revoice/เบิร์นซับ ที่เขียนทับไฟล์เดิม"
                                    }
                                  >
                                    {rs?.undoneTo && rs.undoneTo === sh.generated_video ? (
                                      <><Redo2 size={12} /> กลับไปคลิปล่าสุด</>
                                    ) : (
                                      <><Undo2 size={12} /> ย้อนคลิปก่อนหน้า</>
                                    )}
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                          {rs?.status && <p className="text-2xs text-muted-foreground font-mono">{rs.status}</p>}
                          {rs?.error && <ErrorBox>{rs.error}</ErrorBox>}
                          {uploadRows[k]?.error && <ErrorBox>{uploadRows[k].error}</ErrorBox>}

                          <Section
                            icon={<Mic size={13} className="text-structure" />}
                            title="เสียงพากย์ (Revoice)"
                            open={!!rs?.revoiceOpen}
                            onToggle={() => setRows((r) => ({ ...r, [k]: { ...r[k], revoiceOpen: !r[k]?.revoiceOpen } }))}
                          >
                            <RevoiceControl
                              topic={topic}
                              sceneId={sc.scene_id}
                              no={sh.no}
                              videoUrl={sh.generated_video}
                              defaultText={sh.voice_over}
                              onRevoiced={() => setRows((r) => ({ ...r, [k]: { ...r[k], revoiceTick: (r[k]?.revoiceTick ?? 0) + 1 } }))}
                            />
                          </Section>
                          <Section
                            icon={<MessageSquare size={13} />}
                            title="เบิร์นซับ (ตามช่วงพูด)"
                            open={!!rs?.subtitleOpen}
                            onToggle={() => setRows((r) => ({ ...r, [k]: { ...r[k], subtitleOpen: !r[k]?.subtitleOpen } }))}
                          >
                            <SubtitleControl
                              sceneId={sc.scene_id}
                              no={sh.no}
                              videoUrl={sh.generated_video}
                              defaultText={sh.voice_over}
                              onDone={() => setRows((r) => ({ ...r, [k]: { ...r[k], revoiceTick: (r[k]?.revoiceTick ?? 0) + 1 } }))}
                            />
                          </Section>
                          {sh.generated_video && sh.shot_id != null && (
                            <Section
                              icon={<History size={13} className="text-structure" />}
                              title="เวอร์ชันคลิป"
                              badge={rs?.history ? `${rs.history.clips.length} เวอร์ชัน` : undefined}
                              open={!!rs?.historyOpen}
                              onToggle={() => void toggleHistory(sc.scene_id, sh.no, sh.shot_id ?? null)}
                            >
                              {rs?.historyBusy ? (
                                <p className="text-2xs text-muted-foreground">กำลังโหลด…</p>
                              ) : !rs?.history?.clips.length ? (
                                <p className="text-2xs text-muted-foreground leading-relaxed">
                                  ยังไม่มีประวัติสำหรับช็อตนี้ — คลิปที่ render ก่อนระบบเก็บประวัติจะผูกกลับไม่ได้ ประวัติจะเริ่มนับจากการ render ครั้งถัดไป
                                </p>
                              ) : (
                                <div className="flex flex-col gap-1.5">
                                  {rs.history.clips.map((c) => {
                                    const active = c.id === rs.history!.current_asset_id
                                    return (
                                      <div key={c.id} className={`flex items-center gap-2 rounded-md border p-1.5 ${active ? "border-primary/50 bg-primary/5" : ""}`}>
                                        {/* preload="metadata": a history list is browsed, not watched — fetching
                                            every clip whole would cost more than the render it is undoing. */}
                                        <video src={resolveMediaUrl(c.url)} preload="metadata" muted
                                               className="h-10 w-16 shrink-0 rounded object-cover bg-black/20" />
                                        <div className="min-w-0 flex-1 leading-tight">
                                          <div className="flex items-center gap-1.5">
                                            <span className="text-2xs text-muted-foreground">
                                              {new Date(c.created_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}
                                            </span>
                                            {active && <span className="rounded bg-primary/15 px-1 text-2xs text-primary">ใช้อยู่</span>}
                                          </div>
                                          <span className="text-2xs text-muted-foreground/70">
                                            {c.duration_seconds ? `${c.duration_seconds.toFixed(1)}s · ` : ""}
                                            {c.refs_used.length ? `${c.refs_used.length} ref` : "ไม่มี ref บันทึกไว้"}
                                          </span>
                                        </div>
                                        {!active && (
                                          <Button variant="outline" size="sm" className="h-6 shrink-0 px-2 text-2xs"
                                                  onClick={() => void useHistoryClip(sc.scene_id, sh.no, sh.shot_id ?? null, c)}>
                                            ใช้คลิปนี้
                                          </Button>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </Section>
                          )}
                          {rs?.editOpen && sh.shot_id != null && (
                            <VideoEditModal
                              topic={topic}
                              sceneId={sc.scene_id}
                              no={sh.no}
                              shotId={sh.shot_id}
                              videoUrl={sh.generated_video}
                              chained={!!sh.omni_chain}
                              onClose={() => setRows((r) => ({ ...r, [k]: { ...r[k], editOpen: false } }))}
                              onEdited={(url) => {
                                if (url) patchShotVideo(sc.scene_id, sh.no, url)
                                patchOmniChain(sc.scene_id, sh.no, true)
                                setRows((r) => ({ ...r, [k]: { ...r[k], revoiceTick: (r[k]?.revoiceTick ?? 0) + 1 } }))
                              }}
                            />
                          )}
                          {rs?.trimOpen && sh.shot_id != null && (
                            <VideoTrimCropModal
                              topic={topic}
                              sceneId={sc.scene_id}
                              no={sh.no}
                              shotId={sh.shot_id}
                              videoUrl={sh.generated_video}
                              onClose={() => setRows((r) => ({ ...r, [k]: { ...r[k], trimOpen: false } }))}
                              onDone={(url) => {
                                patchShotVideo(sc.scene_id, sh.no, url)
                                // the rewritten clip supersedes the old one through set_shot_video,
                                // so undo now has a target; the Omni chain is reset server-side
                                patchOmniChain(sc.scene_id, sh.no, false)
                                setBoard((prev) => ({
                                  ...prev,
                                  scenes: prev.scenes.map((s2) =>
                                    s2.scene_id !== sc.scene_id ? s2 : { ...s2, shots: s2.shots.map((x) => (x.no === sh.no ? { ...x, has_prev_video: true } : x)) }
                                  ),
                                }))
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {rs?.loading ? (
                            <div className="flex items-center gap-3">
                              <Button onClick={() => stopVid(k)} variant="destructive" size="sm">
                                <X size={13} /> หยุด
                              </Button>
                              <span className="text-xs text-muted-foreground">{rs.status || "กำลังเริ่มงานเรนเดอร์..."}</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <Button
                                onClick={() => genOne(sc.scene_id, sh.no, sh.prompt_video, sh, prevVideoUrl, sh.join_with_prev === "match_cut")}
                                disabled={!sh.prompt_video.trim()}
                                size="sm"
                                className="flex-1 h-8 text-xs font-semibold"
                              >
                                <Sparkles size={13} /> เรนเดอร์วิดีโอ
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 w-8 shrink-0 p-0"
                                onClick={() => triggerUpload(sc.scene_id, sh.no, "")}
                                disabled={uploadRows[k]?.loading}
                                title={uploadRows[k]?.loading ? "กำลังอัปโหลด…" : "อัปโหลดวิดีโอเองแทนการเรนเดอร์"}
                              >
                                {uploadRows[k]?.loading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                              </Button>
                            </div>
                          )}
                          {rs?.status && <p className="text-2xs text-muted-foreground font-mono">{rs.status}</p>}
                          {rs?.error && <ErrorBox>{rs.error}</ErrorBox>}
                          {uploadRows[k]?.error && <ErrorBox>{uploadRows[k].error}</ErrorBox>}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
            })}
          </SceneGroup>
        )
      })}
      </EditContext.Provider>


      {expandedVideo && <VideoModal src={expandedVideo} onClose={() => setExpandedVideo(null)} />}

      <FilmstripTimeline
        items={allShots.map(({ sc, sh }) => ({
          id: `shot-video-${sc.scene_id}-${sh.no}`,
          label: `${sc.scene_id}.${sh.no}`,
          src: sh.generated_img,
          statusColor: rows[key(sc.scene_id, sh.no)]?.loading
            ? "bg-info"
            : rows[key(sc.scene_id, sh.no)]?.error
              ? "bg-destructive"
              : sh.generated_video
                ? "bg-success"
                : undefined,
        }))}
      />
    </div>
    </RefManifestProvider>
  )
}
