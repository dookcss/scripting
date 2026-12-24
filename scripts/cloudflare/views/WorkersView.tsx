import {
  Button, HStack, Image, List, Picker, Section, Text, VStack,
  useEffect, useMemo, useState,
  type VirtualNode,
} from "scripting"
import { createWorker, getCachedWorkers, listWorkers, type WorkerFormat, type WorkerScript } from "../API"
import {
  BRAND, DANGER_STRONG, INFO, LINK,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, bentoSearchBar, kpiTile,
} from "./BentoKit"
import { formatDateCompact, listLoading, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader, FormHint, FormStatus, type StatusType } from "./FormKit"
import { hapticSelect, hapticSuccess, hapticWarning } from "./haptics"
import { LoadingIcon } from "./LoadingIcon"
import { WorkerDetailView } from "./WorkerDetailView"
import { glassListProps } from "./glass"

export function WorkersView(): VirtualNode {
  const [workers, setWorkers] = useState<WorkerScript[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")
  const [searchText, setSearchText] = useState("")
  const [showCreate, setShowCreate] = useState(false)
  const [newWorkerName, setNewWorkerName] = useState("")
  const [workerFormat, setWorkerFormat] = useState<WorkerFormat>("module")
  const [creating, setCreating] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<StatusType>("info")

  const [selectedWorker, setSelectedWorker] = useState<WorkerScript | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openWorker(w: WorkerScript) {
    hapticSelect()
    setRouteKey(k => k + 1)
    setSelectedWorker(w)
  }

  async function load(silent = false) {
    let hasShownData = workers.length > 0
    if (!silent && !hasShownData) {
      const cached = await getCachedWorkers()
      if (cached && cached.length > 0) {
        setWorkers(cached)
        setLoading(false)
        hasShownData = true
      } else {
        setLoading(true)
      }
    }
    if (hasShownData || silent) {
      setRefreshing(true)
    }
    setError("")
    try {
      const list = await listWorkers(silent ? { force: true } : undefined)
      setWorkers(list)
    } catch (e) {
      if (!hasShownData) {
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function handleCreate() {
    const name = newWorkerName.trim()
    if (!name) {
      hapticWarning()
      setStatusType("error")
      setStatus("请输入 Worker 名称")
      return
    }
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(name)) {
      hapticWarning()
      setStatusType("error")
      setStatus("名称仅限字母、数字与连字符，且不能以连字符开头或结尾")
      return
    }

    setCreating(true)
    setStatus("")
    try {
      await createWorker(name, workerFormat)
      hapticSuccess()
      setNewWorkerName("")
      setShowCreate(false)
      setStatusType("success")
      setStatus(`已创建 Worker：${name}`)
      await load(true)
    } catch (e) {
      hapticWarning()
      setStatusType("error")
      setStatus(`创建失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setCreating(false)
    }
  }

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    if (!q) return workers
    return workers.filter(w => w.id.toLowerCase().includes(q))
  }, [workers, searchText])

  const latestModified = useMemo(() => {
    let latest: string | undefined
    for (const w of workers) {
      if (w.modified_on && (!latest || w.modified_on > latest)) {
        latest = w.modified_on
      }
    }
    return latest
  }, [workers])

  if (loading && workers.length === 0 && !error) {
    return listLoading({
      text: "加载 Cloudflare Workers…",
      navigationTitle: "Workers",
    })
  }

  return (
    <List
      navigationTitle="Workers"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      listSectionSpacing={14}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedWorker ? (
          <WorkerDetailView
            key={routeKey}
            workerName={selectedWorker.id}
            createdOn={selectedWorker.created_on}
            modifiedOn={selectedWorker.modified_on}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedWorker !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedWorker(null)
        },
      }}
      safeAreaInset={{
        bottom: {
          spacing: 0,
          content: statusBar({ text: status, type: statusType, onDismiss: () => setStatus("") }),
        },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <Button
              action={() => {
                hapticSelect()
                setShowCreate(!showCreate)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={showCreate ? DANGER_STRONG : BRAND}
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
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "Workers 脚本",
            value: String(workers.length),
            sublabel: "边缘无服务器函数",
            systemName: "cpu.fill",
            color: BRAND,
          })}
          {kpiTile({
            label: "最近更新",
            value: latestModified ? formatDateCompact(latestModified) : "—",
            sublabel: "最新部署时间",
            systemName: "clock.fill",
            color: INFO,
          })}
        </HStack>
      </Section>

      {workers.length > 3 ? (
        <Section>
          <VStack {...BENTO_ROW_PROPS}>
            {bentoSearchBar({
              value: searchText,
              onChanged: setSearchText,
              prompt: "筛选 Worker 名称",
            })}
          </VStack>
        </Section>
      ) : null}

      {showCreate ? (
        <Section
          header={<FormGroupHeader title="新建 Worker" />}
          footer={
            <FormHint
              text={
                workerFormat === "module"
                  ? "ES Module 使用 export default + fetch 入口，适合新项目。"
                  : "Service Worker 使用 addEventListener(\"fetch\") 入口，适合兼容旧项目。"
              }
            />
          }
        >
          <FormField
            label="Worker 名称"
            value={newWorkerName}
            onChanged={setNewWorkerName}
            prompt="my-worker"
            mono
          />
          <Picker
            title="Worker 类型"
            value={workerFormat}
            onChanged={(value: string | number) => setWorkerFormat(value as WorkerFormat)}
            pickerStyle="segmented"
          >
            <Text tag="module">ES Module</Text>
            <Text tag="service">Service Worker</Text>
          </Picker>
          <FormActions
            submitTitle={creating ? "创建中…" : "创建 Worker"}
            onSubmit={handleCreate}
            onCancel={() => {
              setShowCreate(false)
              setNewWorkerName("")
              setWorkerFormat("module")
            }}
            systemName="plus.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`全部 Workers (${filtered.length})`}>
        {error ? (
          <FormStatus text={error} type="error" />
        ) : filtered.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: searchText ? "magnifyingglass" : "cpu",
              title: searchText ? "未找到匹配的 Worker" : "暂无 Worker",
              subtitle: searchText ? "换个关键字试试" : "创建你的第一个边缘计算函数",
              ...(searchText
                ? {
                    actionTitle: "清空搜索",
                    actionIcon: "xmark.circle",
                    onAction: () => setSearchText(""),
                  }
                : {
                    actionTitle: "新建 Worker",
                    actionIcon: "plus.circle.fill",
                    onAction: () => setShowCreate(true),
                  }),
            })}
          </VStack>
        ) : (
          filtered.map(w => (
            <VStack key={w.id} {...BENTO_ROW_PROPS}>
              {bentoListCard({
                systemName: "cpu.fill",
                color: BRAND,
                title: w.id,
                badges: w.usage_model
                  ? statusBadge(w.usage_model === "standard" ? "标准" : w.usage_model, INFO)
                  : undefined,
                subtitle: `最近修改 · ${formatDateCompact(w.modified_on) || "未知"}`,
                onPress: () => openWorker(w),
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
