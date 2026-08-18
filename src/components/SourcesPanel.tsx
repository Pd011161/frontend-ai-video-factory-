import { useContext, useState } from "react"
import { ChevronDown, ChevronUp, ExternalLink } from "lucide-react"
import { EditContext, type EditPath } from "@/contexts/EditContext"
import { EditableText } from "@/components/EditableText"
import { SectionLabel } from "@/components/SectionLabel"

export interface VideoRef {
  title: string
  url: string
}

/** Ported from v1's frontend/src/components/script/SourcesPanel.tsx — collapsible list of the
 * reference videos research was drawn from. */
export function SourcesPanel({ refs, path = [] }: { refs: VideoRef[]; path?: EditPath }) {
  const [open, setOpen] = useState(false)
  const editable = useContext(EditContext) != null
  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-secondary/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <SectionLabel>Sources</SectionLabel>
          <span className="text-2xs bg-secondary text-muted-foreground px-1.5 py-0.5 rounded-full font-medium">{refs.length}</span>
        </div>
        {open ? <ChevronUp size={13} className="text-muted-foreground" /> : <ChevronDown size={13} className="text-muted-foreground" />}
      </button>
      {open && (
        <ol className="px-4 pb-3 space-y-1.5 border-t">
          {refs.map((ref, i) => (
            <li key={i} className="flex items-start gap-2 text-sm pt-1.5">
              <span className="text-muted-foreground shrink-0 w-5 text-right font-mono tabular-nums">{i + 1}.</span>
              {editable ? (
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="text-foreground">
                    <EditableText value={ref.title} path={[...path, i, "title"]} />
                  </div>
                  <div className="text-2xs text-muted-foreground font-mono">
                    <EditableText value={ref.url} path={[...path, i, "url"]} />
                  </div>
                </div>
              ) : (
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground hover:text-primary hover:underline underline-offset-2 flex items-center gap-1 leading-snug"
                >
                  {ref.title}
                  <ExternalLink size={10} className="shrink-0 text-muted-foreground" />
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
