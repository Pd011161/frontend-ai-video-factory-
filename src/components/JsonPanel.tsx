import { useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronUp, Download, FileText, Loader2, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EditContext } from "@/contexts/EditContext"
import type { EditPath } from "@/lib/editPath"
import { setAtPath } from "@/lib/editPath"
import { download } from "@/lib/download"
import { useToast } from "@/contexts/ToastContext"
import { mediaApi } from "@/lib/api"
import { SectionLabel } from "@/components/SectionLabel"

/** Ported from v1's frontend/src/components/shared/JsonPanel.tsx — wraps a step's structured
 * result view (passed as `children`) with an EditContext.Provider so every EditableText/
 * SourcesPanel/SynthesisCard nested inside can click-to-edit, plus a collapsed "Advanced /
 * Download" accordion (JSON/HTML/PDF download, live HTML preview, raw JSON editor) underneath —
 * so v2's steps stop dead-ending on a raw `<JsonView>` dump and instead show the real UI with a
 * JSON escape hatch tucked away, exactly like v1.
 *
 * v1 dispatched on a `kind: ExportKind` string to one shared `exportHtml()`; v2 already has
 * separately-typed `exportResearchHtml`/`exportScriptHtml`/`exportStoryboardHtml` per document
 * type, so this takes the resolved `getHtml(data)` function directly instead. */
export function JsonPanel<T>({
  result,
  filename,
  getHtml,
  children,
  onChange,
}: {
  result: T
  filename: string
  getHtml: (data: T) => Promise<string>
  children: (data: T) => React.ReactNode
  onChange?: (data: T) => void
}) {
  const [text, setText] = useState(() => JSON.stringify(result, null, 2))
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [htmlOpen, setHtmlOpen] = useState(false)
  const [htmlBusy, setHtmlBusy] = useState(false)
  const [htmlPreview, setHtmlPreview] = useState("")
  useEffect(() => setText(JSON.stringify(result, null, 2)), [result])

  const parsed = useMemo(() => {
    try {
      return { ok: true as const, data: JSON.parse(text) as T }
    } catch (e) {
      return { ok: false as const, err: String(e) }
    }
  }, [text])

  const data = parsed.ok ? parsed.data : result

  const dlJson = () => {
    if (!parsed.ok) return
    download(`${filename}.json`, JSON.stringify(parsed.data, null, 2), "application/json")
  }
  const buildHtml = async () => (parsed.ok ? getHtml(parsed.data) : "")
  const dlHtml = async () => {
    if (!parsed.ok) return
    setBusy(true)
    try {
      download(`${filename}.html`, await buildHtml(), "text/html")
    } finally {
      setBusy(false)
    }
  }
  const dlPdf = async () => {
    if (!parsed.ok) return
    setBusy(true)
    try {
      const html = await buildHtml()
      const blob = await mediaApi.exportPdf(html, filename)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${filename}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      toast("สร้าง PDF ไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }
  const refreshHtmlPreview = async () => {
    if (!parsed.ok) return
    setHtmlBusy(true)
    try {
      setHtmlPreview(await buildHtml())
    } finally {
      setHtmlBusy(false)
    }
  }
  const toggleHtmlPreview = async () => {
    const next = !htmlOpen
    setHtmlOpen(next)
    if (next) await refreshHtmlPreview()
  }

  const applyEdit = (path: EditPath, value: any) => {
    if (parsed.ok) {
      const next = setAtPath(parsed.data, path, value)
      setText(JSON.stringify(next, null, 2))
      onChange?.(next)
    }
  }

  return (
    <div className="space-y-3">
      <EditContext.Provider value={applyEdit}>
        <div>{children(data)}</div>
      </EditContext.Provider>

      <div className="rounded-xl border bg-card/40 overflow-hidden">
        <button
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-secondary/30 transition-colors"
        >
          <div className="flex items-center gap-2">
            <SectionLabel>Advanced / Download</SectionLabel>
            {!parsed.ok && <span className="text-2xs text-destructive">Invalid JSON — fix before downloading</span>}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-2xs text-muted-foreground font-mono">JSON · HTML · PDF</span>
            {open ? <ChevronUp size={13} className="text-muted-foreground" /> : <ChevronDown size={13} className="text-muted-foreground" />}
          </div>
        </button>

        {open && (
          <div className="p-4 border-t space-y-4 bg-background/20">
            <div className="flex items-center gap-2 flex-wrap">
              <Button onClick={dlJson} disabled={!parsed.ok} className="h-9 gap-1.5">
                <Download size={14} /> Download JSON
              </Button>
              <Button onClick={dlHtml} disabled={!parsed.ok || busy} variant="secondary" className="h-9 gap-1.5">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download HTML
              </Button>
              <Button onClick={dlPdf} disabled={!parsed.ok || busy} variant="secondary" className="h-9 gap-1.5">
                <FileText size={14} /> Save PDF
              </Button>
              <Button onClick={toggleHtmlPreview} disabled={!parsed.ok} variant="ghost" className="h-9 gap-1.5 border">
                <FileText size={14} /> {htmlOpen ? "Hide preview" : "Preview HTML"}
              </Button>
              <span className="text-2xs text-muted-foreground">
                JSON = input for the next step · HTML = shareable review file · PDF = print/save a paper copy
              </span>
            </div>

            {htmlOpen && (
              <div className="rounded-xl border bg-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b">
                  <SectionLabel>HTML Preview</SectionLabel>
                  <Button onClick={refreshHtmlPreview} disabled={!parsed.ok || htmlBusy} variant="ghost" className="h-7 gap-1.5 text-2xs">
                    {htmlBusy ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Refresh preview
                  </Button>
                </div>
                <iframe title="html-preview" srcDoc={htmlPreview} className="w-full h-[600px] bg-white" />
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t">
              <SectionLabel>Raw JSON Editor</SectionLabel>
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  try {
                    onChange?.(JSON.parse(e.target.value))
                  } catch {
                    /* invalid mid-edit — skip */
                  }
                }}
                spellCheck={false}
                className="w-full h-80 border rounded-lg bg-background p-3 font-mono text-xs leading-relaxed outline-none resize-y"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
