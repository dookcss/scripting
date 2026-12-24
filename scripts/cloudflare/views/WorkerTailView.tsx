import {
  Button, HStack, Image, List, Picker, RoundedRectangle, Section, Spacer, Text, VStack,
  useEffect, useMemo, useRef, useState,
  type VirtualNode,
} from "scripting"
import {
  deleteWorkerTail,
  queryRecentWorkerTelemetry,
  sendObservabilityLiveTailHeartbeat,
  startObservabilityLiveTail,
  startWorkerTail,
  type ObservabilityRawEvent,
  type TailEventMessage,
  type TailFilterParams,
  type TailStatusFilter,
} from "../API"
import { WorkerTailBridge, type TailBridgeProtocol } from "../core/tailBridge"
import {
  BENTO_BG, BENTO_BORDER, BRAND, BRAND_SOFT, DANGER, DANGER_SOFT, INFO,
  LINK, SUCCESS, SURFACE_SUBTLE, TEXT_MUTED, TEXT_PRIMARY, TEXT_SECONDARY,
  TEXT_TERTIARY, WARNING, type ColorToken,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoSearchBar, detailBannerCard,
} from "./BentoKit"
import { formatDate, iconBadge, statusBadge, statusBar, tagBadge } from "./DetailKit"
import { FormField, FormGroupHeader, FormStatus, type StatusType } from "./FormKit"
import { hapticSelect, hapticSuccess, hapticWarning } from "./haptics"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"
import {
  formatTailArg, formatTailClock, formatTailLogMessage, formatTailRecordText,
  mergeObservabilityRecords, normalizeObservabilityEvent, normalizeTailEvent,
  tailLogLevelColor, tailLogLevelLabel,
  type TailRecord,
} from "./workerTailFormat"

const MAX_TAIL_RECORDS = 300
const HEARTBEAT_INTERVAL_MS = 30000

type ConnectionState = "connecting" | "live" | "paused" | "disconnected" | "error"
type LocalOutcomeFilter = "ALL" | "OK" | "ERROR" | "LOGS_ONLY"
type ServerStatusChoice = "ALL" | TailStatusFilter
type TailChannelMode = TailBridgeProtocol

function connectionStateDisplay(state: ConnectionState): {
  label: string
  color: ColorToken
  icon: string
} {
  switch (state) {
    case "connecting":
      return { label: "正在连接…", color: INFO, icon: "antenna.radiowaves.left.and.right" }
    case "live":
      return { label: "实时监听中", color: SUCCESS, icon: "dot.radiowaves.left.and.right" }
    case "paused":
      return { label: "已暂停接收", color: WARNING, icon: "pause.circle.fill" }
    case "error":
      return { label: "连接异常", color: DANGER, icon: "exclamationmark.triangle.fill" }
    default:
      return { label: "已断开", color: TEXT_SECONDARY, icon: "stop.circle" }
  }
}

function buildServerFilterParams(
  statusChoice: ServerStatusChoice,
  methodFilter: string,
  serverSearch: string,
): TailFilterParams | undefined {
  const params: TailFilterParams = {}
  if (statusChoice !== "ALL") {
    params.status = [statusChoice]
  }
  const cleanMethod = methodFilter.trim().toUpperCase()
  if (cleanMethod && cleanMethod !== "ALL") {
    params.method = [cleanMethod]
  }
  if (serverSearch.trim()) {
    params.search = serverSearch.trim()
  }
  return Object.keys(params).length > 0 ? params : undefined
}

