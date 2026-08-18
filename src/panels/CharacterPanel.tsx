import { useEffect, useRef, useState } from "react"
import { Check, ImageIcon, Loader2, Plus, Star, Trash2, Upload } from "lucide-react"
import {
  activeConfigApi,
  brandsApi,
  charactersApi,
  mediaApi,
  type Character,
  type CharacterVoice,
} from "@/lib/api"
import { useRun } from "@/contexts/RunContext"
import { useConfigSync } from "@/contexts/ConfigSyncContext"
import { useConfirm } from "@/hooks/useConfirm"
import { ErrorBox } from "@/components/StepChrome"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

const VOICE_DEFAULTS: CharacterVoice = {
  language: "Thai",
  gender: "female",
  vo_pace: 2.5,
  tone: "",
  style: "",
}

/** Who the host IS, in words. Feeds the script's PRODUCTION SPEC — and since these belong to the
 * character now, two runs with two characters get two different people. */
function CharacterTexts({ character, onSaved }: { character: Character; onSaved: () => void }) {
  const [draft, setDraft] = useState({ name: character.name, description: character.description })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  // Re-seed when a different character is selected — the same component instance is reused.
  useEffect(() => {
    setDraft({ name: character.name, description: character.description })
  }, [character.id, character.name, character.description])

  const dirty = draft.name !== character.name || draft.description !== character.description

  const save = async () => {
    setBusy(true)
    setError("")
    try {
      await charactersApi.update(character.id, draft)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-secondary/20 p-3">
      <p className="text-sm font-semibold">ข้อมูลตัวละคร</p>
      <label className="flex flex-col gap-1">
        <span className="text-2xs text-muted-foreground">ชื่อตัวละคร (character_name)</span>
        <Input value={draft.name} disabled={busy} className="h-8 text-xs"
               onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-2xs text-muted-foreground">ลักษณะตัวละคร (character_desc)</span>
        <Textarea value={draft.description} rows={2} disabled={busy} className="text-xs"
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} />
      </label>
      {error && <ErrorBox>{error}</ErrorBox>}
      {dirty && (
        <div className="flex items-center gap-2">
          <Button size="sm" className="h-7" disabled={busy} onClick={save}>
            {busy ? <Loader2 size={12} className="animate-spin" /> : null} บันทึก
          </Button>
          <span className="text-2xs text-warning">มีการแก้ไขที่ยังไม่บันทึก</span>
        </div>
      )}
    </div>
  )
}

