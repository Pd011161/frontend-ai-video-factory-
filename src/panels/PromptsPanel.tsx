import { useEffect, useMemo, useState } from "react"
import { RotateCcw, Save, Search, FileCode2 } from "lucide-react"
import { promptsApi, type PromptTemplate } from "@/lib/api"
import { ErrorBox, DoneBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

/** Ported from v1's App.tsx PromptsPanel — list every system prompt template (grouped by
 * category), edit + save an override, or reset back to the config.yaml default. Backend route
 * already existed (app/services/prompts.py); v2 never had a frontend for it until now. */
function PromptRow({ tpl, onSaved }: { tpl: PromptTemplate; onSaved: (updated: PromptTemplate) => void }) {
  const [text, setText] = useState(tpl.text)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setText(tpl.text)
    setSaved(false)
  }, [tpl.text])

  const dirty = text !== tpl.text

  const save = async () => {
    setBusy(true)
    setError("")
    try {
      const r = await promptsApi.set(tpl.name, text)
      onSaved({ ...tpl, text: r.text, is_overridden: r.is_overridden })
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed")
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    setBusy(true)
    setError("")
    try {
      const r = await promptsApi.reset(tpl.name)
      setText(r.text)
      onSaved({ ...tpl, text: r.text, is_overridden: r.is_overridden })
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reset failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 pt-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <strong className="font-mono text-sm">{tpl.name}</strong>
            {tpl.is_overridden && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary">แก้ไขแล้ว</span>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={reset} disabled={busy || !tpl.is_overridden}>
              <RotateCcw size={13} />
              คืนค่าเดิม
            </Button>
            <Button size="sm" onClick={save} disabled={busy || !dirty}>
              <Save size={13} />
              บันทึก
            </Button>
          </div>
        </div>
        {tpl.placeholders.length > 0 && (
          <p className="text-xs text-muted-foreground">
            ตัวแปร: {tpl.placeholders.map((p) => `{${p}}`).join(", ")}
          </p>
        )}
        <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} className="font-mono text-xs" />
        {error && <ErrorBox>{error}</ErrorBox>}
        {saved && !dirty && <DoneBox>บันทึกแล้ว</DoneBox>}
      </CardContent>
    </Card>
  )
}

export function PromptsPanel() {
  const [prompts, setPrompts] = useState<PromptTemplate[] | null>(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [group, setGroup] = useState<string>("all")

  useEffect(() => {
    promptsApi.list().then(setPrompts).catch((e) => setError(e instanceof Error ? e.message : "Failed to load prompts"))
  }, [])

  const groups = useMemo(() => ["all", ...Array.from(new Set((prompts ?? []).map((p) => p.group))).sort()], [prompts])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (prompts ?? [])
      .filter((p) => group === "all" || p.group === group)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.text.toLowerCase().includes(q))
  }, [prompts, query, group])

  const patch = (updated: PromptTemplate) => {
    setPrompts((prev) => prev?.map((p) => (p.name === updated.name ? updated : p)) ?? prev)
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon={<FileCode2 />} title="Prompt Templates" status="แก้ template ที่ระบบใช้เขียน prompt — override เก็บลงไฟล์ ไม่ต้อง restart" />
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="ค้นหาชื่อ prompt หรือเนื้อหา..." value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {groups.map((g) => (
              <button
                key={g}
                onClick={() => setGroup(g)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  group === g ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground hover:bg-secondary/40"
                )}
              >
                {g}
              </button>
            ))}
          </div>
          {prompts && (
            <p className="text-xs text-muted-foreground">
              {shown.length} / {prompts.length} prompts
            </p>
          )}
        </CardContent>
      </Card>

      {!prompts && !error && <p className="text-sm text-muted-foreground">กำลังโหลด...</p>}
      {shown.map((tpl) => (
        <PromptRow key={tpl.name} tpl={tpl} onSaved={patch} />
      ))}
    </div>
  )
}
