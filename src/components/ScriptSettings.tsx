import { useEffect, useState } from "react"
import { directorsApi, RUN_TYPE_LABELS, type Brand, type DirectorMeta, type ResearchPacing, type ScriptConfig } from "@/lib/api"
import { fmtMMSS } from "@/lib/format"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

const PHASE_LABELS: Record<string, string> = { intro: "เปิด", prep: "เตรียม", main: "ลงมือทำ", finish: "จบ" }

/** The four fields an active brand can override (`_brand_overrides` in nodes.py). Listed once so
 * the inputs, the per-field notice and the summary line below all agree on which four they are. */
const LOOK_FIELDS = [
  { key: "theme", label: "Theme / ฉาก (theme)" },
  { key: "mood", label: "อารมณ์/โทน (mood)" },
  { key: "material_palette", label: "วัสดุ/พร็อพ (material_palette)" },
  { key: "lighting", label: "แสง (lighting)" },
] as const

/** Ported from v1's SettingsPanel.tsx (character/voice_desc/duration/director controls that feed
 * script generation) — v2 never had this wired in, so /steps/script always ran on config.yaml's
 * bare defaults with no way to pick a director, character, or duration/word targets per run. */
// `storyboard` and `voice_desc` are deliberately absent: both had no control anywhere in the UI
// and both carried exactly config.yaml's value, so sending them only added two keys to
// model_fields_set for the backend to override itself with. The four look fields below are NOT
// in that category — config.yaml leaves them empty, so dropping them would silently strip every
// run of its defaults.
export const DEFAULT_SCRIPT_CONFIG: ScriptConfig = {
  enabled: true,
  category: "food",
  include_tools_scene: true,
  director_id: "",
  parts: 1,
  duration_per_part: "06:00-06:30",
  target_duration: "06:00-06:30",
  duration_mode: "source",
  // Placeholders only — both are overwritten from the live `pacing` when the request is built, so
  // editing them here does nothing. `duration_mode: "source"` with 0 here used to mean the backend
  // silently fell back to the fixed duration_per_part window (it gates on > 0) for anyone who never
  // clicked the mode button.
  source_avg_duration_seconds: 0,
  source_phase_pct: {},
  words_per_part: 0,
  words_per_second: 0,
  min_shots_per_part: 60,
  min_scenes_per_part: 17,
  theme: "ครัวไทยสไตล์โมเดิร์น มีหน้าต่างแสงธรรมชาติ มีกระเบื้องลายดอกไม้",
  mood: "อบอุ่น ชวนลอง ผ่อนคลาย เหมือนทำอาหารที่บ้าน",
  material_palette: "ไม้อ่อน หินแกรนิต ทองแดง เครื่องครัวสแตนเลส",
  lighting: "แสงธรรมชาติอุ่นจากหน้าต่างด้านข้าง นุ่มและสม่ำเสมอทั่วเฟรม ไม่มี rim/backlight เรืองขอบรอบตัว",
}

