import { useState } from "react"
import { FileDown } from "lucide-react"
import { ApiError, mediaApi } from "@/lib/api"
import { ErrorBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** Replaces v1's JsonPanel export button — renders `getHtml()` (a self-contained, image-inlined
 * export doc from src/lib/htmlExport.ts) to a PDF via the backend's WeasyPrint endpoint and
 * downloads it. */
export function ExportPdfButton({ getHtml, filename }: { getHtml: () => Promise<string>; filename: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const go = async () => {
    setBusy(true)
    setError("")
    try {
      const html = await getHtml()
      const pdf = await mediaApi.exportPdf(html, filename)
      downloadBlob(pdf, `${filename}.pdf`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Export failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" size="sm" onClick={go} disabled={busy} className="self-start">
        <FileDown size={14} />
        {busy ? "กำลังสร้าง PDF..." : "Export PDF"}
      </Button>
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  )
}
