import {
  Button,
  Circle,
  EnvironmentValuesReader,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  Script,
  ScrollView,
  Text,
  VStack,
  modifiers,
  useMemo,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { createLogger } from "../../core/logger"
import { ACCENT } from "../ui"
import { BorderedCard, HairlineDivider, StatusPill } from "./SettingsPrimitives"
import {
  type ChangelogEntry,
  type ChangelogTone,
  loadChangelogEntries,
  sectionTone,
} from "./changelog-helpers"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_PADDING,
  SETTINGS_CARD_RADIUS,
  SETTINGS_PAGE_H_PADDING,
  getSettingsContentWidth,
} from "./settings-layout"

const log = createLogger("changelog")
const DEFAULT_EXPANDED_COUNT = 3
let presenting = false

export async function presentChangelogSheet(): Promise<void> {
  if (presenting) return
  presenting = true
  try {
    await Navigation.present({ element: <ChangelogSheet />, modalPresentationStyle: "pageSheet" })
  } catch (error) {
    log.event("warn", "changelog.present_failed", { error })
    try {
      await Dialog.alert({ title: "无法打开更新日志", message: "请稍后重试，或直接查看脚本包内的 CHANGELOG.md。" })
    } catch (alertError) {
      log.event("warn", "changelog.alert_failed", { error: alertError })
    }
  } finally {
    presenting = false
  }
}

function toneForeground(tone: ChangelogTone): Color {
  switch (tone) {
    case "green":
      return "systemGreen"
    case "orange":
      return "systemOrange"
    case "blue":
      return "systemBlue"
    default:
      return "secondaryLabel"
  }
}

function tonePillBackground(tone: ChangelogTone, isDark: boolean): Color {
  switch (tone) {
    case "green":
      return isDark ? "rgba(48, 209, 88, 0.18)" : "rgba(52, 199, 89, 0.12)"
    case "orange":
      return isDark ? "rgba(255, 159, 10, 0.18)" : "rgba(255, 149, 0, 0.12)"
    case "blue":
      return isDark ? "rgba(10, 132, 255, 0.18)" : "rgba(0, 122, 255, 0.11)"
    default:
      return isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(0, 0, 0, 0.06)"
  }
}

function formatVersionTitle(entry: ChangelogEntry): string {
  if (entry.isUnreleased) return entry.version
  return /^\d/.test(entry.version) ? `v${entry.version}` : entry.version
}

