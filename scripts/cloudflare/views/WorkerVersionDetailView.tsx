import {
  Button, HStack, Image, List, Section, Spacer, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  getWorkerVersion, rollbackWorkerToVersion,
  type WorkerVersionDetail,
} from "../API"
import {
  BRAND, BRAND_SOFT, DANGER, HUE_INDIGO, HUE_PINK, HUE_PURPLE, HUE_SKY,
  LINK, SUCCESS, SURFACE_SUBTLE, TEXT_MUTED, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, detailBannerCard,
} from "./BentoKit"
import { formatDate, listLoading, statusBar } from "./DetailKit"
import { FormStatus } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"

function shortId(id?: string | null, keep = 8): string {
  if (!id) return "—"
  const s = String(id)
  if (s.length <= keep * 2 + 1) return s
  return s.slice(0, keep) + "…" + s.slice(-keep)
}

function sourceLabel(source?: string | null): string {
  const s = String(source || "").toLowerCase()
  if (s === "api") return "API"
  if (s === "wrangler") return "Wrangler"
  if (s === "dash" || s === "dashboard") return "控制台 (Dashboard)"
  if (s === "terraform") return "Terraform"
  if (s === "cf_cli") return "CF CLI"
  if (s === "workersci") return "Workers CI"
  return source || "—"
}

function bindingIcon(type?: string): string {
  switch (type) {
    case "kv_namespace":
      return "externaldrive"
    case "d1":
      return "cylinder"
    case "r2_bucket":
      return "archivebox"
    case "plain_text":
      return "text.alignleft"
    case "secret_text":
      return "key"
    case "service":
      return "arrow.triangle.branch"
    case "queue":
      return "tray.2"
    case "ai":
      return "sparkles"
    case "assets":
      return "folder"
    default:
      return "cube"
  }
}

function bindingIconColor(type?: string): any {
  switch (type) {
    case "kv_namespace":
      return HUE_PURPLE
    case "d1":
      return SUCCESS
    case "r2_bucket":
      return HUE_SKY
    case "secret_text":
      return WARNING
    case "service":
      return HUE_INDIGO
    case "ai":
      return HUE_PINK
    case "assets":
      return BRAND
    default:
      return TEXT_SECONDARY
  }
}

function renderBindingValue(b: any): string {
  if (!b) return ""
  if (b.type === "plain_text") return b.text ? String(b.text) : "—"
  if (b.type === "secret_text") return "••••••••"
  if (b.type === "kv_namespace") return b.namespace_id || b.namespace || ""
  if (b.type === "r2_bucket") return b.bucket_name || b.name || ""
  if (b.type === "d1") return b.dataset_name || b.id || b.name || ""
  if (b.type === "service") return b.service || ""
  if (b.type === "assets") return "静态资源 (Assets)"
  const raw = b.namespace_id ?? b.namespace ?? b.class_name ?? b.text ?? ""
  return raw ? String(raw) : ""
}

