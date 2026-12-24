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
  type Color,
  type VirtualNode,
  useRef,
  useState,
} from "scripting"
import {
  createDirectory,
  createScript,
  deleteScript,
  formatTaskCommand,
  listScriptFiles,
  uploadScripts,
  type ScriptFile,
} from "../api"
import { BLUE, GRAY, GREEN, INDIGO, ORANGE, PAGE_BG, PURPLE, RED, TEAL, YELLOW } from "../utils/constants"
import { errMsg, formatSize, formatTime, getFileExtension, getFileMtime, isBackupFile } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { EditScriptPage } from "./EditScriptPage"
import { CreateCronPage } from "./CreateCronPage"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"
import { SelectScriptDirPage } from "./SelectScriptDirPage"

type IconStyle = { symbol: string; color: Color }

const FILE_ICONS: Record<string, IconStyle> = {
  js: { symbol: "doc.text.fill", color: YELLOW },
  mjs: { symbol: "doc.text.fill", color: YELLOW },
  cjs: { symbol: "doc.text.fill", color: YELLOW },
  ts: { symbol: "doc.text.fill", color: BLUE },
  py: { symbol: "doc.text.fill", color: INDIGO },
  pyc: { symbol: "doc.text.fill", color: INDIGO },
  sh: { symbol: "terminal.fill", color: TEAL },
  bash: { symbol: "terminal.fill", color: TEAL },
  zsh: { symbol: "terminal.fill", color: TEAL },
  html: { symbol: "chevron.left.forwardslash.chevron.right", color: ORANGE },
  htm: { symbol: "chevron.left.forwardslash.chevron.right", color: ORANGE },
  css: { symbol: "paintbrush.fill", color: TEAL },
  json: { symbol: "curlybraces", color: PURPLE },
  yaml: { symbol: "gearshape.fill", color: GRAY },
  yml: { symbol: "gearshape.fill", color: GRAY },
  toml: { symbol: "gearshape.fill", color: GRAY },
  conf: { symbol: "gearshape.fill", color: GRAY },
  ini: { symbol: "gearshape.fill", color: GRAY },
  env: { symbol: "gearshape.fill", color: GRAY },
  md: { symbol: "doc.richtext.fill", color: ORANGE },
  txt: { symbol: "doc.text", color: GRAY },
  log: { symbol: "doc.plaintext", color: GRAY },
}

const DIR_ICON: IconStyle = { symbol: "folder.fill", color: BLUE }
const BAK_ICON: IconStyle = { symbol: "clock.arrow.circlepath", color: GRAY }
const UNKNOWN_ICON: IconStyle = { symbol: "doc.fill", color: GRAY }

function iconOf(item: ScriptFile): IconStyle {
  if (item.type === "directory") return DIR_ICON
  if (isBackupFile(item.title)) return BAK_ICON
  const ext = getFileExtension(item.title)
  return FILE_ICONS[ext] ?? UNKNOWN_ICON
}

function AddCronSheet(props: { initialName: string; initialCommand: string }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  return (
    <NavigationStack>
      <CreateCronPage
        initialName={props.initialName}
        initialCommand={props.initialCommand}
        onCancel={() => void dismiss()}
        onDone={() => void dismiss()}
      />
    </NavigationStack>
  )
}

