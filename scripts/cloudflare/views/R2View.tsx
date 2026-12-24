import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  createR2Bucket, deleteR2Bucket, getCachedR2Buckets, listR2Buckets,
  type R2Bucket,
} from "../API"
import { HUE_SKY, LINK, SUCCESS } from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { formatDateCompact, listLoading, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader, FormHint } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { R2DetailView } from "./R2DetailView"
import { glassListProps } from "./glass"

export function R2View(): VirtualNode {
  const [buckets, setBuckets] = useState<R2Bucket[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [pendingDelete, setPendingDelete] = useState<R2Bucket | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const [selectedBucket, setSelectedBucket] = useState<string | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openBucket(name: string) {
    setRouteKey(k => k + 1)
    setSelectedBucket(name)
  }

  async function load(silent = false) {
    let hasShownData = buckets.length > 0
    if (!silent && !hasShownData) {
      const cached = await getCachedR2Buckets()
      if (cached && cached.length > 0) {
        cached.sort((a, b) => a.name.localeCompare(b.name))
        setBuckets(cached)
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
      const list = await listR2Buckets(silent ? { force: true } : undefined)
      list.sort((a, b) => a.name.localeCompare(b.name))
      setBuckets(list)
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

  if (loading && buckets.length === 0 && !status) {
    return listLoading({
      text: "加载 R2 列表…",
      navigationTitle: "R2 存储桶",
    })
  }

  async function handleCreate() {
    const name = newName.trim().toLowerCase()
    if (!name) {
      setStatusType("error")
      setStatus("请输入存储桶名称")
      return
    }
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name)) {
      setStatusType("error")
      setStatus("桶名需 3–63 字符，小写字母/数字/点/连字符，且不能以点或连字符开头结尾")
      return
    }
    try {
      await createR2Bucket(name)
      setNewName("")
      setShowCreate(false)
      setStatusType("success")
      setStatus(`已创建 R2 桶: ${name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function requestDelete(b: R2Bucket) {
    setPendingDelete(b)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const b = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!b) return
    try {
      await deleteR2Bucket(b.name)
      setStatusType("success")
      setStatus(`已删除 R2 桶: ${b.name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  const locations = Array.from(
    new Set(buckets.map(b => b.location?.toUpperCase()).filter(Boolean))
  )

  return (
    <List
      navigationTitle="R2 存储桶"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedBucket ? (
          <R2DetailView key={routeKey} bucketName={selectedBucket} />
        ) : (
          <VStack />
        ),
        isPresented: selectedBucket !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedBucket(null)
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
        title: "确认删除 R2 桶",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? `将删除存储桶：\n${pendingDelete.name}\n\n注意：非空桶可能删除失败，请先清空对象。`
              : "确认删除该 R2 存储桶？"}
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
            label: "R2 存储桶",
            value: String(buckets.length),
            sublabel: "零出口费用对象存储",
            systemName: "externaldrive.fill",
            color: HUE_SKY,
          })}
          {kpiTile({
            label: "分布区域",
            value: locations.length > 0 ? locations.join(" / ") : "自动",
            sublabel: "S3 兼容协议",
            systemName: "globe",
            color: SUCCESS,
          })}
        </HStack>
      </Section>

      {showCreate ? (
        <Section
          header={<FormGroupHeader title="新建 R2 存储桶" />}
          footer={<FormHint text="桶名需 3–63 字符，支持小写字母、数字、点或连字符。" />}
        >
          <FormField
            label="存储桶名称"
            value={newName}
            onChanged={setNewName}
            prompt="例: my-assets-bucket"
            mono
          />
          <FormActions
            submitTitle="确认创建"
            onSubmit={handleCreate}
            onCancel={() => {
              setShowCreate(false)
              setNewName("")
            }}
            systemName="plus.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`现有存储桶 (${buckets.length})`}>
        {buckets.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "externaldrive.fill",
              title: "暂无 R2 存储桶",
              subtitle: "点击右上角 + 创建你的第一个对象存储桶",
            })}
          </VStack>
        ) : (
          buckets.map(b => (
            <VStack
              key={b.name}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => requestDelete(b)}
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "externaldrive.fill",
                color: HUE_SKY,
                title: b.name,
                badges: b.location
                  ? statusBadge(b.location.toUpperCase(), HUE_SKY)
                  : undefined,
                subtitle: b.creation_date
                  ? `创建于 ${formatDateCompact(b.creation_date)}`
                  : "S3 兼容存储桶",
                onPress: () => openBucket(b.name),
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