export function WorkerVersionDetailView(props: {
  workerName: string
  versionId: string
  versionNumber?: number
  isActive?: boolean
  onRollbackSuccess?: () => void
}): VirtualNode {
  const { workerName, versionId, versionNumber, isActive } = props

  const [detail, setDetail] = useState<WorkerVersionDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")
  const [showRollbackConfirm, setShowRollbackConfirm] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)

  async function load() {
    setLoading(true)
    setError("")
    try {
      const res = await getWorkerVersion(workerName, versionId)
      setDetail(res)
    } catch (e: any) {
      setError(e?.message || String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [workerName, versionId])

  if (loading && !detail && !error) {
    return listLoading({
      text: "加载版本详情…",
      navigationTitle: `版本 ${versionNumber != null ? `v${versionNumber}` : shortId(versionId, 4)}`,
    })
  }

  async function handleCopy(text: string, label: string) {
    if (!text) return
    try {
      await Pasteboard.setString(text)
      setStatusType("success")
      setStatus(`${label}已复制`)
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  async function handleRollback() {
    setShowRollbackConfirm(false)
    setRollingBack(true)
    setStatus("")
    try {
      await rollbackWorkerToVersion(workerName, versionId, {
        message: "回滚至版本 v" + (versionNumber ?? versionId.slice(0, 6)),
      })
      setStatusType("success")
      setStatus("回滚成功，已切换流量至该版本")
      props.onRollbackSuccess?.()
    } catch (e: any) {
      setStatusType("error")
      setStatus(e?.message || String(e))
    } finally {
      setRollingBack(false)
    }
  }

  const vTitle = versionNumber != null ? `v${versionNumber}` : shortId(versionId, 4)
  const runtime = detail?.resources?.script_runtime
  const script = detail?.resources?.script
  const bindings = detail?.resources?.bindings || []
  const annotations = detail?.annotations || {}
  const metadata = detail?.metadata || {}
  const handlers = script?.handlers || []

  return (
    <List
      navigationTitle={`版本 ${vTitle}`}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={load}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <Button action={() => void load()} buttonStyle="borderless">
            {loading ? (
              <LoadingIcon />
            ) : (
              <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
            )}
          </Button>
        ),
      }}
      confirmationDialog={{
        title: "确认回滚",
        titleVisibility: "visible",
        isPresented: showRollbackConfirm,
        onChanged: (v: boolean) => setShowRollbackConfirm(v),
        message: (
          <Text>
            {`确定将 ${workerName} 的线上流量立即切换至版本 ${vTitle} 吗？此操作将生成一次新的部署。`}
          </Text>
        ),
        actions: (
          <>
            <Button
              title="确认回滚至此版本"
              role="destructive"
              action={() => void handleRollback()}
            />
            <Button
              title="取消"
              role="cancel"
              action={() => setShowRollbackConfirm(false)}
            />
          </>
        ),
      }}
    >

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: isActive ? "checkmark.seal.fill" : "clock.arrow.circlepath",
            color: isActive ? SUCCESS : BRAND,
            subtitle: `${workerName} · 版本 ${vTitle}`,
            chips: [
              {
                text: isActive ? "当前活跃" : "历史版本",
                color: isActive ? SUCCESS : TEXT_SECONDARY,
              },
              {
                text: sourceLabel(metadata.source || script?.last_deployed_from),
                color: TEXT_SECONDARY,
              },
            ],
            idLabel: "版本 ID",
            idValue: shortId(versionId, 8),
            onCopyId: () => handleCopy(versionId, "版本 ID"),
          })}
        </VStack>
      </Section>

      {!isActive ? (
        <Section>
          <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            <Button
              action={() => setShowRollbackConfirm(true)}
              buttonStyle="plain"
            >
              <HStack
                spacing={8}
                padding={{ top: 12, bottom: 12, leading: 16, trailing: 16 }}
                background={{
                  style: BRAND_SOFT as any,
                  shape: { type: "rect", cornerRadius: 14 },
                }}
                frame={{ maxWidth: "infinity", alignment: "center" }}
              >
                {rollingBack ? (
                  <LoadingIcon />
                ) : (
                  <Image
                    systemName="arrow.uturn.backward.circle.fill"
                    font={16}
                    foregroundStyle={BRAND}
                  />
                )}
                <Text font={14} fontWeight="semibold" foregroundStyle={BRAND}>
                  {rollingBack ? "正在回滚…" : "回滚线上流量至此版本"}
                </Text>
              </HStack>
            </Button>
          </VStack>
        </Section>
      ) : null}

      {error ? (
        <Section title="错误">
          <FormStatus text={error} type="error" />
        </Section>
      ) : null}

      <Section title="运行时环境">
        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>兼容性日期</Text>
          <Spacer />
          <Text font={13} fontDesign="monospaced">
            {runtime?.compatibility_date || "—"}
          </Text>
        </HStack>

        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>运行模型</Text>
          <Spacer />
          <Text font={13}>
            {runtime?.usage_model === "standard"
              ? "标准"
              : runtime?.usage_model || "—"}
          </Text>
        </HStack>

        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>CPU 耗时上限</Text>
          <Spacer />
          <Text font={13}>
            {runtime?.limits?.cpu_ms != null ? `${runtime.limits.cpu_ms} ms` : "—"}
          </Text>
        </HStack>

        {handlers.length > 0 ? (
          <HStack alignment="center">
            <Text font={13} foregroundStyle={TEXT_MUTED}>处理函数</Text>
            <Spacer />
            <HStack spacing={6}>
              {handlers.map((h: string, idx: number) => (
                <HStack
                  key={idx}
                  padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
                  background={{ style: SURFACE_SUBTLE as any, shape: "capsule" }}
                >
                  <Text font={11} fontWeight="medium" foregroundStyle={TEXT_SECONDARY}>
                    {h}
                  </Text>
                </HStack>
              ))}
            </HStack>
          </HStack>
        ) : null}
      </Section>

      <Section title={`资源绑定 (${bindings.length})`}>
        {bindings.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "cube.transparent",
              title: "未绑定任何外部资源",
              subtitle: "此版本快照未关联 KV / D1 / R2 或环境变量",
            })}
          </VStack>
        ) : (
          bindings.map((b: any, idx: number) => {
            const val = renderBindingValue(b)
            return (
              <VStack key={idx} {...BENTO_ROW_PROPS}>
                {bentoListCard({
                  systemName: bindingIcon(b.type),
                  color: bindingIconColor(b.type),
                  title: b.name,
                  subtitle: b.type,
                  trailing: val ? (
                    <Text font={12} fontDesign="monospaced" foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
                      {val}
                    </Text>
                  ) : undefined,
                })}
              </VStack>
            )
          })
        )}
      </Section>

      <Section title="发布元数据">
        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>部署来源</Text>
          <Spacer />
          <Text font={13}>
            {sourceLabel(metadata.source || script?.last_deployed_from)}
          </Text>
        </HStack>

        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>创建时间</Text>
          <Spacer />
          <Text font={13}>{formatDate(metadata.created_on)}</Text>
        </HStack>

        {metadata.author_email ? (
          <HStack>
            <Text font={13} foregroundStyle={TEXT_MUTED}>提交作者</Text>
            <Spacer />
            <Text font={13}>{metadata.author_email}</Text>
          </HStack>
        ) : null}

        {annotations["workers/triggered_by"] ? (
          <HStack>
            <Text font={13} foregroundStyle={TEXT_MUTED}>触发方式</Text>
            <Spacer />
            <Text font={13}>{annotations["workers/triggered_by"]}</Text>
          </HStack>
        ) : null}

        {script?.etag ? (
          <HStack alignment="center">
            <Text font={13} foregroundStyle={TEXT_MUTED}>代码指纹</Text>
            <Spacer />
            <Button
              action={() => handleCopy(script.etag, "ETag")}
              buttonStyle="borderless"
            >
              <HStack spacing={4}>
                <Text font={12} fontDesign="monospaced" foregroundStyle={LINK}>
                  {shortId(script.etag, 6)}
                </Text>
                <Image systemName="doc.on.doc" font={12} foregroundStyle={LINK} />
              </HStack>
            </Button>
          </HStack>
        ) : null}
      </Section>
    </List>
  )
}
