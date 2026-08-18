import { useEffect, useRef } from "react"

/** Everything the five portal overlays in this app were each half-doing by hand.
 *
 * They all had Escape and a scroll lock. What none of them had:
 *
 * - **Escape stacking.** Every overlay listened on `window`, so opening the lightbox from inside
 *   RegionEditModal and pressing Escape closed BOTH — there was no notion of "topmost". A module
 *   level stack fixes that: only the last one mounted answers.
 * - **Focus trap.** Tab walked straight out of the dialog and into the page behind it, which for a
 *   keyboard user means the modal is not modal.
 * - **Focus restore.** Closing dropped focus to `<body>`, so the next Tab restarted from the top of
 *   the app instead of the control you opened the dialog from.
 * - **`role="dialog"`.** Spread `dialogProps` on the overlay element to announce it as one.
 *
 * Usage:
 *   const { ref, dialogProps } = useModal(onClose)
 *   return createPortal(<div ref={ref} {...dialogProps} onClick={onClose}>…</div>, document.body)
 */

/** Innermost overlay last. Only its handler runs on Escape. */
const stack: Array<() => void> = []

let listening = false

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape" || stack.length === 0) return
  e.stopPropagation()
  stack[stack.length - 1]()
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** @param options.enabled pass `false` while the overlay is closed — for callers like RunPicker that
 * keep their open/closed state in the same component instead of mounting a separate one. */
export function useModal(onClose: () => void, options: { label?: string; enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true
  const ref = useRef<HTMLDivElement>(null)
  // Read through a ref so a caller passing an inline arrow doesn't re-register the whole effect
  // (and re-order the stack) on every render.
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  // Captured during RENDER, not in the effect: by the time effects run the overlay's DOM is already
  // in the page and an autoFocus inside it (RunPicker's search box) has taken focus — so the effect
  // would "restore" to a node that is about to be removed. The render phase still sees the control
  // the user actually opened the dialog from.
  const restoreRef = useRef<HTMLElement | null>(null)
  const wasEnabled = useRef(false)
  if (enabled && !wasEnabled.current) restoreRef.current = document.activeElement as HTMLElement | null
  wasEnabled.current = enabled

  useEffect(() => {
    if (!enabled) return
    const restoreTo = restoreRef.current
    const close = () => closeRef.current()
    stack.push(close)
    if (!listening) {
      window.addEventListener("keydown", onKeyDown)
      listening = true
    }

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    // Move focus in, so the first Tab lands inside the dialog rather than back in the page.
    const first = ref.current?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? ref.current)?.focus()

    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !ref.current) return
      if (stack[stack.length - 1] !== close) return // an inner overlay owns the trap
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null
      )
      if (items.length === 0) return
      const edge = e.shiftKey ? items[0] : items[items.length - 1]
      if (document.activeElement === edge || !ref.current.contains(document.activeElement)) {
        e.preventDefault()
        ;(e.shiftKey ? items[items.length - 1] : items[0]).focus()
      }
    }
    window.addEventListener("keydown", onTab)

    return () => {
      stack.splice(stack.indexOf(close), 1)
      window.removeEventListener("keydown", onTab)
      // Only the outermost overlay restores the page scroll — an inner one closing must not.
      if (stack.length === 0) {
        document.body.style.overflow = prevOverflow
        window.removeEventListener("keydown", onKeyDown)
        listening = false
      }
      // Deferred: this cleanup runs BEFORE React removes the overlay's nodes, so restoring here
      // synchronously is undone a moment later when the still-focused node leaves the DOM and the
      // browser resets focus to <body> (measured — that is exactly what happened). The `=== body`
      // guard means we never steal focus from whatever legitimately took it.
      setTimeout(() => {
        if (document.activeElement === document.body) restoreTo?.focus?.()
      }, 0)
    }
  }, [enabled])

  return {
    ref,
    dialogProps: {
      role: "dialog" as const,
      "aria-modal": true,
      "aria-label": options.label,
      tabIndex: -1,
    },
  }
}
