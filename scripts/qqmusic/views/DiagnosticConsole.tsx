import {
  Button,
  EnvironmentValuesReader,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  ScrollView,
  Spacer,
  Text,
  VStack,
  modifiers,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { copyDiagnosticLogs } from "../core/diagnostic-actions"
import { readDiagnosticSnapshot, watchDiagnosticLogs } from "../core/diagnostic-feed"
import { clearDiagnosticLogs, createLogger, emitProbeLog, setDebugLogEnabled } from "../core/logger"
import { ConsoleControlCard } from "./console/ConsoleControlCard"
import { ConsoleEmptyState } from "./console/ConsoleEmptyState"
import { ConsoleFilterBar } from "./console/ConsoleFilterBar"
import { ConsoleLogRow } from "./console/ConsoleLogRow"
import { ConsoleLevelFilter, filterDiagnosticEntries, summarizeLevels } from "./console/console-helpers"
import { SETTINGS_PAGE_H_PADDING, getSettingsContentWidth } from "./settings/settings-layout"

const log = createLogger("diagnostics")
let presenting = false

export async function presentDiagnosticConsole(): Promise<void> {
  if (presenting) return
  presenting = true
  try {
    await Navigation.present({ element: <DiagnosticConsole />, modalPresentationStyle: "pageSheet" })
  } catch (error) {
    log.event("warn", "diagnostics.present_failed", { error })
    try {
      await Dialog.alert({ title: "无法打开调试日志", message: "日志仍保存在本窗口，可使用“复制最近诊断日志”查看。" })
    } catch (alertError) {
      log.event("warn", "diagnostics.alert_failed", { error: alertError })
    }
  } finally {
    presenting = false
  }
}

export function DiagnosticConsole() {
  const dismiss = Navigation.useDismiss()
  const [snapshot, setSnapshot] = useState(readDiagnosticSnapshot)
  const [query, setQuery] = useState("")
  const [levelFilter, setLevelFilter] = useState<ConsoleLevelFilter>("all")
  const [newestFirst, setNewestFirst] = useState(true)
  const [paused, setPaused] = useState(false)
  const [copiedRecently, setCopiedRecently] = useState(false)
  const [statusNotice, setStatusNotice] = useState("")

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      if (noticeTimerRef.current !== null) clearTimeout(noticeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (paused) return
    return watchDiagnosticLogs(setSnapshot, snapshot.revision)
  }, [paused])

  const summary = useMemo(() => summarizeLevels(snapshot.entries), [snapshot.entries])
  const filteredEntries = useMemo(
    () => filterDiagnosticEntries(snapshot.entries, levelFilter, query, newestFirst),
    [snapshot.entries, levelFilter, query, newestFirst],
  )

  function refresh() {
    setSnapshot(readDiagnosticSnapshot())
  }

  function showNotice(text: string) {
    setStatusNotice(text)
    if (noticeTimerRef.current !== null) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null
      setStatusNotice("")
    }, 3200)
  }

  function handleToggleDebug(next: boolean) {
    void Haptics.transient(0.35, 0.4).catch(() => {})
    setDebugLogEnabled(next)
    refresh()
  }

  async function handleCopyAll() {
    const ok = await copyDiagnosticLogs()
    void Haptics.transient(ok ? 0.5 : 0.9, 0.5).catch(() => {})
    if (ok) {
      setCopiedRecently(true)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        setCopiedRecently(false)
      }, 2000)
      showNotice("已复制完整脱敏日志，分享前请核对歌名等个人信息")
    } else {
      showNotice("复制失败，请重试")
    }
    refresh()
  }

  function handleEmitProbe() {
    void Haptics.transient(0.35, 0.35).catch(() => {})
    emitProbeLog()
    refresh()
    showNotice("已写入一条测试探针记录")
  }

  function handleClear() {
    void Haptics.transient(0.4, 0.4).catch(() => {})
    clearDiagnosticLogs()
    setCopiedRecently(false)
    refresh()
    showNotice("已清空当前窗口内存诊断日志")
  }

  function handleResetFilters() {
    void Haptics.transient(0.25, 0.3).catch(() => {})
    setQuery("")
    setLevelFilter("all")
  }

  const contentWidth = getSettingsContentWidth()
  const shortSession = snapshot.session.sessionId.split("-").pop() || snapshot.session.sessionId
  const versionText = snapshot.session.version && snapshot.session.version !== "未知"
    ? `v${snapshot.session.version}`
    : "调试会话"

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const noticeBg: Color = isDark ? "rgba(48, 209, 88, 0.14)" : "rgba(52, 199, 89, 0.10)"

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
                .padding({ horizontal: SETTINGS_PAGE_H_PADDING, top: 16, bottom: 10 })
                .frame({ maxWidth: "infinity", alignment: "center" })}
            >
              <HStack
                spacing={10}
                modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
              >
                <VStack alignment="leading" spacing={3} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <HStack spacing={8}>
                    <Text font="title3" bold foregroundStyle="label">
                      调试控制台
                    </Text>
                    <Text
                      font="caption2"
                      monospaced
                      foregroundStyle="secondaryLabel"
                      lineLimit={1}
                      modifiers={modifiers()
                        .padding({ horizontal: 7, vertical: 3 })
                        .background("secondarySystemBackground")
                        .clipShape("capsule")}
                    >
                      {`${versionText} · ${shortSession}`}
                    </Text>
                  </HStack>
                </VStack>

                <Button action={() => { void handleCopyAll() }} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack
                    accessibilityLabel="复制全部诊断日志"
                    modifiers={modifiers()
                      .frame({ width: 34, height: 34 })
                      .background(
                        copiedRecently
                          ? (isDark ? "rgba(48, 209, 88, 0.20)" : "rgba(52, 199, 89, 0.14)")
                          : "tertiarySystemFill",
                      )
                      .clipShape("circle")}
                  >
                    <Image
                      systemName={copiedRecently ? "checkmark" : "doc.on.doc"}
                      font="caption"
                      bold
                      foregroundStyle={copiedRecently ? "systemGreen" : "secondaryLabel"}
                    />
                  </HStack>
                </Button>

                <Button action={() => dismiss()} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack
                    accessibilityLabel="关闭调试控制台"
                    modifiers={modifiers()
                      .frame({ width: 34, height: 34 })
                      .background("tertiarySystemFill")
                      .clipShape("circle")}
                  >
                    <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
                  </HStack>
                </Button>
              </HStack>

              <ConsoleFilterBar
                query={query}
                levelFilter={levelFilter}
                summary={summary}
                filteredCount={filteredEntries.length}
                totalCount={snapshot.count}
                newestFirst={newestFirst}
                paused={paused}
                isDark={isDark}
                onChangeQuery={setQuery}
                onSelectLevel={next => {
                  void Haptics.transient(0.2, 0.25).catch(() => {})
                  setLevelFilter(next)
                }}
                onToggleOrder={() => {
                  void Haptics.transient(0.25, 0.3).catch(() => {})
                  setNewestFirst(prev => !prev)
                }}
                onTogglePaused={() => {
                  void Haptics.transient(0.25, 0.3).catch(() => {})
                  setPaused(prev => !prev)
                }}
              />

              {statusNotice ? (
                <HStack
                  spacing={6}
                  modifiers={modifiers()
                    .padding({ horizontal: 10, vertical: 7 })
                    .frame({ width: contentWidth, alignment: "leading" })
                    .background(noticeBg)
                    .clipShape({ type: "rect", cornerRadius: 10, style: "continuous" })
                    .transition(Transition.opacity().combined(Transition.move("top")))}
                >
                  <Image systemName="checkmark.circle.fill" font="caption2" foregroundStyle="systemGreen" />
                  <Text font="caption2" foregroundStyle="label" lineLimit={1}>
                    {statusNotice}
                  </Text>
                </HStack>
              ) : null}
            </VStack>

            <HStack
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", height: 0.5 })
                .background(isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)")}
            />

            <ScrollView
              axes="vertical"
              scrollDismissesKeyboard="interactively"
              modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}
            >
              <VStack
                alignment="center"
                spacing={10}
                modifiers={modifiers()
                  .frame({ maxWidth: "infinity", alignment: "center" })
                  .padding({ horizontal: SETTINGS_PAGE_H_PADDING, top: 10, bottom: 28 })}
              >
                <ConsoleControlCard
                  enabled={snapshot.enabled}
                  count={snapshot.count}
                  capacity={snapshot.session.capacity}
                  isDark={isDark}
                  copiedRecently={copiedRecently}
                  onToggleDebug={handleToggleDebug}
                  onCopyAll={() => { void handleCopyAll() }}
                  onEmitProbe={handleEmitProbe}
                  onClear={handleClear}
                />

                {filteredEntries.length === 0 ? (
                  <ConsoleEmptyState
                    hasAnyLogs={snapshot.count > 0}
                    isDark={isDark}
                    onResetFilters={handleResetFilters}
                    onEmitProbe={handleEmitProbe}
                  />
                ) : (
                  <LazyVStack
                    alignment="center"
                    spacing={8}
                    modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
                  >
                    {filteredEntries.map(entry => (
                      <ConsoleLogRow key={entry.id} entry={entry} isDark={isDark} />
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
