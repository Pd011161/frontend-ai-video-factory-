import { CheckCircle, Loader2, XCircle } from "lucide-react"
import { SectionLabel } from "@/components/SectionLabel"

export type AnalysisStatus = "pending" | "done" | "error"
export interface AnalysisVideo {
  title: string
  url: string
  status: AnalysisStatus
}

/** Ported from v1's frontend/src/components/script/AnalysisPanel.tsx — live per-source-video
 * status grid shown while /steps/research is streaming (backend already emits the matching
 * "analyzing"/"analyzed" SSE events this reads). */
export function AnalysisPanel({ videos }: { videos: AnalysisVideo[] }) {
  const done = videos.filter((v) => v.status === "done").length
  const errors = videos.filter((v) => v.status === "error").length
  const pending = videos.filter((v) => v.status === "pending").length
  const total = videos.length

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <SectionLabel>Parallel Analysis</SectionLabel>
        <div className="flex items-center gap-2">
          {pending > 0 && <Loader2 size={11} className="animate-spin text-info" />}
          <span className="text-2xs text-muted-foreground font-mono tabular-nums">
            {done + errors}/{total}
            {errors > 0 && <span className="text-destructive ml-1">· {errors} failed</span>}
          </span>
        </div>
      </div>
      {pending > 0 && (
        <div className="w-full bg-secondary rounded-full h-1 overflow-hidden">
          <div
            className="bg-info h-1 rounded-full transition-all duration-700 ease-out"
            style={{ width: `${Math.round(((done + errors) / total) * 100)}%` }}
          />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
        {videos.map((v, i) => (
          <div
            key={i}
            className={[
              "flex items-center gap-2 text-xs rounded-lg px-2.5 py-2",
              v.status === "pending" ? "bg-secondary/30" : v.status === "done" ? "bg-success/5" : "bg-destructive/5",
            ].join(" ")}
          >
            {v.status === "pending" && <Loader2 size={12} className="shrink-0 animate-spin text-info" />}
            {v.status === "done" && <CheckCircle size={12} className="shrink-0 text-success" />}
            {v.status === "error" && <XCircle size={12} className="shrink-0 text-destructive" />}
            <a
              href={v.url}
              target="_blank"
              rel="noopener noreferrer"
              className={[
                "truncate leading-snug hover:underline underline-offset-2",
                v.status === "error" ? "text-muted-foreground line-through" : "text-foreground",
              ].join(" ")}
            >
              {v.title}
            </a>
          </div>
        ))}
      </div>
    </div>
  )
}