function tailControlBar(props: {
  connState: ConnectionState
  isPaused: boolean
  recordCount: number
  onTogglePause: () => void
  onReconnect: () => void
  onDisconnect: () => void
  onClear: () => void
}): VirtualNode {
  const isConnectedOrConnecting =
    props.connState === "live" || props.connState === "paused" || props.connState === "connecting"

  return (
    <VStack padding={BENTO_CARD_INSET}>
      <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
        {isConnectedOrConnecting ? (
          <Button action={props.onTogglePause} buttonStyle="borderless">
            <HStack
              spacing={5}
              padding={{ top: 8, bottom: 8, leading: 12, trailing: 12 }}
              frame={{ maxWidth: "infinity" }}
              background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 12 } }}
              overlay={<RoundedRectangle cornerRadius={12} stroke={BENTO_BORDER as any} />}
            >
              <Spacer />
              <Image
                systemName={props.isPaused ? "play.fill" : "pause.fill"}
                font={12}
                foregroundStyle={props.isPaused ? SUCCESS : WARNING}
              />
              <Text font={13} fontWeight="semibold" foregroundStyle={TEXT_PRIMARY}>
                {props.isPaused ? "继续接收" : "暂停"}
              </Text>
              <Spacer />
            </HStack>
          </Button>
        ) : (
          <Button action={props.onReconnect} buttonStyle="borderless">
            <HStack
              spacing={5}
              padding={{ top: 8, bottom: 8, leading: 12, trailing: 12 }}
              frame={{ maxWidth: "infinity" }}
              background={{ style: BRAND as any, shape: { type: "rect", cornerRadius: 12 } }}
            >
              <Spacer />
              <Image systemName="play.fill" font={12} foregroundStyle="#FFFFFF" />
              <Text font={13} fontWeight="semibold" foregroundStyle="#FFFFFF">
                重新连接
              </Text>
              <Spacer />
            </HStack>
          </Button>
        )}

        {isConnectedOrConnecting ? (
          <Button action={props.onDisconnect} buttonStyle="borderless">
            <HStack
              spacing={5}
              padding={{ top: 8, bottom: 8, leading: 12, trailing: 12 }}
              frame={{ maxWidth: "infinity" }}
              background={{ style: DANGER_SOFT as any, shape: { type: "rect", cornerRadius: 12 } }}
            >
              <Spacer />
              <Image systemName="stop.fill" font={12} foregroundStyle={DANGER} />
              <Text font={13} fontWeight="semibold" foregroundStyle={DANGER}>
                停止
              </Text>
              <Spacer />
            </HStack>
          </Button>
        ) : null}

        <Button action={props.onClear} buttonStyle="borderless">
          <HStack
            spacing={5}
            padding={{ top: 8, bottom: 8, leading: 12, trailing: 12 }}
            frame={{ minWidth: 84 }}
            background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 12 } }}
            overlay={<RoundedRectangle cornerRadius={12} stroke={BENTO_BORDER as any} />}
          >
            <Image
              systemName="trash"
              font={12}
              foregroundStyle={props.recordCount > 0 ? TEXT_SECONDARY : TEXT_TERTIARY}
            />
            <Text
              font={13}
              fontWeight="medium"
              foregroundStyle={props.recordCount > 0 ? TEXT_PRIMARY : TEXT_TERTIARY}
            >
              清空
            </Text>
          </HStack>
        </Button>
      </HStack>
    </VStack>
  )
}

