import { useLightbox, type LightboxItem } from "@/contexts/LightboxContext"
import { cn } from "@/lib/utils"

/** Ported from v1's ClickableImg.tsx — a thumbnail button that opens the app-wide lightbox.
 * `items`/`index` let the lightbox offer prev/next across the whole gallery this thumbnail
 * belongs to (e.g. every shot in a step), not just the single clicked image. */
export function ClickableImg({
  src,
  alt,
  items,
  index,
  className,
}: {
  src: string
  alt?: string
  /** The full gallery this thumbnail belongs to — defaults to just this one image. */
  items?: LightboxItem[]
  index?: number
  className?: string
}) {
  const open = useLightbox()
  const gallery = items ?? [{ src, caption: alt }]
  const startIndex = index ?? gallery.findIndex((it) => it.src === src)

  return (
    <button
      type="button"
      onClick={() => open(gallery, startIndex < 0 ? 0 : startIndex)}
      className={cn("block w-full cursor-zoom-in overflow-hidden rounded-md border", className)}
    >
      <img src={src} alt={alt ?? ""} className="w-full" loading="lazy" decoding="async" />
    </button>
  )
}
