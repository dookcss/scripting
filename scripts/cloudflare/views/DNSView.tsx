import {
  Button, HStack, Image, List, Picker, RoundedRectangle, Section, Spacer, Text, TextField, Toggle, VStack,
  useCallback, useEffect, useMemo, useRef, useState,
  type VirtualNode,
} from "scripting"
import {
  createDNSRecord, deleteDNSRecord, getDNSRecord, listDNSRecords, updateDNSRecord,
  type CFZone, type DNSRecord, type DNSRecordType,
} from "../API"
import {
  BENTO_BG, BENTO_BORDER, BRAND, DANGER, HUE_PURPLE, INFO, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import {
  iconBadge, listLoading, statusBadge, statusBar, tagBadge, truncate,
} from "./DetailKit"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { getKnownZoneHint, persistZoneSelection, resolveZoneSelection, zoneNameOf } from "./zoneSelection"
import { glassListProps } from "./glass"

const RECORD_TYPES: DNSRecordType[] = [
  "A", "AAAA", "CNAME", "TXT", "MX", "NS", "SRV", "CAA", "PTR", "HTTPS", "SVCB",
]

const PROXYABLE = new Set(["A", "AAAA", "CNAME"])

const TTL_PRESETS: Array<{ tag: string; label: string }> = [
  { tag: "1", label: "Auto" },
  { tag: "60", label: "1 分钟" },
  { tag: "300", label: "5 分钟" },
  { tag: "600", label: "10 分钟" },
  { tag: "1800", label: "30 分钟" },
  { tag: "3600", label: "1 小时" },
  { tag: "14400", label: "4 小时" },
  { tag: "86400", label: "1 天" },
]

function typeColor(type: string): any {
  switch (type.toUpperCase()) {
    case "A":
    case "AAAA":
      return INFO
    case "CNAME":
      return HUE_PURPLE
    case "TXT":
      return WARNING
    case "MX":
      return SUCCESS
    case "NS":
      return DANGER
    default:
      return TEXT_SECONDARY
  }
}

function formatTTL(ttl: number): string {
  if (ttl === 1) return "Auto"
  if (ttl < 60) return `${ttl}s`
  if (ttl < 3600) return `${Math.round(ttl / 60)}m`
  if (ttl < 86400) return `${Math.round(ttl / 3600)}h`
  return `${Math.round(ttl / 86400)}d`
}

function formatRecordDate(iso?: string | null): string {
  if (!iso) return ""
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso.slice(0, 19).replace("T", " ")
    return d.toLocaleString("zh-CN", { hour12: false })
  } catch {
    return iso.slice(0, 19).replace("T", " ")
  }
}

function contentPrompt(type: string): string {
  switch (type) {
    case "A":
      return "IPv4 地址，如 203.0.113.10"
    case "AAAA":
      return "IPv6 地址"
    case "CNAME":
      return "目标域名，如 origin.example.com"
    case "MX":
      return "邮件服务器主机名"
    case "TXT":
      return "文本内容"
    case "NS":
      return "权威 DNS 服务器"
    default:
      return "记录值"
  }
}

function normalizeTTLTag(ttl: string): string {
  const n = String(parseInt(ttl, 10) || 1)
  if (TTL_PRESETS.some(p => p.tag === n)) return n
  return n
}

