import type { SceneEntry } from "@/lib/api"
import type { EditPath } from "@/contexts/EditContext"
import { EditableText } from "@/components/EditableText"

const SCENE_FIELDS: { key: keyof SceneEntry; emoji: string; label: string; highlight?: boolean }[] = [
  { key: "transition", emoji: "🔗", label: "เชื่อม" },
  { key: "shot_type", emoji: "🎬", label: "Shot Type" },
  { key: "visual_direction", emoji: "🖼", label: "Visual Direction" },
  { key: "voice_over", emoji: "🎤", label: "Voice Over", highlight: true },
  { key: "on_screen_text", emoji: "📝", label: "On-Screen Text" },
  { key: "key_message", emoji: "💡", label: "Key Message" },
  { key: "music", emoji: "🎵", label: "Music" },
]

/** Ported from v1's frontend/src/components/script/SceneCard.tsx. */
export function SceneCard({ scene, path = [] }: { scene: SceneEntry; path?: EditPath }) {
  return (
    <div className="border rounded-xl overflow-hidden bg-card">
      <div className="flex items-center justify-between px-4 py-2.5 bg-secondary/20 border-b">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs font-bold text-structure">ฉาก {scene.scene_id}</span>
          <span className="font-medium text-sm">
            <EditableText value={scene.name} path={[...path, "name"]} />
          </span>
        </div>
        <span className="font-mono text-2xs bg-secondary text-muted-foreground px-2 py-0.5 rounded shrink-0">
          ⏱ <EditableText value={scene.timecode_start} path={[...path, "timecode_start"]} /> –{" "}
          <EditableText value={scene.timecode_end} path={[...path, "timecode_end"]} />
        </span>
      </div>

      <div className="divide-y">
        {SCENE_FIELDS.map((f) => (
          <div
            key={f.key}
            className={["grid grid-cols-[140px_minmax(0,1fr)] text-sm", f.highlight ? "bg-warning/5]" : ""].join(
              " "
            )}
          >
            <div className="px-4 py-2.5 text-xs text-muted-foreground font-medium flex items-start gap-1.5 border-r bg-secondary/10">
              <span className="shrink-0">{f.emoji}</span>
              <span>{f.label}</span>
              {f.highlight && (
                <span className="text-warning shrink-0" title="ฟิลด์หลัก — ใช้พากย์เสียงจริง" aria-label="ฟิลด์หลัก">
                  ★
                </span>
              )}
            </div>
            <div className={["px-4 py-2.5 leading-relaxed", f.highlight ? "font-medium text-foreground" : "text-foreground/85"].join(" ")}>
              <EditableText value={scene[f.key] as string} path={[...path, f.key]} multiline />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