/** This character's narration voice — appended to every prompt_video as Omni's Voice direction. */
function VoiceCard({ character, onSaved }: { character: Character; onSaved: () => void }) {
  const merged = (): CharacterVoice => ({ ...VOICE_DEFAULTS, ...(character.voice as CharacterVoice) })
  const [draft, setDraft] = useState<CharacterVoice>(merged)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => setDraft(merged()), [character.id, JSON.stringify(character.voice)])

  const saved = merged()
  const dirty = (Object.keys(saved) as (keyof CharacterVoice)[]).some((k) => saved[k] !== draft[k])
  const set = <K extends keyof CharacterVoice>(k: K, v: CharacterVoice[K]) => setDraft({ ...draft, [k]: v })

  const save = async () => {
    setBusy(true)
    setError("")
    try {
      await charactersApi.update(character.id, { voice: draft })
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const field = (label: string, node: React.ReactNode, wide = false) => (
    <label className={`flex flex-col gap-1 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-2xs text-muted-foreground">{label}</span>
      {node}
    </label>
  )

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-secondary/20 p-3">
      <p className="text-sm font-semibold">🎙 เสียงผู้บรรยาย (Voice direction ของ Omni)</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {field("Language",
          <Input value={draft.language} disabled={busy} className="h-8 text-xs"
                 onChange={(e) => set("language", e.target.value)} />)}
        {field("Voice gender",
          <select value={draft.gender} disabled={busy}
                  onChange={(e) => set("gender", e.target.value as CharacterVoice["gender"])}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs">
            <option value="female">female</option>
            <option value="male">male</option>
          </select>)}
        {field("Speaking pace (words/sec)",
          <Input type="number" step={0.1} min={0.5} value={draft.vo_pace} disabled={busy} className="h-8 text-xs"
                 onChange={(e) => set("vo_pace", Number(e.target.value) || 0)} />)}
        {field("Tone",
          <Input value={draft.tone} disabled={busy} className="h-8 text-xs"
                 onChange={(e) => set("tone", e.target.value)} />, true)}
        {field("Style",
          <Input value={draft.style} disabled={busy} className="h-8 text-xs"
                 onChange={(e) => set("style", e.target.value)} />, true)}
      </div>
      <p className="text-2xs text-muted-foreground">
        เว้นว่าง = ใช้ค่าจาก config.yaml · <strong>แก้แล้วต้อง generate prompt ใหม่ที่ Step 5</strong> —
        prompt_video ที่สร้างไปแล้ว freeze ค่าเสียงไว้ในตัวมันเอง
      </p>
      {error && <ErrorBox>{error}</ErrorBox>}
      {dirty && (
        <div className="flex items-center gap-2">
          <Button size="sm" className="h-7" disabled={busy} onClick={save}>
            {busy ? <Loader2 size={12} className="animate-spin" /> : null} บันทึก
          </Button>
          <span className="text-2xs text-warning">มีการแก้ไขที่ยังไม่บันทึก</span>
        </div>
      )}
    </div>
  )
}

/** The reference photo. Re-uploading reuses the same S3 key, so the <img> needs a cache-buster. */
function CharacterPhoto({ character, onSaved }: { character: Character; onSaved: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [tick, setTick] = useState(0)

  const onFile = async (file: File | null) => {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      await charactersApi.uploadImage(character.id, file)
      setTick((t) => t + 1)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-secondary/20 p-3">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-background">
        {character.image ? (
          <img src={`${charactersApi.previewUrl(character.id)}?t=${tick}`} alt={character.name}
               className="h-full w-full object-cover"
               onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
            <ImageIcon size={18} />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <ImageIcon size={14} className="text-structure" /> รูปอ้างอิง (Character ref)
        </p>
        <p className="text-2xs text-muted-foreground">
          ล็อกหน้าตา/แต่งกายของคนในทุกช็อต — บันทึกขึ้น S3 ถาวร
        </p>
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-secondary">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
        {busy ? "กำลังอัป…" : character.image ? "เปลี่ยนรูป" : "อัปโหลดรูป"}
        <input type="file" accept="image/*" className="hidden" disabled={busy}
               onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      </label>
    </div>
  )
}

/** Many hosts, one picked per run — same list+detail+"use for this run" shape as BrandPanel, since
 * a run choosing a character is the same problem as a run choosing a brand. */
export function CharacterPanel() {
  const { run, patchRun } = useRun()
  const { bump: bumpConfigSync } = useConfigSync()
  const [confirm, confirmDialog] = useConfirm()
  const [characters, setCharacters] = useState<Character[] | null>(null)
  const [selectedId, setSelectedId] = useState<string>("")
  const [newName, setNewName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const reload = async () => {
    const list = await charactersApi.list()
    setCharacters(list)
    return list
  }

  useEffect(() => {
    reload().catch((e) => setError(e instanceof Error ? e.message : "โหลดรายชื่อไม่สำเร็จ"))
  }, [])

  // Open the run's own character on first load, so the panel shows what this run will actually use.
  const pickedOnce = useRef(false)
  useEffect(() => {
    if (pickedOnce.current || !characters?.length) return
    pickedOnce.current = true
    setSelectedId(run?.character_id || characters.find((c) => c.default)?.id || characters[0].id)
  }, [characters, run?.character_id])

  const selected = (characters ?? []).find((c) => c.id === selectedId) ?? null

  const create = async () => {
    if (!newName.trim()) return
    setBusy(true)
    setError("")
    try {
      const c = await charactersApi.create(newName.trim())
      setNewName("")
      await reload()
      setSelectedId(c.id)
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "สร้างไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const remove = async (c: Character) => {
    const usedBy = run?.character_id === c.id ? " (รวม run ปัจจุบัน)" : ""
    if (!(await confirm(`ลบตัวละคร "${c.name}"? · run ที่ใช้ตัวนี้${usedBy} จะกลับไปใช้ตัว default`))) return
    setError("")
    try {
      await charactersApi.delete(c.id)
      const list = await reload()
      if (selectedId === c.id) setSelectedId(list.find((x) => x.default)?.id ?? list[0]?.id ?? "")
      if (run?.character_id === c.id) patchRun({ character_id: null })
      bumpConfigSync()
    } catch (e) {
      setError(e instanceof Error ? e.message : "ลบไม่สำเร็จ")
    }
  }

  const makeDefault = async (c: Character) => {
    await charactersApi.setDefault(c.id)
    await reload()
    bumpConfigSync()
  }

  const useForRun = async () => {
    if (!run || !selected) return
    await activeConfigApi.set(run.id, { character_id: selected.id })
    patchRun({ character_id: selected.id })
    bumpConfigSync()
  }

  const saved = async () => {
    await reload()
    bumpConfigSync()   // Step 2 / Step 4 / Step 5 previews re-read on this
  }

  return (
    <Card>
      {confirmDialog}
      <CardHeader>
        <CardTitle className="text-base">Character (คนในคลิป)</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <ErrorBox>{error}</ErrorBox>}

        {run && (
          <p className="text-xs text-muted-foreground">
            Run <strong className="text-foreground">{run.title || run.topic}</strong> กำลังใช้ตัวละคร:{" "}
            {run.character_id ? (
              <span className="font-medium text-primary">
                {(characters ?? []).find((c) => c.id === run.character_id)?.name ?? run.character_id}
              </span>
            ) : (
              <span className="italic">
                ยังไม่ได้เลือก — ใช้ตัว default ({(characters ?? []).find((c) => c.default)?.name ?? "—"})
              </span>
            )}
          </p>
        )}

        <div className="flex gap-2">
          <Input className="flex-1" placeholder="ชื่อตัวละครใหม่" value={newName} disabled={busy}
                 onChange={(e) => setNewName(e.target.value)}
                 onKeyDown={(e) => e.key === "Enter" && create()} />
          <Button disabled={busy || !newName.trim()} onClick={create}>
            <Plus size={14} /> สร้าง
          </Button>
        </div>

        <div className="flex flex-col gap-0.5">
          {characters === null ? (
            <p className="text-sm text-muted-foreground">กำลังโหลด...</p>
          ) : characters.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีตัวละคร</p>
          ) : null}
          {(characters ?? []).map((c) => (
            <div key={c.id} onClick={() => setSelectedId(c.id)}
                 className={cn(
                   "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-secondary/50",
                   selectedId === c.id && "bg-primary/10 text-primary"
                 )}>
              <span className="flex-1 truncate">{c.name}</span>
              {run?.character_id === c.id && (
                <span className="flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-2xs font-medium text-success">
                  <Check size={10} /> ใช้อยู่
                </span>
              )}
              {c.default ? (
                <span className="flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-2xs font-medium text-warning">
                  <Star size={10} /> default
                </span>
              ) : (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-2xs text-muted-foreground"
                        onClick={(e) => { e.stopPropagation(); void makeDefault(c) }}>
                  ตั้งเป็น default
                </Button>
              )}
              <Button variant="ghost" size="icon"
                      className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={(e) => { e.stopPropagation(); void remove(c) }}>
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
        </div>

        {selected && (
          <Card className="bg-muted/30">
            <CardContent className="flex flex-col gap-3 pt-6">
              <div className="flex items-center justify-between gap-2">
                <strong className="truncate text-sm">{selected.name}</strong>
                {run &&
                  (run.character_id === selected.id ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
                      <Check size={12} /> ใช้กับ run นี้อยู่
                    </span>
                  ) : (
                    <Button variant="outline" size="sm" className="shrink-0" onClick={useForRun}>
                      ใช้ตัวละครนี้กับ run ปัจจุบัน
                    </Button>
                  ))}
              </div>
              <CharacterPhoto character={selected} onSaved={saved} />
              <CharacterTexts character={selected} onSaved={saved} />
              <VoiceCard character={selected} onSaved={saved} />
            </CardContent>
          </Card>
        )}
      </CardContent>
    </Card>
  )
}

/** The default background — a different subject from the character, so a different card. It is
 * also usually inert (the active brand's own scene wins), which reads as broken when it sits
 * inside a card whose other rows all take effect. */
export function SceneDefaultPanel() {
  const { run } = useRun()
  const { nonce, bump } = useConfigSync()
  const [brandName, setBrandName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [tick, setTick] = useState(0)

  // The scene fallback is only reached when the active brand has no scene image at all. Resolve
  // that here so the slot can say so, instead of looking like a setting that still does something.
  useEffect(() => {
    let alive = true
    if (!run?.brand_id) {
      setBrandName("")
      return
    }
    brandsApi
      .get(run.brand_id)
      .then((b) => alive && setBrandName(b.scenes.some((s) => s.image) ? b.name : ""))
      .catch(() => alive && setBrandName(""))
    return () => {
      alive = false
    }
  }, [run?.brand_id, nonce])

  const onFile = async (file: File | null) => {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      await mediaApi.refs.upload("scene", file)
      setTick((t) => t + 1)
      bump()
    } catch (e) {
      setError(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const unused = brandName
    ? `brand "${brandName}" มี scene ของตัวเองแล้ว — ระบบใช้ scene ของ brand เสมอ รูปนี้เป็นตัวสำรองเมื่อ brand ยังไม่มี scene`
    : ""

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">ฉากเริ่มต้น (Scene default)</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={cn("flex items-center gap-3 rounded-xl border bg-secondary/20 p-3", unused && "opacity-55")}>
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-background">
            <img src={`${mediaApi.refs.previewUrl("scene")}?t=${tick}`} alt="ฉากเริ่มต้น"
                 className="h-full w-full object-cover"
                 onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
              <ImageIcon size={14} className="text-info" /> ฉากเริ่มต้น (Scene default)
              {unused && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">
                  ไม่ถูกใช้ตอนนี้
                </span>
              )}
            </p>
            <p className="text-2xs text-muted-foreground">
              {unused || "พื้นหลังเริ่มต้น ใช้เมื่อ brand ไม่มี scene — ปกติ brand scene จะแทนที่อันนี้"}
            </p>
            {error && <ErrorBox>{error}</ErrorBox>}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-secondary">
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            {busy ? "กำลังอัป…" : "เปลี่ยนรูป"}
            <input type="file" accept="image/*" className="hidden" disabled={busy}
                   onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
          </label>
        </div>
      </CardContent>
    </Card>
  )
}
