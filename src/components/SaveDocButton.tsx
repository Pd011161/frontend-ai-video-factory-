import { useState } from "react"
import { ApiError } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { ErrorText } from "@/components/StepChrome"

type LostShot = { scene_id: string; no: number; has_image: boolean; has_video: boolean }

/** Manual-save control for a step's edited document (PUT /runs/{id}/research|script|storyboard).
 *
 * Rendered next to DocVersionBar in every step that allows text edits. Shows only while an edit is
 * pending (`dirty`) — the step endpoints already persist everything they *generate*, this exists
 * for the hand-typed edits that used to live only in React state and vanish on refresh.
 *
 * The storyboard save can 409: media links carry forward keyed on (scene_id, shot.no), so an edit
 * that renumbers/removes a shot orphans its generated image/video. The server refuses first and
 * returns the loss list; the confirm box here retries with force=true. */
export function SaveDocButton({
  dirty,
  save,
  onSaved,
}: {
  dirty: boolean
  /** Perform the save. `force` is the user's explicit "yes, drop that media" confirmation. */
  save: (force: boolean) => Promise<{ version: number; saved: boolean }>
  /** Called after a successful save so the step can lift the edited doc up + clear its dirty state. */
  onSaved: (version: number) => void
}) {
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<number | null>(null)
  const [error, setError] = useState("")
  const [lost, setLost] = useState<LostShot[] | null>(null)

  const doSave = async (force = false) => {
    setBusy(true)
    setError("")
    setLost(null)
    try {
      const r = await save(force)
      setSaved(r.version)
      onSaved(r.version)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const detail = (e.body as { detail?: { lost_media?: LostShot[] } } | null)?.detail
        setLost(detail?.lost_media ?? [])
      } else {
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setBusy(false)
    }
  }

  if (!dirty && lost === null) {
    // after a save the parent clears its edited state → dirty flips false; leave a small receipt
    return saved !== null ? <span className="text-xs text-muted-foreground">บันทึกแล้ว (v{saved})</span> : null
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => doSave(false)}
                title="บันทึกการแก้ไขเป็น version ใหม่ (เก็บย้อนหลัง 3 อันล่าสุด)">
          {busy ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
        </Button>
        <span className="text-xs text-warning">มีการแก้ไขที่ยังไม่บันทึก</span>
      </div>
      {error && <ErrorText>บันทึกไม่สำเร็จ: {error}</ErrorText>}
      {lost !== null && (
        <div className="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm flex flex-col gap-2">
          <span>
            การแก้ไขนี้จะทำให้รูป/วิดีโอที่ generate ไว้ของช็อตต่อไปนี้หลุดออก (เลขช็อตเปลี่ยนหรือช็อตถูกลบ):
          </span>
          <ul className="list-disc pl-5 text-xs">
            {lost.map((l) => (
              <li key={`${l.scene_id}:${l.no}`}>
                ฉาก {l.scene_id} ช็อต {l.no}
                {l.has_image ? " — มีรูป" : ""}
                {l.has_video ? " — มีวิดีโอ" : ""}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => doSave(true)}>
              บันทึกต่อ (ยอมให้หลุด)
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setLost(null)}>
              ยกเลิก
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
