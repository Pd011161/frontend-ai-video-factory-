import type { StoryboardDocument } from "@/lib/api"

/** Ported from v1's frontend/src/lib/runtime-estimate.ts — estimated runtime: a standalone shot
 * ≈ 6s clip; a continuous run of ≥2 renders as one extension take (opening 6s + ~7s per extra
 * shot). Mirrors the backend timeline (an estimate, not exact — interpolation/use_last_frame=8s
 * isn't known here; ffprobe after render gives the truth). */
export function estRuntimeSec(doc: StoryboardDocument): number {
  const CLIP = 6
  const EXT = 7
  const MIN_CHAIN = 2
  let t = 0
  for (const sc of doc.scenes) {
    const sh = sc.shots
    for (let i = 0; i < sh.length; ) {
      let j = i + 1
      while (j < sh.length && sh[j].join_with_prev === "continuous") j++
      const chained = j - i >= MIN_CHAIN
      for (let k = i; k < j; k++) t += k === i || !chained ? CLIP : EXT
      i = j
    }
  }
  return t
}
