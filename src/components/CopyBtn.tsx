import { Copy } from "lucide-react"
import { useCopy } from "@/hooks/useCopy"

/** Ported verbatim from v1's frontend/src/components/shared/CopyBtn.tsx. */
export function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const { copy, copied } = useCopy(text)
  return (
    <button
      onClick={copy}
      className="flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-secondary transition-colors"
    >
      <Copy size={11} />
      {copied ? "Copied!" : label}
    </button>
  )
}
