import { useContext, useState } from "react"
import { ChevronDown, ChevronUp, FileText } from "lucide-react"
import ReactMarkdown from "react-markdown"
import { EditContext, type EditPath } from "@/contexts/EditContext"
import { CopyBtn } from "@/components/CopyBtn"
import { SectionLabel } from "@/components/SectionLabel"

/** Ported from v1's frontend/src/components/script/SynthesisCard.tsx — markdown-rendered,
 * collapsible, copyable synthesis text with a raw-markdown edit mode. */
export function SynthesisCard({ content, path = ["synthesis"] }: { content: string; path?: EditPath }) {
  const [collapsed, setCollapsed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(content)
  const update = useContext(EditContext)
  const editable = update != null
  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-card/80">
        <div className="flex items-center gap-2">
          <FileText size={13} className="text-muted-foreground" />
          <SectionLabel>Synthesis</SectionLabel>
        </div>
        <div className="flex items-center gap-1">
          {editable && (
            <button
              onClick={() => {
                setDraft(content)
                setEditing((v) => !v)
              }}
              className="text-2xs px-2 py-0.5 rounded border text-muted-foreground hover:text-foreground transition-colors"
            >
              {editing ? "ดู" : "แก้ไข"}
            </button>
          )}
          <CopyBtn text={content} />
          <button
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? "กาง" : "พับ"}
            aria-label={collapsed ? "กาง Synthesis" : "พับ Synthesis"}
            className="p-1 text-muted-foreground hover:text-foreground transition-colors"
          >
            {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>
      </div>
      {!collapsed &&
        (editing && editable ? (
          <div className="p-4 space-y-1">
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                if (draft !== content) update?.(path, draft)
              }}
              spellCheck={false}
              className="w-full h-96 bg-background border rounded p-3 font-mono text-xs leading-relaxed outline-none resize-y"
            />
            <div className="text-2xs text-muted-foreground">แก้ markdown แล้วคลิกนอกช่อง หรือกด "ดู" เพื่อดูผลจัดเรียง</div>
          </div>
        ) : (
          <div
            className="p-5 prose prose-sm dark:prose-invert max-w-none
            prose-headings:font-semibold prose-headings:mt-5 prose-headings:mb-2
            prose-h2:text-base prose-h3:text-sm prose-p:my-2
            prose-li:my-0.5 prose-ol:my-1.5 prose-ul:my-1.5
            prose-code:bg-secondary prose-code:px-1 prose-code:rounded prose-code:text-xs
            prose-pre:bg-secondary prose-pre:p-3 prose-pre:rounded-lg prose-strong:font-semibold"
          >
            <ReactMarkdown>{content}</ReactMarkdown>
          </div>
        ))}
    </div>
  )
}
