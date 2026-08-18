import { createContext, useContext } from "react"
import type { StoryboardShot } from "@/lib/api"

/** Ported from v1's VideoPromptGenContext — lets StoryboardShotCard's Prompt Video row offer a
 * per-shot "↻ Prompt" regenerate (mirroring the per-shot image-prompt regen pattern) without
 * every step that reuses StoryboardShotCard needing to know about it. Only Step 5 (Video Prompts)
 * provides this; Step 3 (plain storyboard text) and Step 4 (images) render the same card without
 * a provider, so the button simply doesn't appear there. */
export interface VideoPromptGenState {
  loading: boolean
  error: string
}

export interface VideoPromptGenApi {
  generate: (shot: StoryboardShot, sceneId: string) => Promise<string | null>
  status: (sceneId: string, no: number) => VideoPromptGenState | undefined
  stop: (sceneId: string, no: number) => void
}

export const VideoPromptGenContext = createContext<VideoPromptGenApi | null>(null)

export function useVideoPromptGen(): VideoPromptGenApi | null {
  return useContext(VideoPromptGenContext)
}
