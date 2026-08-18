import { useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import type { StoryboardScene } from "@/lib/api"
import type { EditPath } from "@/contexts/EditContext"
import { EditableText } from "@/components/EditableText"
import { StoryboardShotCard } from "@/components/StoryboardShotCard"

/** Ported from v1's frontend/src/components/storyboard/StoryboardSceneSection.tsx. */
export function StoryboardSceneSection({
  scene,
  path = [],
  compact = false,
}: {
  scene: StoryboardScene
  path?: EditPath
  compact?: boolean
}) {
  const [collapsed, setCollapsed] = useState(false)
  return (
    <div className="space-y-3">
      <div className="w-full flex items-center justify-between px-4 py-3 rounded-xl border bg-structure/5 border-structure/20">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-bold text-structure bg-structure/10 px-2.5 py-1 rounded-full shrink-0">ฉาก {scene.scene_id}</span>
          <span className="font-semibold text-sm text-left">
            <EditableText value={scene.name} path={[...path, "name"]} />
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-2xs text-muted-foreground font-mono tabular-nums">{scene.shots.length} shots</span>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="text-muted-foreground hover:text-foreground"
            title={collapsed ? "กาง" : "พับ"}
            aria-label={collapsed ? `กางฉาก ${scene.scene_id}` : `พับฉาก ${scene.scene_id}`}
          >
            {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="space-y-3 pl-4 border-l-2 border-structure/15 ml-2">
          {scene.shots.map((shot, i) => (
            <StoryboardShotCard key={shot.no} shot={shot} path={[...path, "shots", i]} sceneId={scene.scene_id} compact={compact} />
          ))}
        </div>
      )}
    </div>
  )
}
