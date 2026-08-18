import { BrandPanel } from "@/panels/BrandPanel"
import { PageHeader } from "@/components/PageHeader"
import { Store } from "lucide-react"
import { MenuPanel } from "@/panels/MenuPanel"
import { CharacterPanel, SceneDefaultPanel } from "@/panels/CharacterPanel"

export function ManagePanel() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon={<Store />} title="Brand / Menu" status="ตัวตนของช่อง — ตัวละคร ฉาก แบรนด์ และเมนูที่ทุก run อ้างอิง" />
      <CharacterPanel />
      <SceneDefaultPanel />
      <BrandPanel />
      <MenuPanel />
    </div>
  )
}
