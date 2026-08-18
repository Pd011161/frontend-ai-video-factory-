import type { ReactNode } from "react"
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react"
import type { StepState } from "@/hooks/useStepStream"

export function RunStatus({ s }: { s: StepState }) {
  if (!s.loading && !s.statusLine) return null
  return (
    // aria-live: this is the only place a long generation reports "where it is now". A spinner is
    // invisible to a screen reader, so without this the app went silent for minutes at a time.
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-live="polite">
      {s.loading && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
      {s.statusLine}
    </div>
  )
}

export function ProgressLines({ s }: { s: StepState }) {
  if (s.progressLines.length === 0) return null
  return (
    // Only newly appended lines are announced, which is what a progress feed should do — the
    // whole list is not re-read on every append.
    <div className="flex flex-col gap-0.5" aria-live="polite">
      {s.progressLines.map((line, i) => (
        <div className="text-xs text-muted-foreground" key={i}>
          {line}
        </div>
      ))}
    </div>
  )
}

export function ErrorBox({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive ${className}`}
    >
      <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

/** Inline sibling of ErrorBox, for failures that belong to a single field or card.
 *
 * The bordered box is right for "this step failed" but wrecks the layout inside a dense shot card,
 * which is why eight sites hand-rolled a bare `<p className="text-2xs text-destructive">` at three
 * different sizes and none of them announced. Same meaning, same colour, one size — and `role`
 * makes it reach a screen reader like ErrorBox does. */
export function ErrorText({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={`text-xs text-destructive ${className}`}>
      {children}
    </p>
  )
}

export function DoneBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
      <CheckCircle2 size={15} className="shrink-0" />
      <span>{children}</span>
    </div>
  )
}

export function JsonView({ value }: { value: unknown }) {
  return (
    <pre className="max-h-80 overflow-auto rounded-md border bg-muted/40 p-3 text-xs whitespace-pre-wrap break-words">
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}
