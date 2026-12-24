import { Button, Image } from "scripting"
import { ACCENT } from "../theme/theme"

export function ExitButton({ action }: { action: () => void }) {
  return (
    <Button buttonStyle="plain" tint={ACCENT} action={action}>
      <Image systemName="xmark.circle.fill" font={17} foregroundStyle={ACCENT} />
    </Button>
  )
}