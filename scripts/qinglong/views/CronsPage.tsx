import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationLink,
  NavigationStack,
  Section,
  Text,
  TextField,
  VStack,
  type VirtualNode,
  useMemo,
  useRef,
  useState,
} from "scripting"
import {
  cronCategory,
  cronStatusText,
  isCronDisabled,
  isCronPinned,
  isCronRunning,
  getCronLog,
  listCrons,
  runCron,
  stopCron,
  type Cron,
} from "../api"
import { BLUE, GRAY, GREEN, ORANGE, PAGE_BG, RED } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { runAction, tapFeedback } from "../utils/feedback"
import { CreateCronPage } from "./CreateCronPage"
import { CronDetailPage } from "./CronDetailPage"
import {
  CronFilterPage,
  EMPTY_CRON_FILTER,
  isFilterActive,
  loadCronFilter,
  saveCronFilter,
  type CronFilter,
} from "./CronFilterPage"
import { Loading } from "./Loading"
import { listRow, ROW_ACTION_SPACING } from "./ListRow"
import { LogPage } from "./LogPage"

function applyFilter(list: Cron[], search: string, filter: CronFilter): Cron[] {
  const q = search.trim().toLowerCase()
  return list.filter(item => {
    if (q) {
      const name = (item.name ?? "").toLowerCase()
      const command = (item.command ?? "").toLowerCase()
      if (!(name.includes(q) || command.includes(q))) return false
    }
    if (filter.categories.length > 0 && !filter.categories.includes(cronCategory(item))) return false
    if (filter.pin === "pinned" && !isCronPinned(item)) return false
    if (filter.pin === "unpinned" && isCronPinned(item)) return false
    if (filter.labels.length > 0) {
      const labels = item.labels ?? []
      if (!filter.labels.some(l => labels.includes(l))) return false
    }
    return true
  })
}

