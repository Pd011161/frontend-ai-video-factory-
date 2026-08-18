import { useEffect, useState } from "react"
import { Check, ImageIcon, Loader2, Plus, Sparkles, Star, Trash2 } from "lucide-react"
import { activeConfigApi, brandsApi, resolveMediaUrl, type Brand, type BrandScene, type BrandSummary } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useConfigSync } from "@/contexts/ConfigSyncContext"
import { useConfirm } from "@/hooks/useConfirm"
import { ErrorBox, ErrorText } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

/** The two texts a scene carries, edited in place.
 *
 * `desc` answers WHEN to pick this scene — the shot classifier reads it to choose between "sink",
 * "counter" and "hob". `layout` answers HOW the scene is composed and is read by the image-prompt
 * author, which is text-only and never sees the reference photo: without it nothing told the model
 * that the hob sits in the foreground, so the host got rendered off to one side instead of behind
 * it. They stay separate because geometry mixed into the selection text made the classifier pick
 * the wrong scene.
 *
 * ✨ drafts `layout` from the photo but never saves it — the draft lands in the box for review, so
 * a weak one can't silently replace a good hand-written description. */
function SceneTexts({
  brandId,
  scene,
  onSaved,
}: {
  brandId: string
  scene: BrandScene
  onSaved: () => void
}) {
  const [desc, setDesc] = useState(scene.desc)
  const [layout, setLayout] = useState(scene.layout ?? "")
  const [busy, setBusy] = useState<"" | "save" | "ai">("")
  const [err, setErr] = useState("")

  useEffect(() => {
    setDesc(scene.desc)
    setLayout(scene.layout ?? "")
  }, [scene.id, scene.desc, scene.layout])

  const dirty = desc !== scene.desc || layout !== (scene.layout ?? "")

  const save = async () => {
    setBusy("save")
    setErr("")
    try {
      await brandsApi.updateScene(brandId, scene.id, { desc, layout })
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ")
    } finally {
      setBusy("")
    }
  }

  const describe = async () => {
    setBusy("ai")
    setErr("")
    try {
      setLayout(await brandsApi.describeScene(brandId, scene.id))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ให้ AI บรรยายไม่สำเร็จ")
    } finally {
      setBusy("")
    }
  }

  return (
    <div className="flex flex-col gap-2 pt-1">
      <label className="flex flex-col gap-1">
        <span className="text-2xs text-muted-foreground">ใช้ตอนไหน — ใช้เลือกว่าช็อตนี้ควรอยู่ฉากไหน</span>
        <Input
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="เช่น ขั้นตอนที่ต้องใช้เตาแก๊ส — การทอด การต้ม"
          disabled={busy !== ""}
          className="h-8 text-xs"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
          การจัดวาง — มุมกล้อง อะไรอยู่หน้า/หลัง คนควรยืนตรงไหน (ใช้ตอนเขียน prompt รูป)
          <Button
            variant="outline"
            size="sm"
            className="h-6 gap-1 px-2 text-2xs"
            disabled={busy !== "" || !scene.image}
            onClick={describe}
            title={scene.image ? "ให้ AI ดูรูปฉากแล้วร่างคำบรรยายให้ (ยังไม่บันทึก — ตรวจแล้วกดบันทึกเอง)" : "ฉากนี้ยังไม่มีรูป"}
          >
            {busy === "ai" ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
            {busy === "ai" ? "กำลังดูรูป..." : "ให้ AI บรรยาย"}
          </Button>
        </span>
        <Textarea
          value={layout}
          onChange={(e) => setLayout(e.target.value)}
          placeholder="ว่างไว้ได้ — ระบบจะทำงานเหมือนเดิม แต่ใส่ไว้จะช่วยให้วางคน/ของถูกตำแหน่งขึ้น"
          rows={3}
          disabled={busy !== ""}
          className="text-xs"
        />
      </label>

      {err && <ErrorText>{err}</ErrorText>}
      {dirty && (
        <div className="flex items-center gap-2">
          <Button size="sm" className="h-7" disabled={busy !== ""} onClick={save}>
            {busy === "save" ? <Loader2 size={12} className="animate-spin" /> : null} บันทึก
          </Button>
          <span className="text-2xs text-warning">มีการแก้ไขที่ยังไม่บันทึก</span>
        </div>
      )}
    </div>
  )
}

/** The four identity fields, and the labels Step 2 uses for them — the same wording on both
 * screens so it is obvious they are the same setting seen from two places. */
export const BRAND_LOOK_FIELDS = [
  { key: "theme", label: "Theme / ฉาก", hint: "เช่น ครัวไทยสไตล์โมเดิร์น มีหน้าต่างแสงธรรมชาติ" },
  { key: "mood", label: "อารมณ์/โทน", hint: "เช่น อบอุ่น ชวนลอง ผ่อนคลาย" },
  { key: "material_palette", label: "วัสดุ/พร็อพ", hint: "เช่น ไม้อ่อน หินแกรนิต ทองแดง" },
  { key: "lighting", label: "แสง", hint: "เช่น แสงธรรมชาติอุ่นจากหน้าต่างด้านข้าง นุ่มสม่ำเสมอ" },
] as const

export type BrandLookField = (typeof BRAND_LOOK_FIELDS)[number]["key"]

/** The look this brand imposes on script generation.
 *
 * These four columns have existed on `brands` and been honoured by the pipeline all along —
 * `_brand_overrides()` replaces the matching Script Settings values with any of them that is
 * non-empty — but nothing ever rendered an input for them, so the only way to set one was to call
 * the API by hand. Step 2 meanwhile told the user they "can be set under Brand / Menu", which was
 * not true until this existed.
 *
 * Blank means "do not override", not "override with blank" — that is the rule in
 * `_brand_overrides`, and the note under the form says so, because an empty box otherwise reads
 * like it would wipe the value. */
function BrandLook({ brand, onSaved }: { brand: Brand; onSaved: (b: Brand) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  // Re-seed when a different brand is selected; the draft belongs to one brand only.
  useEffect(() => {
    setDraft(Object.fromEntries(BRAND_LOOK_FIELDS.map((f) => [f.key, brand[f.key] ?? ""])))
    setErr("")
  }, [brand.id])

  const dirty = BRAND_LOOK_FIELDS.some((f) => (draft[f.key] ?? "") !== (brand[f.key] ?? ""))
  const filled = BRAND_LOOK_FIELDS.filter((f) => (draft[f.key] ?? "").trim()).length

  const save = async () => {
    setBusy(true)
    setErr("")
    try {
      onSaved(await brandsApi.update(brand.id, Object.fromEntries(
        BRAND_LOOK_FIELDS.map((f) => [f.key, draft[f.key] ?? ""]))))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium">ลุคของ brand นี้</span>
        <span className="text-2xs text-muted-foreground">
          {filled === 0 ? "ยังไม่ได้ตั้งค่า — Script Settings ใช้ค่าของตัวเอง" : `ทับ Script Settings ${filled} ช่อง`}
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {BRAND_LOOK_FIELDS.map((f) => (
          <label key={f.key} className="flex flex-col gap-1">
            <span className="text-2xs text-muted-foreground">{f.label}</span>
            <Textarea
              value={draft[f.key] ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
              placeholder={f.hint}
              rows={2}
              disabled={busy}
              className="text-xs"
            />
          </label>
        ))}
      </div>

      <p className="text-2xs text-muted-foreground">
        เว้นว่าง = <strong>ไม่ทับ</strong> — ช่องนั้นจะใช้ค่าที่พิมพ์ใน Script Settings ตามปกติ ·
        ช่องที่กรอกจะมีผลกับ <strong>ทุก run ที่ใช้ brand นี้</strong>
      </p>

      {err && <ErrorText>{err}</ErrorText>}
      {dirty && (
        <div className="flex items-center gap-2">
          <Button size="sm" className="h-7" disabled={busy} onClick={save}>
            {busy ? <Loader2 size={12} className="animate-spin" /> : null} บันทึก
          </Button>
          <span className="text-2xs text-warning">มีการแก้ไขที่ยังไม่บันทึก</span>
        </div>
      )}
    </div>
  )
}

export function BrandPanel() {
  const { run, patchRun } = useRun()
  const { bump: bumpConfigSync } = useConfigSync()
  const [confirm, confirmDialog] = useConfirm()
  const [brands, setBrands] = useState<BrandSummary[] | null>(null)
  const [selected, setSelected] = useState<Brand | null>(null)
  const [newName, setNewName] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deletingSceneId, setDeletingSceneId] = useState<number | null>(null)

  const [sceneName, setSceneName] = useState("")
  const [sceneDesc, setSceneDesc] = useState("")
  const [sceneFile, setSceneFile] = useState<File | null>(null)

  const reloadList = () => brandsApi.list().then(setBrands).catch((e) => setError(String(e)))

  useEffect(() => {
    reloadList()
  }, [])

  const select = (brandId: string) => {
    setError("")
    brandsApi.get(brandId).then(setSelected).catch((e) => setError(String(e)))
  }

  const createBrand = async () => {
    if (!newName.trim()) return
    setBusy(true)
    setError("")
    try {
      const brand = await brandsApi.create(newName.trim())
      setNewName("")
      await reloadList()
      setSelected(brand)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create brand")
    } finally {
      setBusy(false)
    }
  }

  const deleteBrand = async (brandId: string) => {
    const brand = (brands ?? []).find((b) => b.id === brandId)
    if (
      !(await confirm(
        `ลบ brand "${brand?.name ?? brandId}" ถาวร${brand?.n_scenes ? ` (รวมฉากที่มีอยู่ ${brand.n_scenes} ฉาก)` : ""}? กู้คืนไม่ได้`
      ))
    )
      return
    setDeletingId(brandId)
    setError("")
    try {
      await brandsApi.delete(brandId)
      if (selected?.id === brandId) setSelected(null)
      await reloadList()
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete brand")
    } finally {
      setDeletingId(null)
    }
  }

  const addScene = async () => {
    if (!selected || !sceneName.trim()) return
    setBusy(true)
    setError("")
    try {
      await brandsApi.addScene(selected.id, { name: sceneName.trim(), desc: sceneDesc, image: sceneFile ?? undefined })
      setSceneName("")
      setSceneDesc("")
      setSceneFile(null)
      select(selected.id)
      reloadList() // the list's n_scenes badge is a separate summary — refresh it too
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add scene")
    } finally {
      setBusy(false)
    }
  }

  const setDefault = async (sceneId: number) => {
    if (!selected) return
    await brandsApi.setDefaultScene(selected.id, sceneId)
    select(selected.id)
    bumpConfigSync()
  }

  const deleteScene = async (sceneId: number) => {
    if (!selected) return
    const scene = selected.scenes.find((sc) => sc.id === sceneId)
    if (!(await confirm(`ลบฉาก "${scene?.name ?? sceneId}" ถาวร? กู้คืนไม่ได้`))) return
    setDeletingSceneId(sceneId)
    setError("")
    try {
      await brandsApi.deleteScene(selected.id, sceneId)
      select(selected.id)
      reloadList()
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete scene")
    } finally {
      setDeletingSceneId(null)
    }
  }

  const setActiveForRun = async () => {
    if (!run || !selected) return
    await activeConfigApi.set(run.id, { brand_id: selected.id })
    patchRun({ brand_id: selected.id })
    bumpConfigSync()
  }

  return (
    <Card>
      {confirmDialog}
      <CardHeader>
        <CardTitle>Brands</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <ErrorBox>{error}</ErrorBox>}

        {run && (
          <p className="text-xs text-muted-foreground">
            Run <strong className="text-foreground">{run.title || run.topic}</strong> กำลังใช้ brand:{" "}
            {run.brand_id ? (
              <span className="font-medium text-primary">
                {(brands ?? []).find((b) => b.id === run.brand_id)?.name ?? run.brand_id}
              </span>
            ) : (
              <span className="italic">ยังไม่ได้เลือก</span>
            )}
          </p>
        )}

        <div className="flex gap-2">
          <Input
            className="flex-1"
            placeholder="ชื่อ brand ใหม่"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createBrand()}
            disabled={busy}
          />
          <Button disabled={busy || !newName.trim()} onClick={createBrand}>
            <Plus size={14} />
            สร้าง
          </Button>
        </div>

        <div className="flex flex-col gap-0.5">
          {brands === null ? (
            <p className="text-sm text-muted-foreground">กำลังโหลด...</p>
          ) : brands.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มี brand</p>
          ) : null}
          {(brands ?? []).map((b) => (
            <div
              key={b.id}
              onClick={() => select(b.id)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-secondary/50",
                selected?.id === b.id && "bg-primary/10 text-primary"
              )}
            >
              <span className="flex-1">{b.name}</span>
              {run?.brand_id === b.id && (
                <span className="flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-2xs font-medium text-success">
                  <Check size={10} /> ใช้อยู่
                </span>
              )}
              <span className="rounded-full bg-secondary px-2 py-0.5 text-2xs font-medium text-secondary-foreground">
                {b.n_scenes} scenes
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={deletingId === b.id}
                onClick={(e) => {
                  e.stopPropagation()
                  deleteBrand(b.id)
                }}
              >
                {deletingId === b.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              </Button>
            </div>
          ))}
        </div>

        {selected && (
          <Card className="bg-muted/30">
            <CardContent className="flex flex-col gap-3 pt-6">
              <div className="flex items-center justify-between">
                <strong className="text-sm">{selected.name}</strong>
                {run &&
                  (run.brand_id === selected.id ? (
                    <span className="flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
                      <Check size={12} /> ใช้กับ run นี้อยู่
                    </span>
                  ) : (
                    <Button variant="outline" size="sm" onClick={setActiveForRun}>
                      ใช้ brand นี้กับ run ปัจจุบัน
                    </Button>
                  ))}
              </div>

              <BrandLook
                brand={selected}
                onSaved={(b) => {
                  setSelected(b)
                  // Step 2 reads these to show what a brand will override — make it re-read.
                  bumpConfigSync()
                }}
              />

              <div className="flex flex-col gap-1">
                {selected.scenes.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มี scene</p>}
                {selected.scenes.map((sc) => (
                  <div key={sc.id} className="flex flex-col gap-1 rounded-md border px-2 py-2 text-sm">
                    <div className="flex items-center gap-2">
                      {sc.image ? (
                        <img className="h-11 w-11 shrink-0 rounded-md border object-cover" src={resolveMediaUrl(sc.image)} alt={sc.name} />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border bg-muted">
                          <ImageIcon size={16} className="text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1">{sc.name}</div>
                      {sc.default ? (
                        // No "unset" on purpose: default is the fallback a shot lands on when the
                        // classifier matches no scene, so a brand with none would leave those shots
                        // without a background ref. It can only MOVE — hence the explanation, which
                        // was missing and made the vanished button look like a bug.
                        <span
                          className="flex cursor-help items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary"
                          title="ใช้เมื่อระบบเลือกฉากไม่ได้ — ทุก brand ต้องมี default 1 ฉากเสมอ จึงยกเลิกไม่ได้ แต่ย้ายได้ด้วยการกด &quot;ตั้งเป็น default&quot; ที่ฉากอื่น"
                        >
                          <Star size={10} className="fill-current" /> default
                        </span>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDefault(sc.id)}
                          title="ย้าย default มาที่ฉากนี้ — ฉากที่เป็น default อยู่จะถูกปลดให้เอง"
                        >
                          ตั้งเป็น default
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={deletingSceneId === sc.id}
                        onClick={() => deleteScene(sc.id)}
                      >
                        {deletingSceneId === sc.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      </Button>
                    </div>
                    <SceneTexts
                      brandId={selected.id}
                      scene={sc}
                      onSaved={() => {
                        select(selected.id)
                        bumpConfigSync()
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs text-muted-foreground">เพิ่ม scene ใหม่</label>
                <div className="flex gap-2">
                  <Input placeholder="ชื่อ scene" value={sceneName} onChange={(e) => setSceneName(e.target.value)} disabled={busy} />
                  <Input placeholder="ใช้ตอนไหน (ไม่บังคับ)" value={sceneDesc} onChange={(e) => setSceneDesc(e.target.value)} disabled={busy} />
                </div>
                {/* layout is left to the ✨ button on the saved scene — it needs the uploaded photo,
                    which does not exist until the scene is created. */}
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setSceneFile(e.target.files?.[0] ?? null)}
                    disabled={busy}
                    className="text-xs text-muted-foreground file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-2 file:py-1 file:text-xs"
                  />
                  <Button disabled={busy || !sceneName.trim()} onClick={addScene} className="shrink-0">
                    <Plus size={14} />
                    เพิ่ม scene
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </CardContent>
    </Card>
  )
}
