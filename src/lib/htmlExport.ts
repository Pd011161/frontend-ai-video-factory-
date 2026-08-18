/**
 * Standalone HTML export — a self-contained review file a person can open in any browser
 * without running the app, and the source `mediaApi.exportPdf()` renders to a downloadable PDF.
 * Ported from v1's frontend/src/htmlExport.ts; the one real difference is that v2's frontend and
 * backend are separate origins, so a `generated_img`/`generated_video` value that's a
 * backend-relative path (e.g. `/api/media/...`) must be resolved to the backend's origin before
 * fetching it for inlining — v1 could assume same-origin.
 */
import { resolveMediaUrl } from "@/lib/api"
import type { ScriptDocument, StoryboardDocument, StoryboardShot } from "@/lib/api"

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

const STYLE = `
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f6f6f7; color: #18181b;
    font-family: -apple-system, "Segoe UI", "Noto Sans Thai", system-ui, sans-serif; line-height: 1.6; }
  @media (prefers-color-scheme: dark) { body { background: #0c0c0d; color: #e7e7ea; } .card { background: #161618 !important; border-color: #2a2a2e !important; } th { background: #1f1f23 !important; } }
  main { max-width: 920px; margin: 0 auto; padding: 32px 20px 80px; }
  h1 { font-size: 26px; margin: 0 0 4px; }
  h2 { font-size: 18px; margin: 28px 0 10px; }
  h3 { font-size: 15px; margin: 18px 0 6px; color: #7c3aed; }
  a { color: #7c3aed; }
  .card { border: 1px solid #e4e4e7; background: #fff; border-radius: 12px; overflow: hidden; margin: 12px 0; }
  .card-h { padding: 8px 14px; border-bottom: 1px solid #e4e4e7; font-size: 13px; font-weight: 600; background: rgba(124,58,237,.06); }
  .row { display: grid; grid-template-columns: 150px 1fr; border-top: 1px solid #ececef; font-size: 14px; }
  .row:first-child { border-top: none; }
  .row .k { padding: 8px 12px; font-size: 12px; color: #6b6b74; background: rgba(0,0,0,.02); border-right: 1px solid #ececef; }
  .row .v { padding: 8px 12px; white-space: pre-line; }
  .hl { background: rgba(245,158,11,.08); font-weight: 500; }
  .prompt { font-family: ui-monospace, monospace; font-size: 12.5px; background: rgba(59,130,246,.05); }
  pre.md { white-space: pre-wrap; font-family: inherit; background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; padding: 16px; margin: 0; }
  .shot { display: block; width: 100%; max-height: 360px; object-fit: contain; background: rgba(0,0,0,.04); }
  ol, ul { padding-left: 22px; }
  .muted { color: #6b6b74; font-size: 12px; }
`

function wrapDoc(title: string, body: string): string {
  return (
    `<!doctype html><html lang="th"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(title)}</title><style>${STYLE}</style></head>` +
    `<body><main>${body}</main></body></html>`
  )
}

