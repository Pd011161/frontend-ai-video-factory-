import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { AlertTriangle, ArrowRight, ChevronDown, Images, Loader2, Search, Upload, X, RefreshCw, Pencil, ImageIcon, Wand2, Palette, Undo2, Redo2 } from "lucide-react"
import {
  activeConfigApi,
  brandsApi,
  charactersApi,
  mediaApi,
  menusApi,
  resolveMediaUrl,
  runsApi,
  stepsApi,
  type Brand,
  type Character,
  type ShotImagePlan,
  type StoryboardDocument,
  type StoryboardShot,
} from "@/lib/api"
import { useRun } from "@/contexts/RunContext"

// QC is retired (2026-08): the backend no longer runs it (config.yaml output_qc.enabled=false),
// and this hides the banners/checkboxes for verdicts still stored on old shots. Code kept — flip
// this (and the yaml) to bring the whole feature back.
const QC_UI = false
import { useConfigSync } from "@/contexts/ConfigSyncContext"
import { useLightbox } from "@/contexts/LightboxContext"
import { useReportRunning } from "@/contexts/RunningStepsContext"
import { useStepStream } from "@/hooks/useStepStream"
import { useImagePromptGenApi } from "@/hooks/useImagePromptGenApi"
import { ImagePromptGenContext, useImagePromptGen } from "@/contexts/ImagePromptGenContext"
import { GenerateBtn } from "@/components/GenerateBtn"
import { PageHeader } from "@/components/PageHeader"
import { SaveDocButton } from "@/components/SaveDocButton"
import { ExportPdfButton } from "@/components/ExportPdfButton"
import { RunStatus, ProgressLines, ErrorBox, ErrorText } from "@/components/StepChrome"
import { ClickableImg } from "@/components/ClickableImg"
import { FilmstripTimeline } from "@/components/FilmstripTimeline"
import type { LightboxItem } from "@/contexts/LightboxContext"
import { exportStoryboardHtml } from "@/lib/htmlExport"
import { boardContent } from "@/lib/boardContent"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useModal } from "@/hooks/useModal"
// Shared with OmniRefStrip (Steps 5/6): the picker, its sources and its upload are identical on
// both sides — only where the pick is stored differs.
import { RefPickerModal, type GeneratedRefItem, type OverrideKind, type RefOverrides } from "@/components/RefPickerModal"
import { GRID_DENSITY_CLASS, GridDensitySelector, useGridDensity } from "@/components/GridDensity"
import { SceneGroup } from "@/components/SceneGroup"

type ImagePlan = ShotImagePlan

/** Ref key format matching the backend's dedup/removal key exactly (nodes.py:
 * `f"{u['kind']}|{u.get('label', '')}"`) — used both to mark a ref removed and to identify it
 * again once refs_used comes back from a fresh preview/generate. */
const refKey = (kind: string, label: string) => `${kind}|${label}`

/** Ported from v1's StoryboardShotCard MODES — how this shot's image was actually produced.
 * `image_generate_type` travelled all the way through the API and into the TS type but was never
 * rendered, so a frame copied or edited from the previous shot looked identical to a fresh render.
 * It decides where a bad image gets fixed: a wrong `process_chain`/`use_ref_img` frame is usually
 * inherited from the shot BEFORE it, while a wrong `new_generate` is that shot's own prompt/refs.
 * All four occur in practice (on the run this was added for: 39 / 37 / 5 / 3 of 84 shots).
 * `process_chain` is set in nodes.py when is_process; the rest come from the classifier. */
const GEN_MODES: Record<string, { icon: string; label: string; cls: string }> = {
  reuse_prev: { icon: "♻️", label: "ใช้รูปก่อนเลย", // deliberately theme-blind: this badge overlays a photo, so it stays dark in both themes
    cls: "bg-black/70 text-white/90" },
  use_ref_img: { icon: "🔗", label: "ปรับจากรูปก่อน", cls: "bg-info/70 text-info" },
  process_chain: { icon: "🍳", label: "ต่อสถานะอาหาร", cls: "bg-warning/70 text-warning" },
  new_generate: { icon: "✨", label: "สร้างใหม่", cls: "bg-success/70 text-success" },
}

/** Ref-thumbnail strip — ✕ toggles remove/restore (backend `removed_refs`); ✎ on the person /
 * kitchen / state refs opens the override picker (backend `ref_person`/`ref_scene`/`ref_state`),
 * restoring v1's swap-a-bad-ref flow that was lost in the refactor. */
