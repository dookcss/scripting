import {
  Button,
  HStack,
  Image,
  List,
  Menu,
  Navigation,
  NavigationLink,
  NavigationStack,
  Picker,
  Section,
  Text,
  TextField,
  VStack,
  type Color,
  type VirtualNode,
  useRef,
  useState,
} from "scripting"
import {
  DEPENDENCE_TYPES,
  cancelDependencies,
  deleteDependencies,
  dependenceStatusLabel,
  dependenceTypeLabel,
  forceDeleteDependencies,
  getDependencyLog,
  isDependenceBusy,
  isDependenceFailed,
  isDependenceInstalled,
  listDependencies,
  reinstallDependencies,
  type Dependence,
} from "../api"
import { BLUE, GRAY, GREEN, ORANGE, PAGE_BG, RED, TEAL } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { CreateDependencePage } from "./CreateDependencePage"
import { Loading } from "./Loading"
import { listRow, ROW_ACTION_SPACING } from "./ListRow"
import { LogPage } from "./LogPage"

type TypeFilter = "all" | "nodejs" | "python3" | "linux"

function statusColor(status: number): Color {
  if (status === 1) return GREEN
  if (status === 0 || status === 3 || status === 6) return ORANGE
  if (status === 2 || status === 5) return RED
  if (status === 7) return GRAY
  return BLUE
}

function statusSystemImage(status: number): string {
  if (status === 1) return "checkmark.circle.fill"
  if (status === 0 || status === 3 || status === 6) return "clock.fill"
  if (status === 2 || status === 5) return "exclamationmark.circle.fill"
  if (status === 7) return "xmark.circle.fill"
  return "circle.fill"
}

export function DependenciesPage(): VirtualNode {
  const [items, setItems] = useState<Dependence[]>([])
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const reloadVersionRef = useRef(0)

  async function reload(options: {
    keyword?: string
    type?: TypeFilter
    silent?: boolean
  } = {}) {
    const version = ++reloadVersionRef.current
    const { keyword, type, silent = false } = options
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const activeType = type ?? typeFilter
      const next = await listDependencies({
        searchValue: keyword ?? search,
        type: activeType === "all" ? undefined : activeType,
      })
      if (reloadVersionRef.current !== version) return
      setItems(next)
      setError("")
    } catch (e) {
      if (reloadVersionRef.current !== version) return
      setError(errMsg(e))
      if (!silent) {
        setItems([])
      }
    } finally {
      if (reloadVersionRef.current === version && !silent) setLoading(false)
    }
  }

  async function act(title: string, work: () => Promise<void>) {
    await runAction(title, work, () => reload({ silent: true }))
  }

  async function onDelete(item: Dependence, force = false) {
    const ok = await confirmDanger({
      title: force ? "强制删除" : "删除依赖",
      message: force
        ? `将强制卸载并移除 ${item.name}，即使卸载失败也会删除记录。`
        : `将卸载并删除 ${item.name}。已安装的依赖会先执行卸载。`,
      confirmLabel: force ? "强制删除" : "删除",
    })
    if (!ok) return
    await act(force ? "强制删除" : "删除", () =>
      force ? forceDeleteDependencies([item.id]) : deleteDependencies([item.id]),
    )
  }

  async function openLog(item: Dependence) {
    await Navigation.present({
      element: (
        <NavigationStack>
          <LogPage
            title={item.name}
            load={() => getDependencyLog(item.id)}
            live={isDependenceBusy(item)}
            dismissable
          />
        </NavigationStack>
      ),
      modalPresentationStyle: "fullScreen",
    })
  }

  return (
    <List
      navigationTitle="依赖管理"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <NavigationLink
              destination={
                <CreateDependencePage onDone={() => void reload({ silent: true })} />
              }
            >
              <Image systemName="plus" font={17} foregroundStyle={GREEN} />
            </NavigationLink>
            <Button
              action={() => {
                tapFeedback()
                void reload()
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName="arrow.triangle.2.circlepath"
                font={17}
                foregroundStyle={GREEN}
              />
            </Button>
          </HStack>
        ),
      }}
    >
      <Section>
        <Picker
          title="类型"
          value={typeFilter}
          onChanged={(v: string | number) => {
            const next = String(v) as TypeFilter
            setTypeFilter(next)
            void reload({ type: next })
          }}
          pickerStyle="segmented"
        >
          <Text tag="all">全部</Text>
          {DEPENDENCE_TYPES.map(t => (
            <Text key={t.key} tag={t.key}>
              {t.label}
            </Text>
          ))}
        </Picker>
        <TextField
          label={<Image systemName="magnifyingglass" font={14} foregroundStyle={GRAY} />}
          prompt="搜索依赖名称"
          value={search}
          onChanged={setSearch}
          submitLabel="search"
          onSubmit={() => void reload({ keyword: search })}
        />
      </Section>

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

      {!loading && !error && items.length === 0 ? (
        <Section>
          <Text foregroundStyle={GRAY}>暂无依赖，点右上角 + 新建</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section
          header={
            <Text>
              {search.trim() || typeFilter !== "all"
                ? `筛选出 ${items.length} 条`
                : `共 ${items.length} 条`}
            </Text>
          }
        >
          {items.map(item => {
            const busy = isDependenceBusy(item)
            const installed = isDependenceInstalled(item)
            const failed = isDependenceFailed(item)
            return listRow({
              rowKey: item.id,
              icon: { symbol: "shippingbox.fill", color: TEAL },
                content: (
                  <VStack alignment="leading" spacing={2}>
                    <Text font={16} fontWeight="semibold">{item.name}</Text>
                    <HStack spacing={6}>
                      <Text font={12} foregroundStyle={GRAY}>
                        {dependenceTypeLabel(item.type)}
                      </Text>
                      <Image
                        systemName={statusSystemImage(item.status)}
                        font={10}
                        foregroundStyle={statusColor(item.status)}
                      />
                      <Text
                        font={12}
                        foregroundStyle={installed ? GRAY : statusColor(item.status)}
                      >
                        {dependenceStatusLabel(item.status)}
                      </Text>
                    </HStack>
                    {item.remark ? (
                      <Text font={12} foregroundStyle={GRAY}>
                        {item.remark}
                      </Text>
                    ) : null}
                  </VStack>
                ),
                trailing: (
                  <HStack buttonStyle="borderless" spacing={ROW_ACTION_SPACING}>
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
                    <Menu
                      label={
                        <HStack
                          alignment="center"
                          frame={{ width: 32, height: 32, alignment: "center" }}
                          contentShape={{ kind: "interaction", shape: "rect" }}
                        >
                          <Image systemName="ellipsis.circle" font={17} foregroundStyle={GRAY} />
                        </HStack>
                      }
                    >
                      {(!busy && (failed || installed || item.status === 7)) ? (
                        <Button
                          title="重新安装"
                          systemImage="arrow.clockwise"
                          action={() =>
                            void act("重装", () => reinstallDependencies([item.id]))
                          }
                        />
                      ) : null}
                      {busy ? (
                        <Button
                          title="取消安装"
                          systemImage="xmark.circle"
                          action={() =>
                            void act("取消", () => cancelDependencies([item.id]))
                          }
                        />
                      ) : null}
                      <Button
                        title="删除"
                        systemImage="trash"
                        role="destructive"
                        action={() => void onDelete(item, false)}
                      />
                      <Button
                        title="强制删除"
                        systemImage="trash.fill"
                        role="destructive"
                        action={() => void onDelete(item, true)}
                      />
                    </Menu>
                  </HStack>
              ),
            })
          })}
        </Section>
      ) : null}
    </List>
  )
}
