import { useEffect, useState } from "react"
import { PageHeader } from "@/components/PageHeader"
import { Megaphone } from "lucide-react"
import { Loader2, Trash2, Youtube } from "lucide-react"
import { directorsApi } from "@/lib/api"
import { DIRECTOR_SECTION_KEYS, type DirectorMeta, type DirectorPrompt } from "@/lib/api/types"
import { useStepStream } from "@/hooks/useStepStream"
import { useConfirm } from "@/hooks/useConfirm"
import { GenerateBtn } from "@/components/GenerateBtn"
import { RunStatus, ProgressLines, ErrorBox, DoneBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const SECTION_LABELS: Record<(typeof DIRECTOR_SECTION_KEYS)[number], string> = {
  tone_mood: "Tone & Mood",
  pacing_editing: "Pacing & Editing",
  shots_framing: "Shots & Framing",
  narrative_vo: "Narrative / VO",
  hook_cta: "Hook & CTA",
  graphics_text_music: "Graphics / Text / Music",
  do_dont: "Do & Don't",
}

/** Ported from v1's Director Style Guide feature — extract a director's style from a YouTube
 * video via Gemini, save it, then reuse it as a prompt override elsewhere in the pipeline.
 * Backend route already existed (POST/GET/DELETE /directors); v2 never had a frontend for it. */
function DirectorDetail({ director, onClose }: { director: DirectorPrompt; onClose: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <strong className="text-sm">{director.title}</strong>
            <p className="text-xs text-muted-foreground">
              <a href={director.source_url} target="_blank" rel="noreferrer" className="underline">
                {director.source_title || director.source_url}
              </a>
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            ปิด
          </Button>
        </div>
        {director.summary && <p className="text-sm text-muted-foreground">{director.summary}</p>}
        <div className="flex flex-col gap-2">
          {DIRECTOR_SECTION_KEYS.filter((k) => director.sections[k]).map((k) => {
            const value = director.sections[k]!
            return (
              <div key={k} className="rounded-md border p-3">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {SECTION_LABELS[k]}
                </div>
                {typeof value === "string" ? (
                  <p className="whitespace-pre-wrap text-sm">{value}</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 text-2xs font-semibold text-primary">Do</div>
                      <ul className="list-disc space-y-0.5 pl-4 text-sm">
                        {value.do.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="mb-1 text-2xs font-semibold text-destructive">Don't</div>
                      <ul className="list-disc space-y-0.5 pl-4 text-sm">
                        {value.dont.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

export function DirectorsPanel() {
  const s = useStepStream()
  const [confirm, confirmDialog] = useConfirm()
  const [url, setUrl] = useState("")
  const [title, setTitle] = useState("")
  const [directors, setDirectors] = useState<DirectorMeta[] | null>(null)
  const [listError, setListError] = useState("")
  const [selected, setSelected] = useState<DirectorPrompt | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const refresh = () => directorsApi.list().then(setDirectors).catch((e) => setListError(e instanceof Error ? e.message : "Failed to load directors"))

  useEffect(() => {
    refresh()
  }, [])

  const result = s.events.find((e) => e.type === "director")?.director as DirectorPrompt | undefined
  // (SseEvent is loosely typed as {type, [key: string]: unknown} — the cast above matches the
  // backend's final event shape `{"type":"director","director":{...}}`.)

  useEffect(() => {
    if (result) refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  const extract = () => {
    if (!url.trim()) return
    s.run((signal) => directorsApi.create(url.trim(), title.trim() || undefined, signal))
  }

  const view = async (id: string) => {
    setListError("")
    try {
      setSelected(await directorsApi.get(id))
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Failed to load director")
    }
  }

  const remove = async (id: string, title: string) => {
    if (!(await confirm(`ลบ director "${title}" ถาวร? กู้คืนไม่ได้`))) return
    setDeleting(id)
    setListError("")
    try {
      await directorsApi.delete(id)
      if (selected?.id === id) setSelected(null)
      await refresh()
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Delete failed")
    } finally {
      setDeleting(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon={<Megaphone />} title="Directors" status="สไตล์กำกับที่เลือกใช้ตอน generate script/storyboard" />
      {confirmDialog}
      <Card>
        <CardHeader>
          <CardTitle>Director Style Guide</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Youtube size={16} className="shrink-0 text-muted-foreground" />
            <Input placeholder="YouTube URL" value={url} onChange={(e) => setUrl(e.target.value)} disabled={s.loading} />
            <Input
              className="w-48"
              placeholder="ชื่อ (ไม่บังคับ)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={s.loading}
            />
            <GenerateBtn loading={s.loading} disabled={!url.trim()} onClick={extract} onStop={s.cancel} label="Extract" />
          </div>
          <RunStatus s={s} />
          <ProgressLines s={s} />
          {s.error && <ErrorBox>{s.error}</ErrorBox>}
          {result && <DoneBox>สร้าง Style Guide "{result.title}" สำเร็จ</DoneBox>}
        </CardContent>
      </Card>

      {selected && <DirectorDetail director={selected} onClose={() => setSelected(null)} />}

      <Card>
        <CardHeader>
          <CardTitle>Saved Directors</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {listError && <ErrorBox>{listError}</ErrorBox>}
          {!directors && !listError && <p className="text-sm text-muted-foreground">กำลังโหลด...</p>}
          {directors?.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มี director ที่บันทึกไว้</p>}
          {directors?.map((d) => (
            <div
              key={d.id}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm",
                selected?.id === d.id && "border-primary bg-primary/5"
              )}
            >
              <button className="flex-1 text-left" onClick={() => view(d.id)}>
                <div className="font-medium">{d.title}</div>
                <div className="text-xs text-muted-foreground">{d.source_title || d.source_url}</div>
              </button>
              <Button variant="ghost" size="sm" onClick={() => remove(d.id, d.title)} disabled={deleting === d.id}>
                {deleting === d.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
