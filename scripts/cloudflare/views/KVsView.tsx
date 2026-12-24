import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  createKVNamespace, deleteKVNamespace, getCachedKVNamespaces, listKVNamespaces,
  type KVNamespace,
} from "../API"
import { BRAND, INFO, LINK, SUCCESS } from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { listLoading, shortId, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { KVDetailView } from "./KVDetailView"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"

export function KVsView(): VirtualNode {
  const [kvs, setKvs] = useState<KVNamespace[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [newTitle, setNewTitle] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [pendingDelete, setPendingDelete] = useState<KVNamespace | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const [selectedKV, setSelectedKV] = useState<KVNamespace | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openKV(kv: KVNamespace) {
    setRouteKey(k => k + 1)
    setSelectedKV(kv)
  }

  async function load(silent = false) {
    let hasShownData = kvs.length > 0
    if (!silent && !hasShownData) {
      const cached = await getCachedKVNamespaces()
      if (cached && cached.length > 0) {
        setKvs(cached)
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
      const list = await listKVNamespaces(silent ? { force: true } : undefined)
      setKvs(list)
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

  if (loading && kvs.length === 0 && !status) {
    return listLoading({
      text: "加载 KV 列表…",
      navigationTitle: "KV 命名空间",
    })
  }

  async function handleCreate() {
    const title = newTitle.trim()
    if (!title) {
      setStatusType("error")
      setStatus("请输入名称")
      return
    }
    try {
      await createKVNamespace(title)
      setNewTitle("")
      setShowCreate(false)
      setStatusType("success")
      setStatus("已创建 KV 命名空间")
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function requestDelete(kv: KVNamespace) {
    setPendingDelete(kv)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const kv = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!kv) return
    try {
      await deleteKVNamespace(kv.id)
      setStatusType("success")
      setStatus(`已删除 ${kv.title}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <List
      navigationTitle="KV 命名空间"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedKV ? (
          <KVDetailView
            key={routeKey}
            namespaceId={selectedKV.id}
            namespaceTitle={selectedKV.title}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedKV !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedKV(null)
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
                foregroundStyle={SUCCESS}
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
        title: "确认删除 KV",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? `将永久删除命名空间：\n${pendingDelete.title}\n\n其中的键值数据也会被移除，此操作不可撤销。`
              : "确认删除该 KV 命名空间？"}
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
            label: "KV 命名空间",
            value: String(kvs.length),
            sublabel: "全球边缘低延迟读写",
            systemName: "server.rack",
            color: INFO,
          })}
          {kpiTile({
            label: "读写模式",
            value: "最终一致",
            sublabel: "左滑卡片可安全移除",
            systemName: "bolt.fill",
            color: BRAND,
          })}
        </HStack>
      </Section>

      {showCreate ? (
        <Section header={<FormGroupHeader title="新建 KV 命名空间" />}>
          <FormField
            label="命名空间名称"
            value={newTitle}
            onChanged={setNewTitle}
            prompt="例: MY_KV_DATA"
            mono
          />
          <FormActions
            submitTitle="确认新建"
            onSubmit={handleCreate}
            onCancel={() => {
              setShowCreate(false)
              setNewTitle("")
            }}
            systemName="plus.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`现有命名空间 (${kvs.length})`}>
        {kvs.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "server.rack",
              title: "暂无 KV 命名空间",
              subtitle: "点击右上角 + 创建键值存储命名空间",
            })}
          </VStack>
        ) : (
          kvs.map(kv => (
            <VStack
              key={kv.id}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => requestDelete(kv)}
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "server.rack",
                color: INFO,
                title: kv.title,
                subtitle: `ID: ${shortId(kv.id)}`,
                subtitleMono: true,
                onPress: () => openKV(kv),
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
