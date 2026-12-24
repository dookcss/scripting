import {
  Button,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  Toggle,
  VStack,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import { ACCENT } from "../ui"
import { BorderedCard, HairlineDivider, SettingIconBadge } from "../settings/SettingsPrimitives"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_PADDING,
  SETTINGS_ROW_GAP,
  SETTINGS_ROW_TEXT_INSET,
  SETTINGS_TILE_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "../settings/settings-layout"

interface ConsoleControlCardProps {
  enabled: boolean
  count: number
  capacity: number
  isDark: boolean
  copiedRecently: boolean
  onToggleDebug: (next: boolean) => void
  onCopyAll: () => void
  onEmitProbe: () => void
  onClear: () => void
}

export function ConsoleControlCard({
  enabled,
  count,
  capacity,
  isDark,
  copiedRecently,
  onToggleDebug,
  onCopyAll,
  onEmitProbe,
  onClear,
}: ConsoleControlCardProps) {
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2 - SETTINGS_CARD_PADDING * 2)
  const meterWidth = Math.max(80, innerWidth - SETTINGS_ROW_TEXT_INSET)
  const actionGrid = splitColumns(innerWidth, 3, 8)
  const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"
  const ratio = capacity > 0 ? Math.min(1, Math.max(0, count / capacity)) : 0
  const capacityColor: Color = ratio >= 0.85 ? "systemOrange" : enabled ? "systemGreen" : "systemBlue"
  const canClear = count > 0

  return (
    <VStack alignment="center" spacing={0} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
      <BorderedCard borderColor={borderTone} surfaceColor="secondarySystemBackground" spacing={12}>
        <VStack alignment="leading" spacing={8} modifiers={modifiers().frame({ width: innerWidth, alignment: "leading" })}>
          <HStack spacing={SETTINGS_ROW_GAP} modifiers={modifiers().frame({ width: innerWidth, alignment: "leading" })}>
            <SettingIconBadge
              systemName="ladybug.fill"
              tint={enabled ? "systemGreen" : "secondaryLabel"}
              badgeBackground={
                enabled
                  ? (isDark ? "rgba(48, 209, 88, 0.18)" : "rgba(52, 199, 89, 0.12)")
                  : "tertiarySystemBackground"
              }
            />
            <Toggle value={enabled} onChanged={onToggleDebug}>
              <VStack alignment="leading" spacing={1}>
                <Text font="subheadline" bold foregroundStyle="label">
                  详细调试日志
                </Text>
                <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1}>
                  关闭时仍保留警告与错误记录
                </Text>
              </VStack>
            </Toggle>
          </HStack>

          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers()
              .padding({ leading: SETTINGS_ROW_TEXT_INSET })
              .frame({ width: innerWidth, alignment: "leading" })}
          >
            <HStack modifiers={modifiers().frame({ width: meterWidth, alignment: "leading" })}>
              <Text font="caption2" foregroundStyle="secondaryLabel">
                内存脱敏缓冲水位
              </Text>
              <Spacer />
              <Text
                font="caption2"
                bold
                monospacedDigit
                foregroundStyle="secondaryLabel"
                contentTransition="numericText"
              >
                {`${count} / ${capacity}`}
              </Text>
            </HStack>
            <ProgressView
              value={ratio}
              total={1}
              progressViewStyle="linear"
              modifiers={modifiers()
                .frame({ width: meterWidth })
                .tint(capacityColor)}
            />
          </VStack>
        </VStack>

        <HairlineDivider leading={0} />

        <HStack
          spacing={actionGrid.gap}
          modifiers={modifiers().frame({ width: innerWidth, alignment: "center" })}
        >
          <ConsoleActionTile
            width={actionGrid.itemWidth}
            icon={copiedRecently ? "checkmark.circle.fill" : "doc.on.doc"}
            label={copiedRecently ? "已复制" : "复制日志"}
            iconTint={copiedRecently ? "systemGreen" : "label"}
            activeBg={
              copiedRecently
                ? (isDark ? "rgba(48, 209, 88, 0.16)" : "rgba(52, 199, 89, 0.12)")
                : "tertiarySystemBackground"
            }
            onPress={onCopyAll}
          />
          <ConsoleActionTile
            width={actionGrid.itemWidth}
            icon="paperplane.fill"
            label="测试探针"
            iconTint="systemBlue"
            activeBg="tertiarySystemBackground"
            onPress={onEmitProbe}
          />
          <ConsoleActionTile
            width={actionGrid.itemWidth}
            icon="trash"
            label="清空缓存"
            iconTint={canClear ? ACCENT : "tertiaryLabel"}
            activeBg="tertiarySystemBackground"
            dimmed={!canClear}
            onPress={() => {
              if (canClear) onClear()
            }}
          />
        </HStack>
      </BorderedCard>
    </VStack>
  )
}

function ConsoleActionTile({
  width,
  icon,
  label,
  iconTint,
  activeBg,
  dimmed = false,
  onPress,
}: {
  width: number
  icon: string
  label: string
  iconTint: Color
  activeBg: Color
  dimmed?: boolean
  onPress: () => void
}) {
  return (
    <Button action={onPress} modifiers={modifiers().buttonStyle("plain")}>
      <VStack
        alignment="center"
        spacing={5}
        modifiers={modifiers()
          .padding({ horizontal: 4, vertical: 8 })
          .frame({ width, height: 54, alignment: "center" })
          .background(activeBg)
          .clipShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })
          .opacity(dimmed ? 0.55 : 1)}
      >
        <Image systemName={icon} font="subheadline" foregroundStyle={iconTint} />
        <Text
          font="caption2"
          bold
          foregroundStyle={dimmed ? "tertiaryLabel" : "label"}
          lineLimit={1}
          minScaleFactor={0.82}
        >
          {label}
        </Text>
      </VStack>
    </Button>
  )
}
