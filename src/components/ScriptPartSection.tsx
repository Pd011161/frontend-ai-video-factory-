import { useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import type { ScriptPart } from "@/lib/api"
import type { EditPath } from "@/contexts/EditContext"
import { EditableText } from "@/components/EditableText"
import { SceneCard } from "@/components/SceneCard"

/** Ported from v1's frontend/src/components/script/ScriptPartSection.tsx. */
export function ScriptPartSection({ part, path = [] }: { part: ScriptPart; path?: EditPath }) {
  const [collapsed, setCollapsed] = useState(false)
  return (
    <div className="space-y-3">
      <div className="w-full flex items-start justify-between gap-3 px-4 py-3 rounded-xl border bg-structure/5 border-structure/20">
        <div className="flex flex-col gap-1 min-w-0 text-left flex-1">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-structure bg-structure/10 px-2.5 py-1 rounded-full shrink-0">PART {part.number}</span>
            <span className="font-semibold text-sm">
              <EditableText value={part.title} path={[...path, "title"]} />
            </span>
          </div>
          <span className="text-2xs text-muted-foreground leading-snug pl-0.5">
            <EditableText value={part.description} path={[...path, "description"]} multiline />
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          <span className="text-2xs text-muted-foreground font-mono tabular-nums">
            {part.scenes.length} scenes · ≈<EditableText value={part.duration} path={[...path, "duration"]} />
          </span>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="text-muted-foreground hover:text-foreground"
            title={collapsed ? "กาง" : "พับ"}
            aria-label={collapsed ? `กาง Part ${part.number}` : `พับ Part ${part.number}`}
          >
            {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="space-y-3 pl-4 border-l-2 border-structure/15 ml-2">
          {part.scenes.map((scene, i) => (
            <SceneCard key={scene.scene_id} scene={scene} path={[...path, "scenes", i]} />
          ))}
        </div>
      )}
    </div>
  )
}
