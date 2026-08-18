import { useState } from "react"
import { Clapperboard } from "lucide-react"
import type { StoryboardDocument } from "@/lib/api"
import type { EditPath } from "@/contexts/EditContext"
import { EditableText } from "@/components/EditableText"
import { fmtMMSS } from "@/lib/format"
import { estRuntimeSec } from "@/lib/runtimeEstimate"
import { StoryboardSceneSection } from "@/components/StoryboardSceneSection"

/** Ported from v1's frontend/src/components/storyboard/StoryboardView.tsx — the top-level
 * scene/shot tree with a Compact/Expanded toggle, replacing a raw JSON dump. */
export function StoryboardView({ doc, path = [] }: { doc: StoryboardDocument; path?: EditPath }) {
  const [compact, setCompact] = useState(true)
  const totalShots = doc.scenes.reduce((n, s) => n + s.shots.length, 0)
  const estSec = estRuntimeSec(doc)
  return (
    <div className="rounded-xl border border-structure/25 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-card/80">
        <div className="flex items-center gap-2 min-w-0">
          <Clapperboard size={14} className="text-structure shrink-0" />
          <span className="font-semibold text-sm shrink-0">Storyboard</span>
          <span className="text-muted-foreground shrink-0">·</span>
          <span className="text-sm truncate">
            <EditableText value={doc.title} path={[...path, "title"]} />
          </span>
          <div className="flex items-center gap-1 border rounded-lg bg-background p-0.5 ml-4 shadow-sm">
            <button
              type="button"
              onClick={() => setCompact(true)}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${compact ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              ◫ Compact
            </button>
            <button
              type="button"
              onClick={() => setCompact(false)}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${!compact ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              ▣ Expanded
            </button>
          </div>
        </div>
        <span className="text-2xs text-muted-foreground shrink-0">
          {doc.scenes.length} scenes · {totalShots} shots ·{" "}
          <span
            className="text-structure"
            title="ความยาวจริงโดยประมาณ = จำนวนคลิป × ~6s (continuous +7s). ไม่รวม interpolation 8s — ค่าจริงดูหลัง render"
          >
            ~{fmtMMSS(estSec)} est.
          </span>
        </span>
      </div>
      <div className="p-4 space-y-4">
        {doc.scenes.map((scene, i) => (
          <StoryboardSceneSection key={scene.scene_id} scene={scene} path={[...path, "scenes", i]} compact={compact} />
        ))}
      </div>
    </div>
  )
}
