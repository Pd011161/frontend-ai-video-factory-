import { useContext } from "react"
import type { StoryboardShot } from "@/lib/api"
import { EditContext, type EditPath } from "@/contexts/EditContext"

/** Ported from v1's frontend/src/components/storyboard/JoinControls.tsx — a small chip showing
 * (or, when editable, choosing) a shot's planned transition from the previous shot. */
export const JOIN_STYLES: Record<string, string> = {
  continuous: "bg-success/15 text-success border-success/30",
  match_cut: "bg-info/15 text-info border-info/30",
  dissolve: "bg-structure/15 text-structure border-structure/30",
  j_cut: "bg-warning/15 text-warning border-warning/30",
  l_cut: "bg-warning/15 text-warning border-warning/30",
  cut: "bg-secondary text-muted-foreground border-border",
}
export const JOIN_OPTIONS = ["cut", "continuous", "match_cut", "dissolve", "j_cut", "l_cut"] as const

export const JOIN_DESCS: Record<string, string> = {
  cut: "cut (ตัดชนทันที)",
  continuous: "continuous (รันวิดีโอต่อเนื่อง)",
  match_cut: "match_cut (เชื่อมตำแหน่งกล้อง)",
  dissolve: "dissolve (ละลายข้ามเฟด)",
  j_cut: "j_cut (เสียงพากย์ขึ้นก่อนภาพ)",
  l_cut: "l_cut (ภาพขึ้นก่อนเสียงพากย์)",
}

export function JoinBadge({ join }: { join?: string }) {
  const j = join || "cut"
  return (
    <span
      title={JOIN_DESCS[j] ?? "วิธีเชื่อมกับ shot ก่อนหน้า"}
      className={`inline-block px-2 py-0.5 rounded-md text-2xs font-semibold border cursor-help ${JOIN_STYLES[j] ?? JOIN_STYLES.cut}`}
    >
      {j}
    </span>
  )
}

/** Editable join selector. Insert shots can't be "continuous" — mirrors the backend's
 * `_norm_join` so the UI never offers an invalid combination. */
export function JoinSelect({ shot, path }: { shot: StoryboardShot; path: EditPath }) {
  const update = useContext(EditContext)
  const j = shot.join_with_prev || "cut"
  const opts = shot.shot_kind === "insert" ? JOIN_OPTIONS.filter((o) => o !== "continuous") : JOIN_OPTIONS
  return (
    <select
      value={j}
      onChange={(e) => update?.([...path, "join_with_prev"], e.target.value)}
      title="วิธีตัดจาก shot ก่อนหน้า (join_with_prev) - เลื่อนเมาส์ชี้เพื่ออ่านวิธีทำงาน"
      className={`rounded-md border text-2xs font-semibold px-2 py-0.5 cursor-pointer focus:outline-none ${JOIN_STYLES[j] ?? JOIN_STYLES.cut}`}
    >
      {opts.map((o) => (
        <option key={o} value={o} className="bg-card text-foreground">
          {JOIN_DESCS[o] ?? o}
        </option>
      ))}
    </select>
  )
}