function ImagePlanView({
  plan,
  removedKeys,
  onToggleRemove,
  overrides,
  onOverride,
}: {
  plan: ImagePlan
  removedKeys?: Set<string>
  onToggleRemove?: (key: string) => void
  overrides?: RefOverrides
  /** Open the override picker for this slot — absent hides the ✎ (read-only strips). */
  onOverride?: (kind: OverrideKind) => void
}) {
  const openLightbox = useLightbox()
  if (!plan.refs_used || plan.refs_used.length === 0) {
    return <p className="text-xs text-muted-foreground">ไม่มี ref ที่จะใช้ (สร้างใหม่ทั้งหมด)</p>
  }
  return (
    <div className="flex items-center gap-2 overflow-x-auto">
      <span className="shrink-0 text-2xs font-semibold uppercase tracking-widest text-muted-foreground/50">Refs</span>
      {plan.refs_used.map((r, i) => {
        // A pending override wins the thumbnail, so the strip shows what the NEXT generate will
        // actually use, not what the last one used.
        const ovKind = (r.kind === "person" || r.kind === "kitchen" || r.kind === "state" ? r.kind : null) as OverrideKind | null
        const ovUrl = ovKind ? overrides?.[ovKind] : undefined
        const src = ovUrl ? resolveMediaUrl(ovUrl) : r.url ? resolveMediaUrl(r.url) : ""
        const srcDot = r.source === "config" ? "bg-primary" : r.source === "search" ? "bg-warning" : "bg-secondary-foreground/30"
        const key = refKey(r.kind, r.label)
        const removed = removedKeys?.has(key)
        return (
          <div
            key={i}
            onClick={() => !removed && src && openLightbox([{ src, caption: `${r.kind}: ${r.label}` }], 0)}
            className={`relative shrink-0 w-12 h-9 rounded border overflow-hidden ${removed ? "opacity-30" : src ? "cursor-zoom-in" : ""}`}
          >
            {src ? (
              <img src={src} alt={r.label} className="w-full h-full object-cover block" loading="lazy" decoding="async" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-secondary/30 text-muted-foreground"><ImageIcon size={14} /></div>
            )}
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent px-0.5 pt-1 pb-0.5">
              <span className="text-2xs text-white/90 truncate block leading-tight">{r.kind}</span>
            </div>
            {r.source && <span className={`absolute top-0.5 left-0.5 w-1 h-1 rounded-full ${srcDot}`} title={r.source} />}
            {ovUrl && <span className="absolute inset-0 ring-2 ring-inset ring-primary pointer-events-none" title="ใช้รูปที่เลือกเองแทน" />}
            {onOverride && ovKind && !removed && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOverride(ovKind)
                }}
                title={`เปลี่ยนรูป ${r.kind} เฉพาะช็อตนี้`}
                className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-black/60 text-2xs text-white hover:bg-black/80"
              >
                <Pencil size={10} />
              </button>
            )}
            {onToggleRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleRemove(key)
                }}
                title={removed ? "คืนค่า ref นี้" : "ไม่ใช้ ref นี้"}
                className="absolute top-0.5 right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                {removed ? "+" : <X size={7} />}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** One reference image the user attached by hand, with their own words for what it is.
 *
 * Who reads `note` depends on where the ref is used. On an EDIT it goes only to the instruction
 * author, so it can write "the bowl in image 2" instead of guessing. On a GENERATE it goes to the
 * prompt author (which never sees the image and would otherwise not know an attachment exists) AND
 * becomes that image's manifest label — without it, several attachments arrive described
 * identically and the model cannot tell them apart. */
interface EditRef {
  url: string
  note: string
}

interface RefCandidate {
  url: string
  sceneId: string
  no: number
  relevant: boolean
}

/** Attach reference images by hand. Used by the quick-edit strip, the region-edit modal, and the
 * generate strip.
 *
 * `numberFrom` stamps each thumbnail with the "image N" it will be in the prompt's role list. The
 * edits pass 2, because the image being edited is always image 1 — and with a mask that ordering is
 * load-bearing: OpenAI applies the mask to the first image only. Generate passes nothing: its
 * attachments sit after however many automatic refs that shot resolves to (character, background,
 * ingredients, …), a count the browser cannot know, so any number shown here would be wrong. */
function EditRefStrip({
  refs,
  setRefs,
  candidates,
  configCandidates = [],
  disabled,
  uploading,
  onUpload,
  numberFrom,
  hint,
}: {
  refs: EditRef[]
  setRefs: React.Dispatch<React.SetStateAction<EditRef[]>>
  candidates: RefCandidate[]
  /** The active Menu's subject photos (ingredient/equipment config refs) — v1's "+ Config" picker.
   * Fetched once by the parent; empty when the run has no menu. */
  configCandidates?: { url: string; label: string }[]
  disabled: boolean
  uploading: boolean
  onUpload: (file: File) => Promise<string | null>
  /** First role number to stamp on the thumbnails; omit when the position isn't known here. */
  numberFrom?: number
  hint?: string
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const onFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const url = await onUpload(file)
    if (url) setRefs((prev) => [...prev, { url, note: "" }])
  }
  const toggle = (url: string) =>
    setRefs((prev) => (prev.some((r) => r.url === url) ? prev.filter((r) => r.url !== url) : [...prev, { url, note: "" }]))

  return (
    <>
      <div className="flex flex-wrap items-start gap-1.5">
        {refs.map((r, i) => (
          <div key={r.url} className="w-24 shrink-0 space-y-1">
            <div className="relative h-9 w-full overflow-hidden rounded border">
              <img src={resolveMediaUrl(r.url)} alt="ref" className="block h-full w-full object-cover" loading="lazy" decoding="async" />
              {numberFrom != null && (
                <span className="absolute left-0.5 top-0.5 rounded bg-black/60 px-1 text-2xs font-mono text-white">
                  image {i + numberFrom}
                </span>
              )}
              <button
                type="button"
                onClick={() => setRefs((prev) => prev.filter((_, idx) => idx !== i))}
                title="เอา ref นี้ออก"
                className="absolute right-0.5 top-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                ✕
              </button>
            </div>
            <textarea
              value={r.note}
              onChange={(e) => setRefs((prev) => prev.map((x, idx) => (idx === i ? { ...x, note: e.target.value } : x)))}
              rows={2}
              placeholder="คืออะไร / ใช้ยังไง"
              title="เช่น 'ไก่ทอดถ้วยนี้ ใช้แทนไก่ในภาพ' — ใช้ตอนกด ✨ ให้ AI เขียนคำสั่งอ้างรูปนี้ได้ถูก"
              disabled={disabled}
              className="w-full resize-none rounded border bg-background px-1 py-0.5 text-2xs leading-tight"
            />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs"
          disabled={uploading || disabled} onClick={() => fileRef.current?.click()}>
          {uploading ? "กำลังอัปโหลด..." : "+ อัปโหลด ref"}
        </Button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFilePicked} />
        {(candidates.length > 0 || configCandidates.length > 0) && (
          <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs"
            disabled={disabled} onClick={() => setPickerOpen((v) => !v)}>
            เลือกรูปที่มีอยู่
          </Button>
        )}
      </div>
      {pickerOpen && configCandidates.length > 0 && (
        <div className="grid grid-cols-6 gap-1 rounded-md border bg-background/60 p-1.5 max-h-32 overflow-y-auto">
          {configCandidates.map((c) => {
            const picked = refs.some((r) => r.url === c.url)
            return (
              <button
                key={c.url}
                type="button"
                onClick={() => toggle(c.url)}
                title={`Menu: ${c.label}`}
                className={`relative aspect-square overflow-hidden rounded border ${picked ? "ring-2 ring-primary" : ""}`}
              >
                <img src={resolveMediaUrl(c.url)} alt={c.label} className="block h-full w-full object-cover" loading="lazy" decoding="async" />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-0.5 text-2xs text-white">{c.label}</span>
                {picked && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xs text-white">✓</span>}
              </button>
            )
          })}
        </div>
      )}
      {pickerOpen && candidates.length > 0 && (
        <div className="grid grid-cols-6 gap-1 rounded-md border bg-background/60 p-1.5 max-h-32 overflow-y-auto">
          {candidates.map((g) => {
            const picked = refs.some((r) => r.url === g.url)
            return (
              <button
                key={`${g.sceneId}-${g.no}`}
                type="button"
                onClick={() => toggle(g.url)}
                title={`${g.sceneId}.${g.no}${g.relevant ? " (เกี่ยวข้อง)" : ""}`}
                className={`relative aspect-square overflow-hidden rounded border ${picked ? "ring-2 ring-primary" : ""}`}
              >
                <img src={resolveMediaUrl(g.url)} alt="" className="block h-full w-full object-cover" loading="lazy" decoding="async" />
                {picked && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xs text-white">✓</span>}
              </button>
            )
          })}
        </div>
      )}
      <p className="text-2xs text-muted-foreground leading-tight">
        {hint ?? (
          <>
            ref ชุดนี้ใช้เฉพาะการแก้ครั้งนี้ ไม่ถูกส่งไปตอน Generate
            {refs.length > 0 && " — พิมพ์อ้าง image 2 / image 3 ในคำสั่งได้ตรงตามป้ายบนรูป"}
          </>
        )}
      </p>
    </>
  )
}

/** Outpaint (expand frame) + freehand mask inpaint — gpt-image-2 only (see backend
 * /steps/image/edit_region). Outpaint needs no drawing: pick a target aspect, the server pads the
 * image server-side. Mask needs the user to paint over the region to regenerate; everything NOT
 * painted is preserved pixel-for-pixel. Full-screen portal modal (same pattern as VideoModal) — the
 * mask canvas needs real screen space to paint on, which a shot card (one of many in a grid) can't
 * spare, so this opens OVER the page instead of expanding the card and pushing the grid around. */
function RegionEditModal({
  topic,
  sceneId,
  shot,
  candidates,
  onUpload,
  uploading,
  onEdited,
  onClose,
  refs,
  setRefs,
}: {
  topic: string
  sceneId: string
  shot: StoryboardShot
  candidates: RefCandidate[]
  onUpload: (file: File) => Promise<string | null>
  uploading: boolean
  onEdited: (url: string) => void
  onClose: () => void
  /** Lifted to ShotCard so the attachments survive the modal closing — the modal unmounts on
   * close, and refs kept here died with it, forcing a re-attach for every follow-up edit. */
  refs: EditRef[]
  setRefs: React.Dispatch<React.SetStateAction<EditRef[]>>
}) {
  const { run } = useRun()
  const [polishing, setPolishing] = useState(false)
  const { ref: modalRef, dialogProps } = useModal(onClose, { label: "แก้บริเวณเฉพาะจุด" })

  const [mode, setMode] = useState<"outpaint" | "mask" | "crop">("outpaint")
  // Crop = reframe: the box is the whole frame divided by `cropZoom`, so it carries the image's own
  // aspect ratio by construction (no ratio maths, and the result can never come back squashed), and
  // `cropPos` is the box's top-left as a fraction. Dragging the picture moves the box.
  const [cropZoom, setCropZoom] = useState(1.5)
  const [cropPos, setCropPos] = useState({ x: 0.25, y: 0.25 })
  const cropDrag = useRef<{ mx: number; my: number; px: number; py: number } | null>(null)
  const [instruction, setInstruction] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [brushSize, setBrushSize] = useState(40)
  const [zoom, setZoom] = useState(1)
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)

  const imgSrc = resolveMediaUrl(shot.generated_img)

  const onImgLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight })
    const canvas = canvasRef.current
    if (canvas) {
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height)
    }
  }

  const canvasPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY }
  }

  const cropBox = () => {
    const size = 1 / cropZoom                     // fraction of each side that survives
    const max = 1 - size                          // keep the box inside the picture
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
    // Pointer delta is in display px; the box lives in fractions, so divide by the displayed size.
    setCropPos({ x: d.px + (e.clientX - d.mx) / rect.width, y: d.py + (e.clientY - d.my) / rect.height })
  }

  const paint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const { x, y } = canvasPos(e)
    // Full alpha here — buildMaskDataUrl() uses this layer's OWN alpha as a destination-out cutout,
    // so a low fillStyle alpha would only PARTIALLY punch through (never reaching true alpha=0) and
    // silently produce a weak/wrong mask. The lighter on-screen look (per the layout analysis doc's
    // "brush obscures the source image" complaint) comes from the <canvas> element's CSS opacity
    // instead, which is purely a paint-time visual and never touches these pixel values.
    ctx.fillStyle = "rgba(236, 72, 153, 1)"
    ctx.beginPath()
    ctx.arc(x, y, brushSize, 0, Math.PI * 2)
    ctx.fill()
  }

  const clearMask = () => {
    const canvas = canvasRef.current
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height)
  }

  /** Build the real mask gpt-image consumes: opaque black everywhere EXCEPT the painted strokes
   * (alpha=0 there = "regenerate this"). The on-screen canvas is just a visual overlay in brush
   * color; this rebuilds it as a proper alpha mask at the image's natural resolution. */
  const buildMaskDataUrl = (): string | null => {
    const paintCanvas = canvasRef.current
    if (!paintCanvas || !naturalSize) return null
    const out = document.createElement("canvas")
    out.width = naturalSize.w
    out.height = naturalSize.h
    const octx = out.getContext("2d")
    if (!octx) return null
    octx.fillStyle = "black"
    octx.fillRect(0, 0, out.width, out.height)
    // Cut out (alpha=0) exactly where the user painted, using the paint layer as a mask.
    octx.globalCompositeOperation = "destination-out"
    octx.drawImage(paintCanvas, 0, 0)
    return out.toDataURL("image/png")
  }

  const polish = async () => {
    if (!instruction.trim()) return
    setPolishing(true)
    try {
      const r = await stepsApi.imageEditPrompt(instruction.trim(), shot.prompt_img, refs.map((x) => x.note), mode)
      if (r.instruction) setInstruction(r.instruction)
    } catch {
      // best-effort — leave the instruction as typed
    } finally {
      setPolishing(false)
    }
  }

  const runCrop = async () => {
    if (!shot.shot_id || cropZoom <= 1) return
    if (run?.id) runsApi.logRegen(run.id, { step: "image", action: "crop", scene_id: sceneId, no: shot.no })
    setBusy(true)
    setError("")
    try {
      const b = cropBox()
      const r = await stepsApi.imageCrop({
        topic,
        scene_id: sceneId,
        no: shot.no,
        shot_id: shot.shot_id,
        x: b.x,
        y: b.y,
        w: b.size,
        h: b.size,
        run_id: run?.id ?? null,
      })
      onEdited(r.url)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "ครอปไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const abortRef = useRef<AbortController | null>(null)
  const go = async () => {
    // Crop has its own path (runCrop) — it sends no instruction and calls no model.
    if (mode === "crop" || !instruction.trim() || !shot.shot_id) return
    if (run?.id) {
      runsApi.logRegen(run.id, { step: "image", action: mode === "outpaint" ? "edit_outpaint" : "edit_mask", scene_id: sceneId, no: shot.no })
    }
    setBusy(true)
    setError("")
    const ac = new AbortController()
    abortRef.current = ac
    try {
      const req: import("@/lib/api").ImageRegionEditRequest = {
        topic,
        scene_id: sceneId,
        no: shot.no,
        shot_id: shot.shot_id,
        instruction: instruction.trim(),
        mode,
        extra_refs: refs.map((r) => r.url),
        ref_notes: refs.map((r) => r.note),
        run_id: run?.id ?? null,
      }
      if (mode === "outpaint") {
        if (!naturalSize) throw new Error("รอโหลดรูปก่อน")
        req.target_width = Math.round(naturalSize.w * 1.5)
        req.target_height = naturalSize.h
      } else {
        const mask = buildMaskDataUrl()
        if (!mask) throw new Error("วาด mask ก่อน")
        req.mask_data_url = mask
      }
      for await (const ev of stepsApi.imageEditRegion(req, ac.signal)) {
        if (ev.type === "image_edited") {
          onEdited(String(ev.url))
          setInstruction("")
          clearMask()
          onClose()
        } else if (ev.type === "error") setError(String(ev.message ?? ""))
      }
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "AbortError") setError(e instanceof Error ? e.message : "Request failed")
    } finally {
      abortRef.current = null
      setBusy(false)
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
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">ขยายเฟรม / แก้บริเวณเฉพาะจุด — No. {shot.no}</span>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary hover:bg-secondary/70">
            <X size={16} />
          </button>
        </div>

        <div className="flex gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("outpaint")}
            className={`rounded-full px-3 py-1 border ${mode === "outpaint" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            ขยายเฟรม (Outpaint)
          </button>
          <button
            type="button"
            onClick={() => setMode("mask")}
            className={`rounded-full px-3 py-1 border ${mode === "mask" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            วาด mask เอง
          </button>
          <button
            type="button"
            onClick={() => setMode("crop")}
            className={`rounded-full px-3 py-1 border ${mode === "crop" ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}
          >
            ครอป (เลือกกรอบ)
          </button>
        </div>

        {mode === "crop" ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">
              เลือกว่าจะเก็บส่วนไหนของรูป — ปรับซูมให้ได้ขนาดกรอบ แล้ว<strong>ลากบนรูปเพื่อเลื่อนกรอบ</strong> ·
              กรอบเป็นสัดส่วนเดียวกับรูปเสมอ ผลลัพธ์จึงมีขนาดพิกเซลเท่าเดิม (ไม่บี้) ·
              ส่วนที่เลือกจะถูกขยายกลับด้วยการย่อ-ขยายตรงๆ ไม่ได้ให้ AI วาดใหม่ — หน้า/ของไม่เพี้ยน แต่ยิ่งซูมมากยิ่งเบลอ
            </p>
            <div
              className="relative mx-auto w-full max-w-3xl cursor-move select-none overflow-hidden rounded border"
              onMouseDown={onCropDown}
              onMouseMove={onCropMove}
              onMouseUp={() => (cropDrag.current = null)}
              onMouseLeave={() => (cropDrag.current = null)}
            >
              <img src={imgSrc} alt="" onLoad={onImgLoad} className="block w-full" draggable={false} loading="lazy" decoding="async" />
              {/* Scrim everywhere except the box, so what survives the crop is the part that stays bright. */}
              <div
                className="pointer-events-none absolute inset-0 bg-black/55"
                style={{
                  clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${cropBox().x * 100}% ${cropBox().y * 100}%, ${cropBox().x * 100}% ${(cropBox().y + cropBox().size) * 100}%, ${(cropBox().x + cropBox().size) * 100}% ${(cropBox().y + cropBox().size) * 100}%, ${(cropBox().x + cropBox().size) * 100}% ${cropBox().y * 100}%, ${cropBox().x * 100}% ${cropBox().y * 100}%)`,
                }}
              />
              <div
                className="pointer-events-none absolute border-2 border-primary shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                style={{
                  left: `${cropBox().x * 100}%`,
                  top: `${cropBox().y * 100}%`,
                  width: `${cropBox().size * 100}%`,
                  height: `${cropBox().size * 100}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-muted-foreground">ซูม</span>
              <input
                type="range"
                min={1}
                max={4}
                step={0.1}
                value={cropZoom}
                onChange={(e) => setCropZoom(Number(e.target.value))}
                disabled={busy}
                className="w-56"
              />
              <span className={`font-semibold ${cropZoom >= 2.5 ? "text-warning" : ""}`}>
                ขยาย {cropZoom.toFixed(1)}×{cropZoom >= 2.5 ? " — ซูมมากภาพจะเบลอ" : ""}
              </span>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => { setCropZoom(1.5); setCropPos({ x: 0.25, y: 0.25 }) }}>
                รีเซ็ตกรอบ
              </Button>
              <span className="text-muted-foreground">รูปเดิมจะถูกแทนที่ (ยังกู้คืนได้จากประวัติ asset)</span>
            </div>
            <div className="flex justify-end">
              <Button disabled={busy || cropZoom <= 1} onClick={runCrop}>
                {busy ? "กำลังครอป..." : "ครอป"}
              </Button>
            </div>
          </div>
        ) : mode === "outpaint" ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">
              ขยายภาพออกด้านข้าง (ซ้าย-ขวา) เป็น 1.5 เท่าของความกว้างเดิม แล้วให้ AI เติมฉากต่อให้ธรรมชาติ — บอก AI ว่าอยากให้เติมอะไรด้านล่าง
            </p>
            <img src={imgSrc} alt="" onLoad={onImgLoad} className="max-h-[50vh] w-full rounded border object-contain" loading="lazy" decoding="async" />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="mx-auto max-h-[60vh] w-full max-w-full overflow-auto rounded border bg-secondary/10">
              <div className="relative w-fit" style={{ height: `${420 * zoom}px` }}>
                <img
                  ref={imgRef}
                  src={imgSrc}
                  alt=""
                  onLoad={onImgLoad}
                  className="block h-full w-auto max-w-none" loading="lazy" decoding="async"
                />
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 h-full w-full cursor-crosshair opacity-40"
                  onMouseDown={(e) => {
                    drawing.current = true
                    paint(e)
                  }}
                  onMouseMove={(e) => drawing.current && paint(e)}
                  onMouseUp={() => (drawing.current = false)}
                  onMouseLeave={() => (drawing.current = false)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                ซูม
                <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} className="rounded border px-1.5 hover:bg-secondary/50">
                  −
                </button>
                <span className="w-8 text-center font-mono tabular-nums">{zoom.toFixed(1)}x</span>
                <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} className="rounded border px-1.5 hover:bg-secondary/50">
                  +
                </button>
                {zoom !== 1 && (
                  <button type="button" onClick={() => setZoom(1)} className="underline">
                    รีเซ็ต
                  </button>
                )}
              </span>
              <span className="flex items-center gap-1.5">
                ขนาดพู่กัน
                <input type="range" min={10} max={100} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="w-28" />
              </span>
              <button type="button" onClick={clearMask} className="underline">
                ล้าง mask
              </button>
            </div>
          </div>
        )}

        <div className={`flex gap-2 ${mode === "crop" ? "hidden" : ""}`}>
          <input
            className="flex-1 h-9 rounded-md border bg-background px-2 text-sm"
            placeholder={mode === "outpaint" ? "เช่น เติมฉากครัวต่อให้เข้ากับของเดิม" : "เช่น เปลี่ยนช้อนในบริเวณที่วาดเป็นตะหลิวใน image 2"}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            disabled={busy}
          />
          <Button
            variant="outline"
            disabled={busy || polishing || !instruction.trim()}
            onClick={polish}
            title="ให้ AI เรียบเรียงคำสั่งให้ชัดขึ้น และอ้างรูป ref ที่แนบไว้ให้ถูกใบ"
          >
            {polishing ? "..." : "✨"}
          </Button>
          {busy ? (
            <Button variant="destructive" onClick={stop}>
              หยุด
            </Button>
          ) : (
            <Button disabled={!instruction.trim()} onClick={go}>
              ส่ง
            </Button>
          )}
        </div>
        {mode !== "crop" && (
          <EditRefStrip
            refs={refs}
            setRefs={setRefs}
            candidates={candidates}
            disabled={busy}
            uploading={uploading}
            onUpload={onUpload}
            numberFrom={2}
          />
        )}
        {error && <ErrorText>{error}</ErrorText>}
      </div>
    </div>,
    document.body
  )
}

function ShotImageCard({
  topic,
  sceneId,
  shot,
  prevShot,
  allIngredients,
  allEquipment,
  generatedGallery,
  gallery,
  galleryIndex,
  plan,
  bulkLoading,
  menuRefs,
  onRefNotesChange,
  buildChain,
  onGenerated,
  onPreview,
  onPatchShot,
}: {
  topic: string
  sceneId: string
  shot: StoryboardShot
  /** The previous shot in this scene (prev-frame continuity). */
  prevShot?: StoryboardShot | null
  /** The active Menu's subject photos — offered in the extra-ref picker (v1's "+ Config"). */
  menuRefs: { url: string; label: string }[]
  /** Publish this shot's extra-ref notes upward so the "↻ Prompt" rewrite can mention them. */
  onRefNotesChange: (sceneId: string, no: number, notes: string[]) => void
  /** Snapshot of the generated-image reuse chain up to (not including) this shot — see the
   * parent's buildReuseChain. Called at click time so it always reads the current board. */
  buildChain: () => {
    ingredient_images: Record<string, string>
    equipment_images: Record<string, string>
    prev_state_url: string
    used_ingredients: string[]
  }
  allIngredients: string[]
  allEquipment: string[]
  /** Every other shot in this storyboard that already has a generated image — offered as pickable
   * extra refs (see "เลือกจากรูปที่เคย generate แล้ว" below), so a manually-regenerated shot CAN reuse
   * an already-generated ingredient/equipment photo instead of always rendering a fresh one. */
  generatedGallery: GeneratedRefItem[]
  gallery: LightboxItem[]
  galleryIndex: number
  plan?: ImagePlan | null
  /** The PARENT "Generate All Images" bulk stream's loading state — this card's own `s.loading` is
   * only true when ITS OWN Generate button was clicked, so without this a shot waiting its turn in
   * a bulk run (already blanked to "" by generateAll()) showed a bare "ยังไม่มีรูปภาพ" with no spinner,
   * looking stuck rather than queued. */
  bulkLoading?: boolean
  onGenerated: (url: string, plan?: ImagePlan) => void
  onPreview: (removedRefs: string[], extraRefs: EditRef[], overrides: RefOverrides) => Promise<ImagePlan | null | void>
  /** Write text fields back onto this shot in the parent's board — used by "↻ Prompt" (prompt_img)
   * and the "ครบ" full-prompt editor (prompt_full). */
  onPatchShot: (fields: Partial<StoryboardShot>) => void
}) {
  const { run } = useRun()
  const s = useStepStream()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const [previewing, setPreviewing] = useState(false)
  const [addingRef, setAddingRef] = useState(false)
  const [showFull, setShowFull] = useState(false)
  const imgPromptGen = useImagePromptGen()
  const ips = imgPromptGen?.status(sceneId, shot.no)

  // Per-shot ref overrides — the backend (generate_shot_dynamic, already ported from v1) has
  // supported removed_refs/extra_refs for both /steps/image and /steps/image_plan all along; only
  // the frontend never sent them. Kept as local state (not persisted on the shot) — same tradeoff
  // Step 6 made for QC state: applies cleanly to this per-shot Generate click, but "Generate All
  // Images" (bulk) doesn't read per-shot overrides, so use per-shot Generate to apply a fix.
  const [removedRefs, setRemovedRefs] = useState<Set<string>>(new Set())
  const [extraRefs, setExtraRefs] = useState<EditRef[]>([])
  // ✎ slot overrides (ref_person/ref_scene/ref_state) — same local-state tradeoff as removedRefs.
  useEffect(() => {
    onRefNotesChange(sceneId, shot.no, extraRefs.map((r) => r.note))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extraRefs, sceneId, shot.no])
  const [refOverrides, setRefOverrides] = useState<RefOverrides>({})
  const [overridePicker, setOverridePicker] = useState<OverrideKind | null>(null)
  // Candidates for the "เลือกจากรูปที่เคย generate แล้ว" picker: every other shot with an image,
  // sorted so ones sharing an ingredient/equipment tag with THIS shot float to the top (still just
  // a suggestion order — nothing is auto-picked).
  // Memoised: this filter+map+sort ran on every render of every card — 85 cards each walking an
  // 85-entry list. It only depends on the shared gallery and this shot's own tags.
  const pickerCandidates = useMemo(
    () =>
      generatedGallery
        .filter((g) => !(g.sceneId === sceneId && g.no === shot.no))
        .map((g) => ({
          ...g,
          relevant: g.ingredientRefs.some((r) => shot.ingredient_refs.includes(r)) ||
            g.equipmentRefs.some((r) => shot.equipment_refs.includes(r)),
        }))
        .sort((a, b) => Number(b.relevant) - Number(a.relevant)),
    [generatedGallery, sceneId, shot.no, shot.ingredient_refs, shot.equipment_refs]
  )

  const toggleRemove = (key: string) =>
    setRemovedRefs((prev) => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })

  const generatedEvent = s.events.find((e) => e.type === "image_generated") as
    | { url?: string; image_plan?: ImagePlan }
    | undefined
  useEffect(() => {
    if (generatedEvent?.url) onGenerated(generatedEvent.url, generatedEvent.image_plan)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generatedEvent])

  // Quick edit — a short instruction applied to the EXISTING generated image (gpt-image-2 / Gemini
  // image-edit), instead of re-rendering from prompt_img — for a small fix without redoing the shot.
  const [editOpen, setEditOpen] = useState(false)
  const [regionEditOpen, setRegionEditOpen] = useState(false)
  const [editInstruction, setEditInstruction] = useState("")
  const [editBusy, setEditBusy] = useState(false)
  const [editError, setEditError] = useState("")
  // Refs for the EDIT only — deliberately NOT `extraRefs`, which rides along with every Generate.
  // Sharing one list would make a ref picked to guide one fix silently steer later regenerations.
  const [editRefs, setEditRefs] = useState<EditRef[]>([])
  // Same for the region-edit modal's refs — owned here so closing the modal doesn't lose them.
  const [regionRefs, setRegionRefs] = useState<EditRef[]>([])
  const [editPolishing, setEditPolishing] = useState(false)

  const polishEdit = async () => {
    if (!editInstruction.trim()) return
    setEditPolishing(true)
    try {
      const r = await stepsApi.imageEditPrompt(editInstruction.trim(), shot.prompt_img, editRefs.map((x) => x.note))
      if (r.instruction) setEditInstruction(r.instruction)
    } catch {
      // best-effort — leave the instruction as typed
    } finally {
      setEditPolishing(false)
    }
  }

  const [undoing, setUndoing] = useState(false)
  // The url the last undo produced. The swap is symmetric, so the button never disappears — after
  // one press it REDOES, and a label still reading "go back" would be lying about what it does.
  // Comparing against the shot's current image instead of holding a flag means anything that
  // replaces the image (generate, crop, edit, upload) resets the label on its own.
  const [undoneTo, setUndoneTo] = useState("")
  const isUndone = !!undoneTo && undoneTo === shot.generated_img
  const undoImage = async () => {
    if (!shot.shot_id) return
    setUndoing(true)
    try {
      const r = await stepsApi.imageUndo(shot.shot_id)
      // has_prev comes back true after a swap — the image just stepped away from becomes the way
      // forward — so the button stays and a second press redoes.
      onPatchShot({ has_prev_image: r.has_prev })
      onGenerated(r.url)
      setUndoneTo(isUndone ? "" : r.url)
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "ย้อนรูปไม่สำเร็จ")
    } finally {
      setUndoing(false)
    }
  }

  const editAbortRef = useRef<AbortController | null>(null)
  const runEdit = async () => {
    if (!editInstruction.trim() || !shot.shot_id) return
    if (run?.id) runsApi.logRegen(run.id, { step: "image", action: "edit", scene_id: sceneId, no: shot.no })
    setEditBusy(true)
    setEditError("")
    const ac = new AbortController()
    editAbortRef.current = ac
    try {
      for await (const ev of stepsApi.imageEdit(
        {
          topic, scene_id: sceneId, no: shot.no, shot_id: shot.shot_id, instruction: editInstruction.trim(),
          extra_refs: editRefs.map((x) => x.url),
          ref_notes: editRefs.map((x) => x.note),
          run_id: run?.id ?? null,   // without it the edit's cost + asset aren't attributed to the run
        },
        ac.signal
      )) {
        if (ev.type === "image_edited") {
          onGenerated(String(ev.url))
          setEditInstruction("")
          // editRefs deliberately survive: re-running the same edit (or a follow-up on the same
          // subject) reuses them — clearing forced the user to re-attach everything each round.
          setEditOpen(false)
        } else if (ev.type === "error") setEditError(String(ev.message ?? ""))
      }
    } catch (e) {
      if (!(e instanceof Error) || e.name !== "AbortError") setEditError("Request failed")
    } finally {
      editAbortRef.current = null
      setEditBusy(false)
    }
  }
  const stopEdit = () => editAbortRef.current?.abort()

  // Prefer an explicit Preview click's result (freshest — reflects the current remove/extra-ref
  // toggles before you've regenerated) over the shot's own persisted image_plan from its last
  // real render. Falls back to the persisted one so refs show up automatically once a shot has
  // been generated, without needing to click Preview again — matches v1 (StoryboardShotCard reads
  // `shot.image_plan.refs_used` directly; it was never gated behind a manual dry-run click there).
  const effectivePlan: ImagePlan | null | undefined =
    plan ??
    (shot.image_plan?.refs_used?.length || shot.image_plan?.qc_passed === false || shot.image_plan?.full_prompt
      ? shot.image_plan
      : undefined)
  const [useQcFeedback, setUseQcFeedback] = useState(true)
  // The user's own edit wins; otherwise the auto-assembled text from the last render or dry-run.
  const fullPrompt = shot.prompt_full || effectivePlan?.full_prompt || ""
  // Latest plan for async closures: revisePrompt awaits preview() and must read the full_prompt
  // that call just produced, not the one captured when the handler was created.
  const planRef = useRef(effectivePlan)
  useEffect(() => {
    planRef.current = effectivePlan
  })
  // Draft of that same text while the textarea has focus — committed to the board on blur.
  const [fullDraft, setFullDraft] = useState(fullPrompt)
  useEffect(() => setFullDraft(fullPrompt), [fullPrompt])
  // prompt_img is edited HERE and only here now (the Step-3 editor is gone) — same draft-on-blur
  // pattern as fullDraft, for the same per-keystroke re-render reason.
  const [imgDraft, setImgDraft] = useState(shot.prompt_img)
  useEffect(() => setImgDraft(shot.prompt_img), [shot.prompt_img])
  // "รูปผิดตรงไหน?" — moved from Step 3, where it could not even fetch the full prompt it needs.
  // Empty → the ↻ button regenerates prompt_img as always. Filled → it revises the FULL prompt
  // instead, because that is what the provider receives verbatim (prompt_override); a fix written
  // into prompt_img can be re-planned away at render time when image_gen.dynamic_image is on.
  const [feedback, setFeedback] = useState("")
  const [revising, setRevising] = useState(false)
  const [reviseErr, setReviseErr] = useState("")

  const revisePrompt = async () => {
    setRevising(true)
    setReviseErr("")
    try {
      let base = fullPrompt
      if (!base) {
        // Unlike Step 3, this card CAN fetch the full prompt itself — same dry-run the "ครบ"
        // toggle uses. Read the RETURNED plan, not state: setPlans/planRef only reflect it after
        // the next render, which this closure never sees.
        const fresh = await preview()
        base = (fresh && fresh.full_prompt) || planRef.current?.full_prompt || ""
      }
      if (!base) {
        setReviseErr("ยังดึง prompt เต็มไม่ได้ — ต้องมี prompt_img ก่อน")
        return
      }
      const r = await stepsApi.imageRevisePrompt(base, feedback.trim())
      if (r.full_prompt && r.full_prompt !== base) {
        onPatchShot({ prompt_full: r.full_prompt })
        setShowFull(true) // the whole point is to read it before generating
        setFeedback("")
      } else {
        setReviseErr("prompt ไม่เปลี่ยน — ลองเขียนปัญหาให้เจาะจงขึ้น")
      }
    } catch {
      setReviseErr("แก้ prompt ไม่สำเร็จ")
    } finally {
      setRevising(false)
    }
  }
  // Unknown values still render (labelled with the raw string) rather than vanishing — a mode added
  // backend-side should show up as something odd to ask about, not as no badge at all.
  const _gt = effectivePlan?.image_generate_type
  const genMode = _gt ? GEN_MODES[_gt] ?? { icon: "⚙️", label: _gt, cls: "bg-black/70 text-white" } : null

  const go = () => {
    if (!shot.prompt_img.trim()) return
    if (shot.generated_img && run?.id) {
      runsApi.logRegen(run.id, { step: "image", action: "regenerate", scene_id: sceneId, no: shot.no })
    }
    s.run((signal) =>
      stepsApi.image(
        {
          topic,
          scene_id: sceneId,
          no: shot.no,
          prompt_img: shot.prompt_img,
          shot_id: shot.shot_id ?? null,
          run_id: run?.id ?? null,
          // Activates the dynamic ref-resolution path (classify → plan → resolve) server-side —
          // without `shot` the backend falls back to a plain base-refs-only render that ignores
          // these overrides entirely.
          shot: shot as unknown as Record<string, unknown>,
          prev_shot: prevShot ? (prevShot as unknown as Record<string, unknown>) : null,
          all_ingredients: allIngredients,
          all_equipment: allEquipment,
          // ingredient_images / equipment_images / prev_state_url / used_ingredients — without
          // these the resolver can't reuse any earlier render: no dish-state ref, and raw-intro
          // photos come back for ingredients that are already cut/cooked.
          ...buildChain(),
          ref_person: refOverrides.person ?? "",
          ref_scene: refOverrides.kitchen ?? "",
          ref_state: refOverrides.state ?? "",
          removed_refs: Array.from(removedRefs),
          extra_refs: extraRefs.map((r) => r.url),
          ref_notes: extraRefs.map((r) => r.note),
          // Only available right after a live per-shot generate this session (see ShotImagePlan.qc_feedback's
          // doc comment) — attaches Gemini's own QC verdict so the regen fixes exactly what it flagged.
          qc_feedback: QC_UI && useQcFeedback ? effectivePlan?.qc_feedback ?? "" : "",
          // The "ครบ" editor's text, sent to the provider verbatim — it replaces the whole
          // assembled prompt (prompt_img + text rules + ref wrapper) and skips the vision-QC retry
          // loop. Refs are still resolved and attached normally.
          prompt_override: shot.prompt_full || null,
        },
        signal
      )
    )
  }

  const onFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const hadImage = !!shot.generated_img
    setUploading(true)
    setUploadError("")
    try {
      const r = await mediaApi.uploadShotImage(topic, sceneId, shot.no, file, { shotId: shot.shot_id ?? null, runId: run?.id ?? null })
      if (hadImage && run?.id) {
        runsApi.logRegen(run.id, { step: "image", action: "upload_replace", scene_id: sceneId, no: shot.no })
      }
      onGenerated(r.url)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  /** Upload a file and hand back its URL. Reused as a plain "upload, get a URL" call — omitting
   * shotId means it does NOT touch this shot's own generated_img. */
  const uploadRefFile = async (file: File): Promise<string | null> => {
    setAddingRef(true)
    setUploadError("")
    try {
      const r = await mediaApi.uploadShotImage(topic, sceneId, shot.no, file, { runId: run?.id ?? null })
      return r.url
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed")
      return null
    } finally {
      setAddingRef(false)
    }
  }

  const preview = async () => {
    setPreviewing(true)
    try {
      // Returned as well as stored: revisePrompt needs the fresh plan SYNCHRONOUSLY — the state
      // update (and planRef, which trails a render behind) are not visible until React re-renders.
      return await onPreview(Array.from(removedRefs), extraRefs, refOverrides)
    } finally {
      setPreviewing(false)
    }
  }

  return (
    <Card
      id={`shot-img-${sceneId}-${shot.no}`}
      // One card language across Steps 4/5/6 (design.md): the left edge carries the shot's status —
      // success once its artifact exists, quiet until then. Hover locates by border, not by shadow;
      // on the Midnight canvas a drop shadow reads as mud.
      className={`overflow-hidden border bg-card/65 transition-colors hover:border-muted-foreground/40 border-l-4 ${shot.generated_img ? "border-l-success" : "border-l-muted-foreground/25"}`}
    >
      <CardContent className="flex flex-col gap-2.5 p-3">
        {/* 1. Hero Image / Placeholder at the top */}
        <div className="relative w-full overflow-hidden rounded-lg border bg-black/20 shadow-inner">
          {/* Reset to a loading placeholder instead of leaving the OLD image showing while a
             regenerate/upload/quick-edit is in flight — otherwise clicking "Generate", "แก้รูป", or
             the region-edit modal on an already-generated shot looked like it did nothing until the
             new image popped in seconds later. editBusy was missing here originally — the quick
             "แก้รูป" panel has its own busy state (separate from the card's main `s.loading`),
             so its in-flight edit never reset this display at all. */}
          {shot.generated_img && !s.loading && !uploading && !editBusy ? (
            <ClickableImg
              src={resolveMediaUrl(shot.generated_img)}
              alt={`${sceneId}/${shot.no}`}
              items={gallery}
              index={galleryIndex}
              className="w-full h-auto border-0 bg-transparent"
            />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center text-xs text-muted-foreground/60 bg-secondary/15">
              {s.loading || uploading || editBusy || (bulkLoading && shot.prompt_img.trim()) ? (
                <div className="flex items-center gap-1.5 text-2xs">
                  <Loader2 size={12} className="animate-spin text-primary" />
                  <span>{uploading ? "กำลังอัปโหลด..." : editBusy ? "กำลังแก้ไขรูป..." : shot.generated_img ? "กำลังสร้างรูปใหม่..." : "กำลังสร้างรูป..."}</span>
                </div>
              ) : (
                <span className="italic text-2xs">ยังไม่มีรูปภาพ</span>
              )}
            </div>
          )}
          {/* Top Overlays */}
          <div className="absolute left-2 top-2 z-10 flex gap-1">
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-2xs font-bold text-white backdrop-blur-sm border border-white/5">
              No. {shot.no}
            </span>
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-2xs font-mono text-white backdrop-blur-sm border border-white/5">
              ⏱ {shot.time}
            </span>
          </div>
          <span className="absolute right-2 top-2 z-10 rounded-full bg-black/60 px-2 py-0.5 text-2xs font-semibold uppercase tracking-wider text-white backdrop-blur-sm border border-white/5">
            {shot.shot_kind === "insert" ? "Insert" : "Person"}
          </span>
          {/* How this image was produced — bottom-left, the one corner the overlays above leave free
             (same placement as v1). Reads effectivePlan, not shot.image_plan, so it follows the same
             source as the Refs strip and the QC banner rather than disagreeing with them. */}
          {genMode && (
            <span
              title={`วิธีที่ระบบสร้างรูปนี้ — image_generate_type: ${effectivePlan?.image_generate_type}`}
              className={`absolute bottom-2 left-2 z-10 rounded-full px-2 py-0.5 text-2xs font-medium backdrop-blur-sm border border-white/5 ${genMode.cls}`}
            >
              {genMode.icon} {genMode.label}
            </span>
          )}
        </div>

        {/* 2. Actions Layout */}
        <div className="flex flex-col gap-1.5">
          {/* Row 1: Generation & Imports */}
          <div className="flex items-center gap-1">
            <GenerateBtn
              loading={s.loading}
              disabled={!shot.prompt_img.trim()}
              onClick={go}
              onStop={s.cancel}
              label="Generate"
              className="flex-1 h-8 text-xs font-semibold"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 shrink-0 p-0"
              disabled={previewing || !shot.prompt_img.trim()}
              onClick={preview}
              title="Preview refs"
            >
              <Search size={13} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 shrink-0 p-0"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              title="อัปโหลดแทนที่รูปช็อตนี้"
            >
              <Upload size={13} />
            </Button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFilePicked} />
          </div>

          {/* Row 2: Advanced Editing Tools (Only when image exists) */}
          {shot.shot_id && shot.generated_img && (
            <div className="grid grid-cols-2 gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-2xs px-1.5"
                onClick={() => setEditOpen((v) => !v)}
                title="แก้ไขรูปที่มีอยู่ด้วยคำสั่งสั้นๆ (ไม่ generate ใหม่)"
              >
                {editOpen ? "ปิดแก้รูป" : <><Wand2 size={12} /> แก้ด่วน</>}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-2xs px-1.5 truncate"
                onClick={() => setRegionEditOpen(true)}
                title="ขยายเฟรมหรือวาด mask แก้เฉพาะจุด"
              >
                <Palette size={12} /> ครอป/แต่งภาพ
              </Button>
              {shot.has_prev_image && (
                <Button
                  variant="outline"
                  size="sm"
                  className="col-span-2 h-7 text-2xs px-1.5"
                  disabled={undoing}
                  onClick={undoImage}
                  title={
                    isUndone
                      ? "กลับไปรูปที่เพิ่งแทนที่ไป — ระบบจำได้ก้าวเดียว"
                      : "สลับกลับไปรูปก่อนหน้า (กดซ้ำ = กลับมาเหมือนเดิม) — ระบบจำได้ก้าวเดียว"
                  }
                >
                  {undoing ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : isUndone ? (
                    <Redo2 size={12} />
                  ) : (
                    <Undo2 size={12} />
                  )}{" "}
                  {isUndone ? "กลับไปรูปล่าสุด" : "ย้อนรูปก่อนหน้า"}
                </Button>
              )}
            </div>
          )}
        </div>

        {/* 2.1 Inline text edit input (if open) */}
        {editOpen && (
          <div className="flex flex-col gap-1.5 rounded-md border bg-secondary/15 p-2">
            <div className="flex gap-1.5">
              <input
                className="flex-1 h-8 rounded-md border bg-background px-2 text-2xs"
                placeholder="เช่น เอาช้อนออก / เปลี่ยนไก่ในภาพเป็นไก่ใน image 2"
                value={editInstruction}
                onChange={(e) => setEditInstruction(e.target.value)}
                disabled={editBusy}
              />
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-2xs"
                disabled={editBusy || editPolishing || !editInstruction.trim()}
                onClick={polishEdit}
                title="ให้ AI เรียบเรียงคำสั่งให้ชัดขึ้น และอ้างรูป ref ที่แนบไว้ให้ถูกใบ"
              >
                {editPolishing ? "..." : "✨"}
              </Button>
              {editBusy ? (
                <Button variant="destructive" size="sm" className="h-8 text-2xs" onClick={stopEdit}>
                  หยุด
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="h-8 text-2xs" disabled={!editInstruction.trim()} onClick={runEdit}>
                  ส่ง
                </Button>
              )}
            </div>

            <EditRefStrip
              refs={editRefs}
              setRefs={setEditRefs}
              candidates={pickerCandidates}
              disabled={editBusy}
              uploading={addingRef}
              onUpload={uploadRefFile}
              numberFrom={2}
            />
            {editError && <ErrorText>{editError}</ErrorText>}
          </div>
        )}
        {regionEditOpen && shot.shot_id && (
          <RegionEditModal
            topic={topic}
            sceneId={sceneId}
            shot={shot}
            candidates={pickerCandidates}
            onUpload={uploadRefFile}
            uploading={addingRef}
            onEdited={onGenerated}
            onClose={() => setRegionEditOpen(false)}
            refs={regionRefs}
            setRefs={setRegionRefs}
          />
        )}

        {overridePicker && (
          <RefPickerModal
            kind={overridePicker}
            current={refOverrides[overridePicker]}
            generated={pickerCandidates}
            uploading={addingRef}
            onUpload={uploadRefFile}
            onPick={(url) => {
              setRefOverrides((prev) => ({ ...prev, [overridePicker]: url ?? undefined }))
              setOverridePicker(null)
            }}
            onClose={() => setOverridePicker(null)}
          />
        )}

        {/* 3. Collapsible Script Details Accordion */}
        <details className="group border rounded-lg overflow-hidden bg-secondary/5">
          <summary className="flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-2xs font-semibold text-muted-foreground/80 hover:bg-secondary/10 hover:text-foreground">
            <span>รายละเอียดสคริปต์</span>
            <ChevronDown size={11} className="transition-transform group-open:rotate-180 text-muted-foreground/50" />
          </summary>
          <div className="border-t bg-card/40 p-2 flex flex-col gap-1.5 text-2xs leading-relaxed">
            {shot.motion_description && (
              <p>
                <strong className="text-muted-foreground mr-1">🎬 Motion:</strong>
                {shot.motion_description}
              </p>
            )}
            {shot.voice_over && (
              <p className="rounded bg-warning/5 px-1 py-0.5 font-medium">
                <strong className="text-warning mr-1">🎤 VO:</strong>
                {shot.voice_over}
              </p>
            )}
            {shot.on_screen_text && (
              <p className="text-muted-foreground">
                <strong className="text-muted-foreground/75 mr-1">📝 On-Screen:</strong>
                {shot.on_screen_text}
              </p>
            )}
            {shot.key_message && (
              <p className="italic text-muted-foreground">
                <strong className="text-muted-foreground/75 mr-1">💡 Key Message:</strong>
                {shot.key_message}
              </p>
            )}
          </div>
        </details>

        {/* 4. Prompt Image — "สั้น" is prompt_img (what the prompt author wrote); "ครบ" is the exact
           text the image model receives, prompt_img + on-screen-text rules + the provider's ref-role
           wrapper. Editing "ครบ" stores prompt_full and go() sends it as prompt_override, which the
           backend passes to the provider verbatim (nodes.py generate_shot_dynamic). */}
        <div className="text-2xs text-muted-foreground/95 bg-secondary/10 border rounded-lg p-2 leading-relaxed">
          <div className="flex items-center justify-between gap-1 mb-0.5">
            <span className="font-semibold text-2xs uppercase tracking-wider text-muted-foreground/50">Prompt:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title={showFull ? "ดู prompt_img (สั้น)" : "ดู/แก้ prompt เต็มที่ส่งเข้าโมเดลสร้างรูป (ครบ)"}
                onClick={() => {
                  const next = !showFull
                  setShowFull(next)
                  // Nothing cached yet → fetch it with the same dry-run the Preview button uses, so
                  // opening "ครบ" always shows something instead of an empty box you must go
                  // elsewhere to fill.
                  if (next && !fullPrompt && shot.prompt_img.trim()) void preview()
                }}
                className={`rounded border px-1.5 py-0.5 text-2xs transition-colors ${showFull ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`}
              >
                {showFull ? "สั้น" : "ครบ"}
              </button>
              {imgPromptGen && (
                <button
                  type="button"
                  onClick={async () => {
                    if (ips?.loading) {
                      imgPromptGen.stop(sceneId, shot.no)
                      return
                    }
                    if (feedback.trim()) {
                      await revisePrompt()
                      return
                    }
                    const p = await imgPromptGen.generate(shot, sceneId)
                    if (p != null) onPatchShot({ prompt_img: p })
                  }}
                  disabled={revising}
                  title={
                    ips?.loading
                      ? "หยุด regenerate prompt_img ช็อตนี้"
                      : feedback.trim()
                        ? "แก้ prompt เต็มตาม feedback (ไม่ generate รูป)"
                        : "regenerate prompt_img เฉพาะช็อตนี้"
                  }
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs transition-colors disabled:opacity-50 ${ips?.loading ? "text-destructive border-destructive/40" : feedback.trim() ? "text-primary border-primary/40" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`}
                >
                  {ips?.loading || revising ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />}{" "}
                  {feedback.trim() ? "แก้ Prompt" : "Prompt"}
                </button>
              )}
            </div>
          </div>
          {showFull ? (
            fullPrompt ? (
              <>
                <textarea
                  value={fullDraft}
                  spellCheck={false}
                  // Local while typing, lifted on blur. Every keystroke used to write straight into
                  // `board`, which re-rendered this step and all ~85 cards per character.
                  onChange={(e) => setFullDraft(e.target.value)}
                  onBlur={() => fullDraft !== fullPrompt && onPatchShot({ prompt_full: fullDraft })}
                  className="w-full min-h-[9rem] rounded border bg-background px-2 py-1.5 font-mono text-2xs leading-relaxed resize-y"
                />
                {/* A saved "ครบ" embeds the provider's role list (image 1:, image 2:, …) from the
                    moment it was written. Refs are resolved fresh on every generate, so once the
                    set changes (a state ref appears, order shifts) those numbers point at the
                    wrong attachments — and Generate All uses this text verbatim on every shot
                    that has one. Warn, don't block: an intentional edit is still valid. */}
                {shot.prompt_full && effectivePlan?.full_prompt && shot.prompt_full !== effectivePlan.full_prompt && (
                  <div className="mt-1 flex items-start gap-1.5 rounded border border-warning/40 bg-warning/10 px-2 py-1 text-2xs text-warning">
                    <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                    <span>
                      "ครบ" นี้ต่างจาก prompt อัตโนมัติชุดปัจจุบัน — ถ้าเขียนไว้นานแล้ว เลขรูป (image N)
                      อาจชี้ผิดรูปเพราะ ref เปลี่ยนชุด · ใช้ ↺ auto เพื่อกลับไปใช้ของสด
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-2xs text-muted-foreground mt-0.5">
                  {shot.prompt_full ? (
                    <>
                      <span>✎ แก้แล้ว → Generate ใช้ prompt นี้ตรงๆ (ข้าม QC อัตโนมัติ)</span>
                      <button className="underline hover:text-foreground" onClick={() => onPatchShot({ prompt_full: "" })}>
                        ↺ auto
                      </button>
                    </>
                  ) : (
                    <span>อัตโนมัติ — prompt เต็มที่ส่งเข้าโมเดลจริง แก้ได้เลย</span>
                  )}
                </div>
              </>
            ) : (
              <div className="py-1 italic text-muted-foreground/60">
                {previewing ? "กำลังดึง prompt เต็ม…" : "ยังไม่มี prompt เต็ม — ต้องมี prompt_img ก่อน"}
              </div>
            )
          ) : (
            <textarea
              value={imgDraft}
              spellCheck={false}
              onChange={(e) => setImgDraft(e.target.value)}
              onBlur={() => imgDraft !== shot.prompt_img && onPatchShot({ prompt_img: imgDraft })}
              className="w-full min-h-[5rem] rounded border bg-background px-2 py-1.5 font-mono text-2xs leading-relaxed resize-y"
            />
          )}
          {imgPromptGen && (
            <input
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && feedback.trim() && !revising) void revisePrompt()
              }}
              disabled={revising}
              placeholder="รูปผิดตรงไหน? (ว่าง = regen ปกติ)"
              title="เขียนปัญหาของรูป แล้วกดปุ่ม ↻ — จะได้ prompt เต็มอันใหม่ที่แก้จุดนั้น ยังไม่ generate รูป"
              className="mt-1 w-full rounded border bg-background px-2 py-1 text-2xs placeholder:text-muted-foreground/60 disabled:opacity-50"
            />
          )}
        </div>
        {(ips?.error || reviseErr) && <ErrorText>{ips?.error || reviseErr}</ErrorText>}

        {/* 5. References and Picker */}
        {effectivePlan ? (
          <ImagePlanView
            plan={effectivePlan}
            removedKeys={removedRefs}
            onToggleRemove={toggleRemove}
            overrides={refOverrides}
            onOverride={setOverridePicker}
          />
        ) : (
          <p className="text-2xs italic text-muted-foreground/40">
            {shot.prompt_img.trim() ? "ไม่มีข้อมูล ref — Generate/Preview refs เพื่อดู" : "ยังไม่มี prompt"}
          </p>
        )}

        {/* QC verdict — Gemini reviews every render (image_gen.output_qc) but with max_regens:0 it's
           judge-only: a failing verdict was previously stored on the shot with NO visible warning
           here at all, so a "wrong" image shipped with no explanation. Surface it same as Step6. */}
        {QC_UI && effectivePlan?.qc_passed === false && (
          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-2 space-y-1">
            <p className="text-2xs font-semibold text-destructive flex items-center gap-1">
              <AlertTriangle size={11} /> QC ไม่ผ่าน: {(effectivePlan.qc_issues ?? []).join(" · ") || "—"}
            </p>
            {effectivePlan.qc_feedback && (
              <label className="flex items-center gap-1.5 text-2xs cursor-pointer text-muted-foreground">
                <input
                  type="checkbox"
                  checked={useQcFeedback}
                  onChange={(e) => setUseQcFeedback(e.target.checked)}
                  className="h-3 w-3 rounded"
                />
                แนบคำแนะนำของ QC ตอน Generate ใหม่
              </label>
            )}
          </div>
        )}

        <div className="border-t pt-1.5 mt-0.5">
          {/* No numberFrom: these land after however many automatic refs this shot resolves to,
              which only the server knows — a number stamped here would point at the wrong image. */}
          <EditRefStrip
            refs={extraRefs}
            setRefs={setExtraRefs}
            candidates={pickerCandidates}
            configCandidates={menuRefs}
            disabled={s.loading}
            uploading={addingRef}
            onUpload={uploadRefFile}
            hint="ref ชุดนี้ติดไปกับทุกครั้งที่ Generate ช็อตนี้ — เขียนว่ารูปคืออะไร/ใช้ยังไง เพื่อให้ตอนเขียน prompt อ้างถึงได้ถูก"
          />
        </div>
        <RunStatus s={s} />
        {s.error && <ErrorBox className="text-2xs p-1">{s.error}</ErrorBox>}
        {uploadError && <ErrorBox className="text-2xs p-1">{uploadError}</ErrorBox>}
      </CardContent>
    </Card>
  )
}

