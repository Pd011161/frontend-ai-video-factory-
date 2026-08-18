import { api, apiOrigin } from "./client"
import type { CharacterVoice } from "./media"

/** A host: reference photo + who they are + how they sound. One is picked per run
 * (`Run.character_id`); a run that never picked uses whichever is `default`.
 * Mirrors app/repositories/character_repo.py's method names, same as brands.ts does for brands. */

export interface Character {
  id: string
  name: string
  description: string
  /** The reference photo's URL (S3 or /api/media/...); "" until one is uploaded. */
  image: string
  voice: Partial<CharacterVoice>
  /** True for the one runs fall back to when they have not chosen. Exactly one is true. */
  default: boolean
}

export const charactersApi = {
  list: () => api.get<{ characters: Character[] }>("/characters").then((r) => r.characters),

  create: (name: string) =>
    api.post<{ character: Character }>("/characters", undefined, { name }).then((r) => r.character),

  get: (id: string) =>
    api.get<{ character: Character }>(`/characters/${encodeURIComponent(id)}`).then((r) => r.character),

  /** Send only what changed — name/description and/or the whole `voice` object. */
  update: (id: string, fields: { name?: string; description?: string; voice?: CharacterVoice }) =>
    api.put<{ character: Character }>(`/characters/${encodeURIComponent(id)}`, fields).then((r) => r.character),

  delete: (id: string) =>
    api.delete<{ deleted: boolean }>(`/characters/${encodeURIComponent(id)}`).then((r) => r.deleted),

  uploadImage: (id: string, image: Blob) =>
    api
      .postBinary<{ character: Character }>(
        `/characters/${encodeURIComponent(id)}/image`,
        image,
        image.type || "application/octet-stream"
      )
      .then((r) => r.character),

  setDefault: (id: string) =>
    api.post<{ ok: boolean }>(`/characters/${encodeURIComponent(id)}/default`).then((r) => r.ok),

  /** Stable URL for an <img>; append a cache-buster after re-uploading (the key is reused). */
  previewUrl: (id: string) => `${apiOrigin()}/api/characters/${encodeURIComponent(id)}/preview`,

  /** The character a run will actually be made with — its own, or the default one. Every read-only
   * preview in the pipeline uses this: `/refs/character/preview` resolves per run only while a
   * pipeline step is running, so a plain browser GET there would always show the default. */
  forRun: (runId: string) =>
    api
      .get<{ character: Character | null }>(`/runs/${encodeURIComponent(runId)}/character`)
      .then((r) => r.character),
}
