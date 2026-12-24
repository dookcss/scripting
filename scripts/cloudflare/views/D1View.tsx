import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  createD1Database, deleteD1Database, getCachedD1Databases, listD1Databases,
  type D1Database,
} from "../API"
import { INFO, LINK, SUCCESS } from "../core/theme"
import { formatBytes } from "../core/usageLimits"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { D1DetailView } from "./D1DetailView"
import { listLoading, shortId, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"

export function D1View(): VirtualNode {
  const [dbs, setDbs] = useState<D1Database[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [pendingDelete, setPendingDelete] = useState<D1Database | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const [selectedDB, setSelectedDB] = useState<D1Database | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openDB(db: D1Database) {
    setRouteKey(k => k + 1)
    setSelectedDB(db)
  }

  async function load(silent = false) {
    let hasShownData = dbs.length > 0
    if (!silent && !hasShownData) {
      const cached = await getCachedD1Databases()
      if (cached && cached.length > 0) {
        cached.sort((a, b) => a.name.localeCompare(b.name))
        setDbs(cached)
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
      const list = await listD1Databases(silent ? { force: true } : undefined)
      list.sort((a, b) => a.name.localeCompare(b.name))
      setDbs(list)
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

  if (loading && dbs.length === 0 && !status) {
    return listLoading({
      text: "加载 D1 列表…",
      navigationTitle: "D1 数据库",
    })
  }

  async function handleCreate() {
    const name = newName.trim()
    if (!name) {
      setStatusType("error")
      setStatus("请输入数据库名称")
      return
    }
    try {
      await createD1Database(name)
      setNewName("")
      setShowCreate(false)
      setStatusType("success")
      setStatus(`已创建 D1: ${name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function requestDelete(db: D1Database) {
    setPendingDelete(db)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const db = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!db) return
    try {
      await deleteD1Database(db.uuid)
      setStatusType("success")
      setStatus(`已删除 D1: ${db.name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  const totalSize = dbs.reduce((sum, d) => sum + (d.file_size ?? 0), 0)

  return (
    <List
      navigationTitle="D1 数据库"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedDB ? (
          <D1DetailView
            key={routeKey}
            databaseId={selectedDB.uuid}
            databaseName={selectedDB.name}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedDB !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedDB(null)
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
        title: "确认删除 D1",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? `将永久删除数据库：\n${pendingDelete.name}\n\nUUID: ${pendingDelete.uuid}\n\n表与数据将全部移除，此操作不可撤销。`
              : "确认删除该 D1 数据库？"}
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
            label: "D1 数据库",
            value: String(dbs.length),
            sublabel: "无服务器 SQLite",
            systemName: "cylinder.split.1x2",
            color: SUCCESS,
          })}
          {kpiTile({
            label: "总占用体积",
            value: formatBytes(totalSize),
            sublabel: "跨库合并存储",
            systemName: "internaldrive.fill",
            color: INFO,
          })}
        </HStack>
      </Section>

      {showCreate ? (
        <Section header={<FormGroupHeader title="新建 D1 数据库" />}>
          <FormField
            label="数据库名称"
            value={newName}
            onChanged={setNewName}
            prompt="例: my-app-db"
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

      <Section title={`现有数据库 (${dbs.length})`}>
        {dbs.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "cylinder.split.1x2",
              title: "暂无 D1 数据库",
              subtitle: "点击右上角 + 创建你的第一个关系型数据库",
            })}
          </VStack>
        ) : (
          dbs.map(db => (
            <VStack
              key={db.uuid}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => requestDelete(db)}
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "cylinder.split.1x2",
                color: SUCCESS,
                title: db.name,
                badges: db.num_tables != null
                  ? statusBadge(`${db.num_tables} 表`, SUCCESS)
                  : undefined,
                subtitle: [
                  db.file_size != null ? formatBytes(db.file_size) : null,
                  `UUID: ${shortId(db.uuid)}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
                subtitleMono: true,
                onPress: () => openDB(db),
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
