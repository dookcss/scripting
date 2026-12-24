import {
  Button,
  HStack,
  Image,
  Spacer,
  Text,
  VStack,
  modifiers,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { DiagnosticEntry } from "../../core/logger"
import { BorderedCard, HairlineDivider } from "../settings/SettingsPrimitives"
import { SETTINGS_CARD_BORDER, getSettingsContentWidth } from "../settings/settings-layout"
import {
  describeLevelMeta,
  formatConsoleClock,
  formatEntryForCopy,
  formatFullDiagnosticTime,
  parseLogPayload,
} from "./console-helpers"

const ROW_PADDING = 13
const ROW_RADIUS = 16

export function ConsoleLogRow({
  entry,
  isDark,
  initialExpanded = false,
}: {
  entry: DiagnosticEntry
  isDark: boolean
  initialExpanded?: boolean
}) {
  const [expanded, setExpanded] = useState(initialExpanded)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current)
        copyTimerRef.current = null
      }
    }
  }, [])

  const meta = describeLevelMeta(entry.level, isDark)
  const parsed = useMemo(() => parseLogPayload(entry), [entry.id, entry.message, entry.event])

  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2 - ROW_PADDING * 2)
  const displayTimestamp = entry.repeats > 1 ? entry.lastAt : entry.timestamp

  function toggleExpanded() {
    void Haptics.transient(0.25, 0.3).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.22 }), () => {
      setExpanded(prev => !prev)
    })
  }

  async function copyEntry() {
    try {
      await Pasteboard.setString(formatEntryForCopy(entry))
      void Haptics.transient(0.5, 0.5).catch(() => {})
      setCopied(true)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        setCopied(false)
      }, 1800)
    } catch (error) {
      console.warn(`[console] 复制单条日志失败：${String(error)}`)
      void Haptics.transient(0.9, 0.5).catch(() => {})
    }
  }

  return (
    <VStack alignment="center" spacing={0} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
      <BorderedCard
        borderColor={meta.cardBorder}
        surfaceColor="secondarySystemBackground"
        cornerRadius={ROW_RADIUS}
        contentPadding={ROW_PADDING}
        spacing={8}
      >

        <Button action={toggleExpanded} modifiers={modifiers().buttonStyle("plain")}>
          <VStack
            alignment="leading"
            spacing={6}
            modifiers={modifiers()
              .frame({ width: innerWidth, alignment: "leading" })
              .contentShape("rect")}
          >
            <HStack spacing={6} modifiers={modifiers().frame({ width: innerWidth, alignment: "leading" })}>
              <HStack
                spacing={4}
                modifiers={modifiers()
                  .padding({ horizontal: 7, vertical: 3 })
                  .background(meta.pillBg)
                  .clipShape("capsule")
                  .layoutPriority(1)}
              >
                <Image systemName={meta.icon} font="caption2" foregroundStyle={meta.color} />
                <Text font="caption2" bold foregroundStyle={meta.color} lineLimit={1}>
                  {meta.label}
                </Text>
              </HStack>

              <Text
                font="caption2"
                monospaced
                foregroundStyle="secondaryLabel"
                lineLimit={1}
                minScaleFactor={0.85}
                modifiers={modifiers()
                  .padding({ horizontal: 7, vertical: 3 })
                  .background("tertiarySystemBackground")
                  .clipShape("capsule")}
              >
                {entry.tag}
              </Text>

              <Text font="caption2" monospacedDigit foregroundStyle="tertiaryLabel" lineLimit={1}>
                {`#${entry.id}`}
              </Text>

              {entry.repeats > 1 ? (
                <Text
                  font="caption2"
                  bold
                  monospacedDigit
                  foregroundStyle="systemOrange"
                  lineLimit={1}
                  modifiers={modifiers()
                    .padding({ horizontal: 6, vertical: 2 })
                    .background(isDark ? "rgba(255, 159, 10, 0.18)" : "rgba(255, 149, 0, 0.12)")
                    .clipShape("capsule")}
                >
                  {`×${entry.repeats}`}
                </Text>
              ) : null}

              <Spacer />

              <Text
                font="caption2"
                monospacedDigit
                foregroundStyle="tertiaryLabel"
                lineLimit={1}
                modifiers={modifiers().layoutPriority(1)}
              >
                {formatConsoleClock(displayTimestamp)}
              </Text>
              <Image
                systemName={expanded ? "chevron.up" : "chevron.down"}
                font="caption2"
                foregroundStyle="tertiaryLabel"
              />
            </HStack>

            <Text
              font="subheadline"
              bold
              monospaced
              foregroundStyle="label"
              lineLimit={expanded ? 3 : 1}
              modifiers={modifiers()
                .frame({ width: innerWidth, alignment: "leading" })
                .fixedSize({ horizontal: false, vertical: true })}
            >
              {parsed.title}
            </Text>

            {parsed.summary && !expanded ? (
              <Text
                font="caption"
                foregroundStyle="secondaryLabel"
                lineLimit={2}
                modifiers={modifiers()
                  .frame({ width: innerWidth, alignment: "leading" })
                  .fixedSize({ horizontal: false, vertical: true })}
              >
                {parsed.summary}
              </Text>
            ) : null}
          </VStack>
        </Button>

        {expanded ? (
          <VStack
            alignment="leading"
            spacing={8}
            modifiers={modifiers()
              .frame({ width: innerWidth, alignment: "leading" })
              .transition(Transition.opacity().combined(Transition.move("top")))}
          >
            <HairlineDivider leading={0} />

            <VStack alignment="leading" spacing={3} modifiers={modifiers().frame({ width: innerWidth, alignment: "leading" })}>
              <Text font="caption2" monospacedDigit foregroundStyle="tertiaryLabel">
                {entry.repeats > 1
                  ? `首次 ${formatFullDiagnosticTime(entry.timestamp)} · 末次 ${formatFullDiagnosticTime(entry.lastAt)}（共 ${entry.repeats} 次）`
                  : `时间 ${formatFullDiagnosticTime(entry.timestamp)}`}
              </Text>
              {parsed.traceId ? (
                <Text font="caption2" monospaced textSelection foregroundStyle="secondaryLabel">
                  {`traceId: ${parsed.traceId}`}
                </Text>
              ) : null}
            </VStack>

            {parsed.prettyBody ? (
              <VStack
                alignment="leading"
                spacing={0}
                modifiers={modifiers()
                  .padding(10)
                  .frame({ width: innerWidth, alignment: "leading" })
                  .background("tertiarySystemBackground")
                  .clipShape({ type: "rect", cornerRadius: 11, style: "continuous" })}
              >
                <Text
                  font="caption2"
                  monospaced
                  textSelection
                  foregroundStyle="label"
                  modifiers={modifiers()
                    .frame({ width: innerWidth - 20, alignment: "leading" })
                    .fixedSize({ horizontal: false, vertical: true })}
                >
                  {parsed.prettyBody}
                </Text>
              </VStack>
            ) : null}

            {parsed.stackText ? (
              <VStack alignment="leading" spacing={4} modifiers={modifiers().frame({ width: innerWidth, alignment: "leading" })}>
                <Text font="caption2" bold foregroundStyle="secondaryLabel">
                  调用栈
                </Text>
                <VStack
                  alignment="leading"
                  spacing={0}
                  modifiers={modifiers()
                    .padding(10)
                    .frame({ width: innerWidth, alignment: "leading" })
                    .background("tertiarySystemBackground")
                    .clipShape({ type: "rect", cornerRadius: 11, style: "continuous" })}
                >
                  <Text
                    font="caption2"
                    monospaced
                    textSelection
                    foregroundStyle="secondaryLabel"
                    modifiers={modifiers()
                      .frame({ width: innerWidth - 20, alignment: "leading" })
                      .fixedSize({ horizontal: false, vertical: true })}
                  >
                    {parsed.stackText}
                  </Text>
                </VStack>
              </VStack>
            ) : null}

            <HStack spacing={8} modifiers={modifiers().frame({ width: innerWidth, alignment: "leading" })}>
              <Spacer />
              <Button action={() => { void copyEntry() }} modifiers={modifiers().buttonStyle("plain")}>
                <HStack
                  spacing={5}
                  modifiers={modifiers()
                    .padding({ horizontal: 10, vertical: 6 })
                    .background(
                      copied
                        ? (isDark ? "rgba(48, 209, 88, 0.18)" : "rgba(52, 199, 89, 0.12)")
                        : "tertiarySystemBackground",
                    )
                    .clipShape("capsule")}
                >
                  <Image
                    systemName={copied ? "checkmark" : "doc.on.doc"}
                    font="caption2"
                    foregroundStyle={copied ? "systemGreen" : "label"}
                  />
                  <Text font="caption2" bold foregroundStyle={copied ? "systemGreen" : "label"}>
                    {copied ? "已复制" : "复制本条"}
                  </Text>
                </HStack>
              </Button>
              <Button action={toggleExpanded} modifiers={modifiers().buttonStyle("plain")}>
                <HStack
                  spacing={4}
                  modifiers={modifiers()
                    .padding({ horizontal: 10, vertical: 6 })
                    .background("tertiarySystemBackground")
                    .clipShape("capsule")}
                >
                  <Image systemName="chevron.up" font="caption2" foregroundStyle="secondaryLabel" />
                  <Text font="caption2" foregroundStyle="secondaryLabel">
                    收起
                  </Text>
                </HStack>
              </Button>
            </HStack>
          </VStack>
        ) : null}
      </BorderedCard>
    </VStack>
  )
}
