import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Clapperboard, X } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { bumpersApi, resolveMediaUrl, stepsApi, type StoryboardDocument } from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { ErrorBox, DoneBox } from "@/components/StepChrome"
import { VideoModal, ExpandVideoBtn } from "@/components/VideoModal"
import { JoinBadge } from "@/components/JoinControls"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useReportDone } from "@/contexts/StepDoneContext"

/** Preview card for a configured intro/end-credit bumper, slotted into the clip list at its real
 * merge position (intro before #1, credit after the last shot) so the list IS the merge order.
 * Same card shell as the shot clips; the label marks it as config, not a shot. */
function BumperPreviewCard({
  kind,
  order,
  title,
  onDuration,
  onExpand,
}: {
  kind: "intro" | "end_credit"
  order: number
  title: string
  onDuration: (d: number) => void
  onExpand: (src: string) => void
}) {
  const src = bumpersApi.previewUrl(kind)
  return (
    <div className="rounded-xl border border-structure/40 bg-card overflow-hidden">
      <div className="flex items-center gap-2 px-2.5 py-1.5 border-b bg-structure/10">
        <span className="text-2xs font-bold text-structure bg-structure/10 px-1.5 py-0.5 rounded shrink-0">
          #{order}
        </span>
        <span className="text-2xs font-semibold truncate">{title}</span>
        <span className="ml-auto shrink-0 rounded-full bg-structure/10 px-1.5 py-0.5 text-2xs text-structure">config</span>
      </div>
      <div className="relative bg-black">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          src={src}
          controls
          preload="metadata"
          className="w-full aspect-video"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration
            if (Number.isFinite(d)) onDuration(d)
          }}
        />
        <ExpandVideoBtn onClick={() => onExpand(src)} />
      </div>
    </div>
  )
}

/** Final merge — its own pipeline step. Pulls each shot's rendered clip + transition (join_with_prev)
 * + caption (voice_over) + effects straight from the board handed down by the Video step (Step6). */
