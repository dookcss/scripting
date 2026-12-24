import { ProgressView, VStack } from "scripting"
import { ACCENT } from "../theme/theme"

export function LoadingView() {
  return (
    <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}>
      <ProgressView tint={ACCENT} />
    </VStack>
  )
}