function metaTable(prod: Partial<ScriptDocument["production"]>): string {
  const rows: [string, string][] = [
    ["ตัวละครหลัก", `${prod.character_name ?? ""} — ${prod.character_desc ?? ""}`],
    ["Theme", prod.theme ?? ""],
    ["อารมณ์หลัก", prod.mood ?? ""],
    ["Material Palette", prod.material_palette ?? ""],
    ["แสง", prod.lighting ?? ""],
    ["โครงสร้าง", `${prod.parts_count ?? ""} ตอน · ${prod.duration_per_part ?? ""}`],
  ]
  const body = rows.map(([k, v]) => `<div class="row"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join("")
  return `<div class="card">${body}</div>`
}

function sceneHtml(sc: ScriptDocument["parts"][number]["scenes"][number]): string {
  const fields: [string, string, boolean?][] = [
    ["🔗 เชื่อม", sc.transition],
    ["🎬 Shot Type", sc.shot_type],
    ["🖼 Visual", sc.visual_direction],
    ["🎤 Voice Over", sc.voice_over, true],
    ["📝 On-Screen", sc.on_screen_text],
    ["💡 Key Message", sc.key_message],
    ["🎵 Music", sc.music],
  ]
  const rows = fields
    .filter(([, v]) => v)
    .map(([k, v, hl]) => `<div class="row${hl ? " hl" : ""}"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`)
    .join("")
  return `<div class="card"><div class="card-h">ฉาก ${esc(sc.scene_id)} — ${esc(sc.name)} · ${esc(sc.timecode_start)}–${esc(sc.timecode_end)}</div>${rows}</div>`
}

/** v1 never wired this up (no caller in any Step1Research equivalent), but the user asked for PDF
 * export on every step — this is new, not ported, so it stays intentionally simple: topic,
 * synthesis, and the source references list. */
export interface ResearchResult {
  topic: string
  synthesis: string
  summaries: string[]
  references: { title: string; url: string }[]
}

export function researchToHtml(doc: ResearchResult): string {
  const refs = doc.references.length
    ? `<ol>${doc.references.map((r) => `<li><a href="${esc(r.url)}">${esc(r.title || r.url)}</a></li>`).join("")}</ol>`
    : `<p class="muted">ไม่มีแหล่งอ้างอิง</p>`
  const summaries = doc.summaries.length
    ? doc.summaries.map((s, i) => `<div class="card"><div class="card-h">คลิป ${i + 1}</div><div class="row"><div class="v">${esc(s)}</div></div></div>`).join("")
    : ""
  return (
    `<h1>${esc(doc.topic)}</h1>` +
    `<h2>สรุปผลการวิจัย</h2><pre class="md">${esc(doc.synthesis)}</pre>` +
    (summaries ? `<h2>สรุปรายคลิป</h2>${summaries}` : "") +
    `<h2>แหล่งอ้างอิง</h2>${refs}`
  )
}

export function scriptToHtml(doc: ScriptDocument): string {
  const partsHtml = doc.parts
    .map(
      (p) =>
        `<h2>PART ${esc(p.number)} — ${esc(p.title)}</h2>` +
        (p.description ? `<p class="muted">${esc(p.description)}</p>` : "") +
        p.scenes.map(sceneHtml).join("")
    )
    .join("")
  return `<h1>${esc(doc.title)}</h1>${metaTable(doc.production ?? {})}${partsHtml}`
}

function shotHtml(sh: StoryboardShot): string {
  const fields: [string, string, boolean?][] = [
    ["🎬 Motion", sh.motion_description],
    ["🎤 Voice Over", sh.voice_over, true],
    ["📝 On-Screen", sh.on_screen_text],
    ["💡 Key Message", sh.key_message],
  ]
  const rows = fields
    .filter(([, v]) => v)
    .map(([k, v, hl]) => `<div class="row${hl ? " hl" : ""}"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`)
    .join("")
  const img = sh.generated_img ? `<img class="shot" src="${esc(resolveMediaUrl(sh.generated_img))}" alt="shot ${esc(sh.no)}">` : ""
  const video = sh.generated_video ? `<video class="shot" src="${esc(resolveMediaUrl(sh.generated_video))}" controls></video>` : ""
  const prompt = sh.prompt_img
    ? `<div class="row prompt"><div class="k">🪄 Prompt</div><div class="v">${esc(sh.prompt_img)}</div></div>`
    : ""
  const promptV = sh.prompt_video
    ? `<div class="row prompt"><div class="k">🎞️ Prompt Video</div><div class="v">${esc(sh.prompt_video)}</div></div>`
    : ""
  return `<div class="card"><div class="card-h">No. ${esc(sh.no)} · ${esc(sh.time)}</div>${video}${img}${rows}${prompt}${promptV}</div>`
}

export function storyboardToHtml(doc: StoryboardDocument): string {
  const body = doc.scenes
    .map((sc) => `<h2>ฉาก ${esc(sc.scene_id)} — ${esc(sc.name)}</h2>` + sc.shots.map(shotHtml).join(""))
    .join("")
  return `<h1>${esc(doc.title) || "Storyboard"}</h1>${body}`
}

// v1 inlined every <img> as a base64 data URI client-side before handing the HTML off, so the
// exported file stayed viewable even without the backend/S3 reachable later. v2's only consumer
// of this HTML is ExportPdfButton → POST /export/pdf, which renders it server-side with
// WeasyPrint — and the backend's `_pdf_url_fetcher` (routes.py) already resolves plain http(s)
// image URLs itself (with an SSRF guard) while rendering the PDF. Inlining here bought nothing
// for that path and cost a lot: a 100+ shot storyboard (Step 4/5/6 all export the full
// StoryboardDocument) means fetching + base64-encoding every shot image client-side, producing an
// HTML string hundreds of MB in size that then has to be JSON-stringified and POSTed — slow
// enough to make the button look hung, and observed to make the whole tab unresponsive at
// real-world shot counts. Shot images stay as the absolute resolveMediaUrl() the backend can
// fetch directly instead.

export async function exportResearchHtml(doc: ResearchResult): Promise<string> {
  return wrapDoc(doc.topic || "Research", researchToHtml(doc))
}

export async function exportScriptHtml(doc: ScriptDocument): Promise<string> {
  return wrapDoc(doc.title || "Script", scriptToHtml(doc))
}

export async function exportStoryboardHtml(doc: StoryboardDocument): Promise<string> {
  return wrapDoc(doc.title || "Storyboard", storyboardToHtml(doc))
}
