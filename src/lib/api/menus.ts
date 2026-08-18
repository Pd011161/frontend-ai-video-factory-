import { api } from "./client"
import type { Menu, MenuSummary, SubjectRef, SubjectRefKind } from "./types"

/** Named groups of ingredient/equipment reference images.
 * Mirrors app/repositories/menu_repo.py's method names 1:1. */
export const menusApi = {
  list: () => api.get<{ menus: MenuSummary[] }>("/menus").then((r) => r.menus),

  create: (name: string) => api.post<{ menu: Menu }>("/menus", undefined, { name }).then((r) => r.menu),

  get: (menuId: string) => api.get<{ menu: Menu }>(`/menus/${encodeURIComponent(menuId)}`).then((r) => r.menu),

  update: (menuId: string, name: string) =>
    api.put<{ menu: Menu }>(`/menus/${encodeURIComponent(menuId)}`, { name }).then((r) => r.menu),

  delete: (menuId: string) => api.delete<{ deleted: boolean }>(`/menus/${encodeURIComponent(menuId)}`).then((r) => r.deleted),

  /** `image` is optional raw bytes — omit to add a subject ref with no photo yet. */
  addSubjectRef: (menuId: string, opts: { name: string; kind?: SubjectRefKind; image?: Blob }) => {
    const query = { name: opts.name, kind: opts.kind ?? "ingredient" }
    if (opts.image) {
      return api
        .postBinary<{ subject_ref: SubjectRef }>(
          `/menus/${encodeURIComponent(menuId)}/subjects`,
          opts.image,
          opts.image.type || "application/octet-stream",
          query
        )
        .then((r) => r.subject_ref)
    }
    return api.post<{ subject_ref: SubjectRef }>(`/menus/${encodeURIComponent(menuId)}/subjects`, undefined, query).then((r) => r.subject_ref)
  },

  deleteSubjectRef: (menuId: string, refId: number) =>
    api.delete<{ deleted: boolean }>(`/menus/${encodeURIComponent(menuId)}/subjects/${refId}`).then((r) => r.deleted),

  /** Attach or replace an existing subject's photo. The stored url does not change (same S3 key),
   * so the caller must cache-bust its <img>. */
  setSubjectImage: (menuId: string, refId: number, image: Blob) =>
    api
      .postBinary<{ subject_ref: SubjectRef }>(
        `/menus/${encodeURIComponent(menuId)}/subjects/${refId}/image`,
        image,
        image.type || "application/octet-stream"
      )
      .then((r) => r.subject_ref),

  /** Drop the photo, keep the subject. */
  clearSubjectImage: (menuId: string, refId: number) =>
    api.delete<{ subject_ref: SubjectRef }>(`/menus/${encodeURIComponent(menuId)}/subjects/${refId}/image`).then((r) => r.subject_ref),

  /** Build a config menu (one subject per ingredient/equipment) from an uploaded ScriptDocument
   * JSON file — the menu name is the uploaded filename. */
  createFromScriptUpload: (name: string, scriptDoc: Record<string, unknown>) =>
    api.post<{ menu: Menu; n_ingredients: number; n_equipment: number }>(
      "/menus/from_script_upload",
      scriptDoc,
      { name }
    ),

  /** For each subject ref without a photo, try to pull one from the configured S3 refs bucket. */
  pullFromS3: (menuId: string) =>
    api.post<{ filled: number; blank: number[]; menu: Menu }>(`/menus/${encodeURIComponent(menuId)}/pull_s3`),
}
