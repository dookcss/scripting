import { Button, Image, Text, VStack } from "scripting"
import { ACCENT } from "../theme/theme"

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <VStack
      spacing={16}
      padding={32}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
    >
      <Image systemName="exclamationmark.triangle.fill" font={48} foregroundStyle="secondaryLabel" />
      <Text font="headline" multilineTextAlignment="center" foregroundStyle="secondaryLabel">
        {message || "发生未知错误"}
      </Text>
      {onRetry ? (
        <Button title="重试" tint={ACCENT} action={onRetry} />
      ) : null}
    </VStack>
  )
}