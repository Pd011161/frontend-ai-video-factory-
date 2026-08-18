import { api, streamStep, type SseEvent } from "./client"
import type { DirectorMeta, DirectorPrompt, PromptTemplate } from "./types"

/** Director style guides extracted from a reference video — append-only history, same as v1.
 * Creation is a streamed extraction (fetches the video, watches it, then saves), so it's
 * exposed as an async generator like the pipeline steps rather than a single request/response. */
export const directorsApi = {
  create: (youtubeUrl: string, title?: string, signal?: AbortSignal): AsyncGenerator<SseEvent> =>
    streamStep("/directors", { youtube_url: youtubeUrl, title }, signal),

  list: () => api.get<DirectorMeta[]>("/directors"),

  get: (directorId: string) => api.get<DirectorPrompt>(`/directors/${encodeURIComponent(directorId)}`),

  delete: (directorId: string) => api.delete<{ status: string; id: string }>(`/directors/${encodeURIComponent(directorId)}`),
}

/** Per-prompt-template text overrides (config.yaml prompt constants). */
export const promptsApi = {
  list: () => api.get<PromptTemplate[]>("/prompts"),
  set: (name: string, text: string) =>
    api.post<{ name: string; text: string; is_overridden: boolean }>(`/prompts/${encodeURIComponent(name)}`, { text }),
  reset: (name: string) =>
    api.delete<{ name: string; text: string; is_overridden: boolean }>(`/prompts/${encodeURIComponent(name)}`),
}
