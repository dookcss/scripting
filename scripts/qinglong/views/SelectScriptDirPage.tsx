import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationLink,
  Section,
  Text,
  type VirtualNode,
  useRef,
  useState,
} from "scripting"
import { createDirectory, listScriptFiles, type ScriptFile } from "../api"
import { BLUE, GRAY, GREEN, RED } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"

function displayPath(path: string): string {
  return path.trim() ? path : "根目录"
}

function DirBrowser(props: {
  path: string
  title: string
  fileCount: number
  fileNames: string[]
  root?: boolean
  onConfirm: (path: string) => void | Promise<void>
}): VirtualNode {
  const { path, title, fileCount, fileNames, root = false, onConfirm } = props
  const dismiss = Navigation.useDismiss()
  const [items, setItems] = useState<ScriptFile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const reloadVersionRef = useRef(0)

  const dirs = items.filter(item => item.type === "directory")

  async function reload(silent = false) {
    const version = ++reloadVersionRef.current
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const next = await listScriptFiles(path)
      if (reloadVersionRef.current !== version) return
      setItems(Array.isArray(next) ? next : [])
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

  async function onCreateDir() {
    tapFeedback()
    const name = await Dialog.prompt({
      title: "新建目录",
      message: `将在「${displayPath(path)}」下创建`,
      placeholder: "my-scripts",
      confirmLabel: "创建",
      cancelLabel: "取消",
    })
    if (!name?.trim()) return
    try {
      await createDirectory(path, name.trim())
      await reload(true)
    } catch (e) {
      await Dialog.alert({ title: "创建失败", message: errMsg(e) })
    }
  }

  async function submit() {
    if (busy) return
    tapFeedback()
    setBusy(true)
    try {
      await onConfirm(path)
    } finally {
      setBusy(false)
    }
  }

  const preview =
    fileNames.length <= 3
      ? fileNames.join("、")
      : `${fileNames.slice(0, 3).join("、")} 等 ${fileNames.length} 个`

  return (
    <List
      navigationTitle={title}
      navigationBarTitleDisplayMode="inline"
      onAppear={() => void reload()}
      toolbar={{
        topBarLeading: root ? (
          <Button title="取消" action={() => { tapFeedback(); dismiss() }} />
        ) : undefined,
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <Button action={() => void onCreateDir()} buttonStyle="borderless">
              <Image systemName="folder.badge.plus" font={17} foregroundStyle={GREEN} />
            </Button>
            <Button
              title={busy ? "上传中" : "上传到此"}
              foregroundStyle={GREEN}
              action={() => void submit()}
            />
          </HStack>
        ),
      }}
    >
      <Section
        header={<Text>目标目录</Text>}
        footer={<Text>可进入子目录后点「上传到此」，也可在当前层新建目录。</Text>}
      >
        {listRow({
          icon: { symbol: "folder.fill", color: BLUE },
          title: <Text font={16} fontWeight="semibold">{displayPath(path)}</Text>,
          subtitle: (
            <Text font={12} foregroundStyle={GRAY}>
              将上传 {fileCount} 个文件
              {preview ? `：${preview}` : ""}
            </Text>
          ),
        })}
      </Section>

      {loading && dirs.length === 0 ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      {error && dirs.length === 0 ? (
        <Section>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button title="重试" foregroundStyle={GREEN} action={() => { tapFeedback(); void reload() }} />
        </Section>
      ) : null}

      {!loading && !error && dirs.length === 0 ? (
        <Section header={<Text>子目录</Text>}>
          <Text foregroundStyle={GRAY}>当前没有子目录，可直接上传到此，或点右上角新建</Text>
        </Section>
      ) : null}

      {dirs.length > 0 ? (
        <Section header={<Text>进入子目录</Text>}>
          {dirs.map(item => (
            <NavigationLink
              key={item.key}
              destination={
                <DirBrowser
                  path={item.key}
                  title={item.title}
                  fileCount={fileCount}
                  fileNames={fileNames}
                  onConfirm={onConfirm}
                />
              }
            >
              {listRow({
                icon: { symbol: "folder.fill", color: BLUE },
                title: <Text font={16} fontWeight="semibold">{item.title}</Text>,
                chevron: true,
              })}
            </NavigationLink>
          ))}
        </Section>
      ) : null}
    </List>
  )
}

export function SelectScriptDirPage(props: {
  initialPath?: string
  fileCount: number
  fileNames?: string[]
  onConfirm: (path: string) => void | Promise<void>
}): VirtualNode {
  const dismiss = Navigation.useDismiss()

  return (
    <DirBrowser
      path={props.initialPath ?? ""}
      title="选择上传目录"
      fileCount={props.fileCount}
      fileNames={props.fileNames ?? []}
      root
      onConfirm={async targetPath => {
        await props.onConfirm(targetPath)
        dismiss()
      }}
    />
  )
}
