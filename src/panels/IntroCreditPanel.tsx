import { useEffect, useState } from "react"
import { Clapperboard, Loader2, Trash2, Upload } from "lucide-react"
import { bumpersApi, type BumperKind } from "@/lib/api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { ErrorBox } from "@/components/StepChrome"

/** One manage page for both episode bumpers: the Intro clip the merge step prepends and the
 * End-credit clip it appends. Modeled on SceneDefaultPanel — upload/preview/delete of a single
 * global asset — except the asset is a video, so the preview is a playable <video>. The backend
 * normalizes every upload to the merge standard (1280x720, 24fps) on arrival. */

const CARDS: { kind: BumperKind; title: string; desc: string }[] = [
  { kind: "intro", title: "Intro (เปิดเรื่อง)", desc: "ถูกต่อเป็นคลิปแรกสุดของวิดีโอรวมในขั้น Merge" },
  { kind: "end_credit", title: "End credit (ปิดท้าย)", desc: "ถูกต่อเป็นคลิปสุดท้ายของวิดีโอรวมในขั้น Merge" },
]

function BumperCard({ kind, title, desc }: { kind: BumperKind; title: string; desc: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    bumpersApi
      .status()
      .then((s) => alive && (setUrl(s[kind]), setLoaded(true)))
      .catch(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [kind])

  const onFile = async (file: File | null) => {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      const r = await bumpersApi.upload(kind, file)
      setUrl(r.url)
      setTick((t) => t + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async () => {
    setBusy(true)
    setError("")
    try {
      await bumpersApi.remove(kind)
      setUrl(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "ลบไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {url ? (
          /* eslint-disable-next-line jsx-a11y/media-has-caption */
          <video
            key={tick}
            src={`${bumpersApi.previewUrl(kind)}?t=${tick}`}
            controls
            playsInline
            className="max-h-64 w-full rounded-lg border bg-black"
          />
        ) : (
          <div className="flex h-28 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
            {loaded ? "ยังไม่ได้ตั้งค่า — อัปโหลดไฟล์วิดีโอ" : "กำลังโหลด…"}
          </div>
        )}
        <p className="text-2xs text-muted-foreground leading-tight">
          {desc} · ไฟล์จะถูกแปลงเป็น 1280x720 / 24fps อัตโนมัติให้เข้าชุดกับคลิปที่เรนเดอร์
        </p>
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-secondary">
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            {busy ? "กำลังประมวลผล…" : url ? "เปลี่ยนวิดีโอ" : "อัปโหลดวิดีโอ"}
            <input
              type="file"
              accept="video/*"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                onFile(e.target.files?.[0] ?? null)
                e.target.value = ""
              }}
            />
          </label>
          {url && (
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
            >
              <Trash2 size={13} /> ลบ
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export function IntroCreditPanel() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={<Clapperboard />}
        title="Intro / End credit"
        status="คลิปเปิด-ปิดเรื่องส่วนกลาง — ขั้น Merge ต่อ Intro นำหน้าและ End credit ปิดท้ายให้อัตโนมัติ"
      />
      {CARDS.map((c) => (
        <BumperCard key={c.kind} {...c} />
      ))}
    </div>
  )
}
