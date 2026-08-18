import { useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronUp, Download, Pencil, RefreshCw } from "lucide-react"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  ApiError,
  costRatesApi,
  runsApi,
  type CostRate,
  type RegenReport,
  type RegenReportShot,
  type UsageBucket,
  type UsageReport,
} from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { ErrorBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/**
 * Replaces v1's POST /report/usage_xlsx (a one-off Excel workbook built from ephemeral SSE-only
 * usage, uploaded to Drive). v2 persists one usage_records row per step call, so this queries a
 * live report instead — KPI tiles, per-step charts (total + average per call), a per-agent
 * breakdown table, a regen/edit quality report, and a CSV export for anyone who still wants a file.
 *
 * Redesigned into a 3-tab dashboard (Summary / Volume & Duration / Regen Report) per the layout
 * analysis doc — the old single-page layout stacked KPI tiles + 3 charts + 2 tables + a whole
 * second regen report card in one long scroll, which made steps hard to compare side by side.
 */

const CHART_COLOR = "hsl(var(--primary))"
const WARN_COLOR = "hsl(38 92% 50%)"     // amber — regen count 3-5
const DANGER_COLOR = "hsl(var(--destructive))"  // regen count 6+

/** Maps a regen_events.step value to (pipeline step number, the DOM id prefix its shot cards use)
 * so "Top Shots" rows can jump straight back to the exact card — see FilmstripTimeline/ShotImageCard
 * id conventions (`shot-img-*`, `shot-video-*`, `shot-vp-*`) already established in Step4/5/6. */
const STEP_JUMP_TARGET: Record<string, { step: number; idPrefix: string }> = {
  script: { step: 2, idPrefix: "" },
  storyboard: { step: 3, idPrefix: "" },
  video_prompt: { step: 5, idPrefix: "shot-vp" },
  image: { step: 4, idPrefix: "shot-img" },
  video: { step: 6, idPrefix: "shot-video" },
  revoice: { step: 6, idPrefix: "shot-video" },
}

function avgTokens(b: UsageBucket): number {
  return b.calls > 0 ? Math.round(b.total_tokens / b.calls) : 0
}
function avgDurationSec(b: UsageBucket): number {
  return b.calls > 0 ? b.duration_ms / b.calls / 1000 : 0
}

/** Compact K/M formatting for large token counts — 238487 → "238.5K", 1_200_000 → "1.2M".
 * Small numbers (e.g. seconds) pass through unrounded so the duration charts stay precise. */
function formatCompact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`
  return n.toLocaleString()
}

/** usage_records.step is a backend-internal key ("video_prompt", "storyboard", ...) — translate it
 * to the pipeline's numbered, human-readable step name wherever it's shown on a chart/table axis.
 * Falls back to the raw key for anything not in the map (e.g. "revoice", which isn't a numbered
 * pipeline step) so a future new step never renders blank. */
const STEP_LABELS: Record<string, string> = {
  research: "1. ค้นคว้า",
  script: "2. เขียนสคริปต์",
  storyboard: "3. บอร์ดโครงร่าง",
  image: "4. เจนรูปภาพ",
  video_prompt: "5. คำสั่งวิดีโอ",
  video: "6. เรนเดอร์วิดีโอ",
  revoice: "พากย์เสียงใหม่",
}
const stepLabel = (key: string) => STEP_LABELS[key] ?? key

function ChartTooltip({ active, payload, label, unit }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium">{stepLabel(label)}</div>
      <div className="text-muted-foreground">
        {payload[0].value.toLocaleString()} {unit}
      </div>
    </div>
  )
}

function StepBarChart({
  title,
  data,
  unit,
  compact = false,
  barColors,
}: {
  title: string
  data: { name: string; value: number }[]
  unit: string
  /** Format axis ticks as K/M — use for token counts, leave off for small units like seconds. */
  compact?: boolean
  /** Per-bar fill override (index-aligned with `data`) — used for the regen chart's amber/red
   * severity accent instead of one flat color for every step. */
  barColors?: string[]
}) {
  // ResponsiveContainer (width="100%") must observe a FIXED-size ancestor. It was previously placed
  // directly inside the `overflow-x-auto` scroll div and given `minWidth` — on a narrow screen the
  // scrollbar's own height/width can nudge that div's box size, which resizes the container, which
  // re-renders the chart, which can nudge the box size again: a ResizeObserver feedback loop that
  // shows up as the chart rapidly flickering/redrawing. Fix: give the chart an explicit pixel-width
  // wrapper (never itself resized by scrolling) and let ONLY the outer div scroll horizontally.
  const chartWidth = Math.max(320, data.length * 70)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  return (
    <div>
      {title && <label className="mb-1.5 block text-xs text-muted-foreground">{title}</label>}
      <div className="h-56 w-full overflow-x-auto">
        <div style={{ width: chartWidth, height: "100%" }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border) / 0.3)" />
              <XAxis
                dataKey="name"
                tickFormatter={stepLabel}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                axisLine={{ stroke: "hsl(var(--border))" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                width={44}
                tickFormatter={compact ? formatCompact : undefined}
              />
              <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: "hsl(var(--secondary))" }} />
              <Bar
                dataKey="value"
                radius={[4, 4, 0, 0]}
                maxBarSize={40}
                onMouseEnter={(_, i) => setActiveIndex(i)}
                onMouseLeave={() => setActiveIndex(null)}
              >
                {data.map((d, i) => (
                  <Cell
                    key={d.name}
                    fill={barColors?.[i] ?? CHART_COLOR}
                    fillOpacity={activeIndex === null || activeIndex === i ? 1 : 0.55}
                    cursor="pointer"
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-2xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-2xs text-muted-foreground">{sub}</div>}
    </div>
  )
}

// A small categorical palette (distinct hues, consistent lightness/saturation) for donut charts —
// separate from CHART_COLOR since a donut needs N visually-distinct slices, not one brand color.
const DONUT_PALETTE = [
  "hsl(var(--primary))",
  "hsl(199 89% 55%)",
  "hsl(38 92% 55%)",
  "hsl(160 70% 45%)",
  "hsl(280 65% 60%)",
  "hsl(340 75% 58%)",
  "hsl(25 85% 55%)",
]

function DonutTooltip({ active, payload, unit, total }: any) {
  if (!active || !payload?.length) return null
  const p = payload[0]
  const pct = total > 0 ? ((p.value / total) * 100).toFixed(1) : "0"
  return (
    <div className="rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium">{p.name}</div>
      <div className="text-muted-foreground">
        {typeof p.value === "number" ? p.value.toLocaleString() : p.value} {unit} ({pct}%)
      </div>
    </div>
  )
}

/** Donut chart with a labeled legend — used for cost-by-step (1.1) and action-type breakdown (2.1).
 * Labels translated via `labelFn` (defaults to identity) so callers can reuse `stepLabel`. */
function DonutChart({
  data,
  unit,
  labelFn = (s: string) => s,
}: {
  data: { name: string; value: number }[]
  unit: string
  labelFn?: (name: string) => string
}) {
  const total = data.reduce((sum, d) => sum + d.value, 0)
  const chartData = data.map((d) => ({ ...d, label: labelFn(d.name) }))
  if (total <= 0) return <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={chartData} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="85%" paddingAngle={2} strokeWidth={1}>
            {chartData.map((d, i) => (
              <Cell key={d.name} fill={DONUT_PALETTE[i % DONUT_PALETTE.length]} />
            ))}
          </Pie>
          <Tooltip content={<DonutTooltip unit={unit} total={total} />} />
          <Legend
            layout="vertical"
            verticalAlign="middle"
            align="right"
            iconType="circle"
            iconSize={8}
            formatter={(value) => <span className="text-xs text-foreground">{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Cumulative cost across the pipeline journey (1.2) — steps in FIXED pipeline order (not sorted
 * by value), so the area chart reads as "money spent so far" walking through the project. */
const JOURNEY_STEPS = ["research", "script", "storyboard", "image", "video_prompt", "video"]

function CumulativeCostChart({ byStep }: { byStep: Record<string, UsageBucket> }) {
  let running = 0
  const data = JOURNEY_STEPS.map((step) => {
    running += byStep[step]?.estimated_cost_usd ?? 0
    return { name: step, value: Number(running.toFixed(4)) }
  })
  if (running <= 0) return <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
          <defs>
            <linearGradient id="costJourneyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
              <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border) / 0.3)" />
          <XAxis dataKey="name" tickFormatter={stepLabel} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={{ stroke: "hsl(var(--border))" }} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={48} tickFormatter={(v) => `$${v}`} />
          <Tooltip
            content={({ active, payload, label }: any) =>
              !active || !payload?.length ? null : (
                <div className="rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-md">
                  <div className="font-medium">{stepLabel(label)}</div>
                  <div className="text-muted-foreground">สะสมแล้ว ${payload[0].value.toFixed(3)}</div>
                </div>
              )
            }
          />
          <Area type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#costJourneyFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Horizontal bar chart of the shots regenerated/edited most (2.2) — a color-coded, at-a-glance
 * "go fix these" list, sorted worst-first (top_shots already arrives sorted from the backend). */
function TopShotsChart({ shots }: { shots: RegenReportShot[] }) {
  const data = shots.slice(0, 10).map((s) => ({ name: `${s.scene_id}.${s.no}`, value: s.count }))
  const colors = data.map((d) => (d.value >= 6 ? DANGER_COLOR : d.value >= 3 ? WARN_COLOR : CHART_COLOR))
  const height = Math.max(180, data.length * 34)
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border) / 0.3)" />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey="name"
            width={56}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))", fontFamily: "monospace" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip unit="ครั้ง" />} cursor={{ fill: "hsl(var(--secondary))" }} />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20}>
            {data.map((d, i) => (
              <Cell key={d.name} fill={colors[i]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** One editable rate row — click the pencil to turn the value into an input, Enter/blur to save.
 * Global rates (not per-run), so a save here affects every run's estimate from then on. */
function CostRateRow({ rate, onSaved }: { rate: CostRate; onSaved: (updated: CostRate) => void }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(String(rate.value))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState("")

  const save = async () => {
    const n = Number(value)
    if (!Number.isFinite(n) || n < 0) {
      setErr("ต้องเป็นตัวเลขไม่ติดลบ")
      return
    }
    setSaving(true)
    setErr("")
    try {
      const updated = await costRatesApi.update(rate.key, n)
      onSaved(updated)
      setEditing(false)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "บันทึกไม่สำเร็จ")
    } finally {
      setSaving(false)
    }
  }

  return (
    <tr className="border-t">
      <td className="py-1.5 pr-3">{rate.label}</td>
      <td className="py-1.5 pr-3 text-muted-foreground">{rate.unit}</td>
      <td className="py-1.5 pr-3 text-right">
        {editing ? (
          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center justify-end gap-1.5">
              <input
                autoFocus
                type="number"
                min={0}
                step="any"
                value={value}
                disabled={saving}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") save()
                  if (e.key === "Escape") {
                    setValue(String(rate.value))
                    setEditing(false)
                  }
                }}
                placeholder={rate.default_value != null ? String(rate.default_value) : undefined}
                className="h-7 w-24 rounded border bg-background px-1.5 text-right text-sm font-mono tabular-nums"
              />
              <Button size="sm" className="h-7 px-2 text-xs" disabled={saving} onClick={save}>
                บันทึก
              </Button>
            </div>
            {rate.default_value != null && rate.default_value !== rate.value && (
              <button
                type="button"
                onClick={() => setValue(String(rate.default_value))}
                className="text-2xs text-muted-foreground underline-offset-2 hover:underline"
                title="กลับไปใช้ค่าเริ่มต้นจากราคาที่ตรวจสอบไว้"
              >
                ค่าเริ่มต้น: {rate.default_value}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-end gap-0.5">
            <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-primary" title="แก้ไขอัตรานี้">
              {rate.value}
              <Pencil size={11} className="text-muted-foreground" />
            </button>
            {rate.default_value != null && rate.default_value !== rate.value && (
              <span className="text-2xs text-muted-foreground">(Default: {rate.default_value})</span>
            )}
          </div>
        )}
      </td>
      {err && (
        <td colSpan={3} className="pb-1.5 text-right text-2xs text-destructive">
          {err}
        </td>
      )}
    </tr>
  )
}

/** Editable rate table (layout analysis doc's own request: make the hardcoded pricing editable so
 * a provider price change doesn't silently make the estimate wrong forever) — collapsed by
 * default since most visits just want to READ the cost tile, not edit rates. */
function CostRatesEditor({ rates, onSaved }: { rates: CostRate[] | null; onSaved: (updated: CostRate) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-lg border">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <span>อัตราที่ใช้คำนวณค่าใช้จ่าย (แก้ได้ถ้าราคาผู้ให้บริการเปลี่ยน)</span>
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>
      {open && (
        <div className="overflow-x-auto border-t px-3 py-2">
          {!rates ? (
            <p className="py-2 text-xs text-muted-foreground">กำลังโหลด...</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-1.5 font-medium">รายการ</th>
                  <th className="pb-1.5 font-medium">หน่วย</th>
                  <th className="pb-1.5 text-right font-medium">อัตรา</th>
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <CostRateRow key={r.key} rate={r} onSaved={onSaved} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}

/** A number cell with a translucent horizontal gauge behind it, scaled against `max` — lets the
 * eye compare row weight at a glance instead of reading six-digit numbers one by one (layout
 * analysis doc 2.3 "Inline Horizontal Progress Bar"). */
function GaugeCell({ value, max, format, colorClass = "bg-primary/15" }: { value: number; max: number; format: string; colorClass?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <td className="relative py-1.5 pr-3 text-right font-mono tabular-nums">
      <span className={cn("absolute inset-y-0 right-0 rounded-sm", colorClass)} style={{ width: `${pct}%` }} aria-hidden />
      <span className="relative">{format}</span>
    </td>
  )
}

function BucketRow({ label, b, maxTokens, maxDuration }: { label: string; b: UsageBucket; maxTokens: number; maxDuration: number }) {
  return (
    <tr className="border-t">
      <td className="py-1.5 pr-3">{label}</td>
      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{b.calls}</td>
      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{b.prompt_tokens.toLocaleString()}</td>
      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{b.completion_tokens.toLocaleString()}</td>
      <GaugeCell value={b.total_tokens} max={maxTokens} format={b.total_tokens.toLocaleString()} />
      <GaugeCell value={b.duration_ms} max={maxDuration} format={`${(b.duration_ms / 1000).toFixed(1)}s`} colorClass="bg-info/15" />
      <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-muted-foreground">{avgTokens(b).toLocaleString()}</td>
      <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-muted-foreground">{avgDurationSec(b).toFixed(1)}s</td>
      <td className="py-1.5 text-right font-mono tabular-nums text-muted-foreground" title="ประมาณการ ไม่ใช่ยอดจริง">
        ${b.estimated_cost_usd.toFixed(3)}
      </td>
    </tr>
  )
}

const TABLE_HEAD = (first: string) => (
  <thead>
    <tr className="text-left text-xs text-muted-foreground">
      <th className="pb-1.5 font-medium">{first}</th>
      <th className="pb-1.5 pr-3 text-right font-medium">calls</th>
      <th className="pb-1.5 pr-3 text-right font-medium">prompt</th>
      <th className="pb-1.5 pr-3 text-right font-medium">completion</th>
      <th className="pb-1.5 pr-3 text-right font-medium">total tokens</th>
      <th className="pb-1.5 pr-3 text-right font-medium">duration</th>
      <th className="pb-1.5 pr-3 text-right font-medium">เฉลี่ย tokens/ครั้ง</th>
      <th className="pb-1.5 pr-3 text-right font-medium">เฉลี่ย เวลา/ครั้ง</th>
      <th className="pb-1.5 text-right font-medium" title="ประมาณการ ไม่ใช่ยอดจริง">est. cost ($)</th>
    </tr>
  </thead>
)

function toCsv(report: UsageReport): string {
  const header = "step,agent,prompt_tokens,completion_tokens,total_tokens,duration_ms,created_at"
  const rows = report.records.map((r) =>
    [r.step, r.agent, r.prompt_tokens, r.completion_tokens, r.total_tokens, r.duration_ms, r.created_at].join(",")
  )
  return [header, ...rows].join("\n")
}

function downloadCsv(report: UsageReport) {
  const blob = new Blob([toCsv(report)], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `usage_${report.run_id}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

type Tab = "summary" | "volume" | "regen"
const TABS: { key: Tab; label: string }[] = [
  { key: "summary", label: "สรุปภาพรวม" },
  { key: "volume", label: "ปริมาณและเวลา" },
  { key: "regen", label: "รายงานตรวจแก้ (Regen)" },
]

export function UsageReportPanel({
  onJumpToShot,
}: {
  /** Jump the main pipeline view to the step/shot a Top-Shots row points at — App.tsx wires this
   * to switch `view` back to "pipeline", navigate to the step, and scrollIntoView the shot card. */
  onJumpToShot?: (step: number, idPrefix: string, sceneId: string, no: number) => void
}) {
  const { run } = useRun()
  const [tab, setTab] = useState<Tab>("summary")
  const [tokenMetric, setTokenMetric] = useState<"total" | "average">("total")
  const [report, setReport] = useState<UsageReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [regenReport, setRegenReport] = useState<RegenReport | null>(null)
  const [regenError, setRegenError] = useState("")
  const [rates, setRates] = useState<CostRate[] | null>(null)

  const load = () => {
    if (!run) return
    setLoading(true)
    setError("")
    runsApi
      .getUsage(run.id)
      .then(setReport)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Failed to load usage report"))
      .finally(() => setLoading(false))
    setRegenError("")
    runsApi
      .getRegenReport(run.id)
      .then(setRegenReport)
      .catch((e) => setRegenError(e instanceof ApiError ? e.message : "Failed to load regen report"))
    costRatesApi.list().then(setRates).catch(() => {})
  }

  // Editing a rate changes every cost figure on screen — the simplest correct way to reflect that
  // is to just re-run the usage query (which recomputes from the now-updated rates), rather than
  // trying to re-derive every bucket's estimated_cost_usd client-side.
  const onRateSaved = (updated: CostRate) => {
    setRates((prev) => (prev ? prev.map((r) => (r.key === updated.key ? updated : r)) : prev))
    if (run) runsApi.getUsage(run.id).then(setReport).catch(() => {})
  }

  useEffect(() => {
    setReport(null)
    setRegenReport(null)
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id])

  const stepEntries = useMemo(() => Object.entries(report?.by_step ?? {}), [report])
  const maxTokens = useMemo(() => Math.max(1, ...stepEntries.map(([, b]) => b.total_tokens)), [stepEntries])
  const maxDuration = useMemo(() => Math.max(1, ...stepEntries.map(([, b]) => b.duration_ms)), [stepEntries])
  const agentEntries = useMemo(() => Object.entries(report?.by_agent ?? {}), [report])
  const maxAgentTokens = useMemo(() => Math.max(1, ...agentEntries.map(([, b]) => b.total_tokens)), [agentEntries])
  const maxAgentDuration = useMemo(() => Math.max(1, ...agentEntries.map(([, b]) => b.duration_ms)), [agentEntries])

  const tokensByStep = useMemo(() => stepEntries.map(([step, b]) => ({ name: step, value: b.total_tokens })), [stepEntries])
  const avgTokensByStep = useMemo(() => stepEntries.map(([step, b]) => ({ name: step, value: avgTokens(b) })), [stepEntries])
  const avgDurationByStep = useMemo(
    () => stepEntries.map(([step, b]) => ({ name: step, value: Number(avgDurationSec(b).toFixed(1)) })),
    [stepEntries]
  )

  // Cross-linked insight (layout analysis doc 1.4): which step burns the most tokens BECAUSE it
  // gets regenerated the most — total_tokens per step joined against regen count for that step.
  const regenByStep = useMemo(() => Object.entries(regenReport?.by_step ?? {}).map(([step, value]) => ({ name: step, value })), [regenReport])
  const regenBarColors = useMemo(
    () => regenByStep.map((d) => (d.value >= 6 ? DANGER_COLOR : d.value >= 3 ? WARN_COLOR : CHART_COLOR)),
    [regenByStep]
  )
  const stepTokenByName = useMemo(() => Object.fromEntries(stepEntries.map(([step, b]) => [step, b.total_tokens])), [stepEntries])
  const costliestRegenStep = useMemo(() => {
    const withTokens = regenByStep.filter((d) => d.value > 0 && stepTokenByName[d.name])
    if (!withTokens.length) return null
    return withTokens.reduce((a, b) => (stepTokenByName[a.name] > stepTokenByName[b.name] ? a : b))
  }, [regenByStep, stepTokenByName])
  const costByStep = useMemo(
    () => stepEntries.map(([step, b]) => ({ name: step, value: b.estimated_cost_usd })).filter((d) => d.value > 0),
    [stepEntries]
  )
  const actionByType = useMemo(
    () => Object.entries(regenReport?.by_action ?? {}).map(([action, value]) => ({ name: action, value })),
    [regenReport]
  )

  if (!run) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">เลือกหรือสร้าง run ก่อน เพื่อดูรายงานการใช้งาน</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Usage Report — {run.title || run.topic}</CardTitle>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            รีเฟรช
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => report && downloadCsv(report)}
            disabled={!report || report.records.length === 0}
          >
            <Download size={13} />
            ดาวน์โหลด CSV
          </Button>
        </div>
      </CardHeader>

      <div className="flex gap-1 border-b px-6">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            {t.key === "regen" && regenReport && regenReport.total > 0 && (
              <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-2xs font-semibold text-muted-foreground">
                {regenReport.total}
              </span>
            )}
          </button>
        ))}
      </div>

      <CardContent className="flex flex-col gap-5 pt-5">
        {loading && <p className="text-sm text-muted-foreground">กำลังโหลด...</p>}
        {error && <ErrorBox>{error}</ErrorBox>}
        {report && report.records.length === 0 && !loading && (
          <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูลการใช้งานสำหรับ run นี้</p>
        )}

        {report && report.records.length > 0 && (
          <>
            {tab === "summary" && (
              <div className="flex flex-col gap-5">
                <div className="rounded-lg border border-warning/25 bg-warning/5 px-3 py-2 text-2xs text-warning">
                  ⚠️ {report.cost_disclaimer} (อัตราแลกเปลี่ยนที่ใช้: 1 USD ≈ {report.usd_to_thb_rate.toFixed(0)} THB — ค่าคงที่ ไม่ใช่เรตสด)
                </div>

                <CostRatesEditor rates={rates} onSaved={onRateSaved} />

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <StatTile
                    label="ค่าใช้จ่ายโดยประมาณ"
                    value={`$${report.totals.estimated_cost_usd.toFixed(2)}`}
                    sub={`≈ ฿${(report.totals.estimated_cost_usd * report.usd_to_thb_rate).toFixed(2)} (ประมาณการ)`}
                  />
                  <StatTile label="จำนวนครั้งที่เรียกทั้งหมด" value={report.totals.calls.toLocaleString()} />
                  <StatTile label="Total tokens" value={report.totals.total_tokens.toLocaleString()} />
                  <StatTile
                    label="เฉลี่ย tokens/ครั้ง"
                    value={avgTokens(report.totals).toLocaleString()}
                    sub={`เฉลี่ย ${avgDurationSec(report.totals).toFixed(1)}s/ครั้ง`}
                  />
                </div>

                {costliestRegenStep && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-xs text-warning">
                    <span className="mt-0.5">💡</span>
                    <span>
                      <strong>{stepLabel(costliestRegenStep.name)}</strong> คือ step ที่ token สูงสุดในบรรดา step ที่ต้อง regenerate/แก้ไขบ่อย
                      ({costliestRegenStep.value} ครั้ง) — ลองดูแท็บ "รายงานตรวจแก้" เพื่อดูว่าช็อตไหนเป็นตัวดูดต้นทุน
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-muted-foreground">สัดส่วนค่าใช้จ่ายรายขั้นตอน</label>
                    <DonutChart data={costByStep} unit="USD" labelFn={stepLabel} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-muted-foreground">ค่าใช้จ่ายสะสมตามลำดับขั้นตอน (Project Journey)</label>
                    <CumulativeCostChart byStep={report.by_step} />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-muted-foreground">ตาม step (รายละเอียด)</label>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      {TABLE_HEAD("step")}
                      <tbody>
                        {stepEntries.map(([step, b]) => (
                          <BucketRow key={step} label={stepLabel(step)} b={b} maxTokens={maxTokens} maxDuration={maxDuration} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {tab === "volume" && (
              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs text-muted-foreground">
                        {tokenMetric === "total" ? "Total tokens ต่อ step" : "เฉลี่ย tokens ต่อครั้ง ต่อ step"}
                      </label>
                      <div className="flex items-center gap-1 rounded-lg border bg-background p-0.5">
                        <button
                          onClick={() => setTokenMetric("total")}
                          className={cn(
                            "rounded px-2 py-0.5 text-2xs font-medium transition-colors",
                            tokenMetric === "total" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          ยอดรวม
                        </button>
                        <button
                          onClick={() => setTokenMetric("average")}
                          className={cn(
                            "rounded px-2 py-0.5 text-2xs font-medium transition-colors",
                            tokenMetric === "average" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          เฉลี่ย/ครั้ง
                        </button>
                      </div>
                    </div>
                    <StepBarChart
                      title=""
                      data={tokenMetric === "total" ? tokensByStep : avgTokensByStep}
                      unit={tokenMetric === "total" ? "tokens" : "tokens/ครั้ง"}
                      compact
                    />
                  </div>
                  <StepBarChart title="เฉลี่ยเวลา (วินาที) ต่อครั้ง ต่อ step" data={avgDurationByStep} unit="วินาที/ครั้ง" />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-muted-foreground">ตาม agent (การเรียก LLM แยกย่อย)</label>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      {TABLE_HEAD("agent")}
                      <tbody>
                        {agentEntries.map(([agent, b]) => (
                          <BucketRow key={agent} label={agent} b={b} maxTokens={maxAgentTokens} maxDuration={maxAgentDuration} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {tab === "regen" && (
              <div className="flex flex-col gap-5">
                <p className="text-2xs text-muted-foreground">
                  นับเฉพาะตอนที่คุณกด "regenerate/แก้ไข/อัปโหลดทับ" บนผลลัพธ์ที่ AI สร้างไว้แล้ว (ไม่นับการ generate ครั้งแรก) —
                  ยิ่งเยอะ ยิ่งบอกว่า step/ช็อตนั้น AI ยังทำได้ไม่ดีพอ
                </p>
                {regenError && <ErrorBox>{regenError}</ErrorBox>}
                {regenReport && regenReport.total === 0 && (
                  <p className="text-sm text-muted-foreground">ยังไม่มีการ regenerate/แก้ไขสำหรับ run นี้ — ดีมาก 🎉</p>
                )}
                {regenReport && regenReport.total > 0 && (
                  <>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <StatTile label="จำนวนครั้งที่ต้องแก้ทั้งหมด" value={regenReport.total.toLocaleString()} />
                      {Object.entries(regenReport.by_action)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 3)
                        .map(([action, count]) => (
                          <StatTile key={action} label={action} value={count.toLocaleString()} />
                        ))}
                    </div>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs text-muted-foreground">จำนวนครั้งที่ต้อง regenerate/แก้ไข ต่อ step</label>
                        <StepBarChart title="" data={regenByStep} unit="ครั้ง" barColors={regenBarColors} />
                        <p className="mt-1 text-2xs text-muted-foreground">
                          <span className="mr-1 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: WARN_COLOR }} /> 3-5 ครั้ง ·{" "}
                          <span className="mr-1 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: DANGER_COLOR }} /> 6 ครั้งขึ้นไป
                        </p>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs text-muted-foreground">สัดส่วนพฤติกรรมการแก้ไข</label>
                        <DonutChart data={actionByType} unit="ครั้ง" />
                      </div>
                    </div>

                    {regenReport.top_shots.length > 0 && (
                      <div>
                        <label className="mb-1.5 block text-xs text-muted-foreground">
                          ช็อตที่ต้องแก้บ่อยที่สุด (สัญญาณว่าฉาก/ช็อตนี้ยากสำหรับ AI) — คลิกเพื่อกลับไปดูช็อตนั้น
                        </label>
                        <TopShotsChart shots={regenReport.top_shots} />
                        <div className="mt-3 overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-left text-xs text-muted-foreground">
                                <th className="pb-1.5 font-medium">ช็อต</th>
                                <th className="pb-1.5 pr-3 text-right font-medium">จำนวนครั้ง</th>
                                <th className="pb-1.5 text-left font-medium">แยกตาม step</th>
                              </tr>
                            </thead>
                            <tbody>
                              {regenReport.top_shots.map((sh) => {
                                const severe = sh.count >= 6 ? DANGER_COLOR : sh.count >= 3 ? WARN_COLOR : undefined
                                // Jump to whichever step this shot was regenerated in most.
                                const topStep = Object.entries(sh.steps).sort((a, b) => b[1] - a[1])[0]?.[0]
                                const target = topStep ? STEP_JUMP_TARGET[topStep] : undefined
                                return (
                                  <tr key={`${sh.scene_id}.${sh.no}`} className="border-t">
                                    <td className="py-1.5 pr-3 font-mono">
                                      {onJumpToShot && target ? (
                                        <button
                                          onClick={() => onJumpToShot(target.step, target.idPrefix, sh.scene_id, sh.no)}
                                          className="text-primary underline-offset-2 hover:underline"
                                          title={`ไปที่ ${sh.scene_id}.${sh.no} ใน step ${target.step}`}
                                        >
                                          {sh.scene_id}.{sh.no}
                                        </button>
                                      ) : (
                                        <span>{sh.scene_id}.{sh.no}</span>
                                      )}
                                    </td>
                                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", severe ? "text-white" : "")} style={severe ? { background: severe } : undefined}>
                                        {sh.count}
                                      </span>
                                    </td>
                                    <td className="py-1.5 text-muted-foreground">
                                      {Object.entries(sh.steps).map(([step, c]) => `${stepLabel(step)} ×${c}`).join(" · ")}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
