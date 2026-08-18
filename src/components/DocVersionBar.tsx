import { useCallback, useEffect, useState } from "react"
import { History } from "lucide-react"
import { runsApi, type DocVersionMeta, type ScriptConfig, type ScriptDocument, type StoryboardDocument } from "@/lib/api"
import { ErrorBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

/** The API sends UTC with an explicit offset; render it in the reader's own timezone. Printing the
 * raw string (what this used to do) showed UTC digits with no label — 7 hours behind for a Bangkok
 * reader, which looked like the wrong version was current. */
function localTime(iso: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })
}

/** What settings actually produced this script version — so browsing history doesn't lose track
 * of which duration_mode/director/word-target combination a given generate used. Only the knobs
 * that materially change output are worth surfacing here (not every ScriptConfig field). */
function VersionConfigSummary({ cfg }: { cfg: Partial<ScriptConfig> }) {
  const bits: string[] = []
  if (cfg.duration_mode === "source") bits.push("ตามต้นฉบับ")
  else if (cfg.duration_per_part) bits.push(`กำหนดเอง ${cfg.duration_per_part}`)
  if (cfg.parts) bits.push(`${cfg.parts} parts`)
  if (cfg.director_id) bits.push("director")
  if (cfg.words_per_part) bits.push(`${cfg.words_per_part} words/part`)
  if (cfg.min_shots_per_part) bits.push(`min ${cfg.min_shots_per_part} shots/part`)
  if (!bits.length) return null
  return <p className="pl-1 text-2xs text-muted-foreground/70">⚙ {bits.join(" · ")}</p>
}

/**
 * Replaces v1's DriveDocBar (manual "load {id}.json / save {id}.json + pdf to Drive" bar shown
 * on every step). v2 already versions every save automatically (ScriptRepo/StoryboardRepo), so
 * there's nothing to manually save here — this only needs to let the user browse BACK through a
 * run's history and reload an older version into the current step, which a Drive-file id picker
 * had no equivalent of (Drive only ever held the one "current" file per category).
 */
/** `refreshKey`: change it whenever a new version may have been written (e.g. after a generate) and
 * an already-open list re-reads itself. Without it the panel keeps whatever it fetched when it was
 * opened — after a generate that means a missing newest version AND a still-listed oldest one that
 * retention has since pruned, which reads as "my generate wasn't saved". */
type DocVersionBarProps =
  | {
      runId: string | null
      kind: "script"
      currentVersion: number | null
      refreshKey?: number
      onLoad: (doc: ScriptDocument, version: number) => void
      /** Activating a script version also switches the storyboard to that script's own (null when
       * it was never broken down) — the parent needs both to re-point Steps 3-7. */
      onActivate?: (version: number, script: ScriptDocument, storyboard: StoryboardDocument | null) => void
    }
  | { runId: string | null; kind: "storyboard"; currentVersion: number | null; refreshKey?: number; onLoad: (doc: StoryboardDocument, version: number) => void }

export function DocVersionBar(props: DocVersionBarProps) {
  const { runId, kind, currentVersion, refreshKey } = props
  const [open, setOpen] = useState(false)
  const [versions, setVersions] = useState<DocVersionMeta[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const fetchVersions = useCallback(async () => {
    if (!runId) return
    setLoading(true)
    setError("")
    try {
      const list = kind === "script" ? await runsApi.listScriptVersions(runId) : await runsApi.listStoryboardVersions(runId)
      setVersions(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load version history")
    } finally {
      setLoading(false)
    }
  }, [runId, kind])

  // Only while open — a closed panel re-reads on the click that opens it anyway.
  useEffect(() => {
    if (open) void fetchVersions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  // After the hooks: bailing out earlier would change the hook order between renders.
  if (!runId) {
    return <p className="text-xs text-muted-foreground">ไม่มี run — ผลลัพธ์จะไม่ถูกเก็บ version history</p>
  }

  const toggle = async () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    await fetchVersions()
  }

  /** Storyboard only: make this version current again — its text AND the images/videos rendered
   * while it was current. "โหลด" below merely reads a version into the page; anything generated
   * afterwards still writes against the version the server calls current, so it is not a way back
   * from a regenerate. This is. */
  const activateVersion = async (version: number) => {
    setLoading(true)
    setError("")
    try {
      if (kind === "script") {
        const r = await runsApi.activateScriptVersion(runId, version)
        props.onActivate?.(r.version, r.script, r.storyboard)
        props.onLoad(r.script, r.version)
      } else {
        const r = await runsApi.activateStoryboardVersion(runId, version)
        props.onLoad(r.storyboard, r.version)
      }
      await fetchVersions()
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to activate version")
    } finally {
      setLoading(false)
    }
  }

  const loadVersion = async (version: number) => {
    setLoading(true)
    setError("")
    try {
      if (kind === "script") {
        const r = await runsApi.getScriptVersion(runId, version)
        props.onLoad(r.script, r.version)
      } else {
        const r = await runsApi.getStoryboardVersion(runId, version)
        props.onLoad(r.storyboard, r.version)
      }
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load version")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={toggle}>
          <History size={13} />
          {open ? "ปิดประวัติ" : "ดูประวัติ (version history)"}
        </Button>
        {currentVersion != null && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-2xs font-medium text-secondary-foreground">
            v{currentVersion} ปัจจุบัน
          </span>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {open && (
        <Card className="flex flex-col gap-1 p-2">
          {loading && <p className="text-sm text-muted-foreground px-1">กำลังโหลด...</p>}
          {!loading && versions?.length === 0 && <p className="text-sm text-muted-foreground px-1">ยังไม่มีประวัติ</p>}
          {!loading &&
            versions?.map((v) => (
              <div key={v.version} className="flex flex-col gap-1 rounded-md px-2 py-1.5">
                <div className="flex items-center gap-2 text-sm">
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-2xs font-medium text-secondary-foreground">
                    v{v.version}
                  </span>
                  <span className="flex-1">{v.title || "(ไม่มีชื่อ)"}</span>
                  <span className="text-xs text-muted-foreground" title={v.created_at}>{localTime(v.created_at)}</span>
                  {v.is_current ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary">ปัจจุบัน</span>
                  ) : (
                    <>
                      <Button variant="outline" size="sm" onClick={() => loadVersion(v.version)} title="ดูเวอร์ชันนี้ชั่วคราว — ยังไม่เปลี่ยนเวอร์ชันปัจจุบัน">
                        โหลด
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => activateVersion(v.version)}
                        title={
                          kind === "storyboard"
                            ? "ย้อนกลับมาใช้เวอร์ชันนี้จริง — ได้บท พร้อมรูปและวิดีโอที่สร้างไว้ตอนนั้นคืนมา"
                            : "ย้อนกลับมาใช้สคริปต์เวอร์ชันนี้ — storyboard ของสคริปต์นี้จะกลับมาด้วย (ถ้าเคยสร้างไว้)"
                        }
                      >
                        ใช้เวอร์ชันนี้
                      </Button>
                    </>
                  )}
                </div>
                {kind === "script" && v.script_config && <VersionConfigSummary cfg={v.script_config} />}
              </div>
            ))}
        </Card>
      )}
    </div>
  )
}
