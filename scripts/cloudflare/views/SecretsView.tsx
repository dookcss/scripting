import {
  Button, HStack, Image, List, Picker, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  deletePlainTextEnv, deleteSecret, getWorker, listSecrets, putSecret, savePlainTextEnv,
  type Binding, type SecretSummary,
} from "../API"
import { INFO, LINK, WARNING } from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { listLoading, statusBar, tagBadge } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader, FormHint } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"

type PendingDelete = { kind: "plain" | "secret"; name: string }

export function SecretsView(props: {
  workerName: string
}): VirtualNode {
  const { workerName } = props
  const [secrets, setSecrets] = useState<SecretSummary[]>([])
  const [bindings, setBindings] = useState<Binding[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [envType, setEnvType] = useState<"plain_text" | "secret_text">("plain_text")
  const [keyName, setKeyName] = useState("")
  const [keyValue, setKeyValue] = useState("")
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  async function loadData(silent = false) {
    if (silent) setRefreshing(true)
    else if (secrets.length === 0 && bindings.length === 0) setLoading(true)
    try {
      const [secList, workerDetail] = await Promise.all([
        listSecrets(workerName).catch(() => []),
        getWorker(workerName).catch(() => null),
      ])
      setSecrets(secList)
      if (workerDetail?.bindings) {
        setBindings(workerDetail.bindings)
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

  if (loading && secrets.length === 0 && bindings.length === 0 && !status) {
    return listLoading({
      text: "加载环境变量…",
      navigationTitle: `${workerName} 环境变量`,
    })
  }

  async function handleSaveEnv() {
    const k = keyName.trim()
    if (!k) {
      setStatusType("error")
      setStatus("请输入变量名称")
      return
    }
    setSaving(true)
    setStatusType("info")
    setStatus("正在保存…")
    try {
      if (envType === "secret_text") {
        await putSecret(workerName, k, keyValue)
        setStatusType("success")
        setStatus(`已保存加密变量：${k}`)
      } else {
        await savePlainTextEnv(workerName, k, keyValue)
        setStatusType("success")
        setStatus(`已保存明文变量：${k}`)
      }
      setKeyName("")
      setKeyValue("")
      setShowCreate(false)
      await loadData(true)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setStatusType("error")
      if (/ES module format|d1|module format/i.test(msg)) {
        setStatus(
          `保存失败：${msg}。本 Worker 含 D1 等绑定，需按 ES Module 部署；已优先只改设置不重传脚本，请重试。若仍失败可到 Cloudflare 控制台检查绑定。`
        )
      } else {
        setStatus(msg)
      }
    } finally {
      setSaving(false)
    }
  }

  function requestDelete(target: PendingDelete) {
    setPendingDelete(target)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const target = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!target) return
    try {
      if (target.kind === "secret") {
        await deleteSecret(workerName, target.name)
        setStatusType("success")
        setStatus(`已删除加密变量：${target.name}`)
      } else {
        await deletePlainTextEnv(workerName, target.name)
        setStatusType("success")
        setStatus(`已删除明文变量：${target.name}`)
      }
      await loadData(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function startEdit(b: Binding) {
    setEnvType("plain_text")
    setKeyName(b.name)
    setKeyValue(b.text ?? "")
    setShowCreate(true)
    setStatusType("info")
    setStatus(`正在编辑变量: ${b.name}`)
  }

  const plainEnvBindings = bindings.filter(b => b.type === "plain_text")

  return (
    <List
      navigationTitle={`${workerName} 环境变量`}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => loadData(true)}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                setShowCreate(!showCreate)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={WARNING}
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
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      confirmationDialog={{
        title: pendingDelete?.kind === "secret" ? "确认删除加密变量" : "确认删除明文变量",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? pendingDelete.kind === "secret"
                ? `将从 ${workerName} 移除加密变量：\n${pendingDelete.name}\n\n加密值无法找回，此操作不可撤销。`
                : `将从 ${workerName} 移除明文变量：\n${pendingDelete.name}\n\n此操作不可撤销。`
              : "确认删除该环境变量？"}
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
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "明文变量",
            value: `${plainEnvBindings.length} 个`,
            sublabel: "运行时可见与可编辑",
            systemName: "textformat",
            color: INFO,
          })}
          {kpiTile({
            label: "加密密钥",
            value: `${secrets.length} 个`,
            sublabel: "只写密文不可回显",
            systemName: "lock.fill",
            color: WARNING,
          })}
        </HStack>
      </Section>

      {showCreate ? (
        <Section
          header={<FormGroupHeader title="新增 / 修改环境变量" />}
          footer={<FormHint text="明文变量可随时查看与修改；加密变量创建后只写不可读取。" />}
        >
          <Picker
            title="变量类型"
            value={envType}
            onChanged={(v: string) => setEnvType(v as any)}
            pickerStyle="segmented"
          >
            <Text tag="plain_text">明文变量</Text>
            <Text tag="secret_text">加密密钥</Text>
          </Picker>
          <FormField
            label="变量名"
            value={keyName}
            onChanged={setKeyName}
            prompt="例如 AUTH_TOKEN"
            mono
          />
          <FormField
            label={envType === "secret_text" ? "密钥值" : "变量值"}
            value={keyValue}
            onChanged={setKeyValue}
            prompt={envType === "secret_text" ? "不会回显已有加密值" : "输入变量内容"}
            mono
          />
          <FormActions
            submitTitle={
              saving
                ? "保存中…"
                : keyName && plainEnvBindings.some(b => b.name === keyName.trim())
                ? "更新变量"
                : "保存变量"
            }
            onSubmit={handleSaveEnv}
            onCancel={() => {
              setShowCreate(false)
              setKeyName("")
              setKeyValue("")
            }}
            systemName="checkmark"
          />
        </Section>
      ) : null}

      <Section title={`明文变量 (${plainEnvBindings.length})`}>
        {plainEnvBindings.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "text.quote",
              title: "暂无明文变量",
              subtitle: "点击右上角 + 添加运行时配置变量",
            })}
          </VStack>
        ) : (
          plainEnvBindings.map(b => (
            <VStack
              key={b.name}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: true,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => requestDelete({ kind: "plain", name: b.name })}
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "textformat",
                color: INFO,
                title: b.name,
                badges: tagBadge("PLAIN", INFO, { minWidth: 44 }),
                subtitle:
                  b.text !== undefined && b.text !== ""
                    ? b.text.length > 48
                      ? b.text.slice(0, 48) + "…"
                      : b.text
                    : "（空）",
                subtitleMono: true,
                trailing: (
                  <Button action={() => startEdit(b)} buttonStyle="borderless">
                    <Image systemName="pencil" font={15} foregroundStyle={LINK} />
                  </Button>
                ),
              })}
            </VStack>
          ))
        )}
      </Section>

      <Section title={`加密密钥 (${secrets.length})`}>
        {secrets.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "lock.slash",
              title: "暂无加密密钥",
              subtitle: "适合存放 API Key、签名私钥等敏感凭据",
            })}
          </VStack>
        ) : (
          secrets.map(s => (
            <VStack
              key={s.name}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: true,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => requestDelete({ kind: "secret", name: s.name })}
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "lock.fill",
                color: WARNING,
                title: s.name,
                badges: tagBadge("SECRET", WARNING, { minWidth: 48 }),
                subtitle: "密文存储 · 运行时安全注入",
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
