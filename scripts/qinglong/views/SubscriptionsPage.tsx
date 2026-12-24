import {
  NavigationLink,
  Button,
  HStack,
  Image,
  List,
  Menu,
  Navigation,
  NavigationStack,
  Section,
  Text,
  TextField,
  VStack,
  type VirtualNode,
  useRef,
  useState,
} from "scripting"
import {
  deleteSubscriptions,
  disableSubscription,
  enableSubscription,
  getSubscriptionLog,
  isSubscriptionDisabled,
  isSubscriptionRunning,
  listSubscriptions,
  runSubscription,
  stopSubscription,
  subscriptionStatusText,
  type Subscription,
} from "../api"
import { BLUE, GRAY, GREEN, PAGE_BG, RED, TEAL } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { CreateSubscriptionPage } from "./CreateSubscriptionPage"
import { EditSubscriptionPage } from "./EditSubscriptionPage"
import { Loading } from "./Loading"
import { listRow, ROW_ACTION_SPACING } from "./ListRow"
import { LogPage } from "./LogPage"

export function SubscriptionsPage(): VirtualNode {
  const [items, setItems] = useState<Subscription[]>([])
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [editingSub, setEditingSub] = useState<Subscription | null>(null)
  const [editPresented, setEditPresented] = useState(false)
  const reloadVersionRef = useRef(0)

  async function reload(options: { keyword?: string; silent?: boolean } = {}) {
    const version = ++reloadVersionRef.current
    const { keyword, silent = false } = options
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const next = await listSubscriptions(keyword ?? search)
      if (reloadVersionRef.current !== version) return
      setItems(next)
      setError("")
    } catch (e) {
      if (reloadVersionRef.current !== version) return
      if (!silent) {
        setError(errMsg(e))
        setItems([])
      }
    } finally {
      if (reloadVersionRef.current === version && !silent) setLoading(false)
    }
  }

  async function act(title: string, work: () => Promise<void>) {
    await runAction(title, work, () => reload({ silent: true }))
  }

  async function onDelete(item: Subscription) {
    const ok = await confirmDanger({
      title: "删除订阅",
      message: `将删除订阅「${item.name || item.alias}」，此操作不可恢复。`,
      confirmLabel: "删除",
    })
    if (!ok) return
    await act("删除", () => deleteSubscriptions([item.id]))
  }

  async function openLog(item: Subscription) {
    await Navigation.present({
      element: (
        <NavigationStack>
          <LogPage
            title={item.alias || item.name || "订阅"}
            load={() => getSubscriptionLog(item.id)}
            dismissable
          />
        </NavigationStack>
      ),
      modalPresentationStyle: "fullScreen",
    })
  }

  return (
    <List
      navigationTitle="订阅管理"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      navigationDestination={{
        isPresented: editPresented,
        onChanged: (open: boolean) => {
          setEditPresented(open)
          if (!open) setEditingSub(null)
        },
        content: editingSub ? (
          <EditSubscriptionPage
            subscription={editingSub}
            onDone={() => void reload({ silent: true })}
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
            <NavigationLink destination={<CreateSubscriptionPage onDone={() => void reload()} />}>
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
          prompt="别名 / 名称 / URL"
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

      {error && items.length === 0 ? (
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
          <Text foregroundStyle={GRAY}>暂无订阅，点右上角 + 新建</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section header={<Text>共 {items.length} 条</Text>}>
          {items.map(item => {
            const disabled = isSubscriptionDisabled(item)
            const running = isSubscriptionRunning(item)
            return listRow({
              rowKey: item.id,
              onTap: () => {
                tapFeedback()
                setEditingSub(item)
                setEditPresented(true)
              },
              icon: { symbol: "rectangle.stack.fill", color: TEAL },
              content: (
                <VStack alignment="leading" spacing={2}>
                  <HStack alignment="center" spacing={8}>
                    <Text font={16} fontWeight="semibold">
                      {item.name || item.alias}
                    </Text>
                    <Text
                      font={11}
                      fontWeight="semibold"
                      foregroundStyle={disabled ? RED : GREEN}
                    >
                      {subscriptionStatusText(item)}
                    </Text>
                  </HStack>

                  <Text font={12} foregroundStyle={GRAY}>{item.url}</Text>
                  {item.schedule ? (
                    <Text font={12} foregroundStyle={GRAY}>{item.schedule}</Text>
                  ) : null}
                </VStack>
              ),
              trailing: (
                <HStack spacing={ROW_ACTION_SPACING} buttonStyle="borderless">
                  {running ? (
                    <Button
                      action={() => void act("停止", () => stopSubscription(item.id))}
                      buttonStyle="borderless"
                    >
                      <Image systemName="stop.fill" font={17} foregroundStyle={RED} />
                    </Button>
                  ) : (
                    <Button
                      action={() => void act("运行", () => runSubscription(item.id))}
                      buttonStyle="borderless"
                    >
                      <Image systemName="play.fill" font={17} foregroundStyle={GREEN} />
                    </Button>
                  )}

                  <Button
                    action={() => {
                      tapFeedback()
                      void openLog(item)
                    }}
                    buttonStyle="borderless"
                  >
                    <Image systemName="doc.text" font={17} foregroundStyle={BLUE} />
                  </Button>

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
                      title={disabled ? "启用订阅" : "禁用订阅"}
                      systemImage={disabled ? "play.circle" : "pause.circle"}
                      action={() =>
                        void act(disabled ? "启用" : "禁用", () =>
                          disabled ? enableSubscription(item.id) : disableSubscription(item.id),
                        )
                      }
                    />
                    <Button
                      title="删除订阅"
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
