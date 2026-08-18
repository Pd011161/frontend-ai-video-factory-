import type { ReactNode } from "react"

/** The one page-opening pattern every step and panel shares (design.md § What pages MUST share).
 *
 * Before this, each step invented its own "station" card — a bordered panel holding a title, some
 * status text and two or three competing filled buttons, each styled from scratch. This locks the
 * shape instead: title + one-line status on the left, THE primary action (plus quiet secondaries)
 * on the right, an optional toolbar row underneath. No card, no border — the header sits directly
 * on the canvas and the first bordered surface below it is the content.
 *
 * CTA discipline lives here by convention: whatever the caller puts in `actions` should contain at
 * most one filled Button; the rest outline/ghost. */
export function PageHeader({
  icon,
  title,
  status,
  actions,
  toolbar,
}: {
  icon?: ReactNode
  /** Page title — the h2 of the view (the app's h1 is the wordmark in the topbar). */
  title: string
  /** One line of state: "84/85 shots มี prompt แล้ว", "ยังไม่มี run" … */
  status?: ReactNode
  /** Right side: the view's single filled CTA + quiet secondaries. */
  actions?: ReactNode
  /** Optional second row: density selector, version history, export — tools, not actions. */
  toolbar?: ReactNode
}) {
  return (
    <div className="mb-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* The title never truncates — it is the page's name. On narrow widths the status line
            wraps under it instead of squeezing it into "Storybo…". */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
          {icon && <span className="text-structure [&_svg]:size-[18px]">{icon}</span>}
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          {status && <span className="basis-full text-xs text-muted-foreground sm:basis-auto">{status}</span>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
    </div>
  )
}
