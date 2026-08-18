import { useContext, useState } from "react"
import { EditContext, type EditPath } from "@/contexts/EditContext"
import { cn } from "@/lib/utils"

/** Ported from v1's frontend/src/components/shared/EditableText.tsx — click (or Enter) any field
 * wrapped in this to edit it in place; falls back to plain read-only text when there's no
 * EditContext.Provider above it (e.g. before a document exists yet). */
export function EditableText({
  value,
  path,
  multiline,
  number,
  className,
  onCommit,
}: {
  value: string
  path: EditPath
  multiline?: boolean
  number?: boolean
  className?: string
  /** Fired alongside the EditContext update when an edit is committed (blur / Enter) — for fields
   * that also persist per-field to the server (e.g. prompt_video's PUT /shots/{id}/prompt_video). */
  onCommit?: (value: string) => void
}) {
  const update = useContext(EditContext)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  if (!update) return <>{value}</>

  if (!editing) {
    const startEdit = () => {
      setDraft(value)
      setEditing(true)
    }
    return (
      <span
        onClick={startEdit}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            startEdit()
          }
        }}
        role="button"
        tabIndex={0}
        title="คลิกเพื่อแก้ (หรือกด Enter)"
        aria-label={`แก้ไข: ${value || "ว่าง"}`}
        className={cn(
          "cursor-text rounded px-0.5 -mx-0.5 hover:bg-warning/15 focus-visible:ring-2 focus-visible:ring-warning/50 focus-visible:outline-none transition-colors",
          className
        )}
      >
        {value !== "" && value != null ? value : <span className="text-muted-foreground/50 italic">— ว่าง —</span>}
      </span>
    )
  }

  const commit = () => {
    setEditing(false)
    if (draft !== value) {
      update(path, number ? Number(draft) || 0 : draft)
      onCommit?.(draft)
    }
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setEditing(false)
    else if (e.key === "Enter" && (!multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      commit()
    }
  }
  const cls = cn("w-full bg-background border border-warning rounded px-1.5 py-1 outline-none ring-2 ring-warning/30", className)
  return multiline ? (
    <textarea
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKey}
      rows={Math.min(10, Math.max(2, draft.split("\n").length))}
      className={cn(cls, "resize-y leading-relaxed")}
    />
  ) : (
    <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={onKey} className={cls} />
  )
}
