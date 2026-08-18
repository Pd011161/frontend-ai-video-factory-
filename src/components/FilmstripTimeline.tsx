import { resolveMediaUrl } from "@/lib/api"

export interface FilmstripItem {
  /** Must match the `id` attribute on the target card (see ShotImageCard/Step6Video's shot cards)
   * so clicking a thumbnail can scrollIntoView it directly. */
  id: string
  label: string
  src?: string
  /** Small status dot color — e.g. "bg-success" (done), "bg-info" (running), "bg-destructive"
   * (error) — omit for "no status" (plain thumbnail). */
  statusColor?: string
}

/** Horizontal thumbnail strip pinned to the bottom of a step's content — click a thumbnail to jump
 * (smooth-scroll + a brief highlight ring) to that shot's card instead of scrolling the whole grid
 * by hand. Sticky within the step's own scroll container (App.tsx's <main>), so it stays visible
 * while browsing a long shot list — from the layout analysis doc's "Interactive Filmstrip Timeline". */
export function FilmstripTimeline({ items }: { items: FilmstripItem[] }) {
  if (!items.length) return null

  const jumpTo = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: "smooth", block: "center" })
    el.classList.add("ring-2", "ring-primary", "ring-offset-2")
    window.setTimeout(() => el.classList.remove("ring-2", "ring-primary", "ring-offset-2"), 1400)
  }

  return (
    <div className="sticky bottom-0 z-30 -mx-6 mt-4 border-t bg-card/95 px-4 py-2 backdrop-blur">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => jumpTo(it.id)}
            title={it.label}
            className="relative h-12 w-[4.5rem] shrink-0 overflow-hidden rounded-md border transition-transform hover:scale-105 hover:ring-2 hover:ring-primary/50"
          >
            {/* loading="lazy": Steps 4, 5 and 6 each mount a full strip and all three stay
                mounted, so an 85-shot board would ask for 255 thumbnails at once. */}
            {it.src ? (
              <img
                src={resolveMediaUrl(it.src)}
                alt={it.label}
                loading="lazy"
                decoding="async"
                className="block h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-secondary/30 text-2xs text-muted-foreground">
                {it.label}
              </div>
            )}
            {it.statusColor && <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${it.statusColor}`} />}
            <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-2xs leading-tight text-white">
              {it.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