function DNSRecordsSection(props: {
  currentZoneId: string
  recordsTotal: number
  filtered: DNSRecord[]
  filterActive: boolean
  editingId: string | null
  onRequestDelete: (r: DNSRecord) => void
  onCopyContent: (content: string) => void
  onToggleEdit: (r: DNSRecord) => void
}): VirtualNode {
  const { currentZoneId, recordsTotal, filtered, filterActive, editingId } = props
  return (
    <Section
      title={`DNS 记录 (${filtered.length}${filterActive ? ` / ${recordsTotal}` : ""})`}
    >
      {!currentZoneId ? (
        <VStack {...BENTO_ROW_PROPS}>
          {bentoEmptyCard({
            systemName: "globe",
            title: "请先选择或配置域名",
            subtitle: "确保账户下已有激活的 Cloudflare Zone",
          })}
        </VStack>
      ) : filtered.length === 0 ? (
        <VStack {...BENTO_ROW_PROPS}>
          {bentoEmptyCard({
            systemName: recordsTotal === 0 ? "list.bullet.rectangle" : "magnifyingglass",
            title: recordsTotal === 0 ? "当前域名暂无 DNS 记录" : "无匹配记录",
            subtitle: recordsTotal === 0 ? "点击右上角 + 添加一条解析记录" : "请调整类型筛选或搜索词",
          })}
        </VStack>
      ) : (
        filtered.map(r => {
          const isEditing = editingId === r.id
          const color = typeColor(String(r.type))
          const metaParts = [
            `TTL ${formatTTL(r.ttl)}`,
            r.priority !== undefined && r.priority !== null ? `优先级 ${r.priority}` : null,
            r.comment ? truncate(r.comment, 26) : null,
          ].filter(Boolean)

          return (
            <VStack
              key={r.id}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => props.onRequestDelete(r)}
                  />,
                ],
              }}
            >
              {bentoListCard({
                leading: tagBadge(String(r.type), color, { minWidth: 46 }),
                title: r.name,
                badges: isEditing
                  ? statusBadge("编辑中", LINK)
                  : r.proxied
                  ? statusBadge("已代理", BRAND)
                  : PROXYABLE.has(String(r.type))
                  ? statusBadge("仅 DNS", TEXT_SECONDARY)
                  : undefined,
                subtitle: truncate(r.content, 44),
                subtitleMono: true,
                meta: metaParts.join(" · "),
                accentColor: isEditing ? LINK : BENTO_BORDER,
                trailing: (
                  <HStack spacing={12} buttonStyle="borderless">
                    <Button action={() => props.onCopyContent(r.content)} buttonStyle="borderless">
                      <Image systemName="doc.on.doc" font={15} foregroundStyle={TEXT_SECONDARY} />
                    </Button>
                    <Button
                      action={() => props.onToggleEdit(r)}
                      buttonStyle="borderless"
                    >
                      <Image
                        systemName={isEditing ? "xmark.circle.fill" : "pencil"}
                        font={15}
                        foregroundStyle={isEditing ? TEXT_SECONDARY : LINK}
                      />
                    </Button>
                  </HStack>
                ),
              })}
            </VStack>
          )
        })
      )}
    </Section>
  )
}

