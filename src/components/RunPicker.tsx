import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { CheckCircle2, Clapperboard, Loader2, RefreshCw, Search, X } from "lucide-react"
import { runsApi, type Run, type RunProgress } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useModal } from "@/hooks/useModal"

const PROGRESS_COLS: { key: keyof RunProgress; label: string }[] = [
  { key: "research", label: "Research" },
  { key: "script", label: "Script" },
  { key: "storyboard", label: "Storyboard" },
  { key: "image", label: "Image" },
  { key: "video_prompt", label: "Video Prompt" },
  { key: "video", label: "Video" },
]

const doneCount = (p?: RunProgress) => (p ? PROGRESS_COLS.filter((c) => p[c.key]).length : 0)

/** Ported from v1's JobPicker StatusDots — six per-category done/not-done pills, computed by the
 * backend FRESH from actual documents/shots every call (`_run_progress`), not a stored flag. The
 * single `it.status` badge this replaced was `Run.status`, which is set once at creation and never
 * updated after (nothing in the backend calls RunRepo.update_status) — every run showed "research"
 * forever regardless of real progress, which is the "ไม่ตรงกับความจริง" bug this fixes. */
function ProgressDots({ progress }: { progress?: RunProgress }) {
  if (!progress) return null
  return (
    <div className="flex flex-wrap items-center gap-1">
      {PROGRESS_COLS.map((c) => {
        const done = !!progress[c.key]
        return (
          <span
            key={c.key}
            title={`${c.label}: ${done ? "ทำแล้ว" : "ยังไม่ทำ"}`}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium transition-colors",
              done
                ? "border-success/20 bg-success/10 text-success"
                : "border-transparent bg-secondary text-muted-foreground/50"
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", done ? "bg-success" : "bg-muted-foreground/30")} />
            {c.label}
          </span>
        )
      })}
    </div>
  )
}

export function RunPicker({ disabled }: { disabled?: boolean }) {
  const { run, selectRun } = useRun()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Run[] | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState("")

  const load = async () => {
    setLoading(true)
    setError("")
    try {
      setItems(await runsApi.list())
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load runs")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open && items === null) load()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const { ref: modalRef, dialogProps } = useModal(() => setOpen(false), { label: "เลือก Run", enabled: open })

  const ql = q.trim().toLowerCase()
  const shown = useMemo(
    () => (items ?? []).filter((it) => !ql || it.id.toLowerCase().includes(ql) || it.topic.toLowerCase().includes(ql)),
    [items, ql]
  )

  const pick = (it: Run) => {
    selectRun(it)
    setOpen(false)
    setQ("")
  }

  return (
    <>
      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        <Search size={14} />
        เลือกจากรายการ Run
      </Button>

      {open &&
        createPortal(
          <div
            ref={modalRef}
            {...dialogProps}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <div
              className="flex w-full max-w-3xl max-h-[85vh] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b px-5 py-4">
                <div>
                  <h3 className="text-base font-semibold">เลือก Run</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">ค้นหาและสลับไปยัง run อื่นที่เคยสร้างไว้</p>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Search */}
              <div className="relative shrink-0 border-b bg-secondary/10 p-3">
                <Search size={14} className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="ค้นหา run id หรือหัวข้อ..."
                  className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm outline-none transition-shadow focus:ring-2 focus:ring-primary/20"
                />
              </div>

              {/* List */}
              <div className="min-h-0 flex-1 divide-y overflow-y-auto">
                {loading && (
                  <div className="flex flex-col items-center justify-center gap-2.5 px-5 py-16 text-sm text-muted-foreground">
                    <Loader2 size={20} className="animate-spin text-primary" />
                    <span>กำลังโหลดรายการ run...</span>
                  </div>
                )}
                {!loading && error && (
                  <div className="px-5 py-16 text-center text-sm font-medium text-destructive">⚠️ {error}</div>
                )}
                {!loading && !error && shown.length === 0 && (
                  <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-sm text-muted-foreground">
                    <Clapperboard size={22} className="text-muted-foreground/40" />
                    <span>{q ? "ไม่พบ run ที่ตรงกับคำค้นหา" : "ยังไม่มี run"}</span>
                  </div>
                )}
                {!loading &&
                  !error &&
                  shown.map((it) => {
                    const selected = it.id === run?.id
                    const n = doneCount(it.progress)
                    return (
                      <button
                        key={it.id}
                        onClick={() => pick(it)}
                        className={cn(
                          "flex w-full flex-col gap-2 border-l-2 border-l-transparent px-5 py-3.5 text-left transition-colors hover:bg-secondary/40",
                          selected && "border-l-primary bg-primary/[0.04]"
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {selected && <CheckCircle2 size={13} className="shrink-0 text-primary" />}
                              <span className="truncate text-sm font-semibold">{it.title || it.topic}</span>
                            </div>
                            <div className="truncate font-mono text-2xs text-muted-foreground/70">{it.id}</div>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold",
                              n === PROGRESS_COLS.length ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground"
                            )}
                          >
                            {n}/{PROGRESS_COLS.length} ขั้นตอน
                          </span>
                        </div>
                        <ProgressDots progress={it.progress} />
                      </button>
                    )
                  })}
              </div>

              {/* Footer */}
              <div className="flex shrink-0 items-center justify-between border-t bg-secondary/10 px-5 py-3">
                <span className="text-2xs text-muted-foreground">พบ {shown.length} run</span>
                <Button variant="outline" size="sm" onClick={load} disabled={loading}>
                  <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                  รีเฟรช
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
