import {
  Button,
  HStack,
  Image,
  List,
  Menu,
  NavigationLink,
  Section,
  Text,
  VStack,
  type VirtualNode,
  useRef,
  useState,
} from "scripting"
import {
  SCOPE_LABELS,
  deleteApps,
  hasAdminCredentials,
  isAppsPermissionError,
  listApps,
  resetAppSecret,
  type App,
} from "../api"
import { GRAY, GREEN, ORANGE, PAGE_BG, RED } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { confirmDanger, tapFeedback } from "../utils/feedback"
import { EditAppPage } from "./EditAppPage"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"

function maskSecret(secret: string): string {
  if (secret.length <= 6) return "••••••"
  return `${secret.slice(0, 3)}••••••${secret.slice(-3)}`
}

export function AppsPage(): VirtualNode {
  const [items, setItems] = useState<App[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [needAdmin, setNeedAdmin] = useState(false)
  const [editingApp, setEditingApp] = useState<App | null>(null)
  const [editPresented, setEditPresented] = useState(false)
  const reloadVersionRef = useRef(0)

  async function reload(silent = false) {
    const version = ++reloadVersionRef.current
    setNeedAdmin(false)
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const next = await listApps()
      if (reloadVersionRef.current !== version) return
      setItems(next)
      setError("")
    } catch (e) {
      if (reloadVersionRef.current !== version) return
      if (!hasAdminCredentials() && isAppsPermissionError(e)) {
        setNeedAdmin(true)
        setItems([])
        setError("")
      } else {
        setError(errMsg(e))
        if (!silent) setItems([])
      }
    } finally {
      if (reloadVersionRef.current === version && !silent) setLoading(false)
    }
  }

  async function copy(label: string, value?: string) {
    if (!value) return
    await Pasteboard.setString(value)
    await Dialog.alert({ title: "已复制", message: `${label} 已复制到剪贴板。` })
  }

  async function onResetSecret(item: App) {
    const ok = await confirmDanger({
      title: "重置密钥",
      message: `将为 ${item.name} 生成新的 Client Secret，旧密钥立即失效且不可恢复。确定继续吗？`,
      confirmLabel: "重置",
    })
    if (!ok) return
    try {
      const updated = await resetAppSecret(item.id)
      await reload(true)
      if (updated.client_secret) {
        await Pasteboard.setString(updated.client_secret)
        await Dialog.alert({
          title: "已重置",
          message: "新的 Client Secret 已复制到剪贴板，请及时保存。",
        })
      } else {
        await Dialog.alert({ title: "已重置", message: "密钥已更新，请在列表中查看。" })
      }
    } catch (e) {
      await Dialog.alert({ title: "重置失败", message: errMsg(e) })
    }
  }

  async function onDelete(item: App) {
    const ok = await confirmDanger({
      title: "删除应用",
      message: `将永久删除 ${item.name}，其凭据立即失效，此操作不可恢复。`,
      confirmLabel: "删除",
    })
    if (!ok) return
    try {
      await deleteApps([item.id])
      await reload(true)
    } catch (e) {
      await Dialog.alert({ title: "删除失败", message: errMsg(e) })
    }
  }

  return (
    <List
      navigationTitle="应用管理"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      navigationDestination={{
        isPresented: editPresented,
        onChanged: (open: boolean) => {
          setEditPresented(open)
          if (!open) setEditingApp(null)
        },
        content: (
          <EditAppPage
            app={editingApp ?? undefined}
            onDone={() => void reload(true)}
          />
        ),
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <NavigationLink destination={<EditAppPage onDone={() => void reload(true)} />}>
              <Image systemName="plus" font={17} foregroundStyle={GREEN} />
            </NavigationLink>
            <Button
              action={() => {
                tapFeedback()
                void reload()
              }}
              buttonStyle="borderless"
            >
              <Image systemName="arrow.triangle.2.circlepath" font={17} foregroundStyle={GREEN} />
            </Button>
          </HStack>
        ),
      }}
    >
      {needAdmin ? (
        <Section
          header={<Text>需要管理员账号或 apps 权限</Text>}
          footer={
            <Text>
              旧版青龙需在「连接设置 → 管理员账号」填写用户名与密码；新版青龙也可在 OpenAPI 应用中授予 apps 权限后免密管理。
            </Text>
          }
        >
          <Text foregroundStyle={GRAY}>当前无权访问应用管理接口</Text>
        </Section>
      ) : null}

      {loading && items.length === 0 ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      {error ? (
        <Section>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button
            title="重试"
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              void reload()
            }}
          />
        </Section>
      ) : null}

      {!loading && !error && !needAdmin && items.length === 0 ? (
        <Section>
          <Text foregroundStyle={GRAY}>暂无应用，点右上角 + 新建</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section header={<Text>共 {items.length} 条</Text>}>
          {items.map(item =>
            listRow({
              rowKey: item.id,
              onTap: () => {
                tapFeedback()
                setEditingApp(item)
                setEditPresented(true)
              },
              icon: { symbol: "app.badge.fill", color: RED },
              content: (
                <VStack alignment="leading" spacing={3}>
                  <Text font={16} fontWeight="semibold">{item.name}</Text>
                  {item.scopes && item.scopes.length > 0 ? (
                    <Text font={12} foregroundStyle={ORANGE}>
                      {item.scopes.map(s => SCOPE_LABELS[s] ?? s).join(" · ")}
                    </Text>
                  ) : (
                    <Text font={12} foregroundStyle={GRAY}>无权限范围</Text>
                  )}
                  {item.client_id ? (
                    <Button
                      action={() => void copy("Client ID", item.client_id)}
                      buttonStyle="plain"
                    >
                      <HStack spacing={6} alignment="center">
                        <Text font={11} foregroundStyle={GRAY}>ID</Text>
                        <Text font={11} foregroundStyle={GRAY}>{item.client_id}</Text>
                        <Image systemName="doc.on.doc" font={10} foregroundStyle={GRAY} />
                      </HStack>
                    </Button>
                  ) : null}
                  {item.client_secret ? (
                    <Button
                      action={() => void copy("Client Secret", item.client_secret)}
                      buttonStyle="plain"
                    >
                      <HStack spacing={6} alignment="center">
                        <Text font={11} foregroundStyle={GRAY}>Secret</Text>
                        <Text font={11} foregroundStyle={GRAY}>{maskSecret(item.client_secret)}</Text>
                        <Image systemName="doc.on.doc" font={10} foregroundStyle={GRAY} />
                      </HStack>
                    </Button>
                  ) : null}
                </VStack>
              ),
              trailing: (
                <HStack buttonStyle="borderless">
                  <Menu
                    label={
                      <HStack
                        alignment="center"
                        frame={{ width: 28, height: 28, alignment: "center" }}
                        contentShape={{ kind: "interaction", shape: "rect" }}
                      >
                        <Image systemName="ellipsis.circle" font={17} foregroundStyle={GRAY} />
                      </HStack>
                    }
                  >
                    {item.client_id ? (
                      <Button
                        title="复制 Client ID"
                        systemImage="doc.on.doc"
                        action={() => {
                          tapFeedback()
                          void copy("Client ID", item.client_id)
                        }}
                      />
                    ) : null}
                    {item.client_secret ? (
                      <Button
                        title="复制 Client Secret"
                        systemImage="key"
                        action={() => {
                          tapFeedback()
                          void copy("Client Secret", item.client_secret)
                        }}
                      />
                    ) : null}
                    <Button title="重置密钥" systemImage="arrow.clockwise.circle" action={() => void onResetSecret(item)} />
                    <Button title="删除应用" systemImage="trash" role="destructive" action={() => void onDelete(item)} />
                  </Menu>
                </HStack>
              ),
            })
          )}
        </Section>
      ) : null}
    </List>
  )
}
