import { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronUp, Loader2, Pencil, RotateCcw, X, RefreshCw, ImageIcon } from "lucide-react"
import { mediaApi, resolveMediaUrl, runsApi, type VideoRef } from "@/lib/api"
import { stepsApi, type RefManifestEntry } from "@/lib/api/steps"
import { useLightbox, type LightboxItem } from "@/contexts/LightboxContext"
import { useRefManifest } from "@/contexts/RefManifestContext"
import { Button } from "@/components/ui/button"
import { RefPickerModal, type GeneratedRefItem, type OverrideKind } from "@/components/RefPickerModal"

/** Manifest kind → the slot a user choice is stored against. Only the identity anchors are
 * overridable: the frame refs (FIRST_FRAME, this shot's still, the next shot's frame) are already
 * governed by Step 6's use_image_seed / use_last_frame switches, and a second control for the same
 * thing is how two mechanisms start disagreeing. */
const SLOT_OF: Record<string, OverrideKind> = { person: "person", kitchen: "kitchen", scene: "kitchen" }

/** How long to sit on a refetchKey change before asking again. The key tracks the shot's saved
 * prompt text, so in Step 6 it changes on EVERY KEYSTROKE of an inline edit — unbounced, that was
 * one POST per character typed. First load is not delayed: an unanswered shot fires immediately
 * (into the provider's coalescing window). */
const REFETCH_DEBOUNCE_MS = 500

/** Step 5/6 inspection strip: shows which image each Omni tag (<FIRST_FRAME>/<IMAGE_REF_k>) binds to,
 * in send order, so the user can check correctness before rendering. A continuous shot's FIRST_FRAME
 * is the previous shot's clip's last frame; a match_cut shot gets the prev frame as an IMAGE_REF.
 * All thumbnails are clickable for a full-size lightbox preview. */