export function Step7Merge({ topic, storyboard }: { topic: string; storyboard: StoryboardDocument }) {
  const { run } = useRun()
  const allShots = storyboard.scenes.flatMap((sc) => sc.shots.map((sh) => ({ sc, sh })))
  // Shots with no clip are dropped from the merge — resolved once here rather than inside doMerge so
  // the preview list below IS the merge input, not a second guess at it.
  const included = allShots.filter(({ sh }) => sh.generated_video)
  const haveVideos = included.length > 0

  const [merge, setMerge] = useState<{ loading: boolean; status: string; error: string; url: string; count: number; warning: string; skipped: string[] }>(
    { loading: false, status: "", error: "", url: "", count: 0, warning: "", skipped: [] }
  )
  const [mergedExpanded, setMergedExpanded] = useState(false)
  const [expandedClip, setExpandedClip] = useState<string | null>(null)
  const [durations, setDurations] = useState<Record<string, number>>({})
  const abort = useRef<AbortController | null>(null)
  // Done = a merged file actually exists for this session, not "you got here".
  useReportDone(7, !!merge.url)

  // Configured intro/end-credit bumpers — shown as chips and included by default; the checkbox
  // exists so a plain merge doesn't require deleting the config.
  const [bumpers, setBumpers] = useState<{ intro: boolean; end_credit: boolean }>({ intro: false, end_credit: false })
  const [includeBumpers, setIncludeBumpers] = useState(true)
  useEffect(() => {
    let alive = true
    bumpersApi
      .status()
      .then((s) => alive && setBumpers({ intro: !!s.intro, end_credit: !!s.end_credit }))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  const haveBumpers = bumpers.intro || bumpers.end_credit

  // bumper durations live in the same map under reserved labels so the total is the real merge length
  const totalSeconds =
    included.reduce((n, { sc, sh }) => n + (durations[`${sc.scene_id}.${sh.no}`] ?? 0), 0) +
    (includeBumpers ? (bumpers.intro ? durations["__intro__"] ?? 0 : 0) + (bumpers.end_credit ? durations["__credit__"] ?? 0 : 0) : 0)
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`

  // Always raw: video is stream-copied — the only path that loses 0% quality. The transition/
  // fade/effect pipeline re-encoded twice (libx264 default CRF) and cost ~9% edge energy.
  const doMerge = async () => {
    const urls = included.map(({ sh }) => sh.generated_video)
    const transitions = included.map(({ sh }) => sh.join_with_prev || "cut")
    const captions = included.map(({ sh }) => sh.voice_over || "")
    const effects = included.map(({ sh }) => ({ speed: sh.speed ?? 1.0, ken_burns: sh.ken_burns ?? false }))
    if (!urls.length) return
    setMerge({ loading: true, status: "Merging…", error: "", url: "", count: 0, warning: "", skipped: [] })
    const ac = new AbortController()
    abort.current = ac
    try {
      for await (const ev of stepsApi.merge({ topic, video_urls: urls, transitions, captions, effects, run_id: run?.id ?? null, raw: true, include_bumpers: includeBumpers }, ac.signal)) {
        if (ev.type === "status") setMerge((m) => ({ ...m, status: String(ev.message ?? "") }))
        else if (ev.type === "merged")
          setMerge((m) => ({
            ...m,
            url: String(ev.url),
            count: Number(ev.count ?? 0),
            warning: String(ev.subtitles_warning ?? ""),
            skipped: (ev.skipped as string[]) ?? [],
          }))
        else if (ev.type === "error") setMerge((m) => ({ ...m, error: String(ev.message ?? "") }))
      }
    } catch (e) {
      setMerge((m) => ({ ...m, error: e instanceof Error && e.name === "AbortError" ? "หยุดโดยผู้ใช้" : "Request failed" }))
    } finally {
      abort.current = null
      setMerge((m) => ({ ...m, loading: false, status: "" }))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={<Clapperboard />}
        title="Merge"
        status={merge.url ? "วิดีโอรวมพร้อมดาวน์โหลดแล้ว" : `${included.length} / ${allShots.length} ช็อตเรนเดอร์เสร็จแล้ว`}
        actions={
          <>
            {merge.status && <span className="text-2xs text-muted-foreground font-mono bg-secondary border px-2 py-1 rounded-lg">{merge.status}</span>}
            {merge.url && (
              <a
                href={resolveMediaUrl(merge.url)}
                download
                className="inline-flex items-center gap-1.5 rounded-md border border-structure/25 bg-structure/5 px-3 py-1.5 text-xs font-semibold text-structure transition-colors hover:bg-structure/10"
              >
                ดาวน์โหลด final.mp4
              </a>
            )}
            {merge.loading ? (
              <Button onClick={() => abort.current?.abort()} variant="destructive" size="sm">
                <X size={14} /> หยุดทำงาน
              </Button>
            ) : (
              <Button
                onClick={() => doMerge()}
                disabled={!haveVideos}
                size="sm"
                className="gap-1.5"
                title="ต่อคลิปตามลำดับโดยไม่แปลงไฟล์วิดีโอ — คุณภาพเท่าคลิปต้นฉบับ 100%"
              >
                <Clapperboard size={14} /> ต่อวิดีโอ (ตามลำดับ)
              </Button>
            )}
          </>
        }
      />
      {(merge.error || merge.url) && (
      <Card className="border-structure/20">
        <CardContent className="flex flex-col gap-3 pt-6">
          {merge.error && <ErrorBox>{merge.error}</ErrorBox>}

          {merge.url && (
            <div className="rounded-2xl border border-structure/20 bg-structure/[0.02] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold">ตัวเล่นวิดีโอตัวเต็ม (รวม {merge.count} คลิป)</p>
                <DoneBox>รวมวิดีโอเสร็จสิ้น</DoneBox>
              </div>
              {merge.warning && (
                <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-2xs text-warning">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>วิดีโอนี้อาจไม่มีซับไตเติลภาษาไทย: {merge.warning}</span>
                </div>
              )}
              {merge.skipped.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-2xs text-destructive">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>ข้ามบางคลิปเนื่องจากไฟล์ไม่สมบูรณ์: {merge.skipped.length} ช็อต</span>
                </div>
              )}
              <div className="relative rounded-2xl overflow-hidden border bg-black max-w-2xl mx-auto">
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <video src={resolveMediaUrl(merge.url)} controls className="w-full max-h-96" />
                <ExpandVideoBtn onClick={() => setMergedExpanded(true)} />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {haveVideos && (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-6">
            <div className="flex items-baseline justify-between flex-wrap gap-2">
              <span className="text-xs font-bold">คลิปที่จะนำมาต่อ ({included.length} คลิป ตามลำดับนี้)</span>
              <span className="text-2xs text-muted-foreground">
                {totalSeconds > 0 && <>ความยาวรวม ~{fmt(totalSeconds)} น. · </>}
                {allShots.length - included.length > 0
                  ? `ข้าม ${allShots.length - included.length} ช็อตที่ยังไม่มีคลิป`
                  : "ครบทุกช็อต"}
              </span>
            </div>
            {haveBumpers && (
              <label className="flex flex-wrap items-center gap-2 rounded-xl border bg-secondary/20 px-3 py-2 text-2xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBumpers}
                  onChange={(e) => setIncludeBumpers(e.target.checked)}
                  disabled={merge.loading}
                />
                <span className="font-semibold">ต่อ Intro / End credit ให้อัตโนมัติ</span>
                {bumpers.intro && (
                  <span className="rounded-full bg-structure/10 px-2 py-0.5 font-medium text-structure">Intro → คลิปแรก</span>
                )}
                {bumpers.end_credit && (
                  <span className="rounded-full bg-structure/10 px-2 py-0.5 font-medium text-structure">End credit → ปิดท้าย</span>
                )}
                <span className="text-muted-foreground">(ตั้งค่าที่หน้า Intro / End credit)</span>
              </label>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {includeBumpers && bumpers.intro && (
                <BumperPreviewCard
                  kind="intro"
                  order={1}
                  title="Intro (เปิดเรื่อง)"
                  onDuration={(d) => setDurations((p) => (p["__intro__"] === d ? p : { ...p, __intro__: d }))}
                  onExpand={setExpandedClip}
                />
              )}
              {included.map(({ sc, sh }, i) => {
                const label = `${sc.scene_id}.${sh.no}`
                const src = resolveMediaUrl(sh.generated_video)
                return (
                  <div key={label} className="rounded-xl border bg-card overflow-hidden">
                    <div className="flex items-center gap-2 px-2.5 py-1.5 border-b bg-secondary/20">
                      <span className="text-2xs font-bold text-structure bg-structure/10 px-1.5 py-0.5 rounded shrink-0">
                        #{i + 1 + (includeBumpers && bumpers.intro ? 1 : 0)}
                      </span>
                      <span className="font-mono text-2xs truncate">{label}</span>
                      {/* the first clip has nothing before it, so its join is meaningless here */}
                      {i > 0 && <span className="ml-auto shrink-0"><JoinBadge join={sh.join_with_prev} /></span>}
                    </div>
                    <div className="relative bg-black">
                      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                      <video
                        src={src}
                        controls
                        preload="metadata"   // headers only — 85 shots must not each pull a whole clip
                        className="w-full aspect-video"
                        onLoadedMetadata={(e) => {
                          const d = e.currentTarget.duration
                          if (Number.isFinite(d)) setDurations((p) => (p[label] === d ? p : { ...p, [label]: d }))
                        }}
                      />
                      <ExpandVideoBtn onClick={() => setExpandedClip(src)} />
                    </div>
                    {(durations[label] || sh.voice_over) && (
                      <div className="px-2.5 py-1.5 space-y-0.5">
                        {durations[label] != null && (
                          <p className="text-2xs text-muted-foreground font-mono">{durations[label].toFixed(1)}s</p>
                        )}
                        {sh.voice_over && <p className="text-2xs text-muted-foreground line-clamp-2">{sh.voice_over}</p>}
                      </div>
                    )}
                  </div>
                )
              })}
              {includeBumpers && bumpers.end_credit && (
                <BumperPreviewCard
                  kind="end_credit"
                  order={included.length + (bumpers.intro ? 1 : 0) + 1}
                  title="End credit (ปิดท้าย)"
                  onDuration={(d) => setDurations((p) => (p["__credit__"] === d ? p : { ...p, __credit__: d }))}
                  onExpand={setExpandedClip}
                />
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {mergedExpanded && merge.url && <VideoModal src={resolveMediaUrl(merge.url)} onClose={() => setMergedExpanded(false)} />}
      {expandedClip && <VideoModal src={expandedClip} onClose={() => setExpandedClip(null)} />}
    </div>
  )
}
