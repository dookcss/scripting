import {
  Button,
  HStack,
  Image,
  Spacer,
  Text,
  TextField,
  VStack,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import { getSettingsContentWidth, splitColumns } from "../settings/settings-layout"
import {
  CONSOLE_LEVEL_FILTERS,
  ConsoleLevelFilter,
  LevelSummary,
  filterChipColor,
  formatFilterChipText,
} from "./console-helpers"

interface ConsoleFilterBarProps {
  query: string
  levelFilter: ConsoleLevelFilter
  summary: LevelSummary
  filteredCount: number
  totalCount: number
  newestFirst: boolean
  paused: boolean
  isDark: boolean
  onChangeQuery: (value: string) => void
  onSelectLevel: (level: ConsoleLevelFilter) => void
  onToggleOrder: () => void
  onTogglePaused: () => void
}

export function ConsoleFilterBar({
  query,
  levelFilter,
  summary,
  filteredCount,
  totalCount,
  newestFirst,
  paused,
  isDark,
  onChangeQuery,
  onSelectLevel,
  onToggleOrder,
  onTogglePaused,
}: ConsoleFilterBarProps) {
  const contentWidth = getSettingsContentWidth()
  const chipGrid = splitColumns(contentWidth, CONSOLE_LEVEL_FILTERS.length, 6)
  const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

  const countFor = (key: ConsoleLevelFilter): number => {
    if (key === "all") return summary.all
    if (key === "error") return summary.error
    if (key === "warn") return summary.warn
    if (key === "info") return summary.info
    return summary.debug
  }

  return (
    <VStack
      alignment="center"
      spacing={8}
      modifiers={modifiers()
        .frame({ width: contentWidth, alignment: "center" })}
    >

      <VStack
        spacing={0}
        modifiers={modifiers()
          .padding(1)
          .background(borderTone)
          .clipShape({ type: "rect", cornerRadius: 13, style: "continuous" })}
      >
        <HStack
          spacing={8}
          modifiers={modifiers()
            .padding({ horizontal: 12, vertical: 8 })
            .frame({ width: Math.max(120, contentWidth - 2), alignment: "leading" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
        >
          <Image systemName="magnifyingglass" font="subheadline" foregroundStyle="secondaryLabel" />
          <TextField
            title="搜索日志"
            value={query}
            onChanged={onChangeQuery}
            prompt="搜索模块、事件、traceId 或关键词"
            autocorrectionDisabled={true}
            textInputAutocapitalization="never"
            submitLabel="search"
          />
          {query ? (
            <Button action={() => onChangeQuery("")} modifiers={modifiers().buttonStyle("plain")}>
              <Image systemName="xmark.circle.fill" font="subheadline" foregroundStyle="tertiaryLabel" />
            </Button>
          ) : null}
        </HStack>
      </VStack>

      <HStack
        spacing={chipGrid.gap}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        {CONSOLE_LEVEL_FILTERS.map(item => {
          const selected = levelFilter === item.key
          const count = countFor(item.key)
          const tint = filterChipColor(item.key)
          const activeBg = selectedBackground(item.key, isDark)

          return (
            <Button
              key={item.key}
              action={() => onSelectLevel(item.key)}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <HStack
                alignment="center"
                modifiers={modifiers()
                  .padding({ horizontal: 4, vertical: 6 })
                  .frame({ width: chipGrid.itemWidth, height: 30, alignment: "center" })
                  .background(selected ? activeBg : "secondarySystemBackground")
                  .clipShape("capsule")}
              >
                <Text
                  font="caption2"
                  bold={selected}
                  monospacedDigit
                  foregroundStyle={selected ? tint : count === 0 ? "tertiaryLabel" : "secondaryLabel"}
                  lineLimit={1}
                  minScaleFactor={0.8}
                >
                  {formatFilterChipText(item.label, count)}
                </Text>
              </HStack>
            </Button>
          )
        })}
      </HStack>

      <HStack
        spacing={8}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
      >
        <Text font="caption2" monospacedDigit foregroundStyle="secondaryLabel">
          {filteredCount === totalCount
            ? `共 ${totalCount} 条记录`
            : `筛选 ${filteredCount} / ${totalCount} 条`}
        </Text>
        <Spacer />
        <Button action={onToggleOrder} modifiers={modifiers().buttonStyle("plain")}>
          <HStack
            spacing={4}
            modifiers={modifiers()
              .padding({ horizontal: 8, vertical: 4 })
              .background("secondarySystemBackground")
              .clipShape("capsule")}
          >
            <Image systemName="arrow.up.arrow.down" font="caption2" foregroundStyle="secondaryLabel" />
            <Text font="caption2" foregroundStyle="secondaryLabel">
              {newestFirst ? "最新在前" : "时间顺序"}
            </Text>
          </HStack>
        </Button>
        <Button action={onTogglePaused} modifiers={modifiers().buttonStyle("plain")}>
          <HStack
            spacing={4}
            modifiers={modifiers()
              .padding({ horizontal: 8, vertical: 4 })
              .background(
                paused
                  ? (isDark ? "rgba(255, 159, 10, 0.18)" : "rgba(255, 149, 0, 0.12)")
                  : (isDark ? "rgba(48, 209, 88, 0.16)" : "rgba(52, 199, 89, 0.11)"),
              )
              .clipShape("capsule")}
          >
            <Image
              systemName={paused ? "pause.circle.fill" : "waveform.path.ecg"}
              font="caption2"
              foregroundStyle={paused ? "systemOrange" : "systemGreen"}
            />
            <Text font="caption2" bold foregroundStyle={paused ? "systemOrange" : "systemGreen"}>
              {paused ? "已暂停" : "实时"}
            </Text>
          </HStack>
        </Button>
      </HStack>
    </VStack>
  )
}

function selectedBackground(filter: ConsoleLevelFilter, isDark: boolean): Color {
  if (filter === "error") return isDark ? "rgba(255, 69, 58, 0.22)" : "rgba(255, 59, 48, 0.14)"
  if (filter === "warn") return isDark ? "rgba(255, 159, 10, 0.22)" : "rgba(255, 149, 0, 0.14)"
  if (filter === "info") return isDark ? "rgba(10, 132, 255, 0.20)" : "rgba(0, 122, 255, 0.12)"
  return isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(0, 0, 0, 0.09)"
}
