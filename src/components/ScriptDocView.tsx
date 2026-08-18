import { Clapperboard } from "lucide-react"
import type { ScriptDocument, ProductionSpec } from "@/lib/api"
import type { EditPath } from "@/contexts/EditContext"
import { EditableText } from "@/components/EditableText"
import { CopyBtn } from "@/components/CopyBtn"
import { SectionLabel } from "@/components/SectionLabel"
import { ScriptPartSection } from "@/components/ScriptPartSection"

const PROD_FIELDS: { key: keyof ProductionSpec; label: string; number?: boolean }[] = [
  { key: "character_name", label: "Main character (name)" },
  { key: "character_desc", label: "Character description" },
  { key: "theme", label: "Theme" },
  { key: "mood", label: "Mood" },
  { key: "material_palette", label: "Material Palette" },
  { key: "lighting", label: "Lighting" },
  { key: "dish_appearance", label: "Finished dish (canonical)" },
  { key: "parts_count", label: "Parts count", number: true },
  { key: "duration_per_part", label: "Duration / part" },
]

/** Ported from v1's frontend/src/components/script/ScriptDocView.tsx — the structured
 * production-spec table + collapsible per-part/per-scene view, replacing a raw JSON dump. */
export function ScriptDocView({ doc, rawMarkdown, path = [] }: { doc: ScriptDocument; rawMarkdown: string; path?: EditPath }) {
  const prod = doc.production

  return (
    <div className="rounded-xl border border-structure/25 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-card/80">
        <div className="flex items-center gap-2">
          <Clapperboard size={14} className="text-structure" />
          <SectionLabel>Storyboard Script</SectionLabel>
          <span className="text-2xs bg-structure/10 text-structure px-2 py-0.5 rounded-full font-medium">
            {doc.parts.reduce((n, p) => n + p.scenes.length, 0)} scenes
          </span>
        </div>
        <CopyBtn text={rawMarkdown} label="Copy Markdown" />
      </div>

      <div className="bg-card/30 p-5 space-y-5">
        <div className="space-y-3">
          {/* h2, not h1 — the app header owns the only h1, and this renders inside a step. */}
          <h2 className="text-2xl font-bold tracking-tight">
            <EditableText value={doc.title} path={[...path, "title"]} />
          </h2>
          <div className="rounded-xl border overflow-hidden">
            {PROD_FIELDS.map((f, i) => (
              <div
                key={f.key}
                className={[
                  "grid grid-cols-[160px_minmax(0,1fr)] text-sm",
                  i % 2 === 0 ? "bg-secondary/20" : "bg-transparent",
                  i < PROD_FIELDS.length - 1 ? "border-b" : "",
                ].join(" ")}
              >
                <div className="px-4 py-2.5 font-medium text-muted-foreground border-r text-xs">{f.label}</div>
                <div className="px-4 py-2.5 leading-relaxed">
                  <EditableText value={String(prod[f.key] ?? "")} path={[...path, "production", f.key]} number={f.number} multiline={!f.number} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {doc.overview.length > 0 && (
          <div className="space-y-2">
            <SectionLabel>Overview — {doc.production.parts_count} parts</SectionLabel>
            <div className="space-y-1.5 mt-2">
              {doc.overview.map((item, i) => (
                <div key={item.number} className="flex gap-3 text-sm rounded-lg px-3 py-2 bg-secondary/20">
                  <span className="shrink-0 font-bold text-structure w-14">Part {item.number}</span>
                  <span className="font-medium shrink-0">
                    <EditableText value={item.title} path={[...path, "overview", i, "title"]} />
                  </span>
                  <span className="text-muted-foreground">
                    — <EditableText value={item.summary} path={[...path, "overview", i, "summary"]} multiline />
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-4">
          {doc.parts.map((part, i) => (
            <ScriptPartSection key={part.number} part={part} path={[...path, "parts", i]} />
          ))}
        </div>
      </div>
    </div>
  )
}
