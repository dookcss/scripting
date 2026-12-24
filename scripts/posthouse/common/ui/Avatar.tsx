import { Text, VStack } from "scripting"
import type { Color } from "scripting"

const AVATAR_COLORS: readonly Color[] = [
  "#34C759",
  "#007AFF",
  "#5856D6",
  "#FF9500",
  "#FF2D55",
]

const FONT_RATIO = 0.45

export function avatarInitial(text: string): string {
  return text.trim().charAt(0).toUpperCase() || "?"
}

export function pickAvatarColor(seed: string): Color {
  const code = seed.trim().charCodeAt(0)
  const index = Number.isFinite(code) ? code % AVATAR_COLORS.length : 0
  return AVATAR_COLORS[index]
}

type AvatarBadgeProps = {

  text: string

  size?: number

  color?: Color
}

export function AvatarBadge({ text, size = 40, color }: AvatarBadgeProps) {
  return (
    <VStack
      alignment="center"
      spacing={0}
      frame={{ width: size, height: size }}
      background={{
        style: color ?? pickAvatarColor(text),
        shape: { type: "rect", cornerRadius: size / 2 },
      }}
    >
      <Text
        font={Math.round(size * FONT_RATIO)}
        fontWeight="bold"
        foregroundStyle="white"
      >
        {text}
      </Text>
    </VStack>
  )
}
