import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AlertTriangle, Check, Info, X } from "lucide-react"
import { cn } from "@/lib/utils"

/** Transient feedback for something that already happened.
 *
 * `ErrorBox` covers failures that belong to a place on the page — a step's own error, a panel's
 * load failure — but an async action fired from a button has nowhere to put one, which is why
 * JsonPanel's PDF export reached for a native `alert()`. This is that missing slot: it never
 * blocks, it never asks a question, and it disappears on its own.
 *
 * For anything the user must ANSWER, use `useConfirm` instead. */

export type ToastKind = "success" | "error" | "info"

interface Toast {
  id: number
  kind: ToastKind
  message: string
}

const ToastCtx = createContext<((message: string, kind?: ToastKind) => void) | null>(null)

const STYLE: Record<ToastKind, { cls: string; icon: ReactNode }> = {
  success: { cls: "border-success/40 bg-success/10 text-success", icon: <Check size={14} /> },
  error: { cls: "border-destructive/40 bg-destructive/10 text-destructive", icon: <AlertTriangle size={14} /> },
  info: { cls: "border-info/40 bg-info/10 text-info", icon: <Info size={14} /> },
}

const DISMISS_MS = 5000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback(
    (message: string, kind: ToastKind = "error") => {
      const id = nextId.current++
      setToasts((t) => [...t, { id, kind, message }])
      setTimeout(() => dismiss(id), DISMISS_MS)
    },
    [dismiss]
  )

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {createPortal(
        // aria-live so a failure is announced, not just drawn — the rest of this app announces
        // nothing at all, which for a long-running streaming tool is the bigger gap.
        <div
          className="pointer-events-none fixed bottom-4 right-4 z-[200] flex flex-col gap-2"
          aria-live="polite"
          aria-atomic="false"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                "pointer-events-auto flex max-w-sm items-start gap-2 rounded-lg border px-3 py-2 text-xs shadow-lg backdrop-blur",
                STYLE[t.kind].cls
              )}
            >
              <span className="mt-0.5 shrink-0">{STYLE[t.kind].icon}</span>
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                onClick={() => dismiss(t.id)}
                aria-label="ปิดข้อความนี้"
                className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </ToastCtx.Provider>
  )
}

/** No-ops outside a provider, so a component can call it without knowing where it is mounted. */
export function useToast() {
  return useContext(ToastCtx) ?? (() => {})
}
