import { useState } from "react"

/** Ported verbatim from v1's frontend/src/hooks/useCopy.ts. */
export function useCopy(text: string) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }
  return { copy, copied }
}
