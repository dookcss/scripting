import {
  Button, HStack, Image, List, Picker, Section, Spacer, Text, TextField, Toggle, VStack,
  useCallback, useEffect, useMemo, useRef, useState,
  type VirtualNode,
} from "scripting"
import {
  createWAFCustomRule, deleteWAFCustomRule, listWAFCustomRules, updateWAFCustomRule,
  type CFZone, type WAFRule, type WAFRuleset,
} from "../API"
import {
  BENTO_BORDER, DANGER, INFO, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoInfoCard, bentoListCard, kpiTile,
} from "./BentoKit"
import {
  listLoading, statusBadge, statusBar, tagBadge, truncate,
} from "./DetailKit"
import { createExpressionBuilder, type CondRow, type FieldDef } from "./expressionBuilder"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { RuleConditionsEditor } from "./RuleConditionsEditor"
import { getKnownZoneHint, persistZoneSelection, resolveZoneSelection, zoneNameOf } from "./zoneSelection"
import { glassListProps } from "./glass"

const WAF_ACTIONS: Array<{ tag: string; label: string }> = [
  { tag: "block", label: "Block 拦截" },
  { tag: "managed_challenge", label: "托管质询" },
  { tag: "js_challenge", label: "JavaScript质询" },
  { tag: "challenge", label: "传统人机验证" },
  { tag: "skip", label: "Skip 跳过" },
  { tag: "log", label: "Log 记录" },
  { tag: "allow", label: "Allow 放行" },
]

const WAF_FIELDS: FieldDef[] = [
  { tag: "host", label: "主机名", cf: "http.host", kind: "string", placeholder: "example.com" },
  { tag: "path", label: "URI 路径", cf: "http.request.uri.path", kind: "string", placeholder: "/admin" },
  { tag: "query", label: "查询字符串", cf: "http.request.uri.query", kind: "string", placeholder: "id=1" },
  { tag: "full_uri", label: "完整 URL", cf: "http.request.full_uri", kind: "string", placeholder: "https://…" },
  { tag: "method", label: "请求方法", cf: "http.request.method", kind: "string", placeholder: "GET / POST" },
  { tag: "ua", label: "User-Agent", cf: "http.user_agent", kind: "string", placeholder: "Mozilla/5.0…" },
  { tag: "referer", label: "Referer", cf: "http.referer", kind: "string", placeholder: "https://…" },
  { tag: "cookie", label: "Cookie", cf: "http.cookie", kind: "string", placeholder: "session=…" },
  { tag: "http_version", label: "HTTP 版本", cf: "http.request.version", kind: "string", placeholder: "HTTP/2" },
  { tag: "ip", label: "来源 IP", cf: "ip.src", kind: "ip", placeholder: "203.0.113.10" },
  { tag: "country", label: "来源国家", cf: "ip.src.country", kind: "country", placeholder: "CN / US" },
  { tag: "asn", label: "ASN", cf: "ip.src.asnum", kind: "number", placeholder: "13335" },
  { tag: "threat", label: "威胁分数", cf: "cf.threat_score", kind: "number", placeholder: "0-100" },
  { tag: "waf_score", label: "WAF 攻击分数", cf: "cf.waf.score", kind: "number", placeholder: "1-99" },
  { tag: "bot_score", label: "Bot 分数", cf: "cf.bot_management.score", kind: "number", placeholder: "1-99" },
]

const wafExpr = createExpressionBuilder(WAF_FIELDS, "path")
const { emptyCond, buildExpression, tryParseExpression } = wafExpr

function actionColor(action: string): any {
  switch (action) {
    case "block":
      return DANGER
    case "challenge":
    case "js_challenge":
    case "managed_challenge":
      return WARNING
    case "skip":
    case "allow":
      return SUCCESS
    case "log":
      return INFO
    default:
      return TEXT_SECONDARY
  }
}

function actionLabel(action: string): string {
  return WAF_ACTIONS.find(a => a.tag === action)?.label ?? action
}

