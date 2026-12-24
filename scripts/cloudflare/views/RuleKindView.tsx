import {
  Button, HStack, Image, List, Section, Text, Toggle, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  createRule, deleteRule, describeRuleParams, listRules, ruleKindDef, setRuleEnabled, updateRule,
  type EngineRule, type RuleKind,
} from "../API"
import {
  BENTO_BORDER, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import {
  BENTO_ROW_PROPS, bentoEmptyCard, bentoInfoCard, bentoListCard, detailBannerCard,
} from "./BentoKit"
import { listLoading, statusBadge, statusBar, truncate } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader, FormStatus } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { RuleConditionsEditor } from "./RuleConditionsEditor"
import { RuleParamsEditor } from "./RuleParamsEditor"
import type { CondRow } from "./expressionBuilder"
import { expressionBuilderFor } from "./ruleFields"
import { emptyParamsForm, formToParams, paramsToForm, type ParamsForm } from "./ruleParams"
import { glassListProps } from "./glass"

export interface RuleKindViewProps {
  kind: RuleKind
  zoneId: string
  zoneName?: string

  enterprise?: boolean
}

export function RuleKindView(props: RuleKindViewProps): VirtualNode {
  const def = ruleKindDef(props.kind)
  const builder = expressionBuilderFor(props.kind)

  const [rules, setRules] = useState<EngineRule[]>([])
  const [rulesetId, setRulesetId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [showCreate, setShowCreate] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingLabel, setEditingLabel] = useState("")

  const [desc, setDesc] = useState("")
  const [enabled, setEnabled] = useState(true)
  const [matchAll, setMatchAll] = useState(true)
  const [conds, setConds] = useState<CondRow[]>([builder.emptyCond()])
  const [advanced, setAdvanced] = useState(false)
  const [manualExpr, setManualExpr] = useState("")
  const [form, setFormState] = useState<ParamsForm>(emptyParamsForm())

  const [pendingDelete, setPendingDelete] = useState<EngineRule | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  function setForm(patch: Partial<ParamsForm>) {
    setFormState(prev => ({ ...prev, ...patch }))
  }

  async function load(silent = false) {
    if (silent) setRefreshing(true)
    else if (rules.length === 0) setLoading(true)
    try {
      const group = await listRules(props.kind, props.zoneId)
      setRulesetId(group.rulesetId)
      setRules(group.rules)
      if (!silent) setStatus("")
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function resetForm() {
    setDesc("")
    setEnabled(true)
    setMatchAll(true)
    setConds([builder.emptyCond()])
    setAdvanced(false)
    setManualExpr("")
    setFormState(emptyParamsForm())
  }

  function openCreate() {
    setEditingId(null)
    resetForm()
    setShowCreate(true)
    setStatus("")
  }

  function startEdit(rule: EngineRule) {
    setShowCreate(false)
    setEditingId(rule.id)
    setEditingLabel(rule.description?.trim() || rule.id)
    setDesc(rule.description ?? "")
    setEnabled(rule.enabled !== false)
    setFormState(paramsToForm(props.kind, rule.action_parameters))
    setStatus("")

    const parsed = builder.tryParseExpression(rule.expression ?? "")
    setManualExpr(rule.expression ?? "")
    if (parsed) {
      setAdvanced(false)
      setMatchAll(parsed.matchAll)
      setConds(parsed.conds)
    } else {
      setAdvanced(true)
      setMatchAll(true)
      setConds([builder.emptyCond()])
    }
  }

  function collectInput(): { expression: string; action_parameters?: Record<string, any> } | null {
    const expression = (advanced ? manualExpr : builder.buildExpression(conds, matchAll)).trim()
    if (!expression) {
      setStatusType("error")
      setStatus(advanced ? "请填写筛选表达式" : "请至少填写一条完整条件")
      return null
    }
    const built = formToParams(props.kind, form)
    if (built.error) {
      setStatusType("error")
      setStatus(built.error)
      return null
    }
    return { expression, action_parameters: built.params }
  }

  async function handleCreate() {
    const input = collectInput()
    if (!input) return
    setLoading(true)
    try {
      await createRule(
        props.kind,
        { ...input, description: desc.trim() || undefined, enabled },
        props.zoneId
      )
      setShowCreate(false)
      resetForm()
      setStatusType("success")
      setStatus(`已创建${def.title}规则`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleUpdate() {
    if (!editingId) return
    if (!rulesetId) {
      setStatusType("error")
      setStatus("未找到 Ruleset，无法更新")
      return
    }
    const input = collectInput()
    if (!input) return
    setLoading(true)
    try {
      await updateRule(
        props.kind,
        rulesetId,
        editingId,
        { ...input, description: desc.trim(), enabled },
        props.zoneId
      )
      setEditingId(null)
      setStatusType("success")
      setStatus("规则已更新")
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function toggleEnabled(rule: EngineRule) {
    if (!rulesetId) return
    const next = rule.enabled === false
    setLoading(true)
    try {
      await setRuleEnabled(props.kind, rulesetId, rule, next, props.zoneId)
      setStatusType("success")
      setStatus(next ? "规则已启用" : "规则已停用")
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function requestDelete(rule: EngineRule) {
    setPendingDelete(rule)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const rule = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!rule || !rulesetId) return
    setLoading(true)
    try {
      await deleteRule(props.kind, rulesetId, rule.id, props.zoneId)
      if (editingId === rule.id) setEditingId(null)
      setStatusType("success")
      setStatus("已删除规则")
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  if (loading && rules.length === 0 && !status) {
    return listLoading({
      text: `加载${def.title}规则…`,
      navigationTitle: def.title,
    })
  }

  function renderForm(
    submitTitle: string,
    onSubmit: () => void,
    onCancel: () => void,
    sectionTitle: string,
    isEdit = false
  ): VirtualNode {
    return (
      <>
        <Section
          header={<FormGroupHeader title={sectionTitle} />}
          {...(def.planNote
            ? { footer: <Text font={11} foregroundStyle="secondaryLabel">{def.planNote}</Text> }
            : {})}
        >
          <FormField
            label="规则名称"
            value={desc}
            onChanged={setDesc}
            prompt={`例如：${def.subtitle}`}
          />
          <Toggle title="启用此规则" value={enabled} onChanged={setEnabled} />
        </Section>

        <RuleConditionsEditor
          builder={builder}
          matchAll={matchAll}
          setMatchAll={setMatchAll}
          conds={conds}
          setConds={setConds}
          advanced={advanced}
          setAdvanced={setAdvanced}
          manualExpr={manualExpr}
          setManualExpr={setManualExpr}
        />

        <RuleParamsEditor
          kind={props.kind}
          form={form}
          setForm={setForm}
          enterpriseOrigin={props.enterprise === true}
        />

        <Section>
          <FormActions
            submitTitle={submitTitle}
            onSubmit={onSubmit}
            onCancel={onCancel}
            systemName={isEdit ? "checkmark" : "plus.circle.fill"}
          />
        </Section>
      </>
    )
  }

  const enabledCount = rules.filter(r => r.enabled !== false).length

  return (
    <List
      navigationTitle={def.title}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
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
              ? `将删除规则：${pendingDelete.description || pendingDelete.id}\n\n此操作不可撤销。`
              : `确认删除该${def.title}规则？此操作不可撤销。`}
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
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => (showCreate ? setShowCreate(false) : openCreate())}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={def.color}
              />
            </Button>
            <Button action={() => void load(true)} buttonStyle="borderless">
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
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: def.icon,
            color: def.color,
            subtitle: props.zoneName ? `${props.zoneName} · ${def.subtitle}` : def.subtitle,
            chips: [
              { text: `${rules.length} 条规则`, color: def.color },
              { text: `${enabledCount} 条启用`, color: SUCCESS },
            ],
            ...(def.planNote
              ? { extraLines: [{ label: "套餐限制", value: def.planNote }] }
              : {}),
          })}
        </VStack>
      </Section>

      {showCreate
        ? renderForm("创建规则", handleCreate, () => setShowCreate(false), "新建规则 · 基本信息")
        : null}

      {editingId
        ? renderForm(
            "保存更改",
            handleUpdate,
            () => setEditingId(null),
            `编辑规则 · ${truncate(editingLabel, 16)}`,
            true
          )
        : null}

      <Section title={`规则列表${rules.length ? ` · ${rules.length}` : ""}`}>
        {rules.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: def.icon,
              title: `当前域名暂无${def.title}规则`,
              subtitle: "点击右上角 + 创建第一条规则",
            })}
          </VStack>
        ) : (
          rules.map((r, idx) => {
            const isEditing = editingId === r.id
            const on = r.enabled !== false
            const summary = describeRuleParams(props.kind, r.action_parameters)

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
                      action={() => requestDelete(r)}
                    />,
                  ],
                }}
              >
                {bentoListCard({
                  leading: (
                    <HStack
                      frame={{ width: 32, height: 32, alignment: "center" }}
                      background={{
                        style: (on ? def.color : TEXT_SECONDARY) as any,
                        shape: { type: "rect", cornerRadius: 8 },
                      }}
                    >
                      <Text font={13} fontWeight="bold" fontDesign="rounded" foregroundStyle="#FFFFFF">
                        {idx + 1}
                      </Text>
                    </HStack>
                  ),
                  title: r.description?.trim() || "未命名规则",
                  badges: isEditing
                    ? statusBadge("编辑中", LINK)
                    : statusBadge(on ? "已启用" : "已停用", on ? SUCCESS : TEXT_SECONDARY),
                  subtitle: summary ? truncate(summary, 52) : truncate(r.expression, 52),
                  subtitleMono: !summary,
                  meta: summary ? truncate(r.expression, 52) : undefined,
                  accentColor: isEditing ? LINK : BENTO_BORDER,
                  trailing: (
                    <HStack spacing={12} buttonStyle="borderless">
                      <Button action={() => toggleEnabled(r)} buttonStyle="borderless">
                        <Image
                          systemName={on ? "pause.circle" : "play.circle.fill"}
                          font={17}
                          foregroundStyle={on ? WARNING : SUCCESS}
                        />
                      </Button>
                      <Button
                        action={() => (isEditing ? setEditingId(null) : startEdit(r))}
                        buttonStyle="borderless"
                      >
                        <Image
                          systemName={isEditing ? "xmark.circle.fill" : "pencil.circle"}
                          font={17}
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

      {status ? (
        <Section header={<FormGroupHeader title="提示" />}>
          <FormStatus text={status} type={statusType} />
        </Section>
      ) : null}

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            title: "优先级与权限",
            lines: [
              "• 规则按列表顺序评估，左侧序号即执行优先级。",
              `• API Token 需具备区域「${def.permission}：编辑」以及 Zone：读取权限。`,
            ],
          })}
        </VStack>
      </Section>
    </List>
  )
}
