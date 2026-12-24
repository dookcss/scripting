import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import { createTunnel, deleteTunnel, getCachedTunnels, listTunnels, type CFTunnel } from "../API"
import {
  BRAND, HUE_PURPLE, LINK, SUCCESS, WARNING,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { listLoading, shortId, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { TunnelDetailView } from "./TunnelDetailView"
import { tunnelStatusColor, tunnelStatusText } from "./tunnelStatus"
import { glassListProps } from "./glass"

export function TunnelsView(): VirtualNode {
  const [tunnels, setTunnels] = useState<CFTunnel[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [newTunnelName, setNewTunnelName] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [pendingDelete, setPendingDelete] = useState<CFTunnel | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const [selectedTunnel, setSelectedTunnel] = useState<CFTunnel | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openTunnel(tunnel: CFTunnel) {
    setRouteKey(k => k + 1)
    setSelectedTunnel(tunnel)
  }

  async function load(silent = false) {
    let hasShownData = tunnels.length > 0
    if (!silent && !hasShownData) {
      const cached = await getCachedTunnels()
      if (cached && cached.length > 0) {
        setTunnels(cached)
        setLoading(false)
        hasShownData = true
      } else {
        setLoading(true)
      }
    }
    if (hasShownData || silent) {
      setRefreshing(true)
    }
    setStatus("")
    try {
      const list = await listTunnels(false, silent ? { force: true } : undefined)
      setTunnels(list)
    } catch (e) {
      if (!hasShownData) {
        setStatusType("error")
        setStatus(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  if (loading && tunnels.length === 0 && !status) {
    return listLoading({
      text: "加载隧道列表中…",
      navigationTitle: "安全隧道",
    })
  }

  async function handleCreate() {
    const name = newTunnelName.trim()
    if (!name) {
      setStatusType("error")
      setStatus("请输入隧道名称")
      return
    }
    try {
      await createTunnel(name, "cloudflare")
      setNewTunnelName("")
      setShowCreate(false)
      setStatusType("success")
      setStatus("已成功创建隧道")
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function requestDelete(tunnel: CFTunnel) {
    setPendingDelete(tunnel)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const tunnel = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!tunnel) return
    try {
      await deleteTunnel(tunnel.id)
      setStatusType("success")
      setStatus(`已删除隧道: ${tunnel.name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  const healthyCount = tunnels.filter(t => t.status === "healthy").length

  return (
    <List
      navigationTitle="安全隧道"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedTunnel ? (
          <TunnelDetailView
            key={routeKey}
            tunnelId={selectedTunnel.id}
            tunnelName={selectedTunnel.name}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedTunnel !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedTunnel(null)
        },
      }}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                setShowCreate(!showCreate)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={BRAND}
              />
            </Button>
            <Button action={() => void load(true)} buttonStyle="borderless">
              {refreshing ? (
                <LoadingIcon />
              ) : (
                <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
              )}
            </Button>
          </HStack>
        ),
      }}
      confirmationDialog={{
        title: "确认删除隧道",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? `将永久删除隧道：\n${pendingDelete.name}\n\n此隧道的公网路由与凭证将失效，依赖它的服务会立即中断，此操作不可撤销。`
              : "确认删除该隧道？"}
          </Text>
        ),
        actions: (
          <>
            <Button title="删除" role="destructive" action={performDelete} />
            <Button
              title="取消"
              role="cancel"
              action={() => {
                setShowDeleteConfirm(false)
                setPendingDelete(null)
              }}
            />
          </>
        ),
      }}
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "安全隧道",
            value: String(tunnels.length),
            sublabel: "Cloudflare Tunnels",
            systemName: "network",
            color: HUE_PURPLE,
          })}
          {kpiTile({
            label: "在线健康",
            value: String(healthyCount),
            sublabel: healthyCount === tunnels.length ? "连接全部正常" : "部分隧道离线或未激活",
            systemName: "bolt.shield.fill",
            color: healthyCount > 0 ? SUCCESS : WARNING,
          })}
        </HStack>
      </Section>

      {showCreate ? (
        <Section header={<FormGroupHeader title="创建新隧道" />}>
          <FormField
            label="隧道名称"
            value={newTunnelName}
            onChanged={setNewTunnelName}
            prompt="例: my-home-server"
            mono
          />
          <FormActions
            submitTitle="创建隧道"
            onSubmit={handleCreate}
            onCancel={() => {
              setShowCreate(false)
              setNewTunnelName("")
            }}
            systemName="plus.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`现有隧道 (${tunnels.length})`}>
        {tunnels.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "network",
              title: "暂无安全隧道",
              subtitle: "点击右上角 + 创建一个新的内网穿透隧道",
            })}
          </VStack>
        ) : (
          tunnels.map(t => {
            const statusColor = tunnelStatusColor(t.status)
            const statusText = tunnelStatusText(t.status)

            return (
              <VStack
                key={t.id}
                {...BENTO_ROW_PROPS}
                trailingSwipeActions={{
                  allowsFullSwipe: false,
                  actions: [
                    <Button
                      title="删除"
                      role="destructive"
                      systemImage="trash"
                      action={() => requestDelete(t)}
                    />,
                  ],
                }}
              >
                {bentoListCard({
                  systemName: "network",
                  color: HUE_PURPLE,
                  title: t.name,
                  subtitle: `ID: ${shortId(t.id, 6)}`,
                  subtitleMono: true,
                  trailing: statusBadge(statusText, statusColor),
                  showChevron: true,
                  onPress: () => openTunnel(t),
                })}
              </VStack>
            )
          })
        )}
      </Section>
    </List>
  )
}
