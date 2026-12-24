import {
  List, Text, TextField, Button, Section, HStack, VStack, Image, Spacer,
  useState, useEffect,
  type VirtualNode,
} from "scripting"
import { LoadingIcon } from "./LoadingIcon"
import { FormActions, FormField } from "./FormKit"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, detailBannerCard, kpiTile } from "./BentoKit"
import {
  emptyRow, listLoading, statusBar, statusBadge, truncate, iconBadge,
} from "./DetailKit"
import {
  listKVKeys, getKVValue, putKVValue, deleteKVValue,
  type KVKey,
} from "../API"
import {
  DANGER_STRONG, HUE_PURPLE, INFO, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import { glassListProps } from "./glass"

function formatExpiration(exp?: number): string {
  if (!exp) return ""
  try {
    const d = new Date(exp * 1000)
    if (isNaN(d.getTime())) return ""
    return `过期 ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  } catch {
    return ""
  }
}

function KVValueEditor(props: {
  keyName: string
  initialValue: string
  saving: boolean
  onCopy: (text: string) => void
  onSave: (keyName: string, value: string) => void
}): VirtualNode {
  const [draft, setDraft] = useState(props.initialValue)

  useEffect(() => {
    setDraft(props.initialValue)
  }, [props.keyName, props.initialValue])

  return (
    <>
      <TextField
        title="Value"
        value={draft}
        onChanged={setDraft}
        axis="vertical"
        lineLimit={{ min: 2, max: 12 }}
      />
      <HStack spacing={10} alignment="center" buttonStyle="borderless">
        <HStack spacing={4}>
          <Image systemName="text.alignleft" font={11} foregroundStyle={TEXT_SECONDARY} />
          <Text font={11} foregroundStyle={TEXT_SECONDARY}>
            {draft.length} 字符
          </Text>
        </HStack>
        <Spacer />
        <HStack spacing={16} buttonStyle="borderless">
          <Button
            action={() => props.onCopy(draft)}
            buttonStyle="borderless"
          >
            <Image
              systemName="doc.on.doc"
              font={17}
              foregroundStyle={INFO}
            />
          </Button>
          <Button
            action={() => props.onSave(props.keyName, draft)}
            buttonStyle="borderless"
            frame={{ width: 44, height: 44 }}
          >
            {props.saving ? (
              <LoadingIcon />
            ) : (
              <Image
                systemName="checkmark.circle.fill"
                font={20}
                foregroundStyle={SUCCESS}
              />
            )}
          </Button>
        </HStack>
      </HStack>
    </>
  )
}

export function KVDetailView(props: {
  namespaceId: string
  namespaceTitle: string
}): VirtualNode {
  const { namespaceId, namespaceTitle } = props

  const [keys, setKeys] = useState<KVKey[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [cursor, setCursor] = useState<string | undefined>(undefined)
  const [listComplete, setListComplete] = useState(true)
  const [prefix, setPrefix] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [showWrite, setShowWrite] = useState(false)
  const [newKey, setNewKey] = useState("")
  const [newValue, setNewValue] = useState("")
  const [saving, setSaving] = useState(false)

  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [valueCache, setValueCache] = useState<Record<string, string>>({})
  const [loadingValue, setLoadingValue] = useState<Record<string, boolean>>({})

  const [pendingDeleteKey, setPendingDeleteKey] = useState<string | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  async function load(reset = true) {
    if (reset) {
      setLoading(true)
      setKeys([])
      setCursor(undefined)
      setListComplete(true)
      setExpandedKey(null)
    } else {
      setLoadingMore(true)
    }
    setStatus("")
    try {
      const res = await listKVKeys(namespaceId, {
        prefix: prefix.trim() || undefined,
        cursor: reset ? undefined : cursor,
        limit: 100,
      })
      setKeys(prev => (reset ? res.keys : [...prev, ...res.keys]))
      setCursor(res.cursor)
      setListComplete(!!res.list_complete || !res.cursor)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    void load(true)
  }, [])

  if (loading && keys.length === 0 && !status) {
    return listLoading({ text: "加载 KV 键列表…", navigationTitle: namespaceTitle })
  }

  async function handleSearch() {
    await load(true)
  }

  async function handleWrite() {
    const k = newKey.trim()
    if (!k) {
      setStatusType("error")
      setStatus("请输入 Key")
      return
    }
    setSaving(true)
    try {
      await putKVValue(namespaceId, k, newValue)
      setStatusType("success")
      setStatus(`已写入 ${k}`)
      setNewKey("")
      setNewValue("")
      setShowWrite(false)
      setValueCache(prev => ({ ...prev, [k]: newValue }))
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  async function toggleKey(name: string) {
    if (expandedKey === name) {
      setExpandedKey(null)
      return
    }
    setExpandedKey(name)
    setStatus("")
    if (valueCache[name] !== undefined) {
      return
    }
    setLoadingValue(prev => ({ ...prev, [name]: true }))
    try {
      const v = await getKVValue(namespaceId, name)
      const text = v ?? ""
      setValueCache(prev => ({ ...prev, [name]: text }))
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingValue(prev => ({ ...prev, [name]: false }))
    }
  }

  async function handleSaveValue(name: string, nextValue: string) {
    if (saving) return

    setSaving(true)
    setStatusType("info")
    setStatus(`正在保存 ${name}…`)
    try {
      await putKVValue(namespaceId, name, nextValue)
      setValueCache(prev => ({ ...prev, [name]: nextValue }))
      setStatusType("success")
      setStatus(`已更新 ${name}`)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  async function handleCopyValue(text: string) {
    try {
      await Pasteboard.setString(text)
      setStatusType("success")
      setStatus("已复制到剪贴板")
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  function requestDeleteKey(name: string) {
    setPendingDeleteKey(name)
    setShowDeleteConfirm(true)
  }

  async function performDeleteKey() {
    const name = pendingDeleteKey
    setShowDeleteConfirm(false)
    setPendingDeleteKey(null)
    if (!name) return
    try {
      await deleteKVValue(namespaceId, name)
      if (expandedKey === name) setExpandedKey(null)
      setValueCache(prev => {
        const next = { ...prev }
        delete next[name]
        return next
      })
      setStatusType("success")
      setStatus(`已删除键: ${name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <List
      navigationTitle={namespaceTitle}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                setShowWrite(!showWrite)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showWrite ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={INFO}
              />
            </Button>
            <Button title="刷新" action={() => load(true)} />
          </HStack>
        ),
      }}
      confirmationDialog={{
        title: "确认删除键",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDeleteKey(null)
        },
        message: (
          <Text>
            {pendingDeleteKey
              ? `将删除键：\n${pendingDeleteKey}\n\n此操作不可撤销。`
              : "确认删除该键？"}
          </Text>
        ),
        actions: (
          <>
            <Button title="删除" role="destructive" action={performDeleteKey} />
            <Button
              title="取消"
              role="cancel"
              action={() => {
                setShowDeleteConfirm(false)
                setPendingDeleteKey(null)
              }}
            />
          </>
        ),
      }}
    >
      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: "server.rack",
            color: INFO,
            subtitle: "全球边缘 KV 命名空间",
            chips: [
              { text: `${keys.length} 个键${listComplete ? "" : "+"}`, color: INFO },
            ],
            idLabel: "空间 ID",
            idValue: `${namespaceId.slice(0, 6)}…${namespaceId.slice(-4)}`,
            onCopyId: () => handleCopyValue(namespaceId),
          })}
        </VStack>
      </Section>

      <Section title="存储概览">
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "已加载键",
            value: `${keys.length} 个${listComplete ? "" : "+"}`,
            sublabel: listComplete ? "全部加载" : "还有更多键",
            systemName: "key.fill",
            color: INFO,
          })}
          {kpiTile({
            label: "空间 ID",
            value: `${namespaceId.slice(0, 6)}…${namespaceId.slice(-4)}`,
            sublabel: "轻点复制",
            systemName: "number",
            color: LINK,
            action: () => handleCopyValue(namespaceId),
          })}
        </HStack>
      </Section>

      <Section title="筛选">
        <TextField
          title="前缀"
          value={prefix}
          onChanged={setPrefix}
          prompt="按键名前缀过滤"
        />
        <Button title="搜索" action={handleSearch} />
      </Section>

      {showWrite ? (
        <Section title="写入键值">
          <FormField
            label="键名 (Key)"
            value={newKey}
            onChanged={setNewKey}
            prompt="例如: CONFIG_JSON 或 user:1001"
            mono
          />
          <FormField
            label="键值 (Value)"
            value={newValue}
            onChanged={setNewValue}
            prompt="文本内容，支持普通文本或 JSON"
            lines={{ min: 3, max: 10 }}
            mono
          />
          <FormActions
            submitTitle={saving ? "写入中…" : "确认保存"}
            onSubmit={handleWrite}
            onCancel={() => setShowWrite(false)}
            systemName="arrow.up.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`键列表 (${keys.length}${!listComplete ? "+" : ""})`}>
        {loading ? (
          <HStack spacing={10}>
            <LoadingIcon />
            <Text foregroundStyle={TEXT_SECONDARY}>加载键列表…</Text>
          </HStack>
        ) : keys.length === 0 ? (
          emptyRow({ text: "暂无键，可点右上角 + 写入", systemName: "key" })
        ) : (
          keys.map(k => {
            const isOpen = expandedKey === k.name
            const isLoadingVal = !!loadingValue[k.name]
            const exp = formatExpiration(k.expiration)

            return (
              <VStack key={k.name} alignment="leading" spacing={8}>
                <HStack spacing={12} alignment="center">
                  {iconBadge({
                    systemName: isOpen ? "chevron.down" : "key.fill",
                    color: INFO,
                    size: 28,
                    font: 13,
                  })}
                  <VStack alignment="leading" spacing={3}>
                    <HStack spacing={6} alignment="center">
                      <Text fontWeight="semibold" font={14}>{k.name}</Text>
                      {exp ? statusBadge(exp, WARNING) : null}
                    </HStack>
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      {valueCache[k.name] ? `${valueCache[k.name]!.length} 字符` : "键名项"}
                    </Text>
                  </VStack>
                  <Spacer />
                  <HStack spacing={12} buttonStyle="borderless">
                    <Button
                      action={() => toggleKey(k.name)}
                      buttonStyle="borderless"
                    >
                      <Image
                        systemName={isOpen ? "eye.slash" : "eye"}
                        font={17}
                        foregroundStyle={LINK}
                      />
                    </Button>
                    <Button
                      role="destructive"
                      action={() => requestDeleteKey(k.name)}
                      buttonStyle="borderless"
                    >
                      <Image systemName="trash" font={17} foregroundStyle={DANGER_STRONG} />
                    </Button>
                  </HStack>
                </HStack>

                {isOpen ? (
                  <VStack alignment="leading" spacing={8}>
                    {isLoadingVal ? (
                      <Text font={12} foregroundStyle={TEXT_SECONDARY}>读取值中…</Text>
                    ) : (
                      <KVValueEditor
                        key={k.name}
                        keyName={k.name}
                        initialValue={valueCache[k.name] ?? ""}
                        saving={saving}
                        onCopy={text => void handleCopyValue(text)}
                        onSave={(name, value) => void handleSaveValue(name, value)}
                      />
                    )}
                  </VStack>
                ) : null}
              </VStack>
            )
          })
        )}

        {!listComplete && !loading ? (
          <Button
            title={loadingMore ? "加载中…" : "加载更多"}
            action={() => load(false)}
          />
        ) : null}
      </Section>

      <Section title="命名空间">
        <Text font={12} foregroundStyle={TEXT_SECONDARY}>
          {truncate(namespaceId, 64)}
        </Text>
      </Section>
    </List>
  )
}
