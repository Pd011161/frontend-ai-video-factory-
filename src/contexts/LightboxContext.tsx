import { createContext, useContext } from "react"

export interface LightboxItem {
  src: string
  caption?: string
}

/** App-wide singleton, mirroring v1's ImageLightboxContext (frontend/src/contexts/index.ts) —
 * one modal mounted at App root instead of one per grid. v1's version only ever held a single
 * {src, alt}; v2 takes the whole gallery + a start index so the modal can offer prev/next between
 * shots (a real gap in v1 — closing and re-clicking a different thumbnail was the only way to
 * move between shots there). */
export type OpenLightbox = (items: LightboxItem[], startIndex: number) => void

export const LightboxContext = createContext<OpenLightbox | null>(null)

export function useLightbox(): OpenLightbox {
  const ctx = useContext(LightboxContext)
  return ctx ?? (() => {})
}
