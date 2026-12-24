import { Button, HStack, Image, Text, VStack, modifiers } from "scripting"
import type { Color } from "scripting"
import { BorderedCard } from "../settings/SettingsPrimitives"
import { SETTINGS_CARD_BORDER, SETTINGS_CARD_PADDING, getSettingsContentWidth } from "../settings/settings-layout"

interface ConsoleEmptyStateProps {
  hasAnyLogs: boolean
  isDark: boolean
  onResetFilters: () => void
  onEmitProbe: () => void
}

export function ConsoleEmptyState({
  hasAnyLogs,
  isDark,
  onResetFilters,
  onEmitProbe,
}: ConsoleEmptyStateProps) {
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2 - SETTINGS_CARD_PADDING * 2)
  const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

  return (
    <VStack alignment="center" spacing={0} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
      <BorderedCard borderColor={borderTone} surfaceColor="secondarySystemBackground" spacing={12}>
        <VStack
          alignment="center"
          spacing={10}
          modifiers={modifiers()
            .padding({ vertical: 16 })
            .frame({ width: innerWidth, alignment: "center" })}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: 46, height: 46 })
              .background("tertiarySystemBackground")
              .clipShape("circle")}
          >
            <Image
              systemName={hasAnyLogs ? "line.3.horizontal.decrease.circle" : "tray"}
              font="title3"
              foregroundStyle="secondaryLabel"
            />
          </HStack>

          <Text font="subheadline" bold foregroundStyle="label">
            {hasAnyLogs ? "当前筛选下暂无匹配日志" : "本窗口暂无诊断日志"}
          </Text>

          <Text
            font="caption"
            foregroundStyle="secondaryLabel"
            multilineTextAlignment="center"
            modifiers={modifiers()
              .frame({ width: innerWidth - 16, alignment: "center" })
              .fixedSize({ horizontal: false, vertical: true })}
          >
            {hasAnyLogs
              ? "尝试清除搜索关键词或切换日志级别重新查看。"
              : "开启上方「详细调试日志」后复现问题，或先发送一条测试探针验证记录链路。"}
          </Text>

          <Button
            action={hasAnyLogs ? onResetFilters : onEmitProbe}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <HStack
              spacing={6}
              modifiers={modifiers()
                .padding({ horizontal: 14, vertical: 8 })
                .background("tertiarySystemBackground")
                .clipShape("capsule")}
            >
              <Image
                systemName={hasAnyLogs ? "arrow.counterclockwise" : "paperplane.fill"}
                font="caption"
                foregroundStyle="systemBlue"
              />
              <Text font="caption" bold foregroundStyle="systemBlue">
                {hasAnyLogs ? "重置筛选条件" : "写入测试探针"}
              </Text>
            </HStack>
          </Button>
        </VStack>
      </BorderedCard>
    </VStack>
  )
}