export function OmniRefStrip({ shotId, prevShotId, matchCut, refetchKey, onRegenerate, regenerating, topic, sceneId, no, runId, generatedGallery, menuRefs }: {
  shotId: number | null
  prevShotId: number | null
  matchCut?: boolean
  /** Needed only by the attach-your-own-ref panel (it uploads through the shot-image endpoint, the
   * same way Step 4's extra-ref strip does). Omit them and the panel is hidden. */
  topic?: string
  sceneId?: string
  no?: number
  runId?: string | null
  /** Opaque change signal — the manifest is derived server-side from things this component cannot
   * observe (the previous shot's clip, this shot's saved prompt), so callers pass whatever they
   * have that changes when those do. Its VALUE is never used, only its identity. */
  refetchKey?: string
  /** supplied only where a per-shot prompt regen is wired up; the stale badge shows its button
   * when present and is warning-only otherwise */
  onRegenerate?: () => Promise<void> | void
  regenerating?: boolean
  /** Other shots' rendered frames + the run's Menu subject photos, offered when attaching a ref so
   * the user can reuse an image instead of uploading one they already have. Both optional: without
   * them the attach panel is upload-only, as before. */
  generatedGallery?: GeneratedRefItem[]
  menuRefs?: { url: string; label: string }[]
}) {
  const [own, setOwn] = useState<{ items: RefManifestEntry[]; stale: boolean } | null>(null)
  const openLightbox = useLightbox()
  const manifest = useRefManifest()
  const askedOnce = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (shotId == null) { setOwn(null); return }
    const key = `${prevShotId}#${matchCut}#${refetchKey}`
    // Through the provider: batched with every other strip's request. The first ask goes out
    // immediately (it joins the coalescing window); later key changes wait out the debounce so an
    // inline prompt edit costs one request when typing stops, not one per keystroke.
    if (manifest) {
      const ask = () => manifest.request({ shot_id: shotId, prev_shot_id: prevShotId, match_cut: matchCut }, key)
      if (!askedOnce.current) { askedOnce.current = true; ask(); return }
      const t = setTimeout(ask, REFETCH_DEBOUNCE_MS)
      return () => clearTimeout(t)
    }
    // No provider above us (a strip rendered somewhere new): the old lone fetch.
    let alive = true
    stepsApi.refManifest([{ shot_id: shotId, prev_shot_id: prevShotId, match_cut: matchCut }])
      .then((r) => {
        if (!alive) return
        const got = r[String(shotId)]
        setOwn({ items: got?.items ?? [], stale: !!got?.stale })
      })
      .catch(() => { if (alive) setOwn({ items: [], stale: false }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotId, prevShotId, matchCut, refetchKey])

  // ── refs the user attached by hand ──────────────────────────────────────────────────────────
  // Persisted per shot (unlike Step 4's session-local extra refs) because the authored prompt_video
  // cites each ref by its position tag — one that vanished on reload would leave the saved prompt
  // pointing at an image no longer sent.
  const [myRefs, setMyRefs] = useState<VideoRef[] | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [refErr, setRefErr] = useState("")
  const canAttach = shotId != null && topic != null && sceneId != null && no != null

  useEffect(() => {
    if (!canAttach) { setMyRefs(null); return }
    let alive = true
    runsApi.listShotVideoRefs(shotId!)
      .then((r) => { if (alive) setMyRefs(r) })
      .catch(() => { if (alive) setMyRefs([]) })
    return () => { alive = false }
  }, [shotId, canAttach])

  /** Whole-list replace: order decides each image's tag, so there is no add/remove endpoint. */
  const saveRefs = async (next: VideoRef[]) => {
    setMyRefs(next)
    setRefErr("")
    try {
      await runsApi.updateShotVideoRefs(shotId!, next)
      // The manifest (and its stale verdict) is now different — ask for it again.
      manifest?.request({ shot_id: shotId!, prev_shot_id: prevShotId, match_cut: matchCut }, `refs:${next.length}:${Date.now()}`)
    } catch (e) {
      setRefErr(e instanceof Error ? e.message : "บันทึก ref ไม่สำเร็จ")
    }
  }

  /** Upload one file and return its URL — shared by the attach panel and the slot picker.
   * No shotId is passed: this stores a reference image, it must not replace the shot's own frame. */
  const uploadRef = async (file: File): Promise<string | null> => {
    if (!canAttach) return null
    setUploading(true)
    setRefErr("")
    try {
      const r = await mediaApi.uploadShotImage(topic!, sceneId!, no!, file, { runId: runId ?? null })
      return r.url
    } catch (err) {
      setRefErr(err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ")
      return null
    } finally {
      setUploading(false)
    }
  }

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const url = await uploadRef(file)
    if (url) await saveRefs([...(myRefs ?? []), { url, note: "", kind: "user" }])
  }

  // ── the user's answer for an AUTO ref slot ──────────────────────────────────────────────────
  // Same rows, same whole-list save: a slot row with a url replaces that automatic ref, one with an
  // empty url removes it, and no row at all leaves the rule alone (see ShotVideoRef). Persisted for
  // the same reason the attached refs are — prompt_video cites refs by position tag.
  const [picking, setPicking] = useState<OverrideKind | null>(null)
  const [attaching, setAttaching] = useState(false)
  // The attach panel edits ONLY the user's own refs; slot rows share the table but are not images
  // to append, so they must never appear in it (nor shift its indices).
  const attached = (myRefs ?? []).filter((r) => (r.kind || "user") === "user")
  const slotRow = (k: OverrideKind) => (myRefs ?? []).find((r) => r.kind === k)
  const setSlot = (k: OverrideKind, url: string | null) =>
    saveRefs(
      url === null
        ? (myRefs ?? []).filter((r) => r.kind !== k)                       // back to automatic
        : [...(myRefs ?? []).filter((r) => r.kind !== k), { url, note: "", kind: k }]
    )

  // Provider result wins when present; `own` covers the no-provider fallback.
  const shared = manifest && shotId != null ? manifest.get(shotId) : undefined
  const items = shared ? shared.items : own?.items ?? null
  const stale = shared ? shared.stale : own?.stale ?? false

  // Still render when the manifest is empty but the user can attach — otherwise a shot with no
  // auto refs would offer no way to add one.
  if (shotId == null || ((!items || items.length === 0) && !canAttach)) return null
  const shown = items ?? []

  const gallery: LightboxItem[] = shown
    .filter((it) => it.url)
    .map((it) => ({ src: resolveMediaUrl(it.url!), caption: it.tag }))

  const openAt = (it: RefManifestEntry) => {
    if (!it.url) return
    const src = resolveMediaUrl(it.url)
    const idx = gallery.findIndex((g) => g.src === src)
    openLightbox(gallery, idx < 0 ? 0 : idx)
  }

  return (
    <div className="mt-1.5 rounded-lg border bg-secondary/20 p-2">
      <div className="mb-1 flex items-center gap-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground"><ImageIcon size={12} /> Image refs (Omni)</div>
      {stale && (
        <div className="mb-1.5 flex items-center gap-2 flex-wrap rounded border border-warning/40 bg-warning/10 px-2 py-1">
          <span className="text-2xs leading-tight text-warning">
            ⚠ prompt ไม่ตรงกับ ref ชุดนี้ — ref เปลี่ยนหลังสร้าง prompt (เช่นเปลี่ยน join) prompt จะอ้างรูปผิดตัว
          </span>
          {onRegenerate && (
            <button
              type="button"
              onClick={() => { void onRegenerate() }}
              className="inline-flex items-center gap-1 rounded border border-warning/50 px-1.5 py-0.5 text-2xs text-warning hover:bg-warning/15 transition-colors"
            >
              {regenerating ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />} สร้าง prompt ใหม่
            </button>
          )}
        </div>
      )}
      <div className="flex gap-2 flex-wrap">
        {shown.map((it, i) => {
        const slot = canAttach ? SLOT_OF[it.kind ?? ""] : undefined
        return (
          <div key={i} className="w-20 shrink-0 text-center">
            <div
              className={`group relative w-20 h-14 rounded border overflow-hidden bg-black/5 dark:bg-white/5 flex items-center justify-center${it.url ? " cursor-zoom-in" : ""}`}
              onClick={() => openAt(it)}
            >
              {slot && (
                // Only on the identity anchors, and only once the shot is saved — mirrors Step 4's
                // ✕/✎ on the same two refs, except the choice is stored instead of session-local.
                <div className="absolute right-0.5 top-0.5 z-10 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <button
                    type="button"
                    title="เปลี่ยนรูปนี้"
                    onClick={(e) => { e.stopPropagation(); setPicking(slot) }}
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <Pencil size={10} />
                  </button>
                  <button
                    type="button"
                    title="ไม่ส่ง ref นี้"
                    onClick={(e) => { e.stopPropagation(); void setSlot(slot, "") }}
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <X size={10} />
                  </button>
                </div>
              )}
              {(it.kind === "prev" || it.kind === "prev_ref") ? (
                it.url ? (
                  <img src={resolveMediaUrl(it.url)} alt={it.tag} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                ) : it.pending ? (
                  <span className="text-2xs text-warning px-1 leading-tight">รอ render<br />ช็อตก่อน</span>
                ) : (
                  <span className="text-2xs text-success px-1 leading-tight">✓ เฟรมสุดท้าย<br />คลิปก่อน</span>
                )
              ) : it.url ? (
                <img src={resolveMediaUrl(it.url)} alt={it.tag} className="w-full h-full object-cover" loading="lazy" decoding="async" />
              ) : (
                <span className="text-2xs text-muted-foreground/60">—</span>
              )}
            </div>
            <div className="font-mono text-2xs text-structure mt-0.5 leading-tight break-all" title={it.tag}>
              {it.tag.split("@")[0]}
              {it.tag.includes("@") && (
                <span className="block text-2xs font-bold text-warning">@{it.tag.split("@")[1]}</span>
              )}
            </div>
            <div className="text-2xs text-muted-foreground leading-tight">
              {it.role_desc}
              {slot && slotRow(slot)?.url && <span className="block text-warning">• รูปที่เลือกเอง</span>}
            </div>
          </div>
        )})}
      </div>

      {/* A removed slot leaves NO manifest entry — without this the only trace of the choice would
          be its absence, and there would be no way back to the automatic ref. */}
      {canAttach && (myRefs ?? []).some((r) => r.kind !== "user" && !r.url) && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(myRefs ?? []).filter((r) => r.kind !== "user" && !r.url).map((r) => (
            <button
              key={r.kind}
              type="button"
              onClick={() => void setSlot(r.kind as OverrideKind, null)}
              className="inline-flex items-center gap-1 rounded border border-dashed px-1.5 py-0.5 text-2xs text-muted-foreground hover:text-foreground hover:bg-secondary/40"
            >
              <RotateCcw size={10} />
              {r.kind === "person" ? "คืน ref คน" : "คืน ref ฉาก"}
            </button>
          ))}
        </div>
      )}

      {picking && (
        <RefPickerModal
          kind={picking}
          current={slotRow(picking)?.url}
          generated={generatedGallery ?? []}
          extraCandidates={menuRefs}
          uploading={uploading}
          onUpload={uploadRef}
          onClose={() => setPicking(null)}
          onPick={(url) => { setPicking(null); void setSlot(picking, url) }}
        />
      )}

      {attaching && (
        <RefPickerModal
          kind="state"
          title="เลือกรูป ref ที่จะแนบ"
          generated={generatedGallery ?? []}
          extraCandidates={menuRefs}
          uploading={uploading}
          onUpload={uploadRef}
          onClose={() => setAttaching(false)}
          onPick={(url) => {
            setAttaching(false)
            if (url) void saveRefs([...(myRefs ?? []), { url, note: "", kind: "user" }])
          }}
        />
      )}

      {canAttach && (
        <div className="mt-1.5 border-t pt-1.5">
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            className="flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground"
          >
            {panelOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            แนบรูป ref เอง{attached.length ? ` (${attached.length})` : ""}
          </button>

          {panelOpen && (
            <div className="mt-1.5 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-start gap-1.5">
                {attached.map((r) => (
                  <div key={r.url} className="w-24 shrink-0 space-y-1">
                    <div className="relative h-14 w-full overflow-hidden rounded border">
                      <img
                        src={resolveMediaUrl(r.url)}
                        alt="ref"
                        className="block h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                      <button
                        type="button"
                        title="เอา ref นี้ออก"
                        onClick={() => void saveRefs((myRefs ?? []).filter((x) => x !== r))}
                        className="absolute right-0.5 top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                      >
                        <X size={10} />
                      </button>
                    </div>
                    {/* The note is the ONLY thing that tells the prompt author this image exists and
                        what it is for — it becomes the ref's rule line in the rendered prompt too. */}
                    <textarea
                      value={r.note}
                      rows={2}
                      placeholder="คืออะไร / ใช้ยังไง"
                      title="เช่น 'ชามเซรามิกสีน้ำเงิน ใช้แทนชามในภาพ' — ข้อความนี้ถูกส่งให้ทั้งตอนเขียน prompt และตอน render"
                      onChange={(e) =>
                        setMyRefs((prev) => (prev ?? []).map((x) => (x === r ? { ...x, note: e.target.value } : x)))
                      }
                      onBlur={() => void saveRefs(myRefs ?? [])}
                      className="w-full resize-none rounded border bg-background px-1 py-0.5 text-2xs leading-tight"
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-2xs"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploading ? "กำลังอัปโหลด..." : "+ อัปโหลด ref"}
                </Button>
                {(generatedGallery?.length || menuRefs?.length) && (
                  <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs"
                          onClick={() => setAttaching(true)}>
                    + เลือกรูปที่มีอยู่
                  </Button>
                )}
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickFile} />
              </div>
              {refErr && <p className="text-2xs text-destructive">{refErr}</p>}
              <p className="text-2xs leading-tight text-muted-foreground">
                ref ที่แนบจะต่อท้ายเสมอ (ไม่ไปแทนที่รูปคน/ฉาก) และติดไปทุกครั้งที่ render ช็อตนี้ — แก้แล้วกด “สร้าง prompt ใหม่” เพื่อให้ prompt อ้างถึงรูปใหม่
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
