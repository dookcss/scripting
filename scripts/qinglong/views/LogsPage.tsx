import {
  NavigationLink,
  Button,
  HStack,
  Image,
  List,
  Section,
  Text,
  type VirtualNode,
  useRef,
  useState,
} from "scripting"
import { deleteLog, getLogContent, listLogFiles, type ScriptFile } from "../api"
import { BLUE, GRAY, GREEN, PAGE_BG, RED } from "../utils/constants"
import { errMsg, formatSize, formatTime, getFileMtime } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { LogPage } from "./LogPage"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"

const DIR_COLOR = BLUE
const FILE_COLOR = GRAY

export function LogsBrowser(props: { path: string; title: string }): VirtualNode {
  const { path, title } = props
  const [items, setItems] = useState<ScriptFile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const reloadVersionRef = useRef(0)

  async function reload(silent = false) {
    const version = ++reloadVersionRef.current
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const next = await listLogFiles(path)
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



  async function onDelete(item: ScriptFile) {
    const kind = item.type === "directory" ? "目录" : "日志"
    const ok = await confirmDanger({
      title: `删除${kind}`,
      message: `将永久删除 ${item.title}，此操作不可恢复。`,
      confirmLabel: "删除",
    })
    if (!ok) return
    await runAction("删除", () => deleteLog(path, item.title), () => reload(true))
  }

  return (
    <List
      navigationTitle={title}
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      toolbar={{
        topBarTrailing: (
          <Button
            action={() => {
              tapFeedback()
              void reload()
            }}
            buttonStyle="borderless"
          >
            <Image systemName="arrow.triangle.2.circlepath" font={17} foregroundStyle={GREEN} />
          </Button>
        ),
      }}
    >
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
          <Text foregroundStyle={GRAY}>暂无日志</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section header={<Text>共 {items.length} 项</Text>}>
          {items.map(item => {
            const isDir = item.type === "directory"
            const mtime = getFileMtime(item)
            const timeText = formatTime(mtime)
            return (
              <NavigationLink
                key={item.key}
                destination={
                  isDir ? (
                    <LogsBrowser path={item.key} title={item.title} />
                  ) : (
                    <LogPage
                      title={item.title}
                      live={false}
                      autoScroll={false}
                      load={() => getLogContent(item.title, path)}
                    />
                  )
                }
              >
                {listRow({
                  icon: {
                    symbol: isDir ? "folder.fill" : "doc.text.fill",
                    color: isDir ? DIR_COLOR : FILE_COLOR,
                  },
                  title: <Text font={16} fontWeight="semibold">{item.title}</Text>,
                  subtitle: (
                    <Text font={12} foregroundStyle={GRAY}>
                      {isDir ? "目录" : formatSize(item.size)}
                      {timeText !== "-" ? ` · ${timeText}` : ""}
                    </Text>
                  ),
                  trailing: (
                    <HStack buttonStyle="borderless">
                      <Button action={() => void onDelete(item)} buttonStyle="borderless">
                        <HStack
                          alignment="center"
                          frame={{ width: 32, height: 32, alignment: "center" }}
                          contentShape={{ kind: "interaction", shape: "rect" }}
                        >
                          <Image systemName="trash" font={17} foregroundStyle={RED} />
                        </HStack>
                      </Button>
                    </HStack>
                  ),
                })}
              </NavigationLink>
            )
          })}
        </Section>
      ) : null}
    </List>
  )
}

export function LogsPage(): VirtualNode {
  return <LogsBrowser path="" title="日志管理" />
}
