import {
  Button,
  Circle,
  EnvironmentValuesReader,
  HStack,
  Image,
  Spacer,
  Text,
  Toggle,
  VStack,
  modifiers,
  useEffect,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { MAX_LIVE_INSTANCES } from "../../core/config"
import { copyDiagnosticLogs } from "../../core/diagnostic-actions"
import {
  clearDiagnosticLogs,
  emitProbeLog,
  getDiagnosticLogCount,
  isDebugLogEnabled,
  setDebugLogEnabled,
} from "../../core/logger"
import { Runtime } from "../../core/runtime"
import { presentDiagnosticConsole } from "../DiagnosticConsole"
import { ACCENT } from "../ui"
import { useViewVisible } from "../ViewActivity"
import {
  BorderedCard,
  HairlineDivider,
  SettingIconBadge,
  SettingsSectionHeader,
  StatusPill,
} from "./SettingsPrimitives"
import { describeOwner } from "./settings-helpers"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_PADDING,
  SETTINGS_CARD_RADIUS,
  SETTINGS_ROW_GAP,
  SETTINGS_ROW_TEXT_INSET,
  SETTINGS_TILE_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "./settings-layout"

const RUNTIME_POLL_MS = 3_000

export function DiagnosticsLabCard({
  defaultExpanded = false,
}: {
  defaultExpanded?: boolean
} = {}) {
  const visible = useViewVisible()
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [debugLog, setDebugLog] = useState(() => isDebugLogEnabled())
  const [logCount, setLogCount] = useState(() => getDiagnosticLogCount())
  const [logMessage, setLogMessage] = useState("")
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [liveCount, setLiveCount] = useState(1)
  const [isObserver, setIsObserver] = useState(() => Runtime.isObserver)

  useEffect(() => {
    if (!visible || !expanded) return
    let alive = true

    const sync = () => {
      if (!alive) return
      setLogCount(getDiagnosticLogCount())
      setDebugLog(isDebugLogEnabled())
      setOwnerId(Runtime.playbackOwnerId())
      setIsObserver(Runtime.isObserver)
      setLiveCount(Math.max(1, Runtime.liveInstanceCount()))
    }

    sync()
    const timer = setInterval(sync, RUNTIME_POLL_MS)

    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [visible, expanded])

  function toggleDebugLog(enabled: boolean) {
    setDebugLog(enabled)
    setDebugLogEnabled(enabled)
    setLogCount(getDiagnosticLogCount())
  }

  async function openConsole() {
    await presentDiagnosticConsole()
    setDebugLog(isDebugLogEnabled())
    setLogCount(getDiagnosticLogCount())
  }

  async function copyLogs() {
    const copied = await copyDiagnosticLogs()
    void Haptics.transient(copied ? 0.5 : 0.9, 0.5).catch(() => {})
    setLogMessage(copied ? "已复制诊断日志；分享前请检查歌曲等个人信息" : "复制失败，请重试或打开调试控制台")
  }

  function handleEmitProbe() {
    emitProbeLog()
    setLogCount(getDiagnosticLogCount())
    void Haptics.transient(0.35, 0.35).catch(() => {})
    setLogMessage("已写入一条测试探针日志")
  }

  function handleClearLogs() {
    clearDiagnosticLogs()
    setLogCount(0)
    void Haptics.transient(0.4, 0.4).catch(() => {})
    setLogMessage("已清空本窗口内存诊断缓存")
  }

  const ownerLabel = describeOwner(ownerId, Runtime.instanceId)
  const ownerTone: Color = !ownerId
    ? "secondaryLabel"
    : ownerId === Runtime.instanceId
      ? "systemGreen"
      : "systemOrange"

  const contentWidth = getSettingsContentWidth()
  const innerCardWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2)
  const innerUsableWidth = Math.max(120, innerCardWidth - SETTINGS_CARD_PADDING * 2)
  const metricGrid = splitColumns(innerUsableWidth, 3, 8)
  const actionGrid = splitColumns(innerUsableWidth, 2, 8)

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

        return (
          <VStack alignment="center" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
            <SettingsSectionHeader
              icon="wrench.and.screwdriver.fill"
              title="高级与排障"
              trailing={
                expanded ? (
                  <StatusPill
                    text={`${logCount} 条日志`}
                    foreground="secondaryLabel"
                  />
                ) : null
              }
            />

            <BorderedCard
              borderColor={borderTone}
              surfaceColor="secondarySystemBackground"
              contentPadding={0}
              spacing={0}
            >
              <Button
                action={() => {
                  void Haptics.transient(0.25, 0.3).catch(() => {})
                  void withAnimation(Animation.snappy({ duration: 0.28 }), () => {
                    setExpanded(v => !v)
                  })
                }}
                modifiers={modifiers().buttonStyle("plain")}
              >
                <HStack
                  spacing={SETTINGS_ROW_GAP}
                  modifiers={modifiers()
                    .padding(SETTINGS_CARD_PADDING)
                    .frame({ width: innerCardWidth, alignment: "leading" })
                    .contentShape({
                      type: "rect",
                      cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
                      style: "continuous",
                    })}
                >
                  <SettingIconBadge
                    systemName="gearshape.2.fill"
                    tint={expanded ? ACCENT : "secondaryLabel"}
                    badgeBackground={
                      expanded
                        ? (isDark ? "rgba(255, 59, 48, 0.16)" : "rgba(255, 59, 48, 0.10)")
                        : "tertiarySystemBackground"
                    }
                  />
                  <VStack
                    alignment="leading"
                    spacing={2}
                    modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                  >
                    <Text font="subheadline" bold foregroundStyle="label">
                      {expanded ? "收起工程实验室" : "展开工程实验室"}
                    </Text>
                    <Text font="caption" foregroundStyle="tertiaryLabel" lineLimit={1}>
                      多窗口播放权监控、运行态与诊断日志工具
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
                    .frame({ width: innerCardWidth, alignment: "leading" })
                    .transition(Transition.opacity().combined(Transition.move("top")))}
                >
                  <HairlineDivider leading={0} />

                  <HStack
                    spacing={metricGrid.gap}
                    modifiers={modifiers().frame({ width: innerUsableWidth, alignment: "center" })}
                  >
                    <RuntimeMetricCell
                      width={metricGrid.itemWidth}
                      icon="dot.radiowaves.left.and.right"
                      title="播放权"
                      value={ownerLabel}
                      accent={ownerTone}
                    />
                    <RuntimeMetricCell
                      width={metricGrid.itemWidth}
                      icon="square.on.square"
                      title="窗口模式"
                      value={isObserver ? "只读" : "可播放"}
                      accent={isObserver ? "systemOrange" : "systemBlue"}
                    />
                    <VStack
                      alignment="leading"
                      spacing={6}
                      modifiers={modifiers()
                        .padding(10)
                        .frame({ width: metricGrid.itemWidth, height: 64, alignment: "leading" })
                        .background("tertiarySystemBackground")
                        .clipShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })}
                    >
                      <HStack spacing={4}>
                        <Image systemName="person.2" font="caption2" foregroundStyle="secondaryLabel" />
                        <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
                          活跃窗口
                        </Text>
                      </HStack>
                      <HStack spacing={4} modifiers={modifiers().frame({ maxWidth: "infinity", height: 20, alignment: "leading" })}>
                        <Text font="subheadline" bold monospacedDigit foregroundStyle="label" lineLimit={1}>
                          {`${liveCount}/${MAX_LIVE_INSTANCES}`}
                        </Text>
                        <Spacer />
                        <HStack spacing={3}>
                          {Array.from({ length: MAX_LIVE_INSTANCES }, (_, idx) => (
                            <Circle
                              key={idx}
                              modifiers={modifiers()
                                .frame({ width: 6, height: 6 })
                                .foregroundStyle(idx < liveCount ? "systemGreen" : "tertiarySystemFill")}
                            />
                          ))}
                        </HStack>
                      </HStack>
                    </VStack>
                  </HStack>

                  <HairlineDivider leading={SETTINGS_ROW_TEXT_INSET} />

                  <VStack alignment="leading" spacing={6} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                    <HStack spacing={SETTINGS_ROW_GAP} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                      <SettingIconBadge systemName="ladybug.fill" />
                      <Toggle value={debugLog} onChanged={toggleDebugLog}>
                        <Text font="subheadline" bold foregroundStyle="label">
                          详细调试日志
                        </Text>
                      </Toggle>
                    </HStack>
                    <Text
                      font="caption"
                      foregroundStyle="tertiaryLabel"
                      modifiers={modifiers().padding({ leading: SETTINGS_ROW_TEXT_INSET })}
                    >
                      {`当前内存保留 ${logCount} / 300 条；关闭后仍会记录警告与错误。`}
                    </Text>
                  </VStack>

                  <VStack spacing={8} modifiers={modifiers().frame({ width: innerUsableWidth, alignment: "center" })}>
                    <HStack
                      spacing={actionGrid.gap}
                      modifiers={modifiers().frame({ width: innerUsableWidth, alignment: "center" })}
                    >
                      <LabActionTile
                        width={actionGrid.itemWidth}
                        icon="terminal"
                        label="打开控制台"
                        onTap={() => {
                          void openConsole()
                        }}
                      />
                      <LabActionTile
                        width={actionGrid.itemWidth}
                        icon="paperplane"
                        label="发测试日志"
                        onTap={handleEmitProbe}
                      />
                    </HStack>
                    <HStack
                      spacing={actionGrid.gap}
                      modifiers={modifiers().frame({ width: innerUsableWidth, alignment: "center" })}
                    >
                      <LabActionTile
                        width={actionGrid.itemWidth}
                        icon="doc.on.doc"
                        label="复制诊断日志"
                        onTap={() => {
                          void copyLogs()
                        }}
                      />
                      <LabActionTile
                        width={actionGrid.itemWidth}
                        icon="trash"
                        label="清空日志缓存"
                        tint={ACCENT}
                        onTap={handleClearLogs}
                      />
                    </HStack>
                  </VStack>

                  {logMessage ? (
                    <HStack
                      spacing={6}
                      modifiers={modifiers()
                        .padding({ horizontal: 10, vertical: 8 })
                        .frame({ width: innerUsableWidth, alignment: "leading" })
                        .background("tertiarySystemBackground")
                        .clipShape({ type: "rect", cornerRadius: 10, style: "continuous" })}
                    >
                      <Image systemName="info.circle.fill" font="caption2" foregroundStyle="secondaryLabel" />
                      <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
                        {logMessage}
                      </Text>
                    </HStack>
                  ) : null}
                </VStack>
              ) : null}
            </BorderedCard>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function RuntimeMetricCell({
  width,
  icon,
  title,
  value,
  accent,
}: {
  width: number
  icon: string
  title: string
  value: string
  accent: Color
}) {
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={modifiers()
        .padding(10)
        .frame({ width, height: 64, alignment: "leading" })
        .background("tertiarySystemBackground")
        .clipShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })}
    >
      <HStack spacing={4}>
        <Image systemName={icon} font="caption2" foregroundStyle="secondaryLabel" />
        <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
          {title}
        </Text>
      </HStack>
      <HStack spacing={5} modifiers={modifiers().frame({ maxWidth: "infinity", height: 20, alignment: "leading" })}>
        <Circle
          modifiers={modifiers()
            .frame({ width: 6, height: 6 })
            .foregroundStyle(accent)}
        />
        <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
          {value}
        </Text>
      </HStack>
    </VStack>
  )
}

function LabActionTile({
  width,
  icon,
  label,
  tint = "label",
  onTap,
}: {
  width: number
  icon: string
  label: string
  tint?: Color
  onTap: () => void
}) {
  return (
    <Button action={onTap} modifiers={modifiers().buttonStyle("plain")}>
      <HStack
        spacing={7}
        modifiers={modifiers()
          .padding({ horizontal: 10, vertical: 8 })
          .frame({ width, height: 44, alignment: "center" })
          .background("tertiarySystemBackground")
          .clipShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })
          .contentShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })}
      >
        <Image systemName={icon} font="caption" foregroundStyle={tint === "label" ? "secondaryLabel" : tint} />
        <Text font="caption" bold foregroundStyle={tint} lineLimit={1}>
          {label}
        </Text>
      </HStack>
    </Button>
  )
}