export function ScriptsBrowser(props: {
  path: string
  title: string
  onPickFile?: (path: string, filename: string) => void
  onPickDone?: () => void
  pick?: { path: string; filename: string } | null
  onPickChange?: (pick: { path: string; filename: string } | null) => void
}): VirtualNode {
  const { path, title, onPickFile, onPickDone, pick, onPickChange } = props
  const dismiss = Navigation.useDismiss()
  const [innerPick, setInnerPick] = useState<{ path: string; filename: string } | null>(pick ?? null)
  const selected = onPickFile ? innerPick : null
  const updateSelected = (next: { path: string; filename: string } | null) => {
    setInnerPick(next)
    onPickChange?.(next)
  }
  const pickMode = onPickFile != null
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
      const next = await listScriptFiles(path)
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

  async function act(label: string, work: () => Promise<void>) {
    await runAction(label, work, () => reload(true))
  }

  async function onAddToCron(item: ScriptFile) {
    await Navigation.present({
      element: (
        <AddCronSheet
          initialName={item.title}
          initialCommand={formatTaskCommand(path, item.title)}
        />
      ),
      modalPresentationStyle: "fullScreen",
    })
  }

  async function onDelete(item: ScriptFile) {
    const kind = item.type === "directory" ? "目录" : "文件"
    const ok = await confirmDanger({
      title: `删除${kind}`,
      message: `将永久删除 ${item.title}，此操作不可恢复。`,
      confirmLabel: "删除",
    })
    if (ok) await act("删除", () => deleteScript(path, item.title))
  }

  async function onCreateFile() {
    const name = await Dialog.prompt({
      title: "新建文件",
      message: "输入文件名，含后缀",
      placeholder: "demo.js",
      confirmLabel: "创建",
      cancelLabel: "取消",
    })
    if (name?.trim()) await act("新建文件", () => createScript(path, name.trim()))
  }

  async function onCreateDir() {
    const name = await Dialog.prompt({
      title: "新建目录",
      message: "输入目录名称",
      placeholder: "my-scripts",
      confirmLabel: "创建",
      cancelLabel: "取消",
    })
    if (name?.trim()) await act("新建目录", () => createDirectory(path, name.trim()))
  }

  async function onUploadFiles() {
    let picked: string[] = []
    try {
      picked = await DocumentPicker.pickFiles({
        allowsMultipleSelection: true,
        shouldShowFileExtensions: true,
      })
      if (!picked || picked.length === 0) return

      const fileNames = picked.map(p => {
        const cleaned = p.replace(/\\/g, "/")
        const idx = cleaned.lastIndexOf("/")
        return idx >= 0 ? cleaned.slice(idx + 1) : cleaned
      })

      await Navigation.present({
        element: (
          <NavigationStack>
            <SelectScriptDirPage
              initialPath={path}
              fileCount={picked.length}
              fileNames={fileNames}
              onConfirm={async targetPath => {
                const { ok, fail } = await uploadScripts(picked, targetPath)
                const dest = targetPath.trim() ? targetPath : "根目录"

                if (fail.length === 0) {
                  await Dialog.alert({
                    title: "上传完成",
                    message:
                      ok.length === 1
                        ? `已上传 ${ok[0]} 到 ${dest}`
                        : `已上传 ${ok.length} 个文件到 ${dest}：\n${ok.join("\n")}`,
                  })
                } else {
                  const failText = fail.map(f => `${f.name}：${f.error}`).join("\n")
                  await Dialog.alert({
                    title: ok.length > 0 ? "部分上传失败" : "上传失败",
                    message:
                      `目标：${dest}\n` +
                      (ok.length > 0 ? `成功 ${ok.length} 个：${ok.join("、")}\n\n` : "") +
                      `失败 ${fail.length} 个：\n${failText}`,
                  })
                }

                await reload(true)
              }}
            />
          </NavigationStack>
        ),
        modalPresentationStyle: "fullScreen",
      })
    } catch (e) {
      await Dialog.alert({ title: "上传失败", message: errMsg(e) })
    } finally {
      DocumentPicker.stopAcessingSecurityScopedResources()
    }
  }

  return (
    <List
      navigationTitle={title}
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      toolbar={{
        topBarLeading: pickMode && path === "" ? (
          <Button title="取消" action={() => { tapFeedback(); dismiss() }} />
        ) : undefined,
        topBarTrailing: pickMode ? (
          <Button
            title="确认"
            foregroundStyle={selected ? GREEN : GRAY}
            action={() => {
              if (!selected) return
              tapFeedback()
              onPickFile(selected.path, selected.filename)
              if (onPickDone) onPickDone()
              else dismiss()
            }}
          />
        ) : (
          <HStack spacing={14} buttonStyle="borderless">
            <Menu label={<Image systemName="plus" font={17} foregroundStyle={GREEN} />}>
              <Button title="上传文件" systemImage="square.and.arrow.up" action={() => void onUploadFiles()} />
              <Button title="新建文件" systemImage="doc.badge.plus" action={() => void onCreateFile()} />
              <Button title="新建目录" systemImage="folder.badge.plus" action={() => void onCreateDir()} />
            </Menu>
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
          <Text foregroundStyle={GRAY}>目录为空，点右上角 + 新建</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section header={<Text>共 {items.length} 项</Text>}>
          {items.map(item => {
            const icon = iconOf(item)
            const isDir = item.type === "directory"
            const mtime = getFileMtime(item)
            const timeText = formatTime(mtime)
            const row = listRow({
              icon: { symbol: icon.symbol, color: icon.color },
              title: <Text font={16} fontWeight="semibold">{item.title}</Text>,
              subtitle: (
                <Text font={12} foregroundStyle={GRAY}>
                  {isDir ? "目录" : formatSize(item.size)}
                  {timeText !== "-" ? ` · ${timeText}` : ""}
                </Text>
              ),
              trailing: pickMode ? (
                !isDir && selected?.path === path && selected.filename === item.title ? (
                  <Image systemName="checkmark.circle.fill" font={18} foregroundStyle={GREEN} />
                ) : null
              ) : (
                <HStack buttonStyle="borderless">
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
                    {isDir ? null : (
                      <Button
                        title="添加到定时任务"
                        systemImage="clock"
                        action={() => {
                          tapFeedback()
                          void onAddToCron(item)
                        }}
                      />
                    )}
                    <Button
                      title={isDir ? "删除目录" : "删除文件"}
                      systemImage="trash"
                      role="destructive"
                      action={() => void onDelete(item)}
                    />
                  </Menu>
                </HStack>
              ),
            })
            if (pickMode && !isDir) {
              return (
                <Button
                  key={item.key}
                  buttonStyle="plain"
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                  action={() => {
                    tapFeedback()
                    const picked = selected?.path === path && selected.filename === item.title
                    updateSelected(picked ? null : { path, filename: item.title })
                  }}
                >
                  {row}
                </Button>
              )
            }
            return (
              <NavigationLink
                key={item.key}
                destination={
                  isDir ? (
                    <ScriptsBrowser
                      path={item.key}
                      title={item.title}
                      onPickFile={onPickFile}
                      onPickDone={onPickDone ?? dismiss}
                      pick={selected}
                      onPickChange={updateSelected}
                    />
                  ) : (
                    <EditScriptPage file={item.title} path={path} />
                  )
                }
              >
                {row}
              </NavigationLink>
            )
          })}
        </Section>
      ) : null}
    </List>
  )
}

export function ScriptsPage(): VirtualNode {
  return <ScriptsBrowser path="" title="脚本管理" />
}