function tailEventCard(props: {
  record: TailRecord
  isExpanded: boolean
  onToggleExpand: () => void
  onCopy: () => void
}): VirtualNode {
  const { record, isExpanded } = props
  const visibleLogs = isExpanded ? record.logs : record.logs.slice(0, 6)
  const hiddenLogsCount = record.logs.length - visibleLogs.length

  return (
    <VStack padding={BENTO_CARD_INSET}>
      <VStack
        alignment="leading"
        spacing={8}
        padding={{ top: 12, bottom: 12, leading: 14, trailing: 14 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: BENTO_BG as any,
          shape: { type: "rect", cornerRadius: 15 },
        }}
        overlay={
          <RoundedRectangle
            cornerRadius={15}
            stroke={(record.isError ? DANGER : BENTO_BORDER) as any}
          />
        }
        onTapGesture={props.onToggleExpand}
        contentShape="rect"
      >
        <HStack spacing={8} alignment="center">
          {tagBadge(record.triggerKindLabel, record.triggerColor, { minWidth: 46, height: 22 })}
          <Text font={13} fontWeight="semibold" lineLimit={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            {record.title}
          </Text>
          {statusBadge(record.outcomeLabel, record.outcomeColor)}
          <Button action={props.onCopy} buttonStyle="borderless">
            <Image systemName="doc.on.doc" font={13} foregroundStyle={LINK} />
          </Button>
        </HStack>

        <HStack spacing={6} alignment="center">
          <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY}>
            {record.timeText}
          </Text>
          {record.subtitle ? (
            <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
              {record.subtitle}
            </Text>
          ) : null}
        </HStack>

        {visibleLogs.length > 0 ? (
          <VStack
            alignment="leading"
            spacing={5}
            padding={{ top: 8, bottom: 8, leading: 10, trailing: 10 }}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            background={{
              style: SURFACE_SUBTLE as any,
              shape: { type: "rect", cornerRadius: 10 },
            }}
          >
            {visibleLogs.map((log, idx) => (
              <HStack key={idx} spacing={5} alignment="top">
                <Text font={9} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY}>
                  {formatTailClock(log.timestamp)}
                </Text>
                <Text
                  font={10}
                  fontWeight="bold"
                  fontDesign="monospaced"
                  foregroundStyle={tailLogLevelColor(log.level) as any}
                  frame={{ width: 34, alignment: "leading" }}
                >
                  {tailLogLevelLabel(log.level)}
                </Text>
                <Text
                  font={12}
                  fontDesign="monospaced"
                  foregroundStyle={log.level === "error" ? DANGER : TEXT_PRIMARY}
                  lineLimit={isExpanded ? 20 : 3}
                  textSelection={isExpanded}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  {formatTailLogMessage(log.message) || "（空日志）"}
                </Text>
              </HStack>
            ))}
            {hiddenLogsCount > 0 ? (
              <Text font={11} foregroundStyle={LINK}>
                {`点击展开其余 ${hiddenLogsCount} 条控制台日志…`}
              </Text>
            ) : null}
          </VStack>
        ) : null}

        {record.exceptions.length > 0 ? (
          <VStack
            alignment="leading"
            spacing={4}
            padding={{ top: 8, bottom: 8, leading: 10, trailing: 10 }}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            background={{
              style: DANGER_SOFT as any,
              shape: { type: "rect", cornerRadius: 10 },
            }}
          >
            {record.exceptions.map((ex, idx) => (
              <VStack key={idx} alignment="leading" spacing={2}>
                <Text font={12} fontWeight="semibold" fontDesign="monospaced" foregroundStyle={DANGER}>
                  {`${ex.name || "Error"}: ${formatTailArg(ex.message)}`}
                </Text>
                {ex.stack ? (
                  <Text
                    font={11}
                    fontDesign="monospaced"
                    foregroundStyle={TEXT_SECONDARY}
                    lineLimit={isExpanded ? 30 : 3}
                    textSelection={isExpanded}
                  >
                    {ex.stack}
                  </Text>
                ) : null}
              </VStack>
            ))}
          </VStack>
        ) : null}

        {record.logs.length === 0 && record.exceptions.length === 0 && !record.isOverloadWarning ? (
          <Text font={11} foregroundStyle={TEXT_TERTIARY}>
            {record.wallTimeMs != null
              ? `本次请求已记录（耗时 ${record.wallTimeMs}ms，无额外 console 输出）`
              : "本次调用未产生 console 输出或异常"}
          </Text>
        ) : null}

        {isExpanded ? (
          <VStack alignment="leading" spacing={3} padding={{ top: 2 }}>
            <Text font={11} foregroundStyle={TEXT_TERTIARY}>
              {`触发时间：${formatDate(new Date(record.raw.eventTimestamp || record.receivedAt).toISOString())}`}
            </Text>
            {record.requestUrl ? (
              <Text font={11} foregroundStyle={TEXT_SECONDARY} textSelection>
                {`请求：${record.method ?? "GET"} ${record.requestUrl}`}
              </Text>
            ) : null}
            {record.httpStatus != null ? (
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {`响应状态：HTTP ${record.httpStatus}`}
              </Text>
            ) : null}
            {record.cpuTimeMs != null || record.wallTimeMs != null ? (
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {[record.cpuTimeMs != null ? `CPU ${record.cpuTimeMs}ms` : "", record.wallTimeMs != null ? `墙钟 ${record.wallTimeMs}ms` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            ) : null}
            {record.colo ? (
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>{`边缘机房：${record.colo}`}</Text>
            ) : null}
            {record.requestId ? (
              <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY} textSelection>
                {`Request ID：${record.requestId}`}
              </Text>
            ) : null}
            {record.rayId ? (
              <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY}>
                {`Ray ID：${record.rayId}`}
              </Text>
            ) : null}
            {record.traceId ? (
              <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY}>
                {`Trace ID：${record.traceId}`}
              </Text>
            ) : null}
            {record.requestHeaders && Object.keys(record.requestHeaders).length > 0 ? (
              <VStack alignment="leading" spacing={2} padding={{ top: 4 }}>
                <Text font={11} fontWeight="semibold" foregroundStyle={TEXT_SECONDARY}>请求头</Text>
                {Object.entries(record.requestHeaders).map(([name, value]) => (
                  <Text key={`request-${name}`} font={10} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY} textSelection>
                    {`${name}: ${value}`}
                  </Text>
                ))}
              </VStack>
            ) : null}
            {record.responseHeaders && Object.keys(record.responseHeaders).length > 0 ? (
              <VStack alignment="leading" spacing={2} padding={{ top: 4 }}>
                <Text font={11} fontWeight="semibold" foregroundStyle={TEXT_SECONDARY}>响应头</Text>
                {Object.entries(record.responseHeaders).map(([name, value]) => (
                  <Text key={`response-${name}`} font={10} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY} textSelection>
                    {`${name}: ${value}`}
                  </Text>
                ))}
              </VStack>
            ) : null}
            {record.raw.entrypoint ? (
              <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_TERTIARY}>
                {`Entrypoint：${record.raw.entrypoint}`}
              </Text>
            ) : null}
          </VStack>
        ) : null}
      </VStack>
    </VStack>
  )
}

