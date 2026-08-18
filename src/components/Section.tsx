import { ChevronDown, ChevronUp } from "lucide-react"
import type { ReactNode } from "react"

/** Collapsible sub-section inside a card — groups one task (revoice, clip history, a long prompt)
 * behind a small header so a filled-out card reads as a few distinct jobs instead of one wall.
 *
 * Controlled: the open flag lives in the caller's own row state, which is what lets a step keep
 * every card's panel state in one addressable map rather than scattering it per component. */
export function Section({
  icon,
  title,
  badge,
  open,
  onToggle,
  children,
}: {
  icon: ReactNode
  title: string
  badge?: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className="rounded-lg border bg-secondary/20 overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between px-3 py-2 hover:bg-secondary/40 transition-colors">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-body font-semibold">{title}</span>
          {badge && <span className="text-2xs text-muted-foreground">{badge}</span>}
        </div>
        {open ? <ChevronUp size={13} className="text-muted-foreground" /> : <ChevronDown size={13} className="text-muted-foreground" />}
      </button>
      {open && <div className="border-t p-3">{children}</div>}
    </div>
  )
}