/** Scene grouping to match Step 3's StoryboardSceneSection — v2's grid used to be flat (just a
 * "sceneId / shot no" text label per card), so shots from different scenes ran together with no
 * visual boundary. */

/** Ported from v1's Step4StoryboardImage.tsx "Refs ทุก shot" panel — shows the FIXED base refs
 * every shot's generation starts from (character_ref = THIS RUN's character; scene_ref = the active brand's
 * scenes, or the config.yaml default when no brand is set), with an inline upload to replace
 * either. These are static per-run config, not per-shot classify results — showing them here
 * needs no /steps/image_plan round trip at all. Per-shot dynamic refs (ingredient/equipment/prev
 * frame, chosen by watching THIS shot's content) still need a real Preview/Generate click below —
 * that part genuinely depends on the shot, it isn't metadata that can be "attached for free". */
function BaseRefsPanel({ run }: { run: { id: string } | null }) {
  const [brand, setBrand] = useState<Brand | null>(null)
  // The run's own character (or the default one) — the photo every shot is locked to.
  const [character, setCharacter] = useState<Character | null>(null)
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState<"character" | "scene" | null>(null)
  const characterRef = useRef<HTMLInputElement>(null)
  const sceneRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!run) {
      setBrand(null)
      setCharacter(null)
      return
    }
    activeConfigApi
      .get(run.id)
      .then((cfg) => (cfg.brand_id ? brandsApi.get(cfg.brand_id) : null))
      .then(setBrand)
      .catch(() => setBrand(null))
    charactersApi.forRun(run.id).then(setCharacter).catch(() => setCharacter(null))
  }, [run?.id])

  const upload = async (kind: "character" | "scene", file: File) => {
    setBusy(kind)
    try {
      // The character photo belongs to the character, not to a global slot — uploading here
      // replaces the photo of whichever character THIS run uses.
      if (kind === "character") {
        if (!character) return
        setCharacter(await charactersApi.uploadImage(character.id, file))
      } else {
        await mediaApi.refs.upload(kind, file)
      }
      setTick((t) => t + 1) // bust the <img> cache so the new ref shows immediately
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-3">
      <span className="shrink-0 text-2xs text-muted-foreground">Refs ทุก shot:</span>

      <div className="flex items-center gap-1.5">
        <img
          src={character ? `${charactersApi.previewUrl(character.id)}?t=${tick}` : ""}
          alt="character"
          className="h-10 w-14 rounded border object-cover"
          onError={(e) => (e.currentTarget.style.visibility = "hidden")}
        />
        <div className="flex flex-col items-start gap-0.5">
          <span className="text-2xs text-muted-foreground">
            character_ref{character ? ` · ${character.name}` : ""}
          </span>
          <button
            type="button"
            disabled={busy === "character"}
            onClick={() => characterRef.current?.click()}
            className="text-2xs text-primary underline-offset-2 hover:underline disabled:opacity-50"
          >
            {busy === "character" ? "กำลังอัปโหลด..." : "เปลี่ยนรูป"}
          </button>
        </div>
        <input
          ref={characterRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (f) upload("character", f)
          }}
        />
      </div>

      {brand && brand.scenes.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-2xs text-muted-foreground">
            Brand: <span className="font-medium text-foreground">{brand.name}</span> →
          </span>
          {brand.scenes.map((sc) => (
            <div key={sc.id} className="flex flex-col items-center gap-0.5">
              {sc.image ? (
                <img src={resolveMediaUrl(sc.image)} alt={sc.name} className="h-10 w-14 rounded border object-cover" loading="lazy" decoding="async" />
              ) : (
                <div className="h-10 w-14 rounded border bg-secondary/30" />
              )}
              <span className="max-w-[56px] truncate text-2xs text-muted-foreground" title={sc.name}>
                {sc.name}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <img
            src={`${mediaApi.refs.previewUrl("scene")}?t=${tick}`}
            alt="scene"
            className="h-10 w-14 rounded border object-cover"
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
          />
          <div className="flex flex-col items-start gap-0.5">
            <span className="text-2xs text-muted-foreground">scene_ref (default)</span>
            <button
              type="button"
              disabled={busy === "scene"}
              onClick={() => sceneRef.current?.click()}
              className="text-2xs text-primary underline-offset-2 hover:underline disabled:opacity-50"
            >
              {busy === "scene" ? "กำลังอัปโหลด..." : "เปลี่ยนรูป"}
            </button>
          </div>
          <input
            ref={sceneRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ""
              if (f) upload("scene", f)
            }}
          />
        </div>
      )}

      <span className="text-2xs text-muted-foreground/60">
        (ตั้ง brand/scene ได้ที่ Brand / Menu){brand ? " · ฉากเลือกอัตโนมัติต่อ shot จากชุดนี้" : ""}
      </span>
    </div>
  )
}

