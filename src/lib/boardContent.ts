import type { StoryboardDocument } from "@/lib/api"

/** The storyboard's SAVEABLE text, as a comparable string — "does this board differ from what the
 * server has?" answered without touching the network.
 *
 * ⚠ TWIN LOGIC: mirrors `_storyboard_content` in backend/app/api/routes.py, which is what
 * PUT /runs/{id}/storyboard dedupes on. Add a field to one and it belongs in the other, or the two
 * disagree about whether an edit exists.
 *
 * Everything the save does NOT persist is deliberately absent — shot_id, generated_img,
 * generated_video, image_plan, omni_chain. Steps 4-6 rebuild their local board object on every
 * prop sync and on every finished render, so an identity comparison (`board !== storyboard`) was
 * permanently true: all three showed "มีการแก้ไขที่ยังไม่บันทึก" on a board nobody had edited, and
 * saving it changed nothing, which is what made the button look broken. */
export function boardContent(doc: StoryboardDocument | null | undefined): string {
  if (!doc) return ""
  return JSON.stringify({
    title: doc.title,
    ingredients: doc.ingredients ?? [],
    equipment: doc.equipment ?? [],
    production: doc.production ?? {},
    scenes: (doc.scenes ?? []).map((sc) => ({
      scene_id: sc.scene_id,
      name: sc.name,
      transition_in: sc.transition_in,
      music: sc.music,
      shots: (sc.shots ?? []).map((sh) => ({
        no: sh.no,
        time: sh.time,
        motion_description: sh.motion_description,
        voice_over: sh.voice_over,
        on_screen_text: sh.on_screen_text,
        key_message: sh.key_message,
        shot_kind: sh.shot_kind,
        join_with_prev: sh.join_with_prev,
        screen_direction: sh.screen_direction,
        prompt_img: sh.prompt_img,
        prompt_full: sh.prompt_full,
        dish_state: sh.dish_state,
        prompt_video: sh.prompt_video,
        target_seconds: sh.target_seconds,
        speed: sh.speed,
        ken_burns: sh.ken_burns,
        ingredient_refs: sh.ingredient_refs ?? [],
        equipment_refs: sh.equipment_refs ?? [],
        image_subjects: sh.image_subjects ?? [],
      })),
    })),
  })
}
