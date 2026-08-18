import { useState, type ReactNode } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"

/** Collapsible wrapper around one scene's cards, with the grid template handed in so the caller's
 * density selector decides the columns.
 *
 * Generic over `children` on purpose — StoryboardSceneSection and ScriptPartSection use the same
 * collapse idiom but hardcode their child card, which is why neither could be reused for Step 4's
 * image grid or Step 5's prompt grid. */
export function SceneGroup({
  sceneId,
  sceneName,
  gridClassName,
  children,
}: {
  sceneId: string
  sceneName: string
  gridClassName: string
  children: ReactNode
}) {
  const [collapsed, setCollapsed] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between px-4 py-3 rounded-xl border bg-structure/5 border-structure/20">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-bold text-structure bg-structure/10 px-2.5 py-1 rounded-full shrink-0">ฉาก {sceneId}</span>
          <span className="font-semibold text-sm truncate">{sceneName}</span>
        </div>
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="text-muted-foreground hover:text-foreground shrink-0"
          title={collapsed ? "กาง" : "พับ"}
          aria-label={collapsed ? `กางฉาก ${sceneId}` : `พับฉาก ${sceneId}`}
        >
          {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
        </button>
      </div>
      {!collapsed && <div className={`grid ${gridClassName} gap-3 pl-4 border-l-2 border-structure/15 ml-2`}>{children}</div>}
    </div>
  )
}