export function Step4Images({
  topic,
  storyboard,
  onNext,
  onSavedRefresh,
}: {
  topic: string
  storyboard: StoryboardDocument
  onNext: (storyboard: StoryboardDocument) => void
  /** Refetch the board from the server after a save — every save mints new shot ids. */
  onSavedRefresh?: () => void
}) {
  const { run } = useRun()
  const s = useStepStream()
  useReportRunning(4, s.loading)
  const [board, setBoard] = useState(storyboard)
  // Last board the server confirmed; until one is saved the incoming prop IS that baseline.
  const [savedBoard, setSavedBoard] = useState<StoryboardDocument | null>(null)
  const dirty = useMemo(
    () => boardContent(board) !== boardContent(savedBoard ?? storyboard),
    [board, savedBoard, storyboard]
  )
  const [plans, setPlans] = useState<Record<string, ImagePlan | null>>({})
  const [previewingAll, setPreviewingAll] = useState(false)
  const [gridDensity, setGridDensity] = useGridDensity("ui.step4GridDensity")

  // Ported from v1's doc-level `prompt_config` stamp (menu_id/brand_id at the time prompts/images
  // were generated) — v2 has no persisted equivalent, so this mirrors v1's OWN fallback path for
  // unstamped docs exactly: `nonce > 0` (ANY brand/menu edit anywhere in the app this browser
  // session) flags every never-(re)generated-this-session doc as possibly stale, full stop — v1
  // has no way to clear this for an unstamped doc either, other than the doc becoming "stamped" by
  // an actual (re)generate. Baseline starts at 0 (not the current nonce) to match that; stashed in
  // sessionStorage (keyed per run) purely so navigating to another step and back — which
  // remounts this component — doesn't lose the "has this run been (re)generated since the last
  // edit" stamp.
  const { nonce: configNonce } = useConfigSync()
  // The active Menu's subject photos, fetched once per run/config change — every card's extra-ref
  // picker shares this list (v1's "+ Config" source). Empty when the run has no menu.
  const [menuRefs, setMenuRefs] = useState<{ url: string; label: string }[]>([])
  useEffect(() => {
    if (!run?.id) return setMenuRefs([])
    activeConfigApi
      .get(run.id)
      .then((cfg) => (cfg.menu_id ? menusApi.get(cfg.menu_id) : null))
      .then((m) => setMenuRefs((m?.subject_refs ?? []).filter((r) => r.image).map((r) => ({ url: r.image, label: r.name }))))
      .catch(() => setMenuRefs([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id, configNonce])
  const genNonceKey = `step4_gen_nonce:${run?.id ?? "none"}`
  const [genNonce, setGenNonceState] = useState(() => Number(sessionStorage.getItem(genNonceKey) ?? 0))
  const setGenNonce = (n: number) => {
    setGenNonceState(n)
    sessionStorage.setItem(genNonceKey, String(n))
  }
  const promptStale = configNonce > genNonce && board.scenes.some((sc) => sc.shots.some((sh) => sh.generated_img))

  // Merge, not overwrite (the fix Step 6 already carries): the `storyboard` prop can arrive as a
  // STALE in-memory copy of the same board — Step 3's edit-then-save onNext(edited), a kept
  // loadedVersion, the activate flow — captured before images rendered here. A plain setBoard
  // wiped every fresh render off the screen even though it was persisted, which read as "regen
  // แล้วรูปเด้งกลับ" and had users re-generating shots the server already had.
  // Keyed by shot_id: deliberately loading ANOTHER version brings different row ids, so the prop
  // wins wholesale there (that override is the point of the version bar); only a same-row copy
  // whose media is older than what this step rendered locally gets its media replaced.
  useEffect(() => {
    setBoard((prev) => ({
      ...storyboard,
      scenes: storyboard.scenes.map((sc) => {
        const prevSc = prev.scenes.find((p) => p.scene_id === sc.scene_id)
        return {
          ...sc,
          shots: sc.shots.map((sh) => {
            const prevSh = prevSc?.shots.find((p) => p.shot_id != null && p.shot_id === sh.shot_id)
            return prevSh?.generated_img && prevSh.generated_img !== sh.generated_img
              ? { ...sh, generated_img: prevSh.generated_img, image_plan: prevSh.image_plan ?? sh.image_plan }
              : sh
          }),
        }
      }),
    }))
  }, [storyboard])

  // Each card owns its extra refs locally, but "↻ Prompt" is driven from here — so cards publish
  // their notes into this map and the hook reads them at call time. A ref, not state: the notes
  // change on every keystroke in a note box and none of this step needs to re-render for them.
  const refNotesRef = useRef<Map<string, string[]>>(new Map())
  const publishRefNotes = useCallback((sceneId: string, no: number, notes: string[]) => {
    refNotesRef.current.set(`${sceneId}#${no}`, notes)
  }, [])
  const imgPromptGen = useImagePromptGenApi(board, topic, run?.id ?? null,
    (sid, no) => refNotesRef.current.get(`${sid}#${no}`) ?? [])

  const bulkResult = s.events.find((e) => e.type === "step_result")?.data as { storyboard: StoryboardDocument | null } | undefined
  useEffect(() => {
    if (bulkResult?.storyboard) {
      // Carry over each shot's DB shot_id (the bulk pydantic dump doesn't have it) so per-shot
      // regenerate below still works after a "Generate all" pass.
      setBoard((prev) => ({
        ...bulkResult.storyboard!,
        scenes: bulkResult.storyboard!.scenes.map((sc, si) => ({
          ...sc,
          shots: sc.shots.map((sh, hi) => ({ ...sh, shot_id: prev.scenes[si]?.shots[hi]?.shot_id ?? sh.shot_id })),
        })),
      }))
      setGenNonce(configNonce)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulkResult])

  // Live batch progress — the backend already emits one "image_generated" SSE event per shot
  // during a bulk run (nodes.py's generate_images), it just wasn't read here before. Counting
  // these gives a real done/total instead of a generic spinner, and patching `board` from each
  // one makes thumbnails fill in as they finish instead of only appearing once the whole batch ends.
  const [runTarget, setRunTarget] = useState(0)
  const imageEvents = s.events.filter((e) => e.type === "image_generated") as unknown as {
    scene_id: string
    no: number
    url: string
    image_plan?: ImagePlan | null
  }[]

  useEffect(() => {
    // image_plan rides on each bulk event (see nodes.py _save) so the board's plans stay current
    // per shot — before this they arrived only with the final step_result, and a bulk STOPPED
    // midway left every rendered shot with a stale plan, silently under-building the reuse chain
    // (is_process unseen → no state ref) on the next per-shot regenerate.
    imageEvents.forEach((ev) => patchShotImage(ev.scene_id, ev.no, ev.url, ev.image_plan ?? undefined))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageEvents.length])

  const generateAll = (regenerateAll: boolean) => {
    const target = regenerateAll
      ? allShots.filter((x) => x.shot.prompt_img.trim()).length
      : allShots.filter((x) => x.shot.prompt_img.trim() && !x.shot.generated_img).length
    setRunTarget(target)
    if (regenerateAll && run?.id && allShots.some((x) => x.shot.generated_img)) {
      runsApi.logRegen(run.id, { step: "image", action: "regenerate_all", note: `${target} shots` })
    }
    // Regenerating OVER existing images: clear them from `board` up front instead of leaving every
    // card showing its OLD (soon-to-be-replaced) image until its own SSE event lands — 85/85 done
    // means nothing if 84 of those thumbnails are still stale-looking pictures from before the run.
    // Snapshot the storyboard BEFORE clearing so the actual API call still sends the real prompts.
    const requestBoard = board
    if (regenerateAll) {
      setBoard((prev) => ({
        ...prev,
        scenes: prev.scenes.map((sc) => ({
          ...sc,
          shots: sc.shots.map((sh) => (sh.prompt_img.trim() ? { ...sh, generated_img: "" } : sh)),
        })),
      }))
    }
    s.run((signal) =>
      stepsApi.images(
        { topic, storyboard: requestBoard as unknown as Record<string, unknown>, run_id: run?.id ?? null, regenerate_all: regenerateAll },
        signal
      )
    )
  }

  /** Write text fields back onto one shot — the per-shot "↻ Prompt" (prompt_img) and the "ครบ"
   * editor (prompt_full). Local to this step's board, same as every other edit here; it rides to
   * the next step through onNext(board). */
  const patchShot = (sceneId: string, no: number, fields: Partial<StoryboardShot>) => {
    setBoard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((sc) =>
        sc.scene_id !== sceneId
          ? sc
          : { ...sc, shots: sc.shots.map((sh) => (sh.no === no ? { ...sh, ...fields } : sh)) }
      ),
    }))
  }

  const patchShotImage = (sceneId: string, no: number, url: string, plan?: ImagePlan) => {
    setBoard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((sc) =>
        sc.scene_id !== sceneId
          ? sc
          : {
              ...sc,
              shots: sc.shots.map((sh) =>
                sh.no === no
                  ? {
                      ...sh,
                      generated_img: url,
                      image_plan: plan ?? sh.image_plan,
                      // Replacing an image that already existed is exactly when set_shot_image
                      // records an undo target, so the button can appear without refetching the
                      // board — mirroring the server's own condition rather than guessing.
                      has_prev_image: sh.has_prev_image || !!sh.generated_img,
                    }
                  : sh
              ),
            }
      ),
    }))
    // Retire this shot's Preview result: `effectivePlan` reads `plans[key] ?? shot.image_plan`, and
    // nothing else ever clears `plans` — so a dry-run done BEFORE this render (possibly with different
    // ref toggles) would keep shadowing the plan the render actually used, and the Refs strip would
    // quietly describe refs that were never sent. null, not undefined, so `??` falls through to the
    // shot's own plan as intended. A bulk run carries no plan, and falling back to the shot's own
    // persisted one beats showing an unrelated preview.
    setPlans((p) => ({ ...p, [`${sceneId}:${no}`]: plan ?? null }))
    setGenNonce(configNonce)
  }

  // Memoised on `board` — these three are handed to every card as props, so recomputing them each
  // render gave all ~85 cards fresh array identities and would defeat any memo on the cards.
  const allShots = useMemo(
    () => board.scenes.flatMap((sc) => sc.shots.map((sh) => ({ sceneId: sc.scene_id, shot: sh }))),
    [board]
  )
  const doneCount = allShots.filter((x) => x.shot.generated_img).length
  const missingCount = allShots.filter((x) => x.shot.prompt_img.trim() && !x.shot.generated_img).length

  // Every generated shot image, in shot order — lets the lightbox opened from any one thumbnail
  // offer prev/next across the whole storyboard instead of just that single image.
  const gallery: LightboxItem[] = useMemo(
    () =>
      allShots
        .filter((x) => x.shot.generated_img)
        .map((x) => ({ src: resolveMediaUrl(x.shot.generated_img), caption: `${x.sceneId} / shot ${x.shot.no}` })),
    [allShots]
  )

  // src → index, so each card can look its own lightbox position up instead of running
  // gallery.findIndex() in its props (85 cards × 85 entries × resolveMediaUrl = ~7k calls a render).
  const galleryIndexOf = useMemo(
    () => new Map(gallery.map((it, i) => [it.src, i])),
    [gallery]
  )

  // Every already-generated shot, offered to the picker in ShotImageCard — computed once here so
  // every card shares the same list; each card filters out its own entry and re-sorts by relevance.
  const generatedGallery: GeneratedRefItem[] = useMemo(
    () =>
      allShots
        .filter((x) => x.shot.generated_img)
        .map((x) => ({
          sceneId: x.sceneId,
          no: x.shot.no,
          url: x.shot.generated_img,
          label: x.shot.ingredient_refs[0] || x.shot.equipment_refs[0] || `${x.sceneId} No.${x.shot.no}`,
          ingredientRefs: x.shot.ingredient_refs,
          equipmentRefs: x.shot.equipment_refs,
        })),
    [allShots]
  )

  const prevShotOf = (sceneId: string, no: number): StoryboardShot | null => {
    const scene = board.scenes.find((sc) => sc.scene_id === sceneId)
    if (!scene) return null
    const idx = scene.shots.findIndex((sh) => sh.no === no)
    return idx > 0 ? scene.shots[idx - 1] : null
  }

  /** The generated-image reuse chain as of the moment BEFORE the target shot — what "Generate All"
   * builds server-side (nodes.py generate_images: ing_map/eq_map/last_proc_img/used_set) but a
   * per-shot Generate/Preview must send itself. This walk went missing in the refactor (the old
   * frontend built it in imageReqBody), which is why a per-shot regenerate lost the dish-state ref
   * and re-attached raw-intro photos of already-worked ingredients.
   *
   * Rules mirror the bulk node exactly:
   * - only a SINGLE-item intro frame becomes an item's reusable ref — multi-item frames (overview /
   *   hero) carry other items and burned-in labels the model would copy forward
   * - the latest is_process shot's render is the next shot's dish-state ref, and its ingredients
   *   count as "worked" (their raw-intro ref must no longer be attached) */
  const buildReuseChain = (sceneId: string, no: number) => {
    const ingredient_images: Record<string, string> = {}
    const equipment_images: Record<string, string> = {}
    let prev_state_url = ""
    const used = new Set<string>()
    for (const x of allShots) {
      if (x.sceneId === sceneId && x.shot.no === no) break
      const s = x.shot
      if (!s.generated_img) continue
      const ing = s.ingredient_refs ?? []
      const eq = s.equipment_refs ?? []
      if (ing.length === 1 && !ingredient_images[ing[0]]) ingredient_images[ing[0]] = s.generated_img
      if (eq.length === 1 && !equipment_images[eq[0]]) equipment_images[eq[0]] = s.generated_img
      if (s.image_plan?.is_process) {
        prev_state_url = s.generated_img
        for (const n of ing) used.add(n)
      }
    }
    return { ingredient_images, equipment_images, prev_state_url, used_ingredients: [...used] }
  }

  /** Dry-run: what refs WOULD this shot's Generate button use, without actually rendering.
   * Sends `shot`/`prev_shot`/`all_ingredients`/`all_equipment` AND the reuse chain, so the
   * backend takes the same dynamic ref-resolution path with the same inputs as both the per-shot
   * Generate click and "Generate All" — Preview now accurately reflects either. */
  const previewOne = async (sceneId: string, shot: StoryboardShot, removedRefs: string[] = [], extraRefs: EditRef[] = [], overrides: RefOverrides = {}) => {
    const key = `${sceneId}:${shot.no}`
    try {
      const prev = prevShotOf(sceneId, shot.no)
      const chain = buildReuseChain(sceneId, shot.no)
      const r = await stepsApi.imagePlan({
        topic,
        scene_id: sceneId,
        no: shot.no,
        prompt_img: shot.prompt_img,
        shot_id: shot.shot_id ?? null,
        run_id: run?.id ?? null,
        shot: shot as unknown as Record<string, unknown>,
        prev_shot: prev ? (prev as unknown as Record<string, unknown>) : null,
        all_ingredients: board.ingredients,
        all_equipment: board.equipment,
        ...chain,
        removed_refs: removedRefs,
        extra_refs: extraRefs.map((r2) => r2.url),
        ref_notes: extraRefs.map((r2) => r2.note),
        ref_person: overrides.person ?? "",
        ref_scene: overrides.kitchen ?? "",
        ref_state: overrides.state ?? "",
      })
      setPlans((prev2) => ({ ...prev2, [key]: r.image_plan as ImagePlan }))
      return r.image_plan as ImagePlan
    } catch {
      setPlans((prev2) => ({ ...prev2, [key]: null }))
      return null
    }
  }

  const previewAll = async () => {
    setPreviewingAll(true)
    try {
      // Batches of 6 in parallel — mirrors v1's previewAll batching (no gen dependency to respect
      // for a dry-run, unlike actual generation).
      const withPrompts = allShots.filter((x) => x.shot.prompt_img.trim())
      for (let i = 0; i < withPrompts.length; i += 6) {
        await Promise.all(withPrompts.slice(i, i + 6).map((x) => previewOne(x.sceneId, x.shot)))
      }
    } finally {
      setPreviewingAll(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={<Images />}
        title="Images"
        status={s.loading ? `กำลังสร้างรูป ${imageEvents.length}/${runTarget}...` : `${doneCount}/${allShots.length} shots มีรูปแล้ว`}
        actions={
          s.loading ? (
            <GenerateBtn loading onClick={() => {}} onStop={s.cancel} />
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={missingCount === 0}
                onClick={() => generateAll(false)}
                title="สร้างเฉพาะช็อตที่ยังไม่มีรูป — ช็อตที่มีรูปแล้วจะไม่ถูกแตะต้อง"
              >
                Generate เฉพาะที่ยังไม่มี{missingCount > 0 && ` (${missingCount})`}
              </Button>
              <Button size="sm" onClick={() => generateAll(true)} title="สร้างใหม่ทับทุกช็อต รวมช็อตที่มีรูปแล้ว">
                Generate All Images
              </Button>
            </>
          )
        }
        toolbar={
          <>
            <GridDensitySelector value={gridDensity} onChange={setGridDensity} />
            <Button variant="outline" size="sm" disabled={previewingAll || allShots.length === 0} onClick={previewAll}>
              <Search size={13} />
              {previewingAll ? "กำลัง Preview..." : "Preview refs ทั้งหมด"}
            </Button>
          </>
        }
      />

      <BaseRefsPanel run={run} />

      {promptStale && (
        <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>
            Brand/Menu ถูกแก้ไขหลังจาก generate รูปล่าสุด — รูปที่เห็นอาจไม่ตรงกับ ref ปัจจุบันแล้ว ลองกด "Generate All
            Images" ใหม่เพื่ออัปเดต
          </span>
        </div>
      )}

      <ExportPdfButton getHtml={() => exportStoryboardHtml(board)} filename={`images_${board.title || topic}`} />

      {run && (
        <SaveDocButton
          // Compared by CONTENT, not object identity: this step rebuilds `board` on every prop sync
          // and every finished render, so an identity check reported unsaved edits on a board nobody
          // had touched — and saving it changed nothing, which read as a broken button. Same text
          // projection the server dedupes on (see lib/boardContent), so the two cannot disagree.
          dirty={dirty}
          save={(force) => runsApi.saveStoryboard(run.id, board, force)}
          onSaved={() => { setSavedBoard(board); onNext(board); onSavedRefresh?.() }}
        />
      )}

      <RunStatus s={s} />
      <ProgressLines s={s} />
      {s.error && <ErrorBox>{s.error}</ErrorBox>}

      <ImagePromptGenContext.Provider value={imgPromptGen}>
      <div className="flex flex-col gap-4">
        {board.scenes.map((sc) => (
          <SceneGroup key={sc.scene_id} sceneId={sc.scene_id} sceneName={sc.name} gridClassName={GRID_DENSITY_CLASS[gridDensity]}>
            {sc.shots.map((shot, si) => (
              <ShotImageCard
                key={`${sc.scene_id}-${shot.no}`}
                topic={topic}
                sceneId={sc.scene_id}
                shot={shot}
                prevShot={si > 0 ? sc.shots[si - 1] : null}
                allIngredients={board.ingredients}
                allEquipment={board.equipment}
                generatedGallery={generatedGallery}
                gallery={gallery}
                galleryIndex={galleryIndexOf.get(resolveMediaUrl(shot.generated_img)) ?? -1}
                plan={plans[`${sc.scene_id}:${shot.no}`]}
                bulkLoading={s.loading}
                menuRefs={menuRefs}
                onRefNotesChange={publishRefNotes}
                buildChain={() => buildReuseChain(sc.scene_id, shot.no)}
                onGenerated={(url, plan) => patchShotImage(sc.scene_id, shot.no, url, plan)}
                onPreview={(removedRefs, extraRefs, overrides) => previewOne(sc.scene_id, shot, removedRefs, extraRefs, overrides)}
                onPatchShot={(fields) => patchShot(sc.scene_id, shot.no, fields)}
              />
            ))}
          </SceneGroup>
        ))}
      </div>
      </ImagePromptGenContext.Provider>

      {doneCount > 0 && (
        <div className="flex justify-end">
          <Button onClick={() => onNext(board)}>
            ไปต่อ Video Prompts
            <ArrowRight size={14} />
          </Button>
        </div>
      )}

      <FilmstripTimeline
        items={allShots.map(({ sceneId, shot }) => ({
          id: `shot-img-${sceneId}-${shot.no}`,
          label: `${sceneId}.${shot.no}`,
          src: shot.generated_img,
          statusColor: shot.generated_img ? "bg-success" : shot.prompt_img.trim() ? "bg-warning" : undefined,
        }))}
      />
    </div>
  )
}
