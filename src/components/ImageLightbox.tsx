import { useEffect } from "react"
import { createPortal } from "react-dom"
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react"
import { resolveMediaUrl } from "@/lib/api"
import type { LightboxItem } from "@/contexts/LightboxContext"
import { useModal } from "@/hooks/useModal"

/** Ported from v1's ImageLightbox.tsx — full-screen viewer opened from a shot thumbnail, with a
 * download link and Escape/click-outside to close. Added prev/next + arrow-key nav here since
 * both v2 step components already have the full shot list on hand (v1 never built this). */
export function ImageLightbox({
  items,
  index,
  onIndexChange,
  onClose,
}: {
  items: LightboxItem[]
  index: number
  onIndexChange: (i: number) => void
  onClose: () => void
}) {
  const item = items[index]

  // Escape + scroll lock + focus trap/restore live in useModal; only the arrow-key nav is this
  // component's own. Hooks must run unconditionally, so the `!item` bail-out happens after both.
  const { ref, dialogProps } = useModal(onClose, { label: "ดูรูปเต็มจอ" })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && index < items.length - 1) onIndexChange(index + 1)
      if (e.key === "ArrowLeft" && index > 0) onIndexChange(index - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [index, items.length, onIndexChange])

  if (!item) return null

  return createPortal(
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="absolute right-4 top-4 flex gap-2">
        {/* Through the same-origin proxy, exactly like Step 6's clip download. A browser ignores
            `download` on a cross-origin link, so pointing straight at the S3 url navigated to the
            image instead of saving it — the proxy serves the bytes with Content-Disposition. */}
        <a
          href={`/api/download?url=${encodeURIComponent(resolveMediaUrl(item.src))}`}
          onClick={(e) => e.stopPropagation()}
          title="ดาวน์โหลดรูปนี้"
          className="flex h-9 w-9 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
        >
          <Download size={16} />
        </a>
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
        >
          <X size={16} />
        </button>
      </div>

      {index > 0 && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onIndexChange(index - 1)
          }}
          className="absolute left-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <ChevronLeft size={20} />
        </button>
      )}
      {index < items.length - 1 && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onIndexChange(index + 1)
          }}
          className="absolute right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <ChevronRight size={20} />
        </button>
      )}

      <div className="flex max-h-[90vh] max-w-[90vw] flex-col items-center gap-2" onClick={(e) => e.stopPropagation()}>
        <img src={item.src} alt={item.caption ?? ""} className="max-h-[80vh] max-w-[90vw] rounded-md object-contain" />
        {item.caption && <p className="text-sm text-white/80">{item.caption}</p>}
        {items.length > 1 && (
          <p className="text-xs text-white/50">
            {index + 1} / {items.length}
          </p>
        )}
      </div>
    </div>,
    document.body
  )
}
