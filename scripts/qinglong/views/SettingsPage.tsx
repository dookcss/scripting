import {
  Button,
  EditButton,
  ForEach,
  HStack,
  Image,
  List,
  Menu,
  Navigation,
  Section,
  Spacer,
  Text,
  VStack,
  type VirtualNode,
  useEffect,
  useObservable,
  useRef,
  useState,
} from "scripting"
import {
  deleteServer,
  getMultiServerConfig,
  reorderServers,
  switchActiveServer,
  type Server,
} from "../api"
import { GRAY, GREEN, PAGE_BG } from "../utils/constants"
import { confirmDanger, tapFeedback } from "../utils/feedback"
import { EditServerPage } from "./EditServerPage"
import { rowIcon } from "./ListRow"

export function SettingsPage(props: { onChanged?: () => void }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [config, setConfig] = useState(() => getMultiServerConfig())
  const servers = useObservable<Server[]>(() => getMultiServerConfig().servers)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingServer, setEditingServer] = useState<Server | undefined>(undefined)
  const onChangedRef = useRef(props.onChanged)
  onChangedRef.current = props.onChanged
  const suppressPersistRef = useRef(false)

  useEffect(() => {
    const persistOrder = (nextServers: Server[]) => {
      if (suppressPersistRef.current) return
      reorderServers(nextServers)
      onChangedRef.current?.()
    }
    servers.subscribe(persistOrder)
    return () => servers.unsubscribe(persistOrder)
  }, [servers])

  function reload() {
    const next = getMultiServerConfig()
    setConfig(next)
    suppressPersistRef.current = true
    try {
      servers.setValue(next.servers)
    } finally {
      suppressPersistRef.current = false
    }
    onChangedRef.current?.()
  }

  function openAdd() {
    tapFeedback()
    setEditingServer(undefined)
    setEditorOpen(true)
  }

  function openEdit(server: Server) {
    tapFeedback()
    setEditingServer(server)
    setEditorOpen(true)
  }

  function handleSwitch(id: string) {
    tapFeedback()
    switchActiveServer(id)
    props.onChanged?.()
    dismiss()
  }

  async function handleDelete(server: Server) {
    const ok = await confirmDanger({
      title: "删除面板",
      message: `确定要删除面板「${server.name}」吗？`,
      confirmLabel: "删除",
    })
    if (!ok) return
    deleteServer(server.id)
    reload()
  }

  function renderServerRow(server: Server): VirtualNode {
    const isActive = server.id === config.activeId
    return (
      <HStack key={server.id} alignment="center" spacing={12} padding={{ vertical: 4 }} frame={{ maxWidth: "infinity" }}>
        <HStack
          alignment="center"
          spacing={12}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          contentShape={{ kind: "interaction", shape: "rect" }}
          onTapGesture={() => {
            tapFeedback()
            if (!isActive) {
              handleSwitch(server.id)
            } else {
              dismiss()
            }
          }}
        >
          {rowIcon({
            symbol: isActive ? "checkmark.circle.fill" : "circle",
            color: isActive ? GREEN : GRAY,
          })}

          <VStack alignment="leading" spacing={2}>
            <HStack spacing={6} alignment="center">
              <Text font={16} fontWeight="semibold">{server.name}</Text>
              {isActive ? (
                <Text font={11} fontWeight="semibold" foregroundStyle={GREEN}>使用中</Text>
              ) : null}
            </HStack>
            <Text font={12} foregroundStyle={GRAY} lineLimit={1}>{server.baseUrl}</Text>
          </VStack>
        </HStack>

        <Spacer />

        <HStack buttonStyle="borderless" onTapGesture={() => {}}>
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
            {!isActive ? (
              <Button
                title="切换为此面板"
                systemImage="checkmark.circle"
                action={() => handleSwitch(server.id)}
              />
            ) : null}
            <Button
              title="编辑面板"
              systemImage="square.and.pencil"
              action={() => openEdit(server)}
            />
            <Button
              title="删除面板"
              systemImage="trash"
              role="destructive"
              action={() => void handleDelete(server)}
            />
          </Menu>
        </HStack>
      </HStack>
    )
  }

  return (
    <List
      navigationTitle="连接设置"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={reload}
      navigationDestination={{
        isPresented: editorOpen,
        onChanged: setEditorOpen,
        content: (
          <EditServerPage
            server={editingServer}
            onDone={() => {
              reload()
              setEditorOpen(false)
            }}
          />
        ),
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={16} buttonStyle="borderless">
            <EditButton />
            <Button action={openAdd} buttonStyle="borderless">
              <Image systemName="plus" font={17} foregroundStyle={GREEN} />
            </Button>
          </HStack>
        ),
      }}
    >
      <Section
        header={<Text>面板列表 · {servers.value.length} 条</Text>}
        footer={<Text>点右上角「编辑」后，长按并拖动面板排序；点击面板或左侧圆圈可切换面板并自动返回首页。</Text>}
      >
        {servers.value.length === 0 ? (
          <Text foregroundStyle={GRAY}>尚未添加任何面板，点击右上角 + 新增</Text>
        ) : (
          <ForEach<Server>
            data={servers}
            editActions="move"
            builder={server => renderServerRow(server)}
          />
        )}
      </Section>
    </List>
  )
}
