import { useEffect, useState } from "react"
import { Loader2, Trash2, ListVideo } from "lucide-react"
import { brandsApi, charactersApi, runsApi, RUN_TYPE_LABELS, type BrandSummary, type Character, type Run, type RunType } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useConfirm } from "@/hooks/useConfirm"
import { ErrorBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** Which children a delete reports, and what to call them in Thai. Anything the server returns
 * that is not listed here still shows, under its raw table name — better an ugly label than a
 * silently under-counted warning. */
const CHILD_LABELS: Record<string, string> = {
  research_documents: "ผลค้นคว้า",
  script_documents: "สคริปต์",
  storyboard_documents: "สตอรีบอร์ด",
  media_assets: "รูป/วิดีโอ",
  usage_records: "บันทึกการใช้งาน",
  regen_events: "ประวัติการ regenerate",
}

const STEP_KEYS = ["research", "script", "storyboard", "image", "video_prompt", "video"] as const

/** Manage the runs themselves — rename one, tag it, or delete a throwaway.
 *
 * Runs could only ever be created before this, so a mistyped topic stayed in the picker forever.
 * `id` is shown but never editable: six tables carry it as a foreign key and each run's config
 * menu is keyed on it (`menu.id === run.id`), so changing it would mean rewriting all of them. */
export function RunsPanel() {
  const { run: activeRun, clearRun, patchRun } = useRun()
  const [confirm, confirmDialog] = useConfirm()
  const [runs, setRuns] = useState<Run[]>([])
  const [brands, setBrands] = useState<BrandSummary[]>([])
  const [characters, setCharacters] = useState<Character[]>([])
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  // The row being typed into. Kept separate from `runs` so a half-typed topic is not written to
  // the server on every keystroke — it commits on blur.
  const [draft, setDraft] = useState<{ id: string; field: keyof Run; value: string } | null>(null)

  const reload = () =>
    runsApi
      .list(200)
      .then(setRuns)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false))

  useEffect(() => {
    reload()
    brandsApi.list().then(setBrands).catch(() => {})
    charactersApi.list().then(setCharacters).catch(() => {})
  }, [])

  const save = async (runId: string, patch: Partial<Run>) => {
    setError("")
    setSavingId(runId)
    try {
      const updated = await runsApi.update(runId, patch)
      setRuns((rs) => rs.map((r) => (r.id === runId ? updated : r)))
      // The header shows the active run's topic — keep it in step without a reload.
      if (activeRun?.id === runId) patchRun(updated)
    } catch (e) {
      setError(String(e))
      reload()   // put the row back the way the server has it
    } finally {
      setSavingId(null)
      setDraft(null)
    }
  }

  const commitDraft = () => {
    if (!draft) return
    const row = runs.find((r) => r.id === draft.id)
    const current = row ? String(row[draft.field] ?? "") : ""
    if (current === draft.value) {
      setDraft(null)
      return
    }
    if (draft.field === "topic" && !draft.value.trim()) {
      setDraft(null)   // the server rejects an empty topic; don't bother it
      return
    }
    save(draft.id, { [draft.field]: draft.value } as Partial<Run>)
  }

  const remove = async (r: Run) => {
    setError("")
    let children: Record<string, number> = {}
    try {
      children = await runsApi.children(r.id)
    } catch {
      // Counting is a courtesy — if it fails, still let the delete be confirmed, just vaguely.
    }
    const lines = Object.entries(children).map(([k, n]) => `• ${CHILD_LABELS[k] ?? k}: ${n}`)
    const detail = lines.length ? `\n\nจะถูกลบไปด้วย:\n${lines.join("\n")}` : "\n\n(ไม่มีข้อมูลอื่นผูกอยู่)"
    if (!(await confirm(`ลบ run "${r.topic}" (${r.id}) ถาวร?${detail}\n\nกู้คืนไม่ได้`))) return

    setDeletingId(r.id)
    try {
      await runsApi.delete(r.id)
      setRuns((rs) => rs.filter((x) => x.id !== r.id))
      if (activeRun?.id === r.id) clearRun()   // don't leave the app pointing at a dead run
    } catch (e) {
      setError(String(e))
    } finally {
      setDeletingId(null)
    }
  }

  const cell = (r: Run, field: keyof Run, placeholder: string) => {
    const editing = draft?.id === r.id && draft.field === field
    return (
      <Input
        className="h-8 text-xs"
        placeholder={placeholder}
        value={editing ? draft.value : String(r[field] ?? "")}
        disabled={savingId === r.id}
        onChange={(e) => setDraft({ id: r.id, field, value: e.target.value })}
        onFocus={() => setDraft({ id: r.id, field, value: String(r[field] ?? "") })}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
          if (e.key === "Escape") setDraft(null)
        }}
      />
    )
  }

  const doneSteps = (r: Run) => STEP_KEYS.filter((k) => r.progress?.[k]).length

  return (
    <div className="flex flex-col">
    <PageHeader
      icon={<ListVideo />}
      title="Runs"
      status="แก้หัวข้อ/ชื่อ/ประเภทของ run และลบ run ที่ไม่ใช้ — id แก้ไม่ได้"
    />
    <Card>
      <CardContent className="flex flex-col gap-3 pt-6">
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 size={14} className="animate-spin" /> กำลังโหลด...
          </div>
        ) : runs.length === 0 ? (
          <p className="text-xs text-muted-foreground">ยังไม่มี run</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body" style={{ minWidth: 900 }}>
              <thead>
                <tr className="border-b text-2xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-2 py-1.5 text-left font-semibold">id</th>
                  <th className="px-2 py-1.5 text-left font-semibold">topic</th>
                  <th className="px-2 py-1.5 text-left font-semibold">title</th>
                  <th className="px-2 py-1.5 text-left font-semibold">type</th>
                  <th className="px-2 py-1.5 text-left font-semibold">brand</th>
                  {/* Labelled "avatar" but bound to character_id: the old free-text `avatar`
                      column was a placeholder nothing ever read, and this is the one that
                      actually decides who presents the run. */}
                  <th className="px-2 py-1.5 text-left font-semibold">avatar</th>
                  <th className="px-2 py-1.5 text-left font-semibold">ขั้นตอน</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr
                    key={r.id}
                    className={cn("border-b transition-colors last:border-0 hover:bg-secondary/30", activeRun?.id === r.id && "bg-primary/5")}
                  >
                    <td className="px-2 py-1.5 font-mono text-2xs text-muted-foreground whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="px-2 py-1.5 min-w-48">{cell(r, "topic", "หัวข้อ")}</td>
                    <td className="px-2 py-1.5 min-w-40">{cell(r, "title", "ชื่อเรื่อง")}</td>
                    <td className="px-2 py-1.5 w-36">
                      <select
                        className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                        value={r.type ?? ""}
                        disabled={savingId === r.id}
                        onChange={(e) => save(r.id, { type: e.target.value as RunType })}
                      >
                        <option value="">— ไม่ระบุ —</option>
                        {(Object.keys(RUN_TYPE_LABELS) as Exclude<RunType, "">[]).map((t) => (
                          <option key={t} value={t}>
                            {RUN_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 w-40">
                      <select
                        className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                        value={r.brand_id ?? ""}
                        disabled={savingId === r.id}
                        onChange={(e) => save(r.id, { brand_id: e.target.value || null })}
                      >
                        <option value="">— ไม่ระบุ —</option>
                        {brands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 w-40">
                      {/* Blank is not "no host" — it means this run uses whichever character is
                          the default, which is what every run created before characters existed
                          does. The option label says so rather than reading as unset. */}
                      <select
                        className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                        value={r.character_id ?? ""}
                        disabled={savingId === r.id}
                        onChange={(e) => save(r.id, { character_id: e.target.value || null })}
                      >
                        <option value="">
                          — default ({characters.find((c) => c.default)?.name ?? "—"}) —
                        </option>
                        {characters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-muted-foreground">
                      {doneSteps(r)}/{STEP_KEYS.length}
                    </td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap">
                      {savingId === r.id && <Loader2 size={13} className="inline animate-spin mr-2" />}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-destructive hover:text-destructive"
                        disabled={deletingId === r.id}
                        onClick={() => remove(r)}
                        title="ลบ run นี้และข้อมูลทั้งหมดของมัน"
                      >
                        {deletingId === r.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
      {confirmDialog}
    </Card>
    </div>
  )
}