export function DNSView(props?: { initialZoneId?: string }): VirtualNode {
  const [zones, setZones] = useState<CFZone[]>([])
  const [currentZoneId, setCurrentZoneId] = useState("")
  const [currentZoneName, setCurrentZoneName] = useState("")
  const [records, setRecords] = useState<DNSRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [filterType, setFilterType] = useState("ALL")
  const [searchText, setSearchText] = useState("")

  const [newType, setNewType] = useState<string>("A")
  const [newName, setNewName] = useState("")
  const [newContent, setNewContent] = useState("")
  const [newComment, setNewComment] = useState("")
  const [newTTL, setNewTTL] = useState("1")
  const [newProxied, setNewProxied] = useState(false)
  const [newPriority, setNewPriority] = useState("10")
  const [showCreate, setShowCreate] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editType, setEditType] = useState("A")
  const [editName, setEditName] = useState("")
  const [editContent, setEditContent] = useState("")
  const [editComment, setEditComment] = useState("")
  const [editTTL, setEditTTL] = useState("1")
  const [editProxied, setEditProxied] = useState(false)
  const [editPriority, setEditPriority] = useState("10")
  const [editOriginalName, setEditOriginalName] = useState("")
  const [editMeta, setEditMeta] = useState<{ created_on?: string; modified_on?: string }>({})
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<DNSRecord | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const editRequestIdRef = useRef<string | null>(null)

  async function loadRecords(zoneId: string) {
    if (!zoneId) {
      setRecords([])
      return
    }
    const list = await listDNSRecords(zoneId, { per_page: 100 })
    list.sort((a, b) => {
      if (a.type !== b.type) return String(a.type).localeCompare(String(b.type))
      return a.name.localeCompare(b.name)
    })
    setRecords(list)
  }

  async function loadData(silent = false) {
    if (!silent && records.length === 0) {
      setLoading(true)
    } else {
      setRefreshing(true)
    }
    setStatus("")
    try {
      const hint = await getKnownZoneHint(props?.initialZoneId)
      const selectionPromise = resolveZoneSelection(props?.initialZoneId, { forceRefresh: silent })

      if (hint.zoneId) {
        setCurrentZoneId(hint.zoneId)
        if (hint.zoneName) setCurrentZoneName(hint.zoneName)
        let hintError: unknown = null
        const [selection] = await Promise.all([
          selectionPromise,
          loadRecords(hint.zoneId).catch(e => { hintError = e }),
        ])
        setZones(selection.zones)
        setCurrentZoneId(selection.zoneId)
        setCurrentZoneName(selection.zoneName)
        if (selection.zoneId !== hint.zoneId) {
          if (selection.zoneId) await loadRecords(selection.zoneId)
          else setRecords([])
        } else if (hintError) {
          throw hintError
        }
      } else {
        const { zones: zoneList, zoneId, zoneName } = await selectionPromise
        setZones(zoneList)
        setCurrentZoneId(zoneId)
        setCurrentZoneName(zoneName)
        if (zoneId) {
          await loadRecords(zoneId)
        } else {
          setRecords([])
          setStatusType("info")
          setStatus("请先在设置中配置 API，并确保账户下有可用域名")
        }
      }
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  async function handleZoneChange(newZoneId: string) {
    const name = zoneNameOf(zones, newZoneId)
    setCurrentZoneId(newZoneId)
    setCurrentZoneName(name)
    editRequestIdRef.current = null
    setEditingId(null)
    setShowCreate(false)
    setLoading(true)
    setStatusType("info")
    setStatus(`正在切换域名: ${name}…`)
    try {
      await persistZoneSelection(newZoneId, name)
      await loadRecords(newZoneId)
      setStatusType("success")
      setStatus(`已切换至: ${name}`)
    } catch (e) {
      setStatusType("error")
      setStatus(`切换域名失败: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate() {
    const name = newName.trim()
    const content = newContent.trim()
    if (!name || !content) {
      setStatusType("error")
      setStatus("请填写名称和内容")
      return
    }
    if (!currentZoneId) {
      setStatusType("error")
      setStatus("请先选择域名")
      return
    }

    const ttl = Math.max(1, parseInt(newTTL, 10) || 1)
    const priority = parseInt(newPriority, 10)
    try {
      await createDNSRecord(
        {
          type: newType,
          name,
          content,
          ttl,
          proxied: PROXYABLE.has(newType) ? newProxied : undefined,
          priority: newType === "MX" || newType === "SRV" ? (isNaN(priority) ? 10 : priority) : undefined,
          comment: newComment.trim() || undefined,
        },
        currentZoneId
      )
      setNewName("")
      setNewContent("")
      setNewComment("")
      setNewTTL("1")
      setNewProxied(false)
      setNewPriority("10")
      setShowCreate(false)
      setStatusType("success")
      setStatus(`已创建 ${newType} 记录: ${name}`)
      await loadRecords(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  async function startEdit(r: DNSRecord) {
    setShowCreate(false)
    setEditingId(r.id)
    setEditType(String(r.type))
    setEditName(r.name)
    setEditContent(r.content)
    setEditComment(r.comment || "")
    setEditTTL(normalizeTTLTag(String(r.ttl ?? 1)))
    setEditProxied(!!r.proxied)
    setEditPriority(String(r.priority ?? 10))
    setEditOriginalName(r.name)
    setEditMeta({ created_on: r.created_on, modified_on: r.modified_on })
    setStatus("")

    if (!currentZoneId) return
    editRequestIdRef.current = r.id
    setLoadingDetail(true)
    try {
      const latest = await getDNSRecord(r.id, currentZoneId)
      if (editRequestIdRef.current !== r.id) return
      setEditType(String(latest.type))
      setEditName(latest.name)
      setEditContent(latest.content)
      setEditComment(latest.comment || "")
      setEditTTL(normalizeTTLTag(String(latest.ttl ?? 1)))
      setEditProxied(!!latest.proxied)
      setEditPriority(String(latest.priority ?? 10))
      setEditMeta({ created_on: latest.created_on, modified_on: latest.modified_on })
    } catch (e: any) {
      if (editRequestIdRef.current !== r.id) return
      const msg = e?.message || String(e)
      if (/not found|404/i.test(msg)) {
        setEditingId(null)
        editRequestIdRef.current = null
        setStatusType("error")
        setStatus("该 DNS 记录在云端已被删除，已自动刷新列表")
        void loadRecords(currentZoneId)
      }
    } finally {
      if (editRequestIdRef.current === r.id) setLoadingDetail(false)
    }
  }

  function cancelEdit() {
    editRequestIdRef.current = null
    setEditingId(null)
    setEditOriginalName("")
    setEditComment("")
    setEditMeta({})
    setLoadingDetail(false)
  }

  async function handleSaveEdit() {
    if (!editingId || !currentZoneId) return
    const name = editName.trim()
    const content = editContent.trim()
    if (!name || !content) {
      setStatusType("error")
      setStatus("名称和内容不能为空")
      return
    }
    const ttl = Math.max(1, parseInt(editTTL, 10) || 1)
    const priority = parseInt(editPriority, 10)
    try {
      await updateDNSRecord(
        editingId,
        {
          type: editType,
          name,
          content,
          ttl,
          proxied: PROXYABLE.has(editType) ? editProxied : undefined,
          priority: editType === "MX" || editType === "SRV" ? (isNaN(priority) ? 10 : priority) : undefined,
          comment: editComment.trim() || undefined,
        },
        currentZoneId
      )
      editRequestIdRef.current = null
      setEditingId(null)
      setEditOriginalName("")
      setEditComment("")
      setEditMeta({})
      setStatusType("success")
      setStatus(`已更新记录: ${name}`)
      await loadRecords(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function requestDelete(r: DNSRecord) {
    if (!currentZoneId) return
    setPendingDelete(r)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const r = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!r || !currentZoneId) return

    try {
      await deleteDNSRecord(r.id, currentZoneId)
      if (editingId === r.id) cancelEdit()
      setStatusType("success")
      setStatus(`已删除 ${r.type} 记录: ${r.name}`)
      await loadRecords(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  async function handleCopyContent(content: string) {
    try {
      await Pasteboard.setString(content)
      setStatusType("success")
      setStatus("内容已复制到剪贴板")
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    return records.filter(r => {
      if (filterType !== "ALL" && String(r.type).toUpperCase() !== filterType) return false
      if (q) {
        return (
          r.name.toLowerCase().includes(q) ||
          r.content.toLowerCase().includes(q) ||
          String(r.type).toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [records, filterType, searchText])

  const proxiedCount = useMemo(() => records.filter(r => !!r.proxied).length, [records])

  const latestCallbacksRef = useRef({ requestDelete, handleCopyContent, cancelEdit, startEdit, editingId })
  latestCallbacksRef.current = { requestDelete, handleCopyContent, cancelEdit, startEdit, editingId }

  const stableRequestDelete = useCallback((r: DNSRecord) => {
    latestCallbacksRef.current.requestDelete(r)
  }, [])
  const stableCopyContent = useCallback((content: string) => {
    void latestCallbacksRef.current.handleCopyContent(content)
  }, [])
  const stableToggleEdit = useCallback((r: DNSRecord) => {
    const cur = latestCallbacksRef.current
    if (cur.editingId === r.id) cur.cancelEdit()
    else void cur.startEdit(r)
  }, [])

  function renderRecordForm(opts: {
    mode: "create" | "edit"
    type: string
    setType: (v: string) => void
    name: string
    setName: (v: string) => void
    content: string
    setContent: (v: string) => void
    comment: string
    setComment: (v: string) => void
    ttl: string
    setTTL: (v: string) => void
    proxied: boolean
    setProxied: (v: boolean) => void
    priority: string
    setPriority: (v: string) => void
    meta?: { created_on?: string; modified_on?: string }
    onSubmit: () => void
    onCancel: () => void
    submitTitle: string
  }): VirtualNode {
    const needsPriority = opts.type === "MX" || opts.type === "SRV"
    const canProxy = PROXYABLE.has(opts.type)
    const ttlKnown = TTL_PRESETS.some(p => p.tag === opts.ttl)

    return (
      <>
        <Picker
          title="记录类型"
          value={opts.type}
          onChanged={(v: string) => {
            opts.setType(v)
            if (!PROXYABLE.has(v)) opts.setProxied(false)
          }}
          pickerStyle="menu"
        >
          {RECORD_TYPES.map(t => (
            <Text key={t} tag={t}>{t}</Text>
          ))}
        </Picker>

        <FormField
          label="记录名称 / 主机名"
          value={opts.name}
          onChanged={opts.setName}
          prompt={
            currentZoneName
              ? `如 www、@ 或 host.${currentZoneName}`
              : "输入主机名前缀或完整域名"
          }
          note="支持 @ 根域名"
        />

        <FormField
          label={opts.type === "CNAME" ? "目标域名 (CNAME)" : opts.type.startsWith("A") ? "IP 地址" : "记录内容"}
          value={opts.content}
          onChanged={opts.setContent}
          prompt={contentPrompt(opts.type)}
          lines={{ min: 1, max: 4 }}
          mono={opts.type === "A" || opts.type === "AAAA"}
        />

        <FormField
          label="备注说明"
          value={opts.comment}
          onChanged={opts.setComment}
          prompt="可选备注，如业务用途或维护来源"
          note="可选"
        />

        {needsPriority ? (
          <FormField
            label="优先级 (Priority)"
            value={opts.priority}
            onChanged={opts.setPriority}
            prompt="数值越小优先级越高，常用 10"
            mono
          />
        ) : null}

        <Picker
          title="TTL 缓存时间"
          value={ttlKnown ? opts.ttl : "1"}
          onChanged={(v: string) => opts.setTTL(v)}
          pickerStyle="menu"
        >
          {TTL_PRESETS.map(p => (
            <Text key={p.tag} tag={p.tag}>{p.label}</Text>
          ))}
        </Picker>

        {!ttlKnown ? (
          <FormField
            label="自定义 TTL（秒）"
            value={opts.ttl}
            onChanged={opts.setTTL}
            prompt="1 = Auto"
            mono
          />
        ) : null}

        {canProxy ? (
          <Toggle
            title="Cloudflare 代理（CDN 橙色云）"
            value={opts.proxied}
            onChanged={opts.setProxied}
          />
        ) : (
          <HStack spacing={8} padding={{ top: 2, bottom: 2 }}>
            <Image systemName="cloud" font={14} foregroundStyle={TEXT_SECONDARY} />
            <Text font={12} foregroundStyle={TEXT_SECONDARY}>
              此记录类型不支持 CDN 代理加速，仅提供权威 DNS
            </Text>
          </HStack>
        )}

        {opts.meta?.modified_on || opts.meta?.created_on ? (
          <HStack spacing={6} padding={{ top: 2, bottom: 2 }}>
            <Image systemName="clock" font={11} foregroundStyle={TEXT_SECONDARY} />
            <Text font={11} foregroundStyle={TEXT_SECONDARY}>
              {opts.meta.modified_on
                ? `最后修改: ${formatRecordDate(opts.meta.modified_on)}`
                : `创建于: ${formatRecordDate(opts.meta.created_on)}`}
            </Text>
          </HStack>
        ) : null}

        <FormActions
          submitTitle={opts.submitTitle}
          onSubmit={opts.onSubmit}
          onCancel={opts.onCancel}
          systemName={opts.mode === "edit" ? "checkmark" : "plus.circle.fill"}
        />
      </>
    )
  }

  if (loading && records.length === 0 && zones.length === 0 && !status) {
    return listLoading({
      text: "加载 DNS 记录…",
      navigationTitle: "DNS 记录",
    })
  }

  return (
    <List
      navigationTitle="DNS 记录"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => loadData(true)}
      confirmationDialog={{
        title: "确认删除",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? `将永久删除 ${pendingDelete.type} 记录\n${pendingDelete.name}\n→ ${pendingDelete.content}\n\n此操作不可撤销。`
              : "确认删除该 DNS 记录？此操作不可撤销。"}
          </Text>
        ),
        actions: (
          <>
            <Button title="删除" role="destructive" action={performDelete} />
            <Button
              title="取消"
              role="cancel"
              action={() => {
                setShowDeleteConfirm(false)
                setPendingDelete(null)
              }}
            />
          </>
        ),
      }}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                if (showCreate) {
                  setShowCreate(false)
                } else {
                  editRequestIdRef.current = null
                  setEditingId(null)
                  setShowCreate(true)
                  setStatus("")
                }
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={BRAND}
              />
            </Button>
            <Button action={() => void loadData(true)} buttonStyle="borderless">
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
            label: "解析记录",
            value: String(records.length),
            sublabel: currentZoneName || "权威 DNS 区域",
            systemName: "network",
            color: INFO,
          })}
          {kpiTile({
            label: "CDN 橙云代理",
            value: String(proxiedCount),
            sublabel: records.length > 0 ? `占比 ${Math.round((proxiedCount / records.length) * 100)}%` : "暂无记录",
            systemName: "cloud.fill",
            color: BRAND,
          })}
        </HStack>
      </Section>

      {zones.length > 0 ? (
        <Section title="当前域名">
          <Picker
            title="选择域名"
            value={currentZoneId}
            onChanged={(val: string) => handleZoneChange(val)}
            pickerStyle="menu"
          >
            {zones.map(z => (
              <Text key={z.id} tag={z.id}>{z.name}</Text>
            ))}
          </Picker>
        </Section>
      ) : null}

      <Section title="筛选">
        <Picker
          title="记录类型"
          value={filterType}
          onChanged={(v: string) => setFilterType(v)}
          pickerStyle="menu"
        >
          <Text tag="ALL">全部类型</Text>
          {RECORD_TYPES.map(t => (
            <Text key={t} tag={t}>{t}</Text>
          ))}
        </Picker>
        <HStack spacing={8} alignment="center">
          <Image systemName="magnifyingglass" font={14} foregroundStyle={TEXT_SECONDARY} />
          <TextField
            title="搜索"
            value={searchText}
            onChanged={setSearchText}
            prompt="搜索名称 / 内容 / 类型"
            autocorrectionDisabled
            textInputAutocapitalization="never"
            submitLabel="search"
          />
          {searchText ? (
            <Button action={() => setSearchText("")} buttonStyle="borderless">
              <Image systemName="xmark.circle.fill" font={14} foregroundStyle={TEXT_SECONDARY} />
            </Button>
          ) : null}
        </HStack>
      </Section>

      {editingId ? (
        <Section header={<FormGroupHeader title="编辑 DNS 记录" />}>
          <HStack spacing={12} alignment="center">
            {iconBadge({ systemName: "pencil", color: LINK })}
            <VStack alignment="leading" spacing={3}>
              <HStack spacing={6} alignment="center">
                <Text font={14} fontWeight="semibold">修改 DNS 记录</Text>
                {loadingDetail ? <LoadingIcon /> : null}
              </HStack>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {loadingDetail
                  ? "正在拉取最新记录元数据…"
                  : editOriginalName
                  ? `目标主机: ${editOriginalName}`
                  : "修改字段后轻点「保存更改」生效"}
              </Text>
            </VStack>
            <Spacer />
            {tagBadge(editType, typeColor(editType), { minWidth: 46 })}
          </HStack>

          {renderRecordForm({
            mode: "edit",
            type: editType,
            setType: setEditType,
            name: editName,
            setName: setEditName,
            content: editContent,
            setContent: setEditContent,
            comment: editComment,
            setComment: setEditComment,
            ttl: editTTL,
            setTTL: setEditTTL,
            proxied: editProxied,
            setProxied: setEditProxied,
            priority: editPriority,
            setPriority: setEditPriority,
            meta: editMeta,
            onSubmit: handleSaveEdit,
            onCancel: cancelEdit,
            submitTitle: "保存更改",
          })}
        </Section>
      ) : null}

      {showCreate && !editingId ? (
        <Section header={<FormGroupHeader title="新增 DNS 记录" />}>
          <HStack spacing={12} alignment="center">
            {iconBadge({ systemName: "plus", color: BRAND })}
            <VStack alignment="leading" spacing={3}>
              <Text font={14} fontWeight="semibold">创建新记录</Text>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {currentZoneName ? `将写入权威区域: ${currentZoneName}` : "请先选择所属域名"}
              </Text>
            </VStack>
            <Spacer />
            {tagBadge(newType, typeColor(newType), { minWidth: 46 })}
          </HStack>

          {renderRecordForm({
            mode: "create",
            type: newType,
            setType: setNewType,
            name: newName,
            setName: setNewName,
            content: newContent,
            setContent: setNewContent,
            comment: newComment,
            setComment: setNewComment,
            ttl: newTTL,
            setTTL: setNewTTL,
            proxied: newProxied,
            setProxied: setNewProxied,
            priority: newPriority,
            setPriority: setNewPriority,
            onSubmit: handleCreate,
            onCancel: () => setShowCreate(false),
            submitTitle: "创建记录",
          })}
        </Section>
      ) : null}

      <DNSRecordsSection
        currentZoneId={currentZoneId}
        recordsTotal={records.length}
        filtered={filtered}
        filterActive={filterType !== "ALL" || Boolean(searchText)}
        editingId={editingId}
        onRequestDelete={stableRequestDelete}
        onCopyContent={stableCopyContent}
        onToggleEdit={stableToggleEdit}
      />
    </List>
  )
}
