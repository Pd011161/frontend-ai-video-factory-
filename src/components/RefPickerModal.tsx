import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"
import { activeConfigApi, brandsApi, resolveMediaUrl, type BrandScene } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useModal } from "@/hooks/useModal"
import { Button } from "@/components/ui/button"

/** One already-generated shot, offered as a pick-able reference for a DIFFERENT shot —
 * "smart" here means SURFACED and pre-sorted by relevance, not auto-injected: the user picks. */
export interface GeneratedRefItem {
  sceneId: string
  no: number
  url: string
  label: string
  ingredientRefs: string[]
  equipmentRefs: string[]
}

/** The ref slots a request may substitute. Step 4 sends them per request
 * (ref_person / ref_scene / ref_state); Step 5/6 persist them as shot_video_refs rows — video has
 * no `state` slot, which is why callers name the kinds they support rather than assuming all three. */
export type OverrideKind = "person" | "kitchen" | "state"
export type RefOverrides = Partial<Record<OverrideKind, string>>

/** Pick a replacement image for one overridable ref slot — restores v1's override modal
 * (StoryboardShotCard's Brand-Scenes / Generated-Frames grid), lost in the refactor while the
 * backend kept accepting ref_person/ref_scene/ref_state all along.
 *
 * Sources by slot: kitchen → the run's brand scenes (fetched lazily here — only this modal needs
 * them); state → any already-generated frame; person → upload only (a person ref must be YOUR
 * photo, not another shot's frame, or identity drifts). Upload is offered on every slot.
 *
 * Shared by Step 4's image refs and OmniRefStrip's video refs. The two differ only in where the
 * pick is stored, so everything above that — the sources, the grid, the upload — lives here once. */
export function RefPickerModal({
  kind,
  current,
  generated,
  onPick,
  onClose,
  onUpload,
  uploading,
  title,
  extraCandidates,
}: {
  kind: OverrideKind
  current?: string
  generated: GeneratedRefItem[]
  onPick: (url: string | null) => void
  onClose: () => void
  onUpload: (file: File) => Promise<string | null>
  uploading: boolean
  /** Overrides the per-slot heading. Used when the pick is not a slot substitution at all — the
   * video side reuses this dialog to ATTACH an extra ref, where "เปลี่ยนรูป…" would be wrong. */
  title?: string
  /** Appended after the slot's own sources. The video attach flow passes the run's Menu subject
   * photos here, which no slot offers on its own. */
  extraCandidates?: { url: string; label: string }[]
}) {
  const { run } = useRun()
  const { ref: modalRef, dialogProps } = useModal(onClose, { label: "เลือกรูป ref แทน" })
  const fileRef = useRef<HTMLInputElement>(null)
  const [scenes, setScenes] = useState<BrandScene[] | null>(null)

  useEffect(() => {
    if (kind !== "kitchen") return
    if (!run?.id) return setScenes([])
    activeConfigApi
      .get(run.id)
      .then((cfg) => (cfg.brand_id ? brandsApi.get(cfg.brand_id) : null))
      .then((b) => setScenes(b?.scenes ?? []))
      .catch(() => setScenes([]))
  }, [kind, run?.id])

  const TITLE: Record<OverrideKind, string> = {
    person: "เปลี่ยนรูปคน (เฉพาะช็อตนี้)",
    kitchen: "เปลี่ยนรูปฉากหลัง (เฉพาะช็อตนี้)",
    state: "เปลี่ยนรูปสถานะอาหาร (เฉพาะช็อตนี้)",
  }
  // Deduped by url: the same photo can reach this list from two pools at once (a Menu subject that
  // is also a brand scene), and a Menu's own subject_refs can carry repeats — run 22's has each
  // ingredient listed three times. Duplicates would render as identical tiles AND collide on the
  // React key below.
  const candidates: { url: string; label: string }[] = [
    ...(kind === "kitchen"
      ? (scenes ?? []).filter((s) => s.image).map((s) => ({ url: s.image, label: s.name }))
      : kind === "state"
        ? generated.map((g) => ({ url: g.url, label: `${g.sceneId}.${g.no}` }))
        : []),
    ...(extraCandidates ?? []),
  ].filter(
    (c, i, all) =>
      // Compared RESOLVED, not raw: the same stored image reaches these pools under different raw
      // strings (absolute S3 vs a /api/... preview path), which a raw comparison would keep apart
      // while the grid rendered two identical tiles.
      c.url && all.findIndex((x) => resolveMediaUrl(x.url) === resolveMediaUrl(c.url)) === i
  )

  const onFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const url = await onUpload(file)
    if (url) onPick(url)
  }

  return createPortal(
    <div
      ref={modalRef}
      {...dialogProps}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-xl border bg-card p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">{title ?? TITLE[kind]}</span>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-secondary/60">
            <X size={14} />
          </button>
        </div>

        {kind === "kitchen" && scenes === null && <p className="text-xs text-muted-foreground">กำลังโหลดฉากของ brand…</p>}
        {candidates.length > 0 && (
          <div className="grid grid-cols-4 gap-1.5">
            {candidates.map((c) => (
              <button
                key={c.url}
                type="button"
                onClick={() => onPick(c.url)}
                title={c.label}
                className={`relative aspect-video overflow-hidden rounded border hover:ring-2 hover:ring-primary ${current === c.url ? "ring-2 ring-primary" : ""}`}
              >
                <img src={resolveMediaUrl(c.url)} alt={c.label} className="block h-full w-full object-cover" loading="lazy" decoding="async" />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 text-2xs text-white">{c.label}</span>
              </button>
            ))}
          </div>
        )}
        {kind !== "person" && candidates.length === 0 && (kind !== "kitchen" || scenes !== null) && (
          <p className="text-xs text-muted-foreground">ไม่มีรูปให้เลือก — อัปโหลดเองได้ด้านล่าง</p>
        )}

        <div className="flex items-center gap-2 border-t pt-3">
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? "กำลังอัปโหลด…" : "อัปโหลดรูปเอง"}
          </Button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFilePicked} />
          {current && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onPick(null)}>
              ใช้รูปอัตโนมัติเหมือนเดิม
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
