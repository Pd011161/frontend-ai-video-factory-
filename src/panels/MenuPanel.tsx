import { useEffect, useRef, useState } from "react"
import { Check, Download, ImageIcon, ImageOff, Loader2, Plus, RefreshCw, Trash2, Upload } from "lucide-react"
import { activeConfigApi, menusApi, resolveMediaUrl, runsApi, type Menu, type MenuSummary, type SubjectRefKind } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useConfigSync } from "@/contexts/ConfigSyncContext"
import { useConfirm } from "@/hooks/useConfirm"
import { ErrorBox } from "@/components/StepChrome"
import { SectionLabel } from "@/components/SectionLabel"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

export function MenuPanel() {
  const { run, patchRun } = useRun()
  const { bump: bumpConfigSync } = useConfigSync()
  const [confirm, confirmDialog] = useConfirm()
  const [menus, setMenus] = useState<MenuSummary[] | null>(null)
  const [selected, setSelected] = useState<Menu | null>(null)
  const [newName, setNewName] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deletingRefId, setDeletingRefId] = useState<number | null>(null)
  const [imgBusyId, setImgBusyId] = useState<number | null>(null)
  const [tick, setTick] = useState(0)   // cache-buster: replacing a photo reuses the same S3 key

  const [refName, setRefName] = useState("")
  const [refKind, setRefKind] = useState<SubjectRefKind>("ingredient")
  const [refFile, setRefFile] = useState<File | null>(null)

  const refFileRef = useRef<HTMLInputElement>(null)
  const scriptFileRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState("")

  const reloadList = () => menusApi.list().then(setMenus).catch((e) => setError(String(e)))

  useEffect(() => {
    reloadList()
  }, [])

  // The backend sets run.menu_id on its own (the research step seeds this run's menu), so the
  // snapshot RunContext took when the run was created/selected can be stale — the panel then reads
  // "ยังไม่ได้เลือก" against a DB that has long since picked one. Re-fetch the row on open and patch
  // ONLY the pointer (never the whole run — other fields may hold unsaved edits elsewhere in the UI).
  useEffect(() => {
    if (!run) return
    runsApi
      .get(run.id)
      .then((fresh) => patchRun({ menu_id: fresh.menu_id }))
      .catch(() => {}) // a stale label beats a broken panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id])

  const select = (menuId: string) => {
    setError("")
    menusApi.get(menuId).then(setSelected).catch((e) => setError(String(e)))
  }

  const createMenu = async () => {
    if (!newName.trim()) return
    setBusy(true)
    setError("")
    try {
      const menu = await menusApi.create(newName.trim())
      setNewName("")
      await reloadList()
      setSelected(menu)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create menu")
    } finally {
      setBusy(false)
    }
  }

  const deleteMenu = async (menuId: string) => {
    const menu = (menus ?? []).find((m) => m.id === menuId)
    if (
      !(await confirm(
        `ลบ menu "${menu?.name ?? menuId}" ถาวร${menu?.n_refs ? ` (รวมวัตถุดิบ/อุปกรณ์ ${menu.n_refs} รายการ)` : ""}? กู้คืนไม่ได้`
      ))
    )
      return
    setDeletingId(menuId)
    setError("")
    try {
      await menusApi.delete(menuId)
      if (selected?.id === menuId) setSelected(null)
      await reloadList()
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete menu")
    } finally {
      setDeletingId(null)
    }
  }

  const addSubjectRef = async () => {
    if (!selected || !refName.trim()) return
    setBusy(true)
    setError("")
    try {
      await menusApi.addSubjectRef(selected.id, { name: refName.trim(), kind: refKind, image: refFile ?? undefined })
      setRefName("")
      setRefFile(null)
      if (refFileRef.current) refFileRef.current.value = "" // clearing the state alone leaves the filename on screen
      select(selected.id)
      reloadList() // the list's n_refs badge is a separate summary — refresh it too
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add subject ref")
    } finally {
      setBusy(false)
    }
  }

  const deleteRef = async (refId: number) => {
    if (!selected) return
    const ref = selected.subject_refs.find((r) => r.id === refId)
    if (!(await confirm(`ลบ "${ref?.name ?? refId}" ถาวร? กู้คืนไม่ได้`))) return
    setDeletingRefId(refId)
    setError("")
    try {
      await menusApi.deleteSubjectRef(selected.id, refId)
      select(selected.id)
      reloadList()
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete subject ref")
    } finally {
      setDeletingRefId(null)
    }
  }

  /** Attach/replace a subject's photo. The url is unchanged (same S3 key), so `tick` cache-busts
   * the <img> — without it the browser keeps showing the photo that was just replaced. */
  const setRefImage = async (refId: number, file: File | null) => {
    if (!selected || !file) return
    setImgBusyId(refId)
    setError("")
    try {
      await menusApi.setSubjectImage(selected.id, refId, file)
      setTick((t) => t + 1)
      select(selected.id)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "อัปโหลดรูปไม่สำเร็จ")
    } finally {
      setImgBusyId(null)
    }
  }

  const clearRefImage = async (refId: number) => {
    if (!selected) return
    const ref = selected.subject_refs.find((r) => r.id === refId)
    if (!(await confirm(`ลบรูปของ "${ref?.name ?? refId}"? รายการยังอยู่ แต่ต้องอัปโหลดใหม่เอง`))) return
    setImgBusyId(refId)
    setError("")
    try {
      await menusApi.clearSubjectImage(selected.id, refId)
      setTick((t) => t + 1)
      select(selected.id)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "ลบรูปไม่สำเร็จ")
    } finally {
      setImgBusyId(null)
    }
  }

  const pullFromS3 = async () => {
    if (!selected) return
    setBusy(true)
    setError("")
    try {
      const r = await menusApi.pullFromS3(selected.id)
      setSelected(r.menu)
      setTick((t) => t + 1)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to pull from S3")
    } finally {
      setBusy(false)
    }
  }

  /** Ported from v1's ManageConfigPanel "อัปโหลด script" button — build a menu (one subject ref
   * per ingredient/equipment) from an existing ScriptDocument JSON file instead of typing refs in
   * by hand. The Drive-picker variant (pick an already-generated script by id) isn't ported since
   * v2 has no Drive integration; upload-your-own-JSON covers the same need. */
  const importFromScript = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setImporting(true)
    setError("")
    setImportMsg("")
    try {
      const text = await file.text()
      const doc = JSON.parse(text)
      const name = file.name.replace(/\.json$/i, "")
      const r = await menusApi.createFromScriptUpload(name, doc)
      setImportMsg(`นำเข้าแล้ว: ${r.n_ingredients} วัตถุดิบ, ${r.n_equipment} อุปกรณ์`)
      await reloadList()
      select(r.menu.id)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to import from script")
    } finally {
      setImporting(false)
    }
  }

  const setActiveForRun = async () => {
    if (!run || !selected) return
    await activeConfigApi.set(run.id, { menu_id: selected.id })
    patchRun({ menu_id: selected.id })
    bumpConfigSync()
  }

  return (
    <Card>
      {confirmDialog}
      <CardHeader>
        <CardTitle>Menus</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <ErrorBox>{error}</ErrorBox>}

        {run && (
          <p className="text-xs text-muted-foreground">
            Run <strong className="text-foreground">{run.title || run.topic}</strong> กำลังใช้ menu:{" "}
            {run.menu_id ? (
              <span className="font-medium text-primary">
                {(menus ?? []).find((m) => m.id === run.menu_id)?.name ?? run.menu_id}
              </span>
            ) : (
              <span className="italic">ยังไม่ได้เลือก</span>
            )}
          </p>
        )}

        <div className="flex gap-2">
          <Input
            className="flex-1"
            placeholder="ชื่อ menu ใหม่"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createMenu()}
            disabled={busy}
          />
          <Button disabled={busy || !newName.trim()} onClick={createMenu}>
            <Plus size={14} />
            สร้าง
          </Button>
          <Button variant="outline" disabled={importing} onClick={() => scriptFileRef.current?.click()}>
            <Upload size={14} />
            {importing ? "กำลังนำเข้า..." : "นำเข้าจาก Script"}
          </Button>
          <input ref={scriptFileRef} type="file" accept="application/json,.json" className="hidden" onChange={importFromScript} />
        </div>
        {importMsg && <p className="text-xs text-muted-foreground">{importMsg}</p>}

        <div className="flex flex-col gap-0.5">
          {menus === null ? (
            <p className="text-sm text-muted-foreground">กำลังโหลด...</p>
          ) : menus.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มี menu</p>
          ) : null}
          {(menus ?? []).map((m) => (
            <div
              key={m.id}
              onClick={() => select(m.id)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-secondary/50",
                selected?.id === m.id && "bg-primary/10 text-primary"
              )}
            >
              <span className="flex-1">{m.name}</span>
              {run?.menu_id === m.id && (
                <span className="flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-2xs font-medium text-success">
                  <Check size={10} /> ใช้อยู่
                </span>
              )}
              <span className="rounded-full bg-secondary px-2 py-0.5 text-2xs font-medium text-secondary-foreground">
                {m.n_refs} refs
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={deletingId === m.id}
                onClick={(e) => {
                  e.stopPropagation()
                  deleteMenu(m.id)
                }}
              >
                {deletingId === m.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              </Button>
            </div>
          ))}
        </div>

        {selected && (
          <Card className="bg-muted/30">
            <CardContent className="flex flex-col gap-3 pt-6">
              <div className="flex items-center justify-between">
                <strong className="text-sm">{selected.name}</strong>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={pullFromS3} disabled={busy}>
                    <Download size={13} />
                    ดึงรูปจาก S3
                  </Button>
                  {run &&
                    (run.menu_id === selected.id ? (
                      <span className="flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
                        <Check size={12} /> ใช้กับ run นี้อยู่
                      </span>
                    ) : (
                      <Button variant="outline" size="sm" onClick={setActiveForRun}>
                        ใช้ menu นี้กับ run ปัจจุบัน
                      </Button>
                    ))}
                </div>
              </div>

              {/* Split by kind. One flat list mixed ingredients and tools with only a badge at the
                  end of each row to tell them apart, which on a 30-60 item menu made it genuinely
                  hard to be sure which row a delete button belonged to. The column heading now says
                  the kind, so the per-row badge is gone. */}
              <div className="grid gap-3 sm:grid-cols-2">
                {(["ingredient", "equipment"] as const).map((kind) => {
                  const rows = selected.subject_refs.filter((r) => r.kind === kind)
                  return (
                    <div key={kind} className="rounded-md border p-3">
                      <div className="mb-2 flex items-baseline justify-between">
                        <SectionLabel>{kind === "ingredient" ? "วัตถุดิบ" : "อุปกรณ์"}</SectionLabel>
                        <span className="text-2xs text-muted-foreground">{rows.length} รายการ</span>
                      </div>
                      {rows.length === 0 ? (
                        <p className="py-2 text-sm text-muted-foreground">ยังไม่มีรายการ</p>
                      ) : (
                        <div className="flex flex-col divide-y divide-border/50">
                          {rows.map((r) => (
                            <div key={r.id} className="flex items-center gap-2 px-1 py-1.5 text-sm hover:bg-secondary/50">
                              {r.image ? (
                                <img
                                  className="h-11 w-11 shrink-0 rounded-md border object-cover"
                                  src={`${resolveMediaUrl(r.image)}${resolveMediaUrl(r.image).includes("?") ? "&" : "?"}v=${tick}`}
                                  alt={r.name}
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border bg-muted">
                                  <ImageIcon size={16} className="text-muted-foreground" />
                                </div>
                              )}
                              <div className="flex-1 break-words">{r.name}</div>
                              <label
                                title={r.image ? "เปลี่ยนรูป" : "อัปโหลดรูป"}
                                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                              >
                                {imgBusyId === r.id ? (
                                  <Loader2 size={14} className="animate-spin" />
                                ) : r.image ? (
                                  <RefreshCw size={14} />
                                ) : (
                                  <Upload size={14} />
                                )}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  disabled={imgBusyId === r.id}
                                  onChange={(e) => {
                                    setRefImage(r.id, e.target.files?.[0] ?? null)
                                    e.target.value = "" // let the same file be picked again after a failure
                                  }}
                                />
                              </label>
                              {r.image && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="ลบรูป (รายการยังอยู่)"
                                  className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                                  disabled={imgBusyId === r.id}
                                  onClick={() => clearRefImage(r.id)}
                                >
                                  <ImageOff size={14} />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                title="ลบรายการนี้"
                                className="h-7 w-7 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                disabled={deletingRefId === r.id}
                                onClick={() => deleteRef(r.id)}
                              >
                                {deletingRefId === r.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs text-muted-foreground">เพิ่ม subject ref ใหม่</label>
                <div className="flex gap-2">
                  <Input placeholder="ชื่อ (เช่น มัทฉะ)" value={refName} onChange={(e) => setRefName(e.target.value)} disabled={busy} />
                  <select
                    value={refKind}
                    onChange={(e) => setRefKind(e.target.value as SubjectRefKind)}
                    disabled={busy}
                    className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="ingredient">วัตถุดิบ</option>
                    <option value="equipment">อุปกรณ์</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={refFileRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
                    disabled={busy}
                    className="text-xs text-muted-foreground file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-2 file:py-1 file:text-xs"
                  />
                  <Button disabled={busy || !refName.trim()} onClick={addSubjectRef} className="shrink-0">
                    <Plus size={14} />
                    เพิ่ม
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
