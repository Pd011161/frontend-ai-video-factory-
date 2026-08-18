import { createContext, useContext } from "react"
import type { VideoPromptGenApi } from "@/contexts/VideoPromptGenContext"

/** Per-shot "↻ Prompt" for prompt_IMG, the twin of VideoPromptGenContext. Same shape exactly
 * (generate → the new prompt string, status, stop), so it reuses that interface rather than
 * declaring an identical one — only the context object differs, so a step can provide one, the
 * other, or both. Step 3 and Step 4 both provide it; Step 5/6 render the same card without it and
 * the button simply doesn't appear. */
export type ImagePromptGenApi = VideoPromptGenApi

export const ImagePromptGenContext = createContext<ImagePromptGenApi | null>(null)

export function useImagePromptGen(): ImagePromptGenApi | null {
  return useContext(ImagePromptGenContext)
}
