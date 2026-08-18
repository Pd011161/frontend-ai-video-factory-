import { api } from "./client"
import type { Brand, BrandScene, BrandSummary } from "./types"

/** Named groups of scene reference images (kitchen/background), picked per shot.
 * Mirrors app/repositories/brand_repo.py's method names 1:1. */
export const brandsApi = {
  list: () => api.get<{ brands: BrandSummary[] }>("/brands").then((r) => r.brands),

  create: (name: string) => api.post<{ brand: Brand }>("/brands", undefined, { name }).then((r) => r.brand),

  get: (brandId: string) => api.get<{ brand: Brand }>(`/brands/${encodeURIComponent(brandId)}`).then((r) => r.brand),

  update: (brandId: string, fields: Partial<Omit<Brand, "id" | "scenes">>) =>
    api.put<{ brand: Brand }>(`/brands/${encodeURIComponent(brandId)}`, fields).then((r) => r.brand),

  delete: (brandId: string) => api.delete<{ deleted: boolean }>(`/brands/${encodeURIComponent(brandId)}`).then((r) => r.deleted),

  /** `image` is optional raw bytes (e.g. a File/Blob) — omit to add a scene with no photo yet.
   * `desc` = WHEN to pick this scene (the shot classifier reads it).
   * `layout` = HOW it is composed — camera angle, fore/background, where the host belongs (the
   * image-prompt author reads it; it is text-only and never sees the scene photo). */
  addScene: (brandId: string, opts: { name: string; desc?: string; layout?: string; default?: boolean; image?: Blob }) => {
    const query = { name: opts.name, desc: opts.desc ?? "", layout: opts.layout ?? "", default: opts.default ?? false }
    if (opts.image) {
      return api
        .postBinary<{ scene: BrandScene }>(
          `/brands/${encodeURIComponent(brandId)}/scenes`,
          opts.image,
          opts.image.type || "application/octet-stream",
          query
        )
        .then((r) => r.scene)
    }
    return api.post<{ scene: BrandScene }>(`/brands/${encodeURIComponent(brandId)}/scenes`, undefined, query).then((r) => r.scene)
  },

  /** Edit an existing scene's text (name / desc / layout). Image and default flag have their own calls. */
  updateScene: (brandId: string, sceneId: number, fields: { name?: string; desc?: string; layout?: string }) =>
    api.put<{ scene: BrandScene }>(`/brands/${encodeURIComponent(brandId)}/scenes/${sceneId}`, fields).then((r) => r.scene),

  /** Draft this scene's `layout` from its reference photo. Returns the text only — the caller shows
   * it for review and calls updateScene to save, so a bad draft can't overwrite a good one. */
  describeScene: (brandId: string, sceneId: number) =>
    api
      .post<{ scene_id: number; layout: string }>(`/brands/${encodeURIComponent(brandId)}/scenes/${sceneId}/describe`)
      .then((r) => r.layout),

  setDefaultScene: (brandId: string, sceneId: number) =>
    api.post<{ ok: boolean }>(`/brands/${encodeURIComponent(brandId)}/scenes/${sceneId}/default`).then((r) => r.ok),

  deleteScene: (brandId: string, sceneId: number) =>
    api.delete<{ deleted: boolean }>(`/brands/${encodeURIComponent(brandId)}/scenes/${sceneId}`).then((r) => r.deleted),
}
