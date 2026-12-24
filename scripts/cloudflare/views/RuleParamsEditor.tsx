import {
  Text, Button, HStack, VStack, Image, Spacer, Picker, Toggle, Section, Menu,
  type VirtualNode,
} from "scripting"
import {
  COMPRESSION_ALGORITHMS,
  CONFIG_SETTING_DEFS,
  CUSTOM_ERROR_CONTENT_TYPES,
  REDIRECT_STATUS_CODES,
  headerOperations,
  type RuleKind,
} from "../API"
import {
  defaultConfigRow,
  emptyHeaderRow,
  type HeaderRow,
  type ParamsForm,
  type RewriteMode,
  type ValueMode,
} from "./ruleParams"
import { FormAddButton, FormField, FormGroupHeader, FormHint,
} from "./FormKit"
import { LINK, DANGER_STRONG } from "../core/theme"
import { BRAND, WARNING } from "../core/theme"

export interface ParamsEditorProps {
  kind: RuleKind
  form: ParamsForm
  setForm: (patch: Partial<ParamsForm>) => void

  enterpriseOrigin: boolean
}

function valueModePicker(
  title: string,
  mode: ValueMode,
  onChanged: (v: ValueMode) => void
): VirtualNode {
  return (
    <Picker
      title={title}
      value={mode}
      onChanged={(v: string) => onChanged(v === "expression" ? "expression" : "value")}
      pickerStyle="menu"
    >
      <Text tag="value">静态值</Text>
      <Text tag="expression">动态表达式</Text>
    </Picker>
  )
}

function rewriteModePicker(
  title: string,
  mode: RewriteMode,
  onChanged: (v: RewriteMode) => void
): VirtualNode {
  return (
    <Picker
      title={title}
      value={mode}
      onChanged={(v: string) =>
        onChanged(v === "value" ? "value" : v === "expression" ? "expression" : "keep")
      }
      pickerStyle="menu"
    >
      <Text tag="keep">保留原值</Text>
      <Text tag="value">静态值</Text>
      <Text tag="expression">动态表达式</Text>
    </Picker>
  )
}

