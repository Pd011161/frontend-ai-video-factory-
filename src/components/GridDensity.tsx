import { useEffect, useState } from "react"

export type GridDensity = "compact" | "detailed" | "focus"

/** Grid Layout Selector (layout analysis doc, Phase 3) — Compact packs 4-5 small cards/row for
 * scanning tone/pacing across the whole board; Detailed is the default (2 large cards); Focus is
 * one full-width card at a time, meant for work that needs real screen space (mask/outpaint, or
 * reading a long prompt). Just a Tailwind grid-template swap — no data or logic changes.
 *
 * Lives here rather than inside a step because Steps 4 and 5 both need it, and a copy in each
 * would drift the moment one of them gained a fourth mode. */
export const GRID_DENSITY_CLASS: Record<GridDensity, string> = {
  compact: "grid-cols-[repeat(auto-fill,minmax(200px,1fr))]",
  detailed: "grid-cols-[repeat(auto-fill,minmax(340px,1fr))]",
  focus: "grid-cols-1 max-w-2xl",
}

const OPTS: { key: GridDensity; label: string; title: string }[] = [
  { key: "compact", label: "Grid-4x", title: "การ์ดเล็ก 4-5 ใบ/แถว — กวาดดูภาพรวมทั้งบอร์ด" },
  { key: "detailed", label: "Grid-2x", title: "การ์ดใหญ่ 2 ใบ/แถว — เปรียบเทียบทีละคู่ (ค่าเริ่มต้น)" },
  { key: "focus", label: "Grid-1x", title: "การ์ดเดียวเต็มจอ — เหมาะกับงานที่ต้องใช้พื้นที่" },
]

export function GridDensitySelector({ value, onChange }: { value: GridDensity; onChange: (d: GridDensity) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border bg-background p-0.5 shadow-sm">
      {OPTS.map((o) => (
        <button
          key={o.key}
          type="button"
          title={o.title}
          onClick={() => onChange(o.key)}
          className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${value === o.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Density state persisted under its own key, so each step remembers its own preference — Step 4
 * is browsed for images and Step 5 for text, and they are rarely wanted at the same size. */
export function useGridDensity(storageKey: string, fallback: GridDensity = "detailed") {
  const [density, setDensity] = useState<GridDensity>(
    () => (localStorage.getItem(storageKey) as GridDensity) || fallback
  )
  useEffect(() => localStorage.setItem(storageKey, density), [storageKey, density])
  return [density, setDensity] as const
}
