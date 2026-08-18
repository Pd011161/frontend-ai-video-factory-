export type EditPath = (string | number)[]

/** Immutable set-at-path on plain JSON (objects/arrays). Ported verbatim from v1's
 * frontend/src/lib/editPath.ts — backs the click-to-edit fields throughout the pipeline steps. */
export function setAtPath(obj: any, path: EditPath, value: any): any {
  if (path.length === 0) return value
  const [k, ...rest] = path
  const clone: any = Array.isArray(obj) ? [...obj] : { ...(obj ?? {}) }
  clone[k] = setAtPath(obj?.[k], rest, value)
  return clone
}
