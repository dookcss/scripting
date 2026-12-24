import { Text } from "scripting"
import type { Color } from "scripting"

export type TagBadgeTone = "info" | "neutral" | "warning"

const TONES: Record<TagBadgeTone, { foreground: Color; background: Color }> = {
  info: { foreground: "systemBlue", background: "rgba(0,122,255,0.12)" },
  neutral: { foreground: "secondaryLabel", background: "rgba(120,120,128,0.12)" },
  warning: { foreground: "systemOrange", background: "rgba(255,149,0,0.12)" },
}

type TagBadgeProps = {
  text: string
  tone?: TagBadgeTone
}

export function TagBadge({ text, tone = "info" }: TagBadgeProps) {
  const palette = TONES[tone]

  return (
    <Text
      font={10}
      fontWeight="semibold"
      foregroundStyle={palette.foreground}
      lineLimit={1}
      padding={{ horizontal: 6, vertical: 2 }}
      background={{
        style: palette.background,
        shape: { type: "rect", cornerRadius: 4 },
      }}
    >
      {text}
    </Text>
  )
}
