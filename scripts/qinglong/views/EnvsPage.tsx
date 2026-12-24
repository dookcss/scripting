import {
  NavigationLink,
  Button,
  HStack,
  Image,
  List,
  Menu,
  Section,
  Text,
  TextField,
  type VirtualNode,
  useMemo,
  useRef,
  useState,
} from "scripting"
import {
  deleteEnvs,
  disableEnv,
  enableEnv,
  filterEnvs,
  isEnvEnabled,
  listEnvs,
  type Env,
} from "../api"
import { GRAY, GREEN, PAGE_BG, PURPLE, RED } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { CreateEnvPage } from "./CreateEnvPage"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"
import { EditEnvPage } from "./EditEnvPage"

export function EnvsPage(): VirtualNode {
  const [allItems, setAllItems] = useState<Env[]>([])
  const [search, setSearch] = useState("")
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [exact, setExact] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [editingEnv, setEditingEnv] = useState<Env | null>(null)
  const [editPresented, setEditPresented] = useState(false)
  const reloadVersionRef = useRef(0)

  const items = useMemo(
    () => filterEnvs(allItems, search, { caseSensitive, exact }),
    [allItems, search, caseSensitive, exact],
  )

  async function reload(silent = false) {
    const version = ++reloadVersionRef.current
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const next = await listEnvs()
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

  async function onDelete(item: Env) {
    const ok = await confirmDanger({
      title: "删除变量",
      message: `将永久删除环境变量「${item.name}」，此操作不可恢复。`,
      confirmLabel: "删除",
    })
    if (!ok) return
    await act("删除", () => deleteEnvs([item.id]))
  }

  const emptyHint = search.trim()
    ? "没有符合条件的环境变量"
    : "暂无环境变量，点右上角 + 新建"

  return (
    <List
      navigationTitle="环境变量"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      navigationDestination={{
        isPresented: editPresented,
        onChanged: (open: boolean) => {
          setEditPresented(open)
          if (!open) setEditingEnv(null)
        },
        content: editingEnv ? (
          <EditEnvPage env={editingEnv} onDone={() => void reload(true)} />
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
            <NavigationLink destination={<CreateEnvPage onDone={() => void reload(true)} />}>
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
      <Section
        footer={
          <Text>
            搜索名称、变量值、备注；空格分隔多词需全部命中。Aa 区分大小写，= 完全匹配。
          </Text>
        }
      >
        <HStack alignment="center" spacing={10}>
          <TextField
            title="关键词"
            prompt="名称 / 值 / 备注"
            value={search}
            onChanged={setSearch}
            submitLabel="search"
            textInputAutocapitalization="never"
          />
          <HStack spacing={14} buttonStyle="borderless">
            <Button
              action={() => {
                tapFeedback()
                setCaseSensitive(!caseSensitive)
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName="textformat.abc"
                font={17}
                foregroundStyle={caseSensitive ? GREEN : GRAY}
              />
            </Button>
            <Button
              action={() => {
                tapFeedback()
                setExact(!exact)
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName="equal.circle"
                font={17}
                foregroundStyle={exact ? GREEN : GRAY}
              />
            </Button>
          </HStack>
        </HStack>
      </Section>

      {loading && allItems.length === 0 ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      {error && allItems.length === 0 ? (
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
          <Text foregroundStyle={GRAY}>{emptyHint}</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section
          header={
            <Text>
              {search.trim()
                ? `筛选出 ${items.length} 条 · 共 ${allItems.length} 条`
                : `共 ${items.length} 条`}
            </Text>
          }
        >
          {items.map(item => {
            const enabled = isEnvEnabled(item)
            return listRow({
              rowKey: item.id,
              onTap: () => {
                tapFeedback()
                setEditingEnv(item)
                setEditPresented(true)
              },
              icon: { symbol: "curlybraces", color: PURPLE },
              title: (
                <HStack alignment="center" spacing={6}>
                  <Text font={16} fontWeight="semibold">
                    {item.name}
                  </Text>
                  <Text font={11} fontWeight="semibold" foregroundStyle={enabled ? GREEN : RED}>
                    {enabled ? "已启用" : "已禁用"}
                  </Text>
                </HStack>
              ),
              subtitle: <Text font={12} foregroundStyle={GRAY}>{item.remarks || "无备注"}</Text>,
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
                    <Button
                      title={enabled ? "禁用变量" : "启用变量"}
                      systemImage={enabled ? "pause.circle" : "play.circle"}
                      action={() =>
                        void act(enabled ? "禁用" : "启用", () =>
                          enabled ? disableEnv(item.id) : enableEnv(item.id),
                        )
                      }
                    />
                    <Button
                      title="删除变量"
                      systemImage="trash"
                      role="destructive"
                      action={() => void onDelete(item)}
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
