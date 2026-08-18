import { useCallback, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useModal } from "@/hooks/useModal"
import { AlertTriangle, HelpCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface ConfirmChoice {
  /** What comes back from `await confirm(...)`. `null` is reserved for cancel. */
  value: string
  label: string
  variant?: "default" | "destructive" | "outline" | "secondary"
  /** Shown under the label — use it when two choices both act and the difference matters. */
  hint?: string
}

export interface ConfirmOptions {
  message: string
  /** Defaults to a single destructive "ลบ". Give explicit choices when the action is not a delete. */
  choices?: ConfirmChoice[]
  cancelLabel?: string
  /** Red icon + destructive framing. Defaults to true only for the built-in delete shape. */
  destructive?: boolean
}

interface Pending extends Required<Pick<ConfirmOptions, "message" | "choices" | "cancelLabel" | "destructive">> {
  resolve: (v: string | null) => void
}

const DELETE_CHOICE: ConfirmChoice[] = [{ value: "confirm", label: "ลบ", variant: "destructive" }]

/**
 * Promise-based replacement for window.confirm, in the app's own styling.
 *
 * Two things this has to get right that the previous version did not:
 *
 * 1. **The confirm button is not always "ลบ".** It used to be hardcoded, red icon and all, which
 *    made the hook unusable for anything but deletes — so the costly bulk actions in Steps 5 and 6
 *    fell back to `window.confirm`, where the only two buttons are OK and Cancel. Step 6's
 *    regenerate prompt needed THREE answers (redo everything / fill the gaps / do nothing) and got
 *    squeezed into two, leaving Cancel meaning "do the other expensive thing".
 *
 * 2. **Overlapping calls must not strand a promise.** The old code overwrote `resolveRef` on every
 *    call, so a second confirm opened while one was pending left the first `await` unsettled
 *    forever, hanging its caller mid-flight. A queue keeps each call's own resolver.
 *
 * Usage:
 *   const [confirm, dialog] = useConfirm()
 *   if (!(await confirm("ลบถาวร?"))) return                     // delete shape
 *   const pick = await confirm({ message, choices: [...] })     // multi-choice; null = cancelled
 */
export function useConfirm(): [
  (opts: string | ConfirmOptions) => Promise<string | null>,
  React.ReactNode,
] {
  const [pending, setPending] = useState<Pending | null>(null)
  const queue = useRef<Pending[]>([])

  const confirm = useCallback((opts: string | ConfirmOptions) => {
    const o: ConfirmOptions = typeof opts === "string" ? { message: opts } : opts
    return new Promise<string | null>((resolve) => {
      const entry: Pending = {
        message: o.message,
        choices: o.choices ?? DELETE_CHOICE,
        cancelLabel: o.cancelLabel ?? "ยกเลิก",
        destructive: o.destructive ?? !o.choices,
        resolve,
      }
      // Never drop a caller's resolver: if one is already on screen, wait behind it.
      setPending((cur) => {
        if (cur) {
          queue.current.push(entry)
          return cur
        }
        return entry
      })
    })
  }, [])

  const settle = (value: string | null) => {
    pending?.resolve(value)
    setPending(queue.current.shift() ?? null)
  }
  // useModal registers its close handler once per open; route it through a ref so it always
  // settles the dialog that is actually on screen.
  const settleRef = useRef(settle)
  settleRef.current = settle

  // Escape cancels — the other four overlays in this app already did, this one did not. Via
  // useModal so a confirm opened on top of a modal closes only itself, and so focus returns to
  // whatever opened it.
  const { ref, dialogProps } = useModal(() => settleRef.current(null), { enabled: !!pending })

  const dialog = pending
    ? createPortal(
        <div
          ref={ref}
          {...dialogProps}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => settle(null)}
        >
          <div
            className="mx-4 flex w-full max-w-md flex-col gap-4 rounded-xl border bg-card p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                  pending.destructive ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning"
                )}
              >
                {pending.destructive ? <AlertTriangle size={18} /> : <HelpCircle size={18} />}
              </span>
              <p className="whitespace-pre-line pt-1.5 text-sm leading-relaxed">{pending.message}</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => settle(null)}>
                {pending.cancelLabel}
              </Button>
              {pending.choices.map((c) => (
                <Button
                  key={c.value}
                  variant={c.variant ?? "default"}
                  size="sm"
                  className={cn(c.hint && "h-auto flex-col items-start gap-0.5 py-1.5 text-left")}
                  onClick={() => settle(c.value)}
                >
                  <span>{c.label}</span>
                  {c.hint && <span className="text-2xs font-normal opacity-80">{c.hint}</span>}
                </Button>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )
    : null

  return [confirm, dialog]
}