export function WorkerTailView(props: {
  workerName: string
  previewRecords?: TailRecord[]
  previewState?: ConnectionState
  previewExpandedIds?: Record<string, boolean>
}): VirtualNode {
  const { workerName } = props
  const isPreviewMode = Array.isArray(props.previewRecords)

  const [connState, setConnState] = useState<ConnectionState>(props.previewState ?? "connecting")
  const [channelMode, setChannelMode] = useState<TailChannelMode>("observability")
  const [isPaused, setIsPaused] = useState(false)
  const [records, setRecords] = useState<TailRecord[]>(props.previewRecords ?? [])
  const [droppedCount, setDroppedCount] = useState(0)
  const [searchText, setSearchText] = useState("")
  const [localFilter, setLocalFilter] = useState<LocalOutcomeFilter>("ALL")
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(props.previewExpandedIds ?? {})
  const [showFilters, setShowFilters] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [serverStatus, setServerStatus] = useState<ServerStatusChoice>("ALL")
  const [serverMethod, setServerMethod] = useState("ALL")
  const [serverSearch, setServerSearch] = useState("")
  const [expiresAt, setExpiresAt] = useState("")
  const [errorMsg, setErrorMsg] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const bridgeRef = useRef<WorkerTailBridge | null>(null)
  const activeTailIdRef = useRef<string>("")
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const isPausedRef = useRef(false)
  const isMountedRef = useRef(true)
  const connectEpochRef = useRef(0)
  const seqRef = useRef(0)

  isPausedRef.current = isPaused

  function stopHeartbeat() {
    if (heartbeatTimerRef.current !== null) {
      clearInterval(heartbeatTimerRef.current)
      heartbeatTimerRef.current = null
    }
  }

  function startHeartbeat() {
    stopHeartbeat()
    heartbeatTimerRef.current = setInterval(() => {
      void sendObservabilityLiveTailHeartbeat(workerName)
    }, HEARTBEAT_INTERVAL_MS)
  }

  function pushIncomingRecord(item: TailRecord) {
    setRecords(prev => mergeObservabilityRecords([item, ...prev]).slice(0, MAX_TAIL_RECORDS))
  }

  async function loadRecentHistory(filters?: TailFilterParams) {
    if (isPreviewMode || loadingHistory) return
    setLoadingHistory(true)
    try {
      const items = await queryRecentWorkerTelemetry(workerName, {
        limit: 100,
        lookbackMinutes: 60 * 24,
        filters,
      })
      if (!isMountedRef.current) return
      const normalized = mergeObservabilityRecords(items.map((raw, idx) =>
        normalizeObservabilityEvent(raw, `hist-${Date.now()}-${idx}`),
      ))
      setRecords(prev => mergeObservabilityRecords([...prev, ...normalized]).slice(0, MAX_TAIL_RECORDS))
      setStatusType("info")
      setStatus(normalized.length > 0 ? `已回溯最近 24 小时 ${normalized.length} 条请求记录` : "最近 24 小时暂无历史日志")
    } catch (e) {
      if (!isMountedRef.current) return
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      if (isMountedRef.current) setLoadingHistory(false)
    }
  }

  async function releaseCurrentSession(options?: { keepError?: boolean }) {
    stopHeartbeat()
    const tailId = activeTailIdRef.current
    activeTailIdRef.current = ""
    if (bridgeRef.current) {
      await bridgeRef.current.disconnect()
    }
    if (tailId) {
      await deleteWorkerTail(workerName, tailId).catch(() => {})
    }
    if (isMountedRef.current && !options?.keepError) {
      setExpiresAt("")
    }
  }

  async function connectTail(customFilters?: TailFilterParams, overrideMode?: TailChannelMode) {
    if (isPreviewMode) return
    const mode = overrideMode ?? channelMode
    const epoch = ++connectEpochRef.current
    setErrorMsg("")
    setStatus("")
    setIsPaused(false)
    setConnState("connecting")

    await releaseCurrentSession()
    if (!isMountedRef.current || epoch !== connectEpochRef.current) return

    let bridge = bridgeRef.current
    if (!bridge) {
      bridge = new WorkerTailBridge()
      bridgeRef.current = bridge
    }

    bridge.setHandlers({
      onOpen: () => {
        if (!isMountedRef.current || epoch !== connectEpochRef.current) return
        setConnState(isPausedRef.current ? "paused" : "live")
        setErrorMsg("")
        if (mode === "observability") {
          startHeartbeat()
        }
      },
      onEvent: (rawEvent: TailEventMessage) => {
        if (!isMountedRef.current || epoch !== connectEpochRef.current) return
        if (isPausedRef.current) {
          setDroppedCount(c => c + 1)
          return
        }
        const uid = `tail-${Date.now()}-${++seqRef.current}`
        const item = normalizeTailEvent(rawEvent, uid)
        pushIncomingRecord(item)
      },
      onObservabilityEvent: (rawEvent: ObservabilityRawEvent) => {
        if (!isMountedRef.current || epoch !== connectEpochRef.current) return
        if (isPausedRef.current) {
          setDroppedCount(c => c + 1)
          return
        }
        const uid = `obs-${Date.now()}-${++seqRef.current}`
        const item = normalizeObservabilityEvent(rawEvent, uid)
        pushIncomingRecord(item)
      },
      onError: message => {
        if (!isMountedRef.current || epoch !== connectEpochRef.current) return
        stopHeartbeat()
        setErrorMsg(message)
        setConnState("error")
      },
      onClose: reason => {
        if (!isMountedRef.current || epoch !== connectEpochRef.current) return
        stopHeartbeat()
        const staleTailId = activeTailIdRef.current
        activeTailIdRef.current = ""
        if (staleTailId) {
          void deleteWorkerTail(workerName, staleTailId).catch(() => {})
        }
        setConnState(prev => (prev === "error" ? "error" : "disconnected"))
        if (reason && !reason.includes("client_stop") && !reason.includes("reconnect")) {
          setStatusType("info")
          setStatus(reason)
        }
      },
    })

    try {
      const filters = customFilters ?? buildServerFilterParams(serverStatus, serverMethod, serverSearch)
      if (mode === "observability") {
        const session = await startObservabilityLiveTail(workerName, filters)
        if (!isMountedRef.current || epoch !== connectEpochRef.current) return
        setExpiresAt("")
        await bridge.connect(session.wsUrl, { protocol: "observability" })
      } else {
        const session = await startWorkerTail(workerName, filters)
        if (!isMountedRef.current || epoch !== connectEpochRef.current) {
          await deleteWorkerTail(workerName, session.id).catch(() => {})
          return
        }
        activeTailIdRef.current = session.id
        setExpiresAt(session.expires_at)
        await bridge.connect(session.url, { protocol: "trace-v1", debug: true })
      }
    } catch (e) {
      if (!isMountedRef.current || epoch !== connectEpochRef.current) return
      stopHeartbeat()
      const msg = e instanceof Error ? e.message : String(e)
      setErrorMsg(msg)
      setConnState("error")
    }
  }

  async function stopTail() {
    if (isPreviewMode) {
      setConnState("disconnected")
      return
    }
    connectEpochRef.current += 1
    hapticSelect()
    await releaseCurrentSession()
    if (isMountedRef.current) {
      setIsPaused(false)
      setConnState("disconnected")
      setStatusType("info")
      setStatus("已断开实时日志会话")
    }
  }

  function togglePause() {
    hapticSelect()
    setIsPaused(prev => {
      const next = !prev
      if (connState === "live" || connState === "paused") {
        setConnState(next ? "paused" : "live")
      }
      return next
    })
  }

  function clearRecords() {
    if (records.length === 0 && droppedCount === 0) return
    hapticSelect()
    setRecords([])
    setDroppedCount(0)
    setExpandedIds({})
  }

  async function copyRecord(record: TailRecord) {
    try {
      await Pasteboard.setString(formatTailRecordText(record))
      hapticSuccess()
      setStatusType("success")
      setStatus("已复制该条日志详情")
    } catch {
      hapticWarning()
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  useEffect(() => {
    isMountedRef.current = true
    if (!isPreviewMode) {
      void connectTail()
    }
    return () => {
      isMountedRef.current = false
      connectEpochRef.current += 1
      stopHeartbeat()
      const tailId = activeTailIdRef.current
      activeTailIdRef.current = ""
      if (tailId) {
        void deleteWorkerTail(workerName, tailId).catch(() => {})
      }
      if (bridgeRef.current) {
        bridgeRef.current.dispose()
        bridgeRef.current = null
      }
    }
  }, [workerName])

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    return records.filter(item => {
      if (serverStatus === "error" && !item.isError) return false
      if (serverStatus === "ok" && (item.outcome !== "ok" || item.isError)) return false
      if (serverStatus === "canceled" && item.outcome !== "canceled") return false
      if (serverMethod !== "ALL" && item.method !== serverMethod) return false
      if (serverSearch.trim() && !item.searchIndex.includes(serverSearch.trim().toLowerCase())) return false
      if (localFilter === "OK" && item.isError) return false
      if (localFilter === "ERROR" && !item.isError) return false
      if (localFilter === "LOGS_ONLY" && item.logs.length === 0 && item.exceptions.length === 0) {
        return false
      }
      if (!q) return true
      return item.searchIndex.includes(q)
    })
  }, [records, searchText, localFilter, serverStatus, serverMethod, serverSearch])

  const stateInfo = connectionStateDisplay(connState)
  const errorRecordsCount = useMemo(
    () => records.filter(r => r.isError).length,
    [records],
  )

  return (
    <List
      navigationTitle={`${workerName} 实时日志`}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps("compute")}
      listSectionSpacing={12}
      safeAreaInset={{
        bottom: {
          spacing: 0,
          content: statusBar({ text: status, type: statusType, onDismiss: () => setStatus("") }),
        },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                hapticSelect()
                setShowFilters(v => !v)
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showFilters ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"}
                font={17}
                foregroundStyle={BRAND}
              />
            </Button>
            <Button
              title={connState === "connecting" ? "连接中" : "重连"}
              action={() => {
                hapticSelect()
                void connectTail()
              }}
            />
          </HStack>
        ),
      }}
    >
      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: stateInfo.icon,
            color: stateInfo.color,
            subtitle: expiresAt
              ? `会话有效期至 ${formatDate(expiresAt)}`
              : channelMode === "observability"
              ? "实时日志流 · 观测通道"
              : "实时日志流 · 调试追踪通道",
            chips: [
              {
                text: stateInfo.label,
                color: stateInfo.color,
                iconView: connState === "connecting" ? <LoadingIcon /> : undefined,
              },
              { text: `已收 ${records.length} 条`, color: INFO },
              ...(errorRecordsCount > 0 ? [{ text: `异常 ${errorRecordsCount}`, color: DANGER }] : []),
              ...(droppedCount > 0 ? [{ text: `暂停跳过 ${droppedCount}`, color: WARNING }] : []),
            ],
            idLabel: "Worker",
            idValue: workerName,
          })}
        </VStack>

        <VStack {...BENTO_ROW_PROPS}>
          {tailControlBar({
            connState,
            isPaused,
            recordCount: records.length,
            onTogglePause: togglePause,
            onReconnect: () => {
              hapticSelect()
              void connectTail()
            },
            onDisconnect: () => { void stopTail() },
            onClear: clearRecords,
          })}
        </VStack>

        {errorMsg ? (
          <FormStatus text={errorMsg} type="error" />
        ) : null}
      </Section>

      {showFilters ? (
        <Section header={<FormGroupHeader title="服务端过滤与连接通道" />}>
          <Picker
            title="日志通道"
            value={channelMode}
            onChanged={(v: string) => {
              const nextMode = v as TailChannelMode
              setChannelMode(nextMode)
            }}
            pickerStyle="menu"
          >
            <Text tag="observability">观测实时流（推荐，直连稳定）</Text>
            <Text tag="trace-v1">传统调试追踪流</Text>
          </Picker>
          <Picker
            title="执行结果"
            value={serverStatus}
            onChanged={(v: string) => setServerStatus(v as ServerStatusChoice)}
            pickerStyle="menu"
          >
            <Text tag="ALL">全部状态</Text>
            <Text tag="ok">仅成功</Text>
            <Text tag="error">仅异常</Text>
            <Text tag="canceled">仅已取消</Text>
          </Picker>
          <Picker
            title="请求方法"
            value={serverMethod}
            onChanged={(v: string) => setServerMethod(v)}
            pickerStyle="menu"
          >
            <Text tag="ALL">全部方法</Text>
            <Text tag="GET">GET</Text>
            <Text tag="POST">POST</Text>
            <Text tag="PUT">PUT</Text>
            <Text tag="DELETE">DELETE</Text>
          </Picker>
          <FormField
            label="服务端关键词"
            value={serverSearch}
            onChanged={setServerSearch}
            prompt="仅回传包含该关键词的事件（可留空）"
            mono
          />
          <Button
            title="应用条件并重连"
            action={() => {
              hapticSelect()
              setShowFilters(false)
              void connectTail(
                buildServerFilterParams(serverStatus, serverMethod, serverSearch),
                channelMode,
              )
            }}
          />
          <Button
            title={loadingHistory ? "正在回溯近期日志…" : "拉取最近 24 小时日志"}
            action={() => {
              if (loadingHistory) return
              hapticSelect()
              setShowFilters(false)
              void loadRecentHistory(buildServerFilterParams(serverStatus, serverMethod, serverSearch))
            }}
          />
        </Section>
      ) : null}

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoSearchBar({
            value: searchText,
            onChanged: setSearchText,
            prompt: "本地搜索路径、状态码、日志或报错…",
          })}
        </VStack>

        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          <Picker
            title="筛选"
            value={localFilter}
            onChanged={(v: string) => {
              hapticSelect()
              setLocalFilter(v as LocalOutcomeFilter)
            }}
            pickerStyle="segmented"
          >
            <Text tag="ALL">全部</Text>
            <Text tag="OK">正常</Text>
            <Text tag="ERROR">异常</Text>
            <Text tag="LOGS_ONLY">仅含日志</Text>
          </Picker>
        </VStack>
      </Section>

      <Section title={`实时事件流 (${filteredRecords.length})`}>
        {filteredRecords.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: connState === "live" ? "waveform.path.ecg" : "tray",
              title: records.length === 0
                ? connState === "connecting"
                  ? "正在建立实时日志通道…"
                  : connState === "live"
                  ? "已连接，等待 Worker 触发请求…"
                  : "暂无实时日志"
                : "没有匹配的日志记录",
              subtitle: records.length === 0
                ? "请确认该 Worker 已开启日志采集；当收到 HTTP 请求、Cron 或队列触发时，输出与异常会实时显示在这里。"
                : "尝试清空本地搜索关键词或切换筛选分类。",
              actionTitle: records.length === 0 && (connState === "live" || connState === "paused")
                ? (loadingHistory ? "回溯中…" : "拉取近期历史日志")
                : (connState === "disconnected" || connState === "error" ? "立即连接" : undefined),
              actionIcon: records.length === 0 && (connState === "live" || connState === "paused")
                ? "clock.arrow.circlepath"
                : "play.fill",
              onAction: records.length === 0 && (connState === "live" || connState === "paused")
                ? () => {
                    if (!loadingHistory) {
                      void loadRecentHistory(buildServerFilterParams(serverStatus, serverMethod, serverSearch))
                    }
                  }
                : (connState === "disconnected" || connState === "error"
                  ? () => { void connectTail() }
                  : undefined),
            })}
          </VStack>
        ) : (
          filteredRecords.map(record => (
            <VStack key={record.uid} {...BENTO_ROW_PROPS}>
              {tailEventCard({
                record,
                isExpanded: Boolean(expandedIds[record.uid]),
                onToggleExpand: () => {
                  hapticSelect()
                  setExpandedIds(prev => ({ ...prev, [record.uid]: !prev[record.uid] }))
                },
                onCopy: () => { void copyRecord(record) },
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