function actionIcon(action: string): string {
  switch (action) {
    case "block":
      return "hand.raised.fill"
    case "challenge":
    case "js_challenge":
    case "managed_challenge":
      return "person.badge.shield.checkmark.fill"
    case "skip":
    case "allow":
      return "checkmark.shield.fill"
    case "log":
      return "doc.text.magnifyingglass"
    default:
      return "shield.lefthalf.filled"
  }
}

function WAFRulesSection(props: {
  currentZoneId: string
  rulesTotal: number
  filtered: WAFRule[]
  editingId: string | null
  onRequestDelete: (r: WAFRule) => void
  onToggleEnabled: (r: WAFRule) => void
  onToggleEdit: (r: WAFRule) => void
}): VirtualNode {
  const { currentZoneId, rulesTotal, filtered, editingId } = props
  return (
    <Section title={`自定义规则${filtered.length ? ` · ${filtered.length}` : ""}`}>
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
            systemName: rulesTotal === 0 ? "shield.lefthalf.filled" : "magnifyingglass",
            title: rulesTotal === 0 ? "当前域名暂无自定义 WAF 规则" : "无匹配规则",
            subtitle: rulesTotal === 0 ? "点击右上角 + 创建防火墙过滤规则" : "请调整动作筛选或搜索关键字",
          })}
        </VStack>
      ) : (
        filtered.map(r => {
          const isEditing = editingId === r.id
          const color = actionColor(String(r.action))
          const enabled = r.enabled !== false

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
                systemName: actionIcon(String(r.action)),
                color: enabled ? color : TEXT_SECONDARY,
                title: r.description?.trim() || "未命名规则",
                badges: (
                  <HStack spacing={4} alignment="center">
                    {isEditing
                      ? statusBadge("编辑中", LINK)
                      : tagBadge(actionLabel(String(r.action)), enabled ? color : TEXT_SECONDARY, { minWidth: 40 })}
                    {!enabled ? statusBadge("已停用", TEXT_SECONDARY) : null}
                  </HStack>
                ),
                subtitle: truncate(r.expression, 56),
                subtitleMono: true,
                accentColor: isEditing ? LINK : BENTO_BORDER,
                trailing: (
                  <HStack spacing={12} buttonStyle="borderless">
                    <Button action={() => props.onToggleEnabled(r)} buttonStyle="borderless">
                      <Image
                        systemName={enabled ? "pause.circle" : "play.circle.fill"}
                        font={17}
                        foregroundStyle={enabled ? WARNING : SUCCESS}
                      />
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

export function WAFView(props?: { initialZoneId?: string }): VirtualNode {
  const [zones, setZones] = useState<CFZone[]>([])
  const [currentZoneId, setCurrentZoneId] = useState("")
  const [currentZoneName, setCurrentZoneName] = useState("")
  const [ruleset, setRuleset] = useState<WAFRuleset | null>(null)
  const [rules, setRules] = useState<WAFRule[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [searchText, setSearchText] = useState("")
  const [filterAction, setFilterAction] = useState("ALL")

  const [showCreate, setShowCreate] = useState(false)
  const [newDesc, setNewDesc] = useState("")
  const [newAction, setNewAction] = useState("block")
  const [newEnabled, setNewEnabled] = useState(true)
  const [newMatchAll, setNewMatchAll] = useState(true)
  const [newConds, setNewConds] = useState<CondRow[]>([emptyCond("path")])
  const [newAdvanced, setNewAdvanced] = useState(false)
  const [newExprManual, setNewExprManual] = useState("")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDesc, setEditDesc] = useState("")
  const [editAction, setEditAction] = useState("block")
  const [editEnabled, setEditEnabled] = useState(true)
  const [editOriginalDesc, setEditOriginalDesc] = useState("")
  const [editMatchAll, setEditMatchAll] = useState(true)
  const [editConds, setEditConds] = useState<CondRow[]>([emptyCond()])
  const [editAdvanced, setEditAdvanced] = useState(false)
  const [editExprManual, setEditExprManual] = useState("")

  const [pendingDelete, setPendingDelete] = useState<WAFRule | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  async function loadRules(zoneId: string) {
    if (!zoneId) {
      setRules([])
      setRuleset(null)
      return
    }
    const res = await listWAFCustomRules(zoneId)
    setRuleset(res.ruleset)
    setRules(res.rules ?? [])
  }

  async function loadData(silent = false) {
    if (!silent && rules.length === 0) {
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
          loadRules(hint.zoneId).catch(e => { hintError = e }),
        ])
        setZones(selection.zones)
        setCurrentZoneId(selection.zoneId)
        setCurrentZoneName(selection.zoneName)
        if (selection.zoneId !== hint.zoneId) {
          if (selection.zoneId) await loadRules(selection.zoneId)
          else {
            setRules([])
            setRuleset(null)
          }
        } else if (hintError) {
          throw hintError
        }
      } else {
        const { zones: zoneList, zoneId, zoneName } = await selectionPromise
        setZones(zoneList)
        setCurrentZoneId(zoneId)
        setCurrentZoneName(zoneName)
        if (zoneId) {
          await loadRules(zoneId)
        } else {
          setRules([])
          setRuleset(null)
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
    setEditingId(null)
    setShowCreate(false)
    setLoading(true)
    setStatusType("info")
    setStatus(`正在切换域名: ${name}…`)
    try {
      await persistZoneSelection(newZoneId, name)
      await loadRules(newZoneId)
      setStatusType("success")
      setStatus(`已切换至: ${name}`)
    } catch (e) {
      setStatusType("error")
      setStatus(`切换失败: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setLoading(false)
    }
  }

  function resetCreateForm() {
    setNewDesc("")
    setNewAction("block")
    setNewEnabled(true)
    setNewMatchAll(true)
    setNewConds([emptyCond("path")])
    setNewAdvanced(false)
    setNewExprManual("")
  }

  function openCreate() {
    setEditingId(null)
    resetCreateForm()
    setShowCreate(true)
    setStatus("")
  }

  function resolveExpression(advanced: boolean, manual: string, conds: CondRow[], matchAll: boolean): string {
    if (advanced) return manual.trim()
    return buildExpression(conds, matchAll).trim()
  }

  async function handleCreate() {
    if (!currentZoneId) {
      setStatusType("error")
      setStatus("请先选择域名")
      return
    }
    const expression = resolveExpression(newAdvanced, newExprManual, newConds, newMatchAll)
    if (!expression) {
      setStatusType("error")
      setStatus(newAdvanced ? "请填写表达式" : "请至少填写一条完整条件")
      return
    }

    setLoading(true)
    try {
      await createWAFCustomRule(
        {
          description: newDesc.trim() || undefined,
          expression,
          action: newAction,
          enabled: newEnabled,
        },
        currentZoneId
      )
      setShowCreate(false)
      resetCreateForm()
      setStatusType("success")
      setStatus("已创建 WAF 自定义规则")
      await loadRules(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function startEdit(rule: WAFRule) {
    setShowCreate(false)
    setEditingId(rule.id)
    setEditDesc(rule.description ?? "")
    setEditAction(String(rule.action || "block"))
    setEditEnabled(rule.enabled !== false)
    setEditOriginalDesc(rule.description || rule.id)
    setStatus("")

    const parsed = tryParseExpression(rule.expression ?? "")
    if (parsed) {
      setEditAdvanced(false)
      setEditMatchAll(parsed.matchAll)
      setEditConds(parsed.conds)
      setEditExprManual(rule.expression ?? "")
    } else {
      setEditAdvanced(true)
      setEditMatchAll(true)
      setEditConds([emptyCond()])
      setEditExprManual(rule.expression ?? "")
    }
  }

  function cancelEdit() {
    setEditingId(null)
  }

  async function handleUpdate() {
    if (!editingId || !currentZoneId) return
    if (!ruleset?.id) {
      setStatusType("error")
      setStatus("未找到 Ruleset，无法更新")
      return
    }
    const expression = resolveExpression(editAdvanced, editExprManual, editConds, editMatchAll)
    if (!expression) {
      setStatusType("error")
      setStatus(editAdvanced ? "表达式不能为空" : "请至少填写一条完整条件")
      return
    }

    setLoading(true)
    try {
      await updateWAFCustomRule(
        ruleset.id,
        editingId,
        {
          description: editDesc.trim(),
          expression,
          action: editAction,
          enabled: editEnabled,
        },
        currentZoneId
      )
      setEditingId(null)
      setStatusType("success")
      setStatus("规则已更新")
      await loadRules(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function requestDelete(rule: WAFRule) {
    setPendingDelete(rule)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const rule = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!rule || !currentZoneId || !ruleset?.id) return

    setLoading(true)
    try {
      await deleteWAFCustomRule(ruleset.id, rule.id, currentZoneId)
      if (editingId === rule.id) setEditingId(null)
      setStatusType("success")
      setStatus("已删除规则")
      await loadRules(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function toggleEnabled(rule: WAFRule) {
    if (!currentZoneId || !ruleset?.id) return
    const next = rule.enabled === false
    setLoading(true)
    try {
      await updateWAFCustomRule(
        ruleset.id,
        rule.id,
        {
          description: rule.description,
          expression: rule.expression,
          action: rule.action,
          enabled: next,
        },
        currentZoneId
      )
      setStatusType("success")
      setStatus(next ? "规则已启用" : "规则已停用")
      await loadRules(currentZoneId)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function renderRuleForm(opts: {
    mode: "create" | "edit"
    sectionTitle: string
    desc: string
    setDesc: (v: string) => void
    action: string
    setAction: (v: string) => void
    enabled: boolean
    setEnabled: (v: boolean) => void
    matchAll: boolean
    setMatchAll: (v: boolean) => void
    conds: CondRow[]
    setConds: (v: CondRow[]) => void
    advanced: boolean
    setAdvanced: (v: boolean) => void
    manualExpr: string
    setManualExpr: (v: string) => void
    submitTitle: string
    onSubmit: () => void
    onCancel: () => void
  }): VirtualNode {
    return (
      <>
        <Section header={<FormGroupHeader title={opts.sectionTitle} />}>
          <FormField
            label="规则名称"
            value={opts.desc}
            onChanged={opts.setDesc}
            prompt="例如：拦截后台扫描路径"
          />

          <Picker
            title="执行动作"
            value={opts.action}
            onChanged={(v: string) => opts.setAction(v)}
            pickerStyle="menu"
          >
            {WAF_ACTIONS.map(a => (
              <Text key={a.tag} tag={a.tag}>{a.label}</Text>
            ))}
          </Picker>

          <Toggle title="启用此规则" value={opts.enabled} onChanged={opts.setEnabled} />
        </Section>

        <RuleConditionsEditor
          builder={wafExpr}
          matchAll={opts.matchAll}
          setMatchAll={opts.setMatchAll}
          conds={opts.conds}
          setConds={opts.setConds}
          advanced={opts.advanced}
          setAdvanced={opts.setAdvanced}
          manualExpr={opts.manualExpr}
          setManualExpr={opts.setManualExpr}
        />

        <Section>
          <FormActions
            submitTitle={opts.submitTitle}
            onSubmit={opts.onSubmit}
            onCancel={opts.onCancel}
            systemName={opts.mode === "edit" ? "checkmark" : "plus.circle.fill"}
          />
        </Section>
      </>
    )
  }

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    return rules.filter(r => {
      if (filterAction !== "ALL" && String(r.action) !== filterAction) return false
      if (!q) return true
      return (
        (r.description ?? "").toLowerCase().includes(q) ||
        (r.expression ?? "").toLowerCase().includes(q) ||
        String(r.action).toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      )
    })
  }, [rules, filterAction, searchText])

  const activeCount = useMemo(() => rules.filter(r => r.enabled !== false).length, [rules])

  const latestCallbacksRef = useRef({ requestDelete, toggleEnabled, cancelEdit, startEdit, editingId })
  latestCallbacksRef.current = { requestDelete, toggleEnabled, cancelEdit, startEdit, editingId }

  const stableRequestDelete = useCallback((r: WAFRule) => {
    latestCallbacksRef.current.requestDelete(r)
  }, [])
  const stableToggleEnabled = useCallback((r: WAFRule) => {
    void latestCallbacksRef.current.toggleEnabled(r)
  }, [])
  const stableToggleEdit = useCallback((r: WAFRule) => {
    const cur = latestCallbacksRef.current
    if (cur.editingId === r.id) cur.cancelEdit()
    else cur.startEdit(r)
  }, [])

  if (loading && rules.length === 0 && zones.length === 0 && !status) {
    return listLoading({
      text: "加载 WAF 规则…",
      navigationTitle: "WAF 防火墙",
    })
  }

  return (
    <List
      navigationTitle="WAF 防火墙"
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
              ? `将删除规则：${pendingDelete.description || pendingDelete.id}\n动作：${actionLabel(String(pendingDelete.action))}\n\n此操作不可撤销。`
              : "确认删除该 WAF 规则？此操作不可撤销。"}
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
                  openCreate()
                }
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={DANGER}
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
            label: "自定义规则",
            value: String(rules.length),
            sublabel: currentZoneName || "WAF Custom Rules",
            systemName: "shield.lefthalf.filled",
            color: DANGER,
          })}
          {kpiTile({
            label: "已启用拦截",
            value: String(activeCount),
            sublabel: rules.length > 0 ? `${rules.length - activeCount} 条已暂停` : "边缘安全防护",
            systemName: "checkmark.shield.fill",
            color: SUCCESS,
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
          title="动作类型"
          value={filterAction}
          onChanged={(v: string) => setFilterAction(v)}
          pickerStyle="menu"
        >
          <Text tag="ALL">全部动作</Text>
          {WAF_ACTIONS.map(a => (
            <Text key={a.tag} tag={a.tag}>{a.label}</Text>
          ))}
        </Picker>
        <HStack spacing={8} alignment="center">
          <Image systemName="magnifyingglass" font={14} foregroundStyle={TEXT_SECONDARY} />
          <TextField
            title="搜索"
            value={searchText}
            onChanged={setSearchText}
            prompt="搜索名称 / 表达式 / 动作"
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

      {showCreate
        ? renderRuleForm({
            mode: "create",
            sectionTitle: "新建 WAF 规则 · 基本信息",
            desc: newDesc,
            setDesc: setNewDesc,
            action: newAction,
            setAction: setNewAction,
            enabled: newEnabled,
            setEnabled: setNewEnabled,
            matchAll: newMatchAll,
            setMatchAll: setNewMatchAll,
            conds: newConds,
            setConds: setNewConds,
            advanced: newAdvanced,
            setAdvanced: setNewAdvanced,
            manualExpr: newExprManual,
            setManualExpr: setNewExprManual,
            submitTitle: "创建规则",
            onSubmit: handleCreate,
            onCancel: () => setShowCreate(false),
          })
        : null}

      {editingId
        ? renderRuleForm({
            mode: "edit",
            sectionTitle: `编辑规则 · ${editOriginalDesc || editingId}`,
            desc: editDesc,
            setDesc: setEditDesc,
            action: editAction,
            setAction: setEditAction,
            enabled: editEnabled,
            setEnabled: setEditEnabled,
            matchAll: editMatchAll,
            setMatchAll: setEditMatchAll,
            conds: editConds,
            setConds: setEditConds,
            advanced: editAdvanced,
            setAdvanced: setEditAdvanced,
            manualExpr: editExprManual,
            setManualExpr: setEditExprManual,
            submitTitle: "保存更改",
            onSubmit: handleUpdate,
            onCancel: cancelEdit,
          })
        : null}

      <WAFRulesSection
        currentZoneId={currentZoneId}
        rulesTotal={rules.length}
        filtered={filtered}
        editingId={editingId}
        onRequestDelete={stableRequestDelete}
        onToggleEnabled={stableToggleEnabled}
        onToggleEdit={stableToggleEdit}
      />

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            title: "表达式与权限说明",
            systemName: "shield.lefthalf.filled",
            lines: [
              "• 使用字段条件自动生成表达式；复杂规则可切换「高级表达式」手写。",
              "• 权限需区域 Firewall Services / Zone WAF 编辑，以及 Zone 读取。",
            ],
          })}
        </VStack>
      </Section>
    </List>
  )
}