export function CronsPage(): VirtualNode {
  const [allItems, setAllItems] = useState<Cron[]>([])
  const [search, setSearch] = useState("")
  const [filter, setFilterRaw] = useState<CronFilter>(loadCronFilter())
  function setFilter(f: CronFilter) {
    setFilterRaw(f)
    saveCronFilter(f)
  }
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [detailCron, setDetailCron] = useState<Cron | null>(null)
  const [detailPresented, setDetailPresented] = useState(false)
  const reloadVersionRef = useRef(0)

  function openDetail(item: Cron) {
    setDetailCron(item)
    setDetailPresented(true)
  }

  function closeDetail() {
    setDetailPresented(false)
  }

  const items = useMemo(() => applyFilter(allItems, search, filter), [allItems, search, filter])
  const allLabels = useMemo(() => {
    const set = new Set<string>()
    allItems.forEach(c => c.labels?.forEach(l => l && set.add(l)))
    return Array.from(set).sort()
  }, [allItems])
  const filtering = isFilterActive(filter) || search.trim().length > 0

  async function reload(silent = false) {
    const version = ++reloadVersionRef.current
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const next = await listCrons()
      if (reloadVersionRef.current !== version) return
      setAllItems(next)
      setError("")
    } catch (e) {
      if (reloadVersionRef.current !== version) return
      if (!silent) {
        setError(errMsg(e))
        setAllItems([])
      }
    } finally {
      if (reloadVersionRef.current === version && !silent) setLoading(false)
    }
  }

  async function act(title: string, work: () => Promise<void>) {
    await runAction(title, work, () => reload(true))
  }

  async function openLog(item: Cron) {
    await Navigation.present({
      element: (
        <NavigationStack>
          <LogPage title={item.name || item.command || "任务日志"} load={() => getCronLog(item.id)} dismissable />
        </NavigationStack>
      ),
      modalPresentationStyle: "fullScreen",
    })
  }

  return (
    <List
      navigationTitle="定时任务"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      navigationDestination={{
        isPresented: detailPresented,
        onChanged: (open: boolean) => {
          setDetailPresented(open)
          if (!open) setDetailCron(null)
        },
        content: detailCron ? (
          <CronDetailPage
            cron={detailCron}
            onChanged={() => void reload(true)}
            onDeleted={() => {
              closeDetail()
              void reload(true)
            }}
          />
        ) : (
          <List navigationTitle="" navigationBarTitleDisplayMode="inline">
            <Section>
              <Text foregroundStyle={GRAY}>加载中…</Text>
            </Section>
          </List>
        ),
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <NavigationLink destination={<CronFilterPage initial={filter} allLabels={allLabels} onApply={setFilter} />}>
              <Image
                systemName={filtering ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"}
                font={17}
                foregroundStyle={filtering ? GREEN : GRAY}
              />
            </NavigationLink>
            <NavigationLink destination={<CreateCronPage onDone={() => void reload(true)} />}>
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
      <Section>
        <TextField
          title="搜索"
          prompt="名称 / 命令"
          value={search}
          onChanged={setSearch}
          submitLabel="search"
        />
      </Section>

      {loading && allItems.length === 0 ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      {error && allItems.length === 0 ? (
        <Section>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button title="重试" foregroundStyle={GREEN} action={() => { tapFeedback(); void reload() }} />
        </Section>
      ) : null}

      {!loading && !error && allItems.length === 0 ? (
        <Section>
          <Text foregroundStyle={GRAY}>暂无任务，点右上角 + 新建</Text>
        </Section>
      ) : null}

      {allItems.length > 0 && items.length === 0 ? (
        <Section>
          <Text foregroundStyle={GRAY}>没有符合条件的任务</Text>
          <Button
            title="清除筛选"
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              setFilter(EMPTY_CRON_FILTER)
              setSearch("")
            }}
          />
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section
          header={
            <Text>
              {filtering ? `筛选出 ${items.length} 条 · 共 ${allItems.length} 条` : `共 ${items.length} 条`}
            </Text>
          }
        >
          {items.map(item => {
            const running = isCronRunning(item)
            const disabled = isCronDisabled(item)
            return listRow({
              rowKey: item.id,
              onTap: () => openDetail(item),
                icon: { symbol: "clock.fill", color: ORANGE },
                content: (
                  <VStack alignment="leading" spacing={1}>
                    <HStack alignment="center" spacing={6}>
                      <Text font={16} fontWeight="semibold">{item.name || item.command}</Text>
                      {isCronPinned(item) ? (
                        <Text font={9} fontWeight="bold" foregroundStyle={GREEN}>
                          TOP
                        </Text>
                      ) : null}
                      <Text
                        font={11}
                        fontWeight="semibold"
                        foregroundStyle={
                          disabled ? RED : running ? GREEN : item.status === 3 ? ORANGE : GRAY
                        }
                      >
                        {cronStatusText(item)}
                      </Text>
                    </HStack>
                    {item.labels && item.labels.length > 0 ? (
                      <Text font={10} foregroundStyle={GRAY}>{item.labels.join(" · ")}</Text>
                    ) : null}
                    <Text font={12}>{item.command}</Text>
                    <Text font={11} foregroundStyle={GRAY}>{item.schedule}</Text>
                  </VStack>
                ),
                trailing: (
                  <HStack spacing={ROW_ACTION_SPACING} buttonStyle="borderless">
                    {running ? (
                      <Button action={() => void act("停止", () => stopCron(item.id))} buttonStyle="borderless">
                        <HStack
                          alignment="center"
                          frame={{ width: 32, height: 32, alignment: "center" }}
                          contentShape={{ kind: "interaction", shape: "rect" }}
                        >
                          <Image systemName="stop.fill" font={17} foregroundStyle={RED} />
                        </HStack>
                      </Button>
                    ) : (
                      <Button action={() => void act("运行", () => runCron(item.id))} buttonStyle="borderless">
                        <HStack
                          alignment="center"
                          frame={{ width: 32, height: 32, alignment: "center" }}
                          contentShape={{ kind: "interaction", shape: "rect" }}
                        >
                          <Image systemName="play.fill" font={17} foregroundStyle={GREEN} />
                        </HStack>
                      </Button>
                    )}

                    <Button
                      action={() => {
                        tapFeedback()
                        void openLog(item)
                      }}
                      buttonStyle="borderless"
                    >
                      <HStack
                        alignment="center"
                        frame={{ width: 32, height: 32, alignment: "center" }}
                        contentShape={{ kind: "interaction", shape: "rect" }}
                      >
                        <Image systemName="doc.text" font={17} foregroundStyle={BLUE} />
                      </HStack>
                    </Button>
                  </HStack>
              ),
            })
          })}
        </Section>
      ) : null}
    </List>
  )
}
