/** Ported (fmtMMSS only, so far) from v1's frontend/src/lib/format.ts. */
export const fmtMMSS = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
