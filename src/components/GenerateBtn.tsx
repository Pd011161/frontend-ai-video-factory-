import { Square } from "lucide-react"
import { Button } from "@/components/ui/button"

export function GenerateBtn({
  loading,
  disabled,
  onClick,
  onStop,
  label = "Generate",
  className = "",
}: {
  loading: boolean
  disabled?: boolean
  onClick: () => void
  onStop: () => void
  label?: string
  className?: string
}) {
  if (loading) {
    return (
      <Button variant="outline" onClick={onStop} type="button" className={className}>
        <Square size={14} />
        หยุด
      </Button>
    )
  }
  return (
    <Button onClick={onClick} disabled={disabled} type="button" className={className}>
      {label}
    </Button>
  )
}
