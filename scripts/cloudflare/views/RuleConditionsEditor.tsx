import {
  Text, Section, Picker, HStack, Spacer, Image,
  type VirtualNode,
} from "scripting"
import type { CondRow, ExpressionBuilder } from "./expressionBuilder"
import { FormAddButton, FormCodePreview, FormField, FormGroupHeader, FormHint } from "./FormKit"

export interface ConditionsEditorProps {
  builder: ExpressionBuilder
  matchAll: boolean
  setMatchAll: (v: boolean) => void
  conds: CondRow[]
  setConds: (v: CondRow[]) => void
  advanced: boolean
  setAdvanced: (v: boolean) => void
  manualExpr: string
  setManualExpr: (v: string) => void
}

export function RuleConditionsEditor(props: ConditionsEditorProps): VirtualNode {
  const { builder } = props
  const generated = builder.buildExpression(props.conds, props.matchAll)

  function updateCond(id: string, patch: Partial<CondRow>) {
    props.setConds(
      props.conds.map(c => {
        if (c.id !== id) return c
        const next = { ...c, ...patch }
        if (patch.field && patch.field !== c.field) {
          const ops = builder.opsForField(patch.field)
          if (!ops.some(o => o.tag === next.op)) next.op = ops[0]?.tag ?? "eq"
        }
        return next
      })
    )
  }

  function removeCond(id: string) {
    if (props.conds.length <= 1) {
      props.setConds([builder.emptyCond()])
      return
    }
    props.setConds(props.conds.filter(c => c.id !== id))
  }

  function switchMode(v: string) {
    if (v === "advanced") {
      if (!props.advanced) {
        const g = builder.buildExpression(props.conds, props.matchAll)
        if (g) props.setManualExpr(g)
      }
      props.setAdvanced(true)
      return
    }
    const parsed = builder.tryParseExpression(props.manualExpr)
    if (parsed) {
      props.setMatchAll(parsed.matchAll)
      props.setConds(parsed.conds)
    } else {
      props.setConds([builder.emptyCond()])
    }
    props.setAdvanced(false)
  }

  return (
    <>
      <Section
        header={
          <HStack spacing={5}>
            <Image systemName="line.3.horizontal.decrease.circle" font={11} foregroundStyle="secondaryLabel" />
            <Text font={12} fontWeight="semibold" foregroundStyle="secondaryLabel">筛选条件</Text>
            <Spacer />
          </HStack>
        }
        footer={
          <FormHint
            text={
              props.advanced
                ? "直接书写 Cloudflare Rules 表达式，切回可视化时若无法解析将重置条件。"
                : "条件由下方分组逐条配置，切到高级表达式可手写复杂逻辑。"
            }
          />
        }
      >
        <Picker
          title="条件模式"
          value={props.advanced ? "advanced" : "builder"}
          onChanged={switchMode}
          pickerStyle="menu"
        >
          <Text tag="builder">可视化条件</Text>
          <Text tag="advanced">高级表达式</Text>
        </Picker>

        {props.advanced ? (
          <FormField
            label="表达式"
            value={props.manualExpr}
            onChanged={props.setManualExpr}
            prompt='http.request.uri.path eq "/old"'
            mono
            lines={{ min: 2, max: 8 }}
          />
        ) : (
          <Picker
            title="匹配方式"
            value={props.matchAll ? "all" : "any"}
            onChanged={(v: string) => props.setMatchAll(v === "all")}
            pickerStyle="menu"
          >
            <Text tag="all">满足全部条件</Text>
            <Text tag="any">满足任一条件</Text>
          </Picker>
        )}
      </Section>

      {props.advanced
        ? null
        : props.conds.map((c, idx) => {
            const f = builder.fieldDef(c.field)
            const ops = builder.opsForField(c.field)
            const multi = c.op === "in" || c.op === "not_in"
            return (
              <Section
                key={c.id}
                header={
                  <FormGroupHeader
                    title="条件"
                    index={idx + 1}
                    onRemove={() => removeCond(c.id)}
                  />
                }
              >
                <Picker
                  title="字段"
                  value={c.field}
                  onChanged={(v: string) => updateCond(c.id, { field: v })}
                  pickerStyle="menu"
                >
                  {builder.fields.map(fd => (
                    <Text key={fd.tag} tag={fd.tag}>
                      {fd.label}
                    </Text>
                  ))}
                </Picker>

                <Picker
                  title="运算符"
                  value={c.op}
                  onChanged={(v: string) => updateCond(c.id, { op: v })}
                  pickerStyle="menu"
                >
                  {ops.map(op => (
                    <Text key={op.tag} tag={op.tag}>
                      {op.label}
                    </Text>
                  ))}
                </Picker>

                <FormField
                  label="值"
                  note={multi ? "多个用逗号分隔" : undefined}
                  value={c.value}
                  onChanged={(v: string) => updateCond(c.id, { value: v })}
                  prompt={f.placeholder}
                />
              </Section>
            )
          })}

      {props.advanced ? null : (
        <Section
          footer={
            <FormCodePreview
              label="生成的表达式"
              code={generated}
              empty="条件填完后在此预览"
            />
          }
        >
          <FormAddButton title="添加条件" action={() => props.setConds([...props.conds, builder.emptyCond()])} />
        </Section>
      )}
    </>
  )
}