export function ChangelogSheet() {
  const dismiss = Navigation.useDismiss()
  const currentVersion = String(Script.metadata.version || "")
  const loadResult = useMemo(() => loadChangelogEntries(currentVersion), [currentVersion])
  const entries = loadResult.entries

  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    entries.forEach((entry, index) => {
      if (index < DEFAULT_EXPANDED_COUNT || entry.isCurrent) {
        initial[entry.version] = true
      }
    })
    return initial
  })

  const allExpanded = entries.length > 0 && entries.every(entry => Boolean(expandedMap[entry.version]))
  const contentWidth = getSettingsContentWidth()
  const innerCardWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2)

  function toggleVersion(version: string) {
    void Haptics.transient(0.22, 0.28).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.24 }), () => {
      setExpandedMap(prev => ({ ...prev, [version]: !prev[version] }))
    })
  }

  function toggleAll() {
    void Haptics.transient(0.25, 0.3).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.24 }), () => {
      if (allExpanded) {
        const next: Record<string, boolean> = {}
        entries.forEach((entry, index) => {
          if (index === 0 || entry.isCurrent) next[entry.version] = true
        })
        setExpandedMap(next)
      } else {
        const next: Record<string, boolean> = {}
        entries.forEach(entry => {
          next[entry.version] = true
        })
        setExpandedMap(next)
      }
    })
  }

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const dividerTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

        return (
          <VStack
            alignment="center"
            spacing={0}
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" })
              .background("systemBackground")}
          >

            <VStack
              alignment="center"
              spacing={10}
              modifiers={modifiers()
                .padding({ horizontal: SETTINGS_PAGE_H_PADDING, top: 16, bottom: 12 })
                .frame({ maxWidth: "infinity", alignment: "center" })}
            >
              <HStack
                spacing={10}
                modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
              >
                <VStack alignment="leading" spacing={3} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <HStack spacing={8}>
                    <Text font="title3" bold foregroundStyle="label">
                      更新日志
                    </Text>
                    {currentVersion ? (
                      <StatusPill text={`v${currentVersion}`} foreground="secondaryLabel" />
                    ) : null}
                  </HStack>
                  {entries.length > 0 ? (
                    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                      {`共收录 ${entries.length} 个版本记录 · 点击版本标题可折叠或展开`}
                    </Text>
                  ) : null}
                </VStack>

                {entries.length > DEFAULT_EXPANDED_COUNT ? (
                  <Button action={toggleAll} modifiers={modifiers().buttonStyle("plain")}>
                    <HStack
                      spacing={4}
                      modifiers={modifiers()
                        .padding({ horizontal: 10, vertical: 7 })
                        .background("tertiarySystemFill")
                        .clipShape("capsule")}
                    >
                      <Text font="caption" bold foregroundStyle="secondaryLabel" lineLimit={1}>
                        {allExpanded ? "收起历史" : "展开全部"}
                      </Text>
                    </HStack>
                  </Button>
                ) : null}

                <Button action={() => dismiss()} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack
                    accessibilityLabel="关闭更新日志"
                    modifiers={modifiers()
                      .frame({ width: 34, height: 34 })
                      .background("tertiarySystemFill")
                      .clipShape("circle")}
                  >
                    <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
                  </HStack>
                </Button>
              </HStack>
            </VStack>

            <HStack
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", height: 0.5 })
                .background(dividerTone)}
            />

            <ScrollView
              axes="vertical"
              modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}
            >
              <VStack
                alignment="center"
                spacing={10}
                modifiers={modifiers()
                  .frame({ maxWidth: "infinity", alignment: "center" })
                  .padding({ horizontal: SETTINGS_PAGE_H_PADDING, top: 12, bottom: 28 })}
              >
                {entries.length === 0 ? (
                  <BorderedCard
                    borderColor={dividerTone}
                    surfaceColor="secondarySystemBackground"
                    contentPadding={24}
                    spacing={10}
                  >
                    <VStack
                      alignment="center"
                      spacing={8}
                      modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}
                    >
                      <Image systemName="doc.text.magnifyingglass" font="title2" foregroundStyle="tertiaryLabel" />
                      <Text font="subheadline" bold foregroundStyle="label">
                        暂时无法显示更新日志
                      </Text>
                      <Text font="caption" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
                        {loadResult.error || "请检查脚本包中是否包含 CHANGELOG.md。"}
                      </Text>
                    </VStack>
                  </BorderedCard>
                ) : (
                  <LazyVStack
                    alignment="center"
                    spacing={10}
                    modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
                  >
                    {entries.map(entry => (
                      <ChangelogVersionCard
                        key={entry.version}
                        entry={entry}
                        expanded={Boolean(expandedMap[entry.version])}
                        innerCardWidth={innerCardWidth}
                        isDark={isDark}
                        borderTone={
                          entry.isCurrent
                            ? (isDark ? "rgba(255, 59, 48, 0.34)" : "rgba(255, 59, 48, 0.22)")
                            : dividerTone
                        }
                        onToggle={() => toggleVersion(entry.version)}
                      />
                    ))}
                  </LazyVStack>
                )}
              </VStack>
            </ScrollView>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function ChangelogVersionCard({
  entry,
  expanded,
  innerCardWidth,
  isDark,
  borderTone,
  onToggle,
}: {
  entry: ChangelogEntry
  expanded: boolean
  innerCardWidth: number
  isDark: boolean
  borderTone: Color
  onToggle: () => void
}) {
  const itemCount = entry.sections.reduce((sum, section) => sum + section.items.length, 0)

  return (
    <BorderedCard
      borderColor={borderTone}
      surfaceColor="secondarySystemBackground"
      contentPadding={0}
      spacing={0}
    >
      <Button action={onToggle} modifiers={modifiers().buttonStyle("plain")}>
        <HStack
          spacing={10}
          modifiers={modifiers()
            .padding({ horizontal: SETTINGS_CARD_PADDING, vertical: 13 })
            .frame({ width: innerCardWidth, alignment: "leading" })
            .contentShape({
              type: "rect",
              cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
              style: "continuous",
            })}
        >
          <VStack alignment="leading" spacing={3} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
            <HStack spacing={7}>
              <Text font="headline" bold monospacedDigit foregroundStyle="label" lineLimit={1}>
                {formatVersionTitle(entry)}
              </Text>
              {entry.isCurrent ? (
                <StatusPill
                  text="当前版本"
                  foreground={ACCENT}
                  pillBackground={isDark ? "rgba(255, 59, 48, 0.18)" : "rgba(255, 59, 48, 0.10)"}
                />
              ) : entry.isUnreleased ? (
                <StatusPill
                  text="草稿"
                  foreground="systemOrange"
                  pillBackground={isDark ? "rgba(255, 159, 10, 0.18)" : "rgba(255, 149, 0, 0.12)"}
                />
              ) : null}
            </HStack>
            <Text font="caption" monospacedDigit foregroundStyle="secondaryLabel" lineLimit={1}>
              {entry.date ? `${entry.date} · ${itemCount} 项变更` : `${itemCount} 项变更`}
            </Text>
          </VStack>

          <Image
            systemName={expanded ? "chevron.up" : "chevron.down"}
            font="caption"
            bold
            foregroundStyle="tertiaryLabel"
            contentTransition="symbolEffectReplace"
          />
        </HStack>
      </Button>

      {expanded ? (
        <VStack
          alignment="leading"
          spacing={12}
          modifiers={modifiers()
            .padding({ horizontal: SETTINGS_CARD_PADDING, bottom: SETTINGS_CARD_PADDING })
            .frame({ width: innerCardWidth, alignment: "leading" })}
        >
          <HairlineDivider leading={0} />

          {entry.sections.map((section, sectionIndex) => {
            const tone = sectionTone(section.title)
            const fg = toneForeground(tone)
            const bg = tonePillBackground(tone, isDark)
            return (
              <VStack
                key={`${entry.version}-${sectionIndex}-${section.title}`}
                alignment="leading"
                spacing={7}
                modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
              >
                <StatusPill text={section.title} foreground={fg} pillBackground={bg} />

                <VStack
                  alignment="leading"
                  spacing={6}
                  modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                >
                  {section.items.map((item, itemIndex) => (
                    <HStack
                      key={`${entry.version}-${sectionIndex}-${itemIndex}`}
                      alignment="top"
                      spacing={8}
                      modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                    >
                      <Circle
                        modifiers={modifiers()
                          .frame({ width: 4.5, height: 4.5 })
                          .foregroundStyle(fg)
                          .padding({ top: 6.5 })}
                      />
                      <Text
                        font="footnote"
                        foregroundStyle="label"
                        multilineTextAlignment="leading"
                        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                      >
                        {item}
                      </Text>
                    </HStack>
                  ))}
                </VStack>
              </VStack>
            )
          })}
        </VStack>
      ) : null}
    </BorderedCard>
  )
}
