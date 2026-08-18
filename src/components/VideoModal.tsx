import { createPortal } from "react-dom"
import { Download, Maximize2, X } from "lucide-react"
import { useModal } from "@/hooks/useModal"

/** Ported from v1's VideoModal.tsx + ExpandVideoBtn — full-screen video preview, portal-mounted
 * (each caller owns its own open/close state, unlike ImageLightbox's app-root singleton — same
 * split v1 used, since only one video plays at a time per shot card anyway). */
export function VideoModal({ src, onClose }: { src: string; onClose: () => void }) {
  const { ref, dialogProps } = useModal(onClose, { label: "Video Preview" })

  return createPortal(
    <div
      ref={ref}
      {...dialogProps}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <div className="flex w-full max-w-3xl flex-col gap-2 px-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between text-white">
          <span className="text-sm font-medium">Video Preview</span>
          <div className="flex gap-2">
            {/* Same same-origin proxy the image lightbox and the shot card use: a browser ignores
                `download` on a cross-origin S3 link, so the bytes have to come from our own origin
                with Content-Disposition. Callers already pass a resolved media url, which is what
                the route's allow-list accepts. */}
            <a
              href={`/api/download?url=${encodeURIComponent(src)}`}
              onClick={(e) => e.stopPropagation()}
              title="บันทึกคลิปนี้ลงเครื่อง"
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 hover:bg-white/20"
            >
              <Download size={16} />
            </a>
            <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 hover:bg-white/20">
              <X size={16} />
            </button>
          </div>
        </div>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video src={src} controls autoPlay className="max-h-[80vh] w-full rounded-md" />
      </div>
    </div>,
    document.body
  )
}

export function ExpandVideoBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="ขยายเต็มจอ"
      className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-black/50 text-white hover:bg-black/70"
    >
      <Maximize2 size={13} />
    </button>
  )
}
