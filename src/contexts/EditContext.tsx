import { createContext } from "react"
import type { EditPath } from "@/lib/editPath"

/** Ported from v1's frontend/src/contexts/index.ts — a generic "set this path in the current
 * step's result to this value" callback, provided by JsonPanel so every EditableText/SourcesPanel/
 * SynthesisCard/etc. nested inside it can click-to-edit without each needing its own wiring back
 * to the parent step. `null` (no provider) means read-only. */
export const EditContext = createContext<((path: EditPath, value: any) => void) | null>(null)

export type { EditPath }
