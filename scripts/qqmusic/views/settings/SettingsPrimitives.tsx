import {
  HStack,
  Image,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_PADDING,
  SETTINGS_CARD_RADIUS,
  SETTINGS_ICON_RADIUS,
  SETTINGS_ICON_SIZE,
  SETTINGS_ROW_TEXT_INSET,
  getSettingsContentWidth,
} from "./settings-layout"

export function BorderedCard({
  borderColor = "separator",
  surfaceColor = "secondarySystemBackground",
  borderWidth = SETTINGS_CARD_BORDER,
  cornerRadius = SETTINGS_CARD_RADIUS,
  contentPadding = SETTINGS_CARD_PADDING,
  spacing = 12,
  children,
}: {
  borderColor?: Color
  surfaceColor?: Color
  borderWidth?: number
  cornerRadius?: number
  contentPadding?: number | { horizontal?: number; vertical?: number; top?: number; bottom?: number; leading?: number; trailing?: number }
  spacing?: number
  children: any
}) {
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - borderWidth * 2)
  const innerRadius = Math.max(4, cornerRadius - borderWidth)

  return (
    <VStack
      alignment="center"
      spacing={0}
      modifiers={modifiers()
        .padding(borderWidth)
        .background(borderColor)
        .clipShape({ type: "rect", cornerRadius, style: "continuous" })}
    >
      <VStack
        alignment="leading"
        spacing={spacing}
        modifiers={modifiers()
          .padding(contentPadding)
          .frame({ width: innerWidth, alignment: "leading" })
          .background(surfaceColor)
          .clipShape({ type: "rect", cornerRadius: innerRadius, style: "continuous" })}
      >
        {children}
      </VStack>
    </VStack>
  )
}

export function SettingsSectionHeader({
  icon,
  title,
  trailing,
}: {
  icon: string
  title: string
  trailing?: any
}) {
  return (
    <HStack
      spacing={7}
      modifiers={modifiers().frame({ width: getSettingsContentWidth(), alignment: "leading" })}
    >
      <Image systemName={icon} font="caption" bold foregroundStyle="secondaryLabel" />
      <Text font="subheadline" bold foregroundStyle="secondaryLabel">
        {title}
      </Text>
      <Spacer />
      {trailing ?? null}
    </HStack>
  )
}

export function SettingIconBadge({
  systemName,
  tint = "secondaryLabel",
  badgeBackground = "tertiarySystemBackground",
  size = SETTINGS_ICON_SIZE,
  cornerRadius = SETTINGS_ICON_RADIUS,
}: {
  systemName: string
  tint?: Color
  badgeBackground?: Color
  size?: number
  cornerRadius?: number
}) {
  return (
    <HStack
      modifiers={modifiers()
        .frame({ width: size, height: size })
        .background(
          <RoundedRectangle
            cornerRadius={cornerRadius}
            style="continuous"
            modifiers={modifiers().foregroundStyle(badgeBackground)}
          />,
        )}
    >
      <Image systemName={systemName} font="subheadline" foregroundStyle={tint} />
    </HStack>
  )
}

export function StatusPill({
  icon,
  text,
  foreground = "secondaryLabel",
  pillBackground = "tertiarySystemFill",
}: {
  icon?: string
  text: string
  foreground?: Color
  pillBackground?: Color
}) {
  return (
    <HStack
      spacing={4}
      modifiers={modifiers()
        .padding({ horizontal: 8, vertical: 4 })
        .background(pillBackground)
        .clipShape("capsule")}
    >
      {icon ? <Image systemName={icon} font="caption2" foregroundStyle={foreground} /> : null}
      <Text font="caption2" bold foregroundStyle={foreground} lineLimit={1}>
        {text}
      </Text>
    </HStack>
  )
}

export function HairlineDivider({ leading = SETTINGS_ROW_TEXT_INSET }: { leading?: number }) {
  return (
    <HStack
      modifiers={modifiers()
        .frame({ maxWidth: "infinity" })
        .padding({ leading })}
    >
      <HStack
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", height: 0.5 })
          .background("separator")}
      />
    </HStack>
  )
}
