import {
  List, Text, Button, Section, HStack, VStack, Image, Spacer,
  useState, useEffect,
  type VirtualNode,
} from "scripting"
import { LoadingIcon } from "./LoadingIcon"
import {
  getTunnel, getTunnelConfiguration, getTunnelToken,
  type CFTunnel, type CFTunnelConfig,
} from "../API"
import { tunnelStatusColor, tunnelStatusText } from "./tunnelStatus"

import { emptyRow, statusBar, iconBadge, shortId as detailShortId, formatDate as detailFormatDate } from "./DetailKit"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, detailBannerCard, kpiTile } from "./BentoKit"
import { terminalCard, statusBadge } from "./DetailKit"
import {
  HUE_PURPLE, INFO, LINK, SUCCESS, TEXT_SECONDARY, TEXT_MUTED, WARNING,
} from "../core/theme"
import { glassListProps } from "./glass"
function formatDate(s?: string | null): string {
  if (!s) return "—"
  try {
    const d = new Date(s)
    if (isNaN(d.getTime())) return s
    const pad = (x: number) => String(x).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  } catch {
    return s
  }
}

function maskToken(token: string): string {
  if (token.length <= 32) return token
  return `${token.slice(0, 16)}••••••••${token.slice(-12)}`
}

function shortId(id?: string | null, keep = 8): string {
  if (!id) return "—"
  const s = String(id)
  if (s.length <= keep * 2 + 1) return s
  return s.slice(0, keep) + "…" + s.slice(-keep)
}

export function TunnelDetailView(props: {
  tunnelId: string
  tunnelName: string
}): VirtualNode {
  const { tunnelId, tunnelName } = props

  const [detail, setDetail] = useState<CFTunnel | null>(null)
  const [config, setConfig] = useState<CFTunnelConfig | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  async function load(silent = false) {
    if (!silent && !detail) {
      setLoading(true)
    } else {
      setRefreshing(true)
    }
    setStatus("")
    const infoTask = getTunnel(tunnelId)
      .then(info => {
        setDetail(info)
      })
      .catch(e => {
        setStatusType("error")
        setStatus(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        setLoading(false)
      })

    const cfgTask = getTunnelConfiguration(tunnelId)
      .then(cfg => setConfig(cfg))
      .catch(() => {})

    const tokenTask = getTunnelToken(tunnelId)
      .then(tok => setToken(tok))
      .catch(() => {})

    await Promise.all([infoTask, cfgTask, tokenTask])
    setRefreshing(false)
  }

  useEffect(() => {
    void load()
  }, [])

  if (loading && !detail && !status) {
    return (
      <VStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
        spacing={14}
        navigationTitle={tunnelName}
        navigationBarTitleDisplayMode="inline"
      >
        <LoadingIcon />
        <Text font={13} foregroundStyle={TEXT_SECONDARY}>加载隧道详情…</Text>
      </VStack>
    )
  }

  async function handleCopy(text: string, label: string) {
    try {
      await Pasteboard.setString(text)
      setStatusType("success")
      setStatus(label)
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  const display = detail ?? {
    id: tunnelId,
    name: tunnelName,
    created_at: "",
    deleted_at: null,
  } as CFTunnel

  const statusColor = tunnelStatusColor(display.status)
  const statusText = tunnelStatusText(display.status)
  const connections = display.connections ?? []
  const ingress = config?.config?.ingress ?? []

  return (
    <List
      navigationTitle={display.name}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <Button action={() => void load(true)} buttonStyle="borderless">
            {refreshing ? (
              <LoadingIcon />
            ) : (
              <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
            )}
          </Button>
        ),
      }}
    >
      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: "network",
            color: HUE_PURPLE,
            subtitle: "Cloudflare Zero Trust 安全隧道",
            chips: [
              { text: statusText, color: statusColor },
              ...(display.remote_config != null
                ? [{ text: display.remote_config ? "云端托管" : "本地配置", color: TEXT_SECONDARY }]
                : []),
            ],
            idLabel: "隧道 ID",
            idValue: shortId(display.id, 8),
            onCopyId: () => handleCopy(display.id, "隧道 ID 已复制"),
          })}
        </VStack>
      </Section>

      <Section title="运行状态">
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "活跃连接",
            value: `${connections.length} 个`,
            sublabel: connections.length > 0 ? "边缘节点在线" : "无在线实例",
            systemName: "antenna.radiowaves.left.and.right",
            color: connections.length > 0 ? SUCCESS : TEXT_SECONDARY,
          })}
          {kpiTile({
            label: "管理模式",
            value: display.remote_config ? "云端托管" : "本地配置",
            sublabel: "Cloudflared",
            systemName: "gearshape.2",
            color: INFO,
          })}
        </HStack>
      </Section>

      <Section title={`活跃连接 (${connections.length})`}>
        {connections.length === 0 ? (
          emptyRow({ text: "当前没有活跃的 cloudflared 连接", systemName: "bolt.slash" })
        ) : (
          connections.map((conn) => (
            <HStack key={conn.id || conn.uuid} spacing={12} alignment="center">
              {iconBadge({
                systemName: conn.is_pending_reconnect ? "exclamationmark.triangle.fill" : "antenna.radiowaves.left.and.right",
                color: conn.is_pending_reconnect ? WARNING : SUCCESS,
              })}
              <VStack alignment="leading" spacing={3}>
                <HStack spacing={6} alignment="center">
                  <Text font={14} fontWeight="semibold">{conn.colo_name}</Text>
                  {statusBadge(conn.is_pending_reconnect ? "等待重连" : "正常连通", conn.is_pending_reconnect ? WARNING : SUCCESS)}
                </HStack>
                <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                  源站 IP: {conn.origin_ip || "—"} · 建立于 {formatDate(conn.opened_at)}
                </Text>
              </VStack>
              <Spacer />
            </HStack>
          ))
        )}
      </Section>

      <Section title="部署与运行命令">
        {token ? (
          <VStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {terminalCard({
              title: "cloudflared 运行指令",
              command: `cloudflared tunnel run --token ${token}`,
              onCopy: () => handleCopy(`cloudflared tunnel run --token ${token}`, "运行命令已复制到剪贴板"),
            })}
            <HStack alignment="center">
              <Text font={11} foregroundStyle={TEXT_MUTED}>凭据掩码：{maskToken(token)}</Text>
              <Spacer />
              <Button
                action={() => handleCopy(token, "隧道令牌已复制到剪贴板")}
                buttonStyle="borderless"
              >
                <Text font={11} foregroundStyle={LINK}>复制纯令牌</Text>
              </Button>
            </HStack>
          </VStack>
        ) : (
          emptyRow({ text: "未能获取 Token 信息", systemName: "key.slash" })
        )}
      </Section>

      <Section title={`Ingress 路由规则 (${ingress.length})`}>
        {ingress.length === 0 ? (
          emptyRow({ text: "暂无 Ingress 路由规则", systemName: "arrow.triangle.branch" })
        ) : (
          ingress.map((ing, idx) => (
            <HStack key={idx} spacing={6}>
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>{idx + 1}.</Text>
              <Text font={12} fontWeight="medium" lineLimit={1}>{ing.hostname ?? "*"}</Text>
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>→</Text>
              <Text font={12} foregroundStyle={INFO} lineLimit={1}>
                {ing.service ?? "http_status:404"}
              </Text>
              <Spacer />
            </HStack>
          ))
        )}
      </Section>

    </List>
  )
}