export function RuleParamsEditor(props: ParamsEditorProps): VirtualNode {
  const { kind, form, setForm } = props

  switch (kind) {
    case "redirect": {
      const isExpr = form.redirectMode === "expression"
      return (
        <Section
          header={<FormGroupHeader title="重定向目标" />}
          footer={<FormHint text="重定向会终止后续规则评估；目标主机的 DNS 需处于代理状态。" />}
        >
          {valueModePicker("目标类型", form.redirectMode, v => setForm({ redirectMode: v }))}
          <FormField
            label={isExpr ? "目标表达式" : "目标 URL"}
            value={form.redirectTarget}
            onChanged={(v: string) => setForm({ redirectTarget: v })}
            prompt={isExpr ? 'concat("https://example.com", http.request.uri.path)' : "https://example.com/new-path"}
            mono={isExpr}
            lines={isExpr ? { min: 2, max: 5 } : undefined}
          />
          <Picker
            title="状态码"
            value={form.redirectStatus}
            onChanged={(v: string) => setForm({ redirectStatus: v })}
            pickerStyle="menu"
          >
            {REDIRECT_STATUS_CODES.map(s => (
              <Text key={String(s.code)} tag={String(s.code)}>
                {s.label}
              </Text>
            ))}
          </Picker>
          <Toggle
            title="保留查询字符串"
            value={form.redirectPreserveQuery}
            onChanged={(v: boolean) => setForm({ redirectPreserveQuery: v })}
          />
        </Section>
      )
    }

    case "url_rewrite": {
      const pathIsExpr = form.rewritePathMode === "expression"
      const queryIsExpr = form.rewriteQueryMode === "expression"
      return (
        <>
          <Section
            header={<FormGroupHeader title="URI 路径改写" />}
            footer={
              <FormHint text="改写表达式只允许引用 http.request.uri.*、请求头与 accepted_languages，不能改主机名。" />
            }
          >
            {rewriteModePicker("处理方式", form.rewritePathMode, v => setForm({ rewritePathMode: v }))}
            {form.rewritePathMode !== "keep" ? (
              <FormField
                label={pathIsExpr ? "路径表达式" : "目标路径"}
                value={form.rewritePath}
                onChanged={(v: string) => setForm({ rewritePath: v })}
                prompt={pathIsExpr ? 'concat("/archive", http.request.uri.path)' : "/new-path"}
                mono={pathIsExpr}
                lines={pathIsExpr ? { min: 2, max: 4 } : undefined}
              />
            ) : null}
          </Section>

          <Section
            header={<FormGroupHeader title="查询字符串改写" />}
            footer={<FormHint text="静态查询值不带前导「?」；保留原值则完全不对查询串做变更。" />}
          >
            {rewriteModePicker("处理方式", form.rewriteQueryMode, v => setForm({ rewriteQueryMode: v }))}
            {form.rewriteQueryMode !== "keep" ? (
              <FormField
                label={queryIsExpr ? "查询表达式" : "目标查询"}
                value={form.rewriteQuery}
                onChanged={(v: string) => setForm({ rewriteQuery: v })}
                prompt={queryIsExpr ? "http.request.uri.query" : "sort-by=date"}
                mono={queryIsExpr}
                lines={queryIsExpr ? { min: 2, max: 4 } : undefined}
              />
            ) : null}
          </Section>
        </>
      )
    }

    case "origin": {
      const locked = !props.enterpriseOrigin
      return (
        <Section
          header={<FormGroupHeader title="回源设置" />}
          footer={
            <FormHint
              text={
                locked
                  ? "覆写回源主机、Host 头与 SNI 仅 Enterprise 套餐可用；当前套餐只能改端口。"
                  : "留空表示不覆写该项；回源主机需已解析到 Cloudflare。"
              }
              warning={locked}
            />
          }
        >
          <FormField
            label="回源端口"
            note="1–65535"
            value={form.originPort}
            onChanged={(v: string) => setForm({ originPort: v })}
            prompt="8443"
          />
          {locked ? null : (
            <>
              <FormField
                label="回源主机"
                note="可留空"
                value={form.originHost}
                onChanged={(v: string) => setForm({ originHost: v })}
                prompt="origin.example.com"
              />
              <FormField
                label="Host 请求头"
                note="可留空"
                value={form.originHostHeader}
                onChanged={(v: string) => setForm({ originHostHeader: v })}
                prompt="www.example.com"
              />
              <FormField
                label="SNI"
                note="可留空"
                value={form.originSni}
                onChanged={(v: string) => setForm({ originSni: v })}
                prompt="sni.example.com"
              />
            </>
          )}
        </Section>
      )
    }

    case "config": {
      const used = new Set(form.configRows.map(r => r.key))
      const available = CONFIG_SETTING_DEFS.filter(d => !used.has(d.key))
      return (
        <>
          {form.configRows.length === 0 ? (
            <Section header={<FormGroupHeader title="配置设置" />}>
              <Text font={13} foregroundStyle="secondaryLabel">尚未添加任何设置项</Text>
            </Section>
          ) : (
            form.configRows.map(row => {
              const def = CONFIG_SETTING_DEFS.find(d => d.key === row.key)
              if (!def) return null
              return (
                <Section
                  key={row.key}
                  header={
                    <FormGroupHeader
                      title={def.label}
                      onRemove={() =>
                        setForm({ configRows: form.configRows.filter(r => r.key !== row.key) })
                      }
                    />
                  }
                  footer={<FormHint text={def.hint} />}
                >
                  {def.type === "boolean" ? (
                    <Toggle
                      title={row.on ? "开启" : "关闭"}
                      value={row.on}
                      onChanged={(v: boolean) =>
                        setForm({
                          configRows: form.configRows.map(r =>
                            r.key === row.key ? { ...r, on: v } : r
                          ),
                        })
                      }
                    />
                  ) : (
                    <Picker
                      title="取值"
                      value={row.choice}
                      onChanged={(v: string) =>
                        setForm({
                          configRows: form.configRows.map(r =>
                            r.key === row.key ? { ...r, choice: v } : r
                          ),
                        })
                      }
                      pickerStyle="menu"
                    >
                      {(def.options ?? []).map(o => (
                        <Text key={o.value} tag={o.value}>
                          {o.label}
                        </Text>
                      ))}
                    </Picker>
                  )}
                </Section>
              )
            })
          )}

          {available.length > 0 ? (
            <Section>
              <Menu
                label={
                  <HStack spacing={6}>
                    <Image systemName="plus.circle.fill" font={16} foregroundStyle={BRAND} />
                    <Text font={14} fontWeight="medium" foregroundStyle={BRAND}>
                      添加设置…
                    </Text>
                    <Spacer />
                  </HStack>
                }
              >
                {available.map(d => (
                  <Button
                    key={d.key}
                    title={d.label}
                    action={() => setForm({ configRows: [...form.configRows, defaultConfigRow(d.key)] })}
                  />
                ))}
              </Menu>
            </Section>
          ) : null}
        </>
      )
    }

    case "request_header":
    case "response_header": {
      const ops = headerOperations(kind)
      function patchHeader(id: string, patch: Partial<HeaderRow>) {
        setForm({ headers: form.headers.map(h => (h.id === id ? { ...h, ...patch } : h)) })
      }
      return (
        <>
          {form.headers.length === 0 ? (
            <Section header={<FormGroupHeader title={kind === "request_header" ? "请求头" : "响应头"} />}>
              <Text font={13} foregroundStyle="secondaryLabel">尚未添加任何头改写项</Text>
            </Section>
          ) : (
            form.headers.map((h, idx) => {
              const isExpr = h.mode === "expression"
              return (
                <Section
                  key={h.id}
                  header={
                    <FormGroupHeader
                      title="改写项"
                      index={idx + 1}
                      onRemove={() => setForm({ headers: form.headers.filter(x => x.id !== h.id) })}
                    />
                  }
                >
                  <FormField
                    label="头名称"
                    value={h.name}
                    onChanged={(v: string) => patchHeader(h.id, { name: v })}
                    prompt="例如：X-Custom-Header"
                  />

                  <Picker
                    title="操作"
                    value={h.operation}
                    onChanged={(v: string) =>
                      patchHeader(h.id, { operation: v === "remove" || v === "add" ? v : "set" })
                    }
                    pickerStyle="menu"
                  >
                    {ops.map(o => (
                      <Text key={o.value} tag={o.value}>
                        {o.label}
                      </Text>
                    ))}
                  </Picker>

                  {h.operation !== "remove" ? (
                    <>
                      {valueModePicker("值类型", h.mode, v => patchHeader(h.id, { mode: v }))}
                      <FormField
                        label={isExpr ? "值表达式" : "值"}
                        value={h.value}
                        onChanged={(v: string) => patchHeader(h.id, { value: v })}
                        prompt={isExpr ? "http.request.uri.path" : "custom-value"}
                        mono={isExpr}
                        lines={isExpr ? { min: 2, max: 4 } : undefined}
                      />
                    </>
                  ) : null}
                </Section>
              )
            })
          )}

          <Section
            footer={
              <FormHint
                text={
                  kind === "response_header"
                    ? "「追加」保留已有同名头，「设置」完全覆盖。可在单条规则内同时设置与移除不同头。"
                    : "请求头在回源前修改，可同时设置与移除不同头。"
                }
              />
            }
          >
            <FormAddButton
              title="添加头改写"
              action={() => setForm({ headers: [...form.headers, emptyHeaderRow()] })}
            />
          </Section>
        </>
      )
    }

    case "compression": {
      const chosen = form.algorithms
      const available = COMPRESSION_ALGORITHMS.filter(a => !chosen.includes(a.name))
      function move(idx: number, delta: number) {
        const next = [...chosen]
        const to = idx + delta
        if (to < 0 || to >= next.length) return
        const tmp = next[idx]!
        next[idx] = next[to]!
        next[to] = tmp
        setForm({ algorithms: next })
      }
      return (
        <>
          <Section
            header={<FormGroupHeader title="已选算法（按优先级排列）" />}
            footer={
              <FormHint text="按顺序协商，越靠前越优先。末尾若未放 Auto，访客不支持所选算法时则不压缩。" />
            }
          >
            {chosen.length === 0 ? (
              <Text font={13} foregroundStyle="secondaryLabel">尚未添加算法</Text>
            ) : (
              chosen.map((name, idx) => {
                const def = COMPRESSION_ALGORITHMS.find(a => a.name === name)
                return (
                  <HStack key={name} spacing={10} alignment="center">
                    <HStack
                      frame={{ width: 18, height: 18, alignment: "center" }}
                      background={BRAND}
                      clipShape={{ type: "capsule", style: "circular" }}
                    >
                      <Text font={10} fontWeight="bold" foregroundStyle="white">
                        {idx + 1}
                      </Text>
                    </HStack>
                    <VStack alignment="leading" spacing={2}>
                      <Text font={14} foregroundStyle="label">{def?.label ?? name}</Text>
                      {def?.terminal ? (
                        <Text font={11} foregroundStyle={WARNING}>需位于末位</Text>
                      ) : null}
                    </VStack>
                    <Spacer />
                    <HStack spacing={10} buttonStyle="borderless">
                      <Button action={() => move(idx, -1)} buttonStyle="borderless">
                        <Image systemName="arrow.up.circle" font={17} foregroundStyle={LINK} />
                      </Button>
                      <Button action={() => move(idx, 1)} buttonStyle="borderless">
                        <Image systemName="arrow.down.circle" font={17} foregroundStyle={LINK} />
                      </Button>
                      <Button
                        role="destructive"
                        action={() => setForm({ algorithms: chosen.filter(x => x !== name) })}
                        buttonStyle="borderless"
                      >
                        <Image systemName="minus.circle.fill" font={17} foregroundStyle={DANGER_STRONG} />
                      </Button>
                    </HStack>
                  </HStack>
                )
              })
            )}
          </Section>

          {available.length > 0 ? (
            <Section>
              <Menu
                label={
                  <HStack spacing={6}>
                    <Image systemName="plus.circle.fill" font={16} foregroundStyle={BRAND} />
                    <Text font={14} fontWeight="medium" foregroundStyle={BRAND}>
                      添加压缩算法…
                    </Text>
                    <Spacer />
                  </HStack>
                }
              >
                {available.map(a => (
                  <Button
                    key={a.name}
                    title={a.label}
                    action={() => setForm({ algorithms: [...chosen, a.name] })}
                  />
                ))}
              </Menu>
            </Section>
          ) : null}
        </>
      )
    }

    case "custom_error": {
      const isAsset = form.errorMode === "asset"
      return (
        <Section
          header={<FormGroupHeader title="错误响应" />}
          footer={
            <FormHint text="内联内容上限 10 KB，覆盖状态码 400–999。资源模式需先在 Cloudflare 控制台创建资源。" />
          }
        >
          <Picker
            title="响应来源"
            value={form.errorMode}
            onChanged={(v: string) => setForm({ errorMode: v === "asset" ? "asset" : "content" })}
            pickerStyle="menu"
          >
            <Text tag="content">内联内容</Text>
            <Text tag="asset">自定义错误资源</Text>
          </Picker>

          <Picker
            title="内容类型"
            value={form.errorContentType}
            onChanged={(v: string) => setForm({ errorContentType: v })}
            pickerStyle="menu"
          >
            {CUSTOM_ERROR_CONTENT_TYPES.map(c => (
              <Text key={c.value} tag={c.value}>
                {c.label}
              </Text>
            ))}
          </Picker>

          {isAsset ? (
            <FormField
              label="资源名称"
              value={form.errorAssetName}
              onChanged={(v: string) => setForm({ errorAssetName: v })}
              prompt="例如：500_error_template"
            />
          ) : (
            <FormField
              label="响应内容"
              value={form.errorContent}
              onChanged={(v: string) => setForm({ errorContent: v })}
              prompt='{"error": "服务暂时不可用"}'
              mono
              lines={{ min: 3, max: 8 }}
            />
          )}

          <FormField
            label="覆盖状态码"
            note="可留空，沿用源站返回的状态"
            value={form.errorStatus}
            onChanged={(v: string) => setForm({ errorStatus: v })}
            prompt="503"
          />
        </Section>
      )
    }

    default:
      return (
        <Section header={<FormGroupHeader title="参数" />}>
          <Text font={13} foregroundStyle="secondaryLabel">该类型暂无可配置参数</Text>
        </Section>
      )
  }
}
