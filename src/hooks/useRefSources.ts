import { useEffect, useMemo, useState } from "react"
import { activeConfigApi, menusApi, type StoryboardDocument } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import type { GeneratedRefItem } from "@/components/RefPickerModal"

/** The two pools of already-existing images a ref picker can offer: every shot that has been
 * rendered, and the active Menu's subject photos (v1's "+ Config" source).
 *
 * ⚠ TWIN LOGIC: Step4Images builds the same two lists inline. Not shared with it because Step 4
 * sorts its gallery by relevance to the shot being edited before showing it, while Steps 5 and 6
 * offer it flat — the fetching is the only part that is genuinely identical, and it is small.
 */
export function useRefSources(doc: StoryboardDocument | null | undefined) {
  const { run } = useRun()
  const [menuRefs, setMenuRefs] = useState<{ url: string; label: string }[]>([])

  useEffect(() => {
    if (!run?.id) return setMenuRefs([])
    let alive = true
    activeConfigApi
      .get(run.id)
      .then((cfg) => (cfg.menu_id ? menusApi.get(cfg.menu_id) : null))
      .then((m) => {
        if (alive) setMenuRefs((m?.subject_refs ?? []).filter((r) => r.image).map((r) => ({ url: r.image, label: r.name })))
      })
      .catch(() => { if (alive) setMenuRefs([]) })
    return () => { alive = false }
  }, [run?.id])

  const generatedGallery: GeneratedRefItem[] = useMemo(
    () =>
      (doc?.scenes ?? []).flatMap((sc) =>
        sc.shots
          .filter((s) => s.generated_img)
          .map((s) => ({
            sceneId: sc.scene_id,
            no: s.no,
            url: s.generated_img,
            label: s.ingredient_refs[0] || s.equipment_refs[0] || `${sc.scene_id} No.${s.no}`,
            ingredientRefs: s.ingredient_refs,
            equipmentRefs: s.equipment_refs,
          }))
      ),
    [doc]
  )

  return { generatedGallery, menuRefs }
}