function splitRange(v: string): [string, string] {
  const [a, b] = v.split("-")
  return [a ?? "", b ?? ""]
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"

export function ScriptSettings({
  config,
  onChange,
  disabled,
  pacing,
  brand,
  character,
  runType,
}: {
  config: ScriptConfig
  onChange: (next: ScriptConfig) => void
  disabled?: boolean
  /** From Step 1's research result — feeds duration_mode="source" (target derived from the
   * reference videos' own pacing instead of a fixed window). Absent/null → "source" mode is
   * disabled, since there's nothing to derive a target from. */
  pacing?: ResearchPacing | null
  /** The run's active brand, when it has one. Its non-empty theme/mood/material_palette/lighting
   * replace the values typed here at generation time (`_brand_overrides`), so they are shown
   * against each field — the panel used to say only that an override "may" happen, without ever
   * revealing what it would be. */
  brand?: Brand | null
  /** The host's name/description from the Character config (global, set once). Shown read-only —
   * they left this form but still feed the script, so hiding them entirely made it impossible to
   * tell WHICH character a script would be written for. */
  character?: { name: string; description: string } | null
  /** The run's own `type`. When it is food or drink it IS the category — the chips below become a
   * display of it rather than a second place to set the same thing and disagree. */
  runType?: string
}) {
  const [directors, setDirectors] = useState<DirectorMeta[]>([])

  useEffect(() => {
    directorsApi.list().then(setDirectors).catch(() => { })
  }, [])

  const set = <K extends keyof ScriptConfig>(key: K, value: ScriptConfig[K]) => onChange({ ...config, [key]: value })

  // Only the MODE is stored. The numbers behind "source" are read from the live `pacing` prop when
  // the request is built (Step2Script's `go`), because copying them in here froze them: re-running
  // research changed what this panel displayed while the payload still carried the old figures.
  const setDurationMode = (mode: "source" | "custom") => onChange({ ...config, duration_mode: mode })

  // Only a NON-EMPTY brand field overrides — blank means "leave the typed value alone", which is
  // exactly what `_brand_overrides` does. Counting them here keeps the summary line honest.
  const overriddenCount = LOOK_FIELDS.filter((f) => (brand?.[f.key] ?? "").trim()).length

  const fromRun = runType === "food" || runType === "drink" || runType === "other"

  const perPartSource = pacing ? pacing.avg_duration_seconds / Math.max(1, config.parts) : 0
  const sourceLo = perPartSource * 0.7
  const sourceHi = perPartSource * 1.3

  const [durMin, durMax] = splitRange(config.duration_per_part)
  const [tgtMin, tgtMax] = splitRange(config.target_duration)

  return (
    <div className="rounded-md border">
      <div className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium">
        <span>Script Settings</span>
        <span className="text-xs font-normal text-muted-foreground">
          {RUN_TYPE_LABELS[config.category]} · {config.parts} parts{config.director_id && " · director"}
        </span>
      </div>

      <div className="flex flex-col gap-3 border-t p-3">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={config.enabled}
              disabled={disabled}
              onChange={(e) => set("enabled", e.target.checked)}
            />
            เปิดใช้ Script Settings
          </label>
          {/* The run's type IS the category, and it now reaches every step (the backend reads the
              run row directly). Locking the chips keeps one answer to "what is this run about"
              instead of two that can drift; only a run with NO type set is still chosen here. */}
          <div className="flex items-center gap-1">
            {(["food", "drink", "other"] as const).map((c) => (
              <button
                key={c}
                type="button"
                disabled={disabled || fromRun}
                onClick={() => set("category", c)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium",
                  config.category === c ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground",
                  fromRun && "cursor-default"
                )}
              >
                {RUN_TYPE_LABELS[c]}
              </button>
            ))}
            <span className="text-2xs text-muted-foreground">
              {fromRun
                ? "← type ของ run นี้ (แก้ได้ที่หน้า Runs)"
                : "run นี้ยังไม่ได้ตั้ง type — เลือกเองได้ (มีผลเฉพาะ run นี้ ไม่ถูกบันทึก)"}
            </span>
            {config.category === "other" && (
              <span className="text-2xs text-warning">
                ไม่ใช้กฎเฉพาะของอาหารและเครื่องดื่มทั้งคู่
              </span>
            )}
          </div>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={config.include_tools_scene}
              disabled={disabled}
              onChange={(e) => set("include_tools_scene", e.target.checked)}
            />
            แยกฉากแนะนำอุปกรณ์ต่างหาก
          </label>
        </div>

        <Field label="Director style guide">
          <select
            className={selectClass}
            value={config.director_id}
            disabled={disabled}
            onChange={(e) => set("director_id", e.target.value)}
          >
            <option value="">— ไม่ใช้ —</option>
            {directors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="จำนวน parts">
            <Input
              type="number"
              min={1}
              value={config.parts}
              disabled={disabled}
              onChange={(e) => set("parts", Number(e.target.value) || 1)}
            />
          </Field>
          <Field label="words / part">
            <Input
              type="number"
              min={0}
              value={config.words_per_part}
              disabled={disabled}
              onChange={(e) => set("words_per_part", Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="words / second">
            <Input
              type="number"
              min={0}
              step={0.1}
              value={config.words_per_second}
              disabled={disabled}
              onChange={(e) => set("words_per_second", Number(e.target.value) || 0)}
            />
          </Field>
        </div>

        <div className="rounded-md border p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">ความยาวต่อ part</span>
            <div className="flex gap-1">
              {(["source", "custom"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={disabled || (m === "source" && !pacing)}
                  onClick={() => setDurationMode(m)}
                  title={m === "source" && !pacing ? "ต้องมีข้อมูล pacing จาก Research ก่อน" : undefined}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40",
                    config.duration_mode === m ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground"
                  )}
                >
                  {m === "custom" ? "กำหนดเอง" : "ตามต้นฉบับ"}
                </button>
              ))}
            </div>
          </div>

          {config.duration_mode === "source" ? (
            pacing ? (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  เป้าหมาย: <strong className="text-foreground">{fmtMMSS(Math.round(sourceLo))}–{fmtMMSS(Math.round(sourceHi))}</strong> ต่อ
                  part (±30% จาก {fmtMMSS(Math.round(perPartSource))}{" "}
                  {pacing.from_master ? "ตามวิดีโอ Master โดยตรง" : `เฉลี่ยจาก ${pacing.video_count} วิดีโออ้างอิง`}) —
                  ไม่บังคับขั้นต่ำ ปล่อยให้เนื้อหาจริงเป็นตัวกำหนดความยาวภายในกรอบนี้
                </p>
                {pacing.phase_pct && (
                  <p className="text-xs text-muted-foreground">
                    จังหวะโดยรวม:{" "}
                    {Object.entries(pacing.phase_pct)
                      .map(([k, v]) => `${PHASE_LABELS[k] ?? k} ~${Math.round(v ?? 0)}%`)
                      .join(" · ")}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                ยังไม่มีข้อมูล pacing จาก Research — ทำ Research ให้เสร็จก่อน (ระหว่างนี้ generate จะ fallback ไปใช้ duration_per_part
                แบบ custom โดยอัตโนมัติ)
              </p>
            )
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="duration / part (mm:ss - mm:ss)">
                <div className="flex items-center gap-2">
                  <Input value={durMin} disabled={disabled} onChange={(e) => set("duration_per_part", `${e.target.value}-${durMax}`)} />
                  <span className="text-muted-foreground">–</span>
                  <Input value={durMax} disabled={disabled} onChange={(e) => set("duration_per_part", `${durMin}-${e.target.value}`)} />
                </div>
              </Field>
              <Field label="min shots / part">
                <Input
                  type="number"
                  min={0}
                  value={config.min_shots_per_part}
                  disabled={disabled}
                  onChange={(e) => set("min_shots_per_part", Number(e.target.value) || 0)}
                />
              </Field>
              <Field label="min scenes / part">
                <Input
                  type="number"
                  min={0}
                  value={config.min_scenes_per_part}
                  disabled={disabled}
                  onChange={(e) => set("min_scenes_per_part", Number(e.target.value) || 0)}
                />
              </Field>
            </div>
          )}
        </div>

        <Field label="target duration (กรอบความยาวต่อ part)">
          <div className="flex items-center gap-2">
            <Input value={tgtMin} disabled={disabled} onChange={(e) => set("target_duration", `${e.target.value}-${tgtMax}`)} />
            <span className="text-muted-foreground">–</span>
            <Input value={tgtMax} disabled={disabled} onChange={(e) => set("target_duration", `${tgtMin}-${e.target.value}`)} />
          </div>
        </Field>

        {/* Read-only, for the same reason the amber badges below exist: these two are set once in
            the Character panel and used by every run, so the value still has to be VISIBLE here —
            it feeds the script's PRODUCTION SPEC — without pretending it is a per-run field. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {([["ชื่อตัวละคร (character_name)", character?.name],
             ["ลักษณะตัวละคร (character_desc)", character?.description]] as const).map(([label, value]) => (
            <Field key={label} label={label}>
              <span className="block rounded bg-warning/10 px-2 py-1 text-2xs leading-snug text-warning">
                ใช้ค่าจาก <strong>Character config</strong>: {value || "—"}
              </span>
            </Field>
          ))}
        </div>
        <p className="-mt-1 text-2xs text-muted-foreground">
          ตัวละครเป็น config กลางใช้ทุก run — แก้ได้ที่หน้า Brand / Menu ▸ Character
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {LOOK_FIELDS.map((f) => {
            const override = (brand?.[f.key] ?? "").trim()
            return (
              <Field key={f.key} label={f.label}>
                <Textarea
                  rows={2}
                  value={config[f.key]}
                  disabled={disabled}
                  onChange={(e) => set(f.key, e.target.value)}
                  // Dimmed, not disabled: what is typed here is still sent and takes effect the
                  // moment the brand's own value is cleared or the run drops the brand.
                  className={cn(override && "opacity-50")}
                />
                {override && (
                  <span className="mt-1 block rounded bg-warning/10 px-2 py-1 text-2xs leading-snug text-warning">
                    ใช้ค่าจาก brand <strong>{brand?.name}</strong> แทน: {override}
                  </span>
                )}
              </Field>
            )
          })}
        </div>
        <p className="text-2xs text-muted-foreground">
          {overriddenCount > 0 ? (
            <>
              brand <strong>{brand?.name}</strong> กำลังทับ {overriddenCount} จาก 4 ช่องนี้ (แก้ได้ที่หน้า Brand / Menu) —
              ช่องที่ไม่มีป้ายสีเหลืองใช้ค่าที่พิมพ์ตรงนี้ตามปกติ
            </>
          ) : brand ? (
            <>brand <strong>{brand.name}</strong> ยังไม่ได้ตั้งค่า 4 ช่องนี้ — ใช้ค่าที่พิมพ์ตรงนี้ทั้งหมด (ตั้งได้ที่หน้า Brand / Menu)</>
          ) : (
            <>run นี้ยังไม่ได้เลือก brand — ใช้ค่าที่พิมพ์ตรงนี้ทั้งหมด · ถ้าเลือก brand ที่ตั้งค่าไว้ ช่องพวกนี้จะถูกทับ</>
          )}
        </p>
      </div>
    </div>
  )
}
