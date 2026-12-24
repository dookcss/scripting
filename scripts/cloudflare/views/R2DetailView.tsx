import {
  List, Text, TextField, Button, Section, HStack, VStack, Image, Spacer,
  useState, useEffect,
  type VirtualNode,
} from "scripting"
import { LoadingIcon } from "./LoadingIcon"
import { FormActions, FormField } from "./FormKit"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, detailBannerCard, kpiTile } from "./BentoKit"
import {
  emptyRow, formatDate, listLoading, statusBar, statusBadge, truncate, iconBadge,
} from "./DetailKit"
import {
  getR2Bucket, listR2Objects, getR2ObjectText, putR2ObjectText, deleteR2Object,
  type R2Bucket, type R2Object,
} from "../API"
import { formatBytes } from "../core/usageLimits"
import {
  DANGER_STRONG, HUE_SKY, INFO, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import { glassListProps } from "./glass"

function isLikelyTextKey(key: string, size?: number): boolean {
  if (size != null && size > 512 * 1024) return false
  const lower = key.toLowerCase()
  return /\.(txt|json|js|ts|tsx|jsx|md|html|css|xml|csv|yml|yaml|log|svg|map)$/i.test(lower)
    || !lower.includes(".")
}

function R2ObjectBodyEditor(props: {
  objectKey: string
  initialBody: string
  saving: boolean
  onCopy: (text: string) => void
  onSave: (key: string, body: string) => void
}): VirtualNode {
  const [draft, setDraft] = useState(props.initialBody)

  useEffect(() => {
    setDraft(props.initialBody)
  }, [props.objectKey, props.initialBody])

  return (
    <>
      <TextField
        title="内容"
        value={draft}
        onChanged={setDraft}
        axis="vertical"
        lineLimit={{ min: 3, max: 14 }}
      />
      <HStack spacing={10} alignment="center" buttonStyle="borderless">
        <Text font={11} foregroundStyle={TEXT_SECONDARY}>
          {draft.length} 字符
        </Text>
        <Spacer />
        <HStack spacing={16} buttonStyle="borderless">
          <Button
            action={() => props.onCopy(draft)}
            buttonStyle="borderless"
          >
            <Image systemName="doc.on.doc" font={17} foregroundStyle={INFO} />
          </Button>
          <Button
            action={() => props.onSave(props.objectKey, draft)}
            buttonStyle="borderless"
          >
            {props.saving ? (
              <LoadingIcon />
            ) : (
              <Image
                systemName="checkmark.circle.fill"
                font={17}
                foregroundStyle={SUCCESS}
              />
            )}
          </Button>
        </HStack>
      </HStack>
    </>
  )
}

export function R2DetailView(props: {
  bucketName: string
}): VirtualNode {
  const { bucketName } = props

  const [info, setInfo] = useState<R2Bucket | null>(null)
  const [objects, setObjects] = useState<R2Object[]>([])
  const [prefixes, setPrefixes] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [cursor, setCursor] = useState<string | undefined>(undefined)
  const [truncated, setTruncated] = useState(false)
  const [prefix, setPrefix] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [showUpload, setShowUpload] = useState(false)
  const [uploadKey, setUploadKey] = useState("")
  const [uploadBody, setUploadBody] = useState("")
  const [uploading, setUploading] = useState(false)

  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [previewCache, setPreviewCache] = useState<Record<string, string>>({})
  const [loadingPreview, setLoadingPreview] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false)

  const [pendingDeleteKey, setPendingDeleteKey] = useState<string | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  async function load(reset = true, prefixOverride?: string) {
    const activePrefix = (prefixOverride !== undefined ? prefixOverride : prefix).trim()
    if (reset) {
      setLoading(true)
      setObjects([])
      setPrefixes([])
      setCursor(undefined)
      setTruncated(false)
      setExpandedKey(null)
    } else {
      setLoadingMore(true)
    }
    setStatus("")
    try {
      if (reset) {
        getR2Bucket(bucketName).then(setInfo).catch(() => setInfo(null))
      }
      const res = await listR2Objects(bucketName, {
        prefix: activePrefix || undefined,
        cursor: reset ? undefined : cursor,
        per_page: 50,
        delimiter: "/",
      })
      setObjects(prev => (reset ? res.objects : [...prev, ...res.objects]))
      if (reset) setPrefixes(res.delimited_prefixes ?? [])
      setCursor(res.cursor)
      setTruncated(!!res.truncated || !!res.cursor)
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

  if (loading && objects.length === 0 && prefixes.length === 0 && !status) {
    return listLoading({ text: "加载 R2 对象列表…", navigationTitle: bucketName })
  }

  async function handleSearch() {
    await load(true)
  }

  function enterPrefix(p: string) {
    setPrefix(p)
    load(true, p)
  }

  async function handleUpload() {
    const key = uploadKey.trim()
    if (!key) {
      setStatusType("error")
      setStatus("请输入对象 Key")
      return
    }
    setUploading(true)
    try {
      const ct = key.toLowerCase().endsWith(".json")
        ? "application/json; charset=utf-8"
        : "text/plain; charset=utf-8"
      await putR2ObjectText(bucketName, key, uploadBody, ct)
      setStatusType("success")
      setStatus(`已上传 ${key}`)
      setUploadKey("")
      setUploadBody("")
      setShowUpload(false)
      setPreviewCache(prev => ({ ...prev, [key]: uploadBody }))
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setUploading(false)
    }
  }

  async function togglePreview(obj: R2Object) {
    const key = obj.key
    if (expandedKey === key) {
      setExpandedKey(null)
      return
    }
    setExpandedKey(key)
    setStatus("")
    if (previewCache[key] !== undefined) {
      return
    }
    if (!isLikelyTextKey(key, obj.size)) {
      setStatusType("info")
      setStatus("该对象可能是二进制或过大，未自动预览。仍可尝试复制 Key 或删除。")
      return
    }
    setLoadingPreview(prev => ({ ...prev, [key]: true }))
    try {
      const text = await getR2ObjectText(bucketName, key)
      const clipped = text.length > 200_000
        ? text.slice(0, 200_000) + "\n…(已截断预览)"
        : text
      setPreviewCache(prev => ({ ...prev, [key]: clipped }))
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingPreview(prev => ({ ...prev, [key]: false }))
    }
  }

  async function handleSaveObject(key: string, nextBody: string) {
    setSaving(true)
    try {
      const ct = key.toLowerCase().endsWith(".json")
        ? "application/json; charset=utf-8"
        : "text/plain; charset=utf-8"
      await putR2ObjectText(bucketName, key, nextBody, ct)
      setPreviewCache(prev => ({ ...prev, [key]: nextBody }))
      setStatusType("success")
      setStatus(`已更新 ${key}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  async function handleCopy(text: string) {
    try {
      await Pasteboard.setString(text)
      setStatusType("success")
      setStatus("已复制到剪贴板")
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  function requestDelete(key: string) {
    setPendingDeleteKey(key)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const key = pendingDeleteKey
    setShowDeleteConfirm(false)
    setPendingDeleteKey(null)
    if (!key) return
    try {
      await deleteR2Object(bucketName, key)
      if (expandedKey === key) setExpandedKey(null)
      setPreviewCache(prev => {
        const next = { ...prev }
        delete next[key]
        return next
      })
      setStatusType("success")
      setStatus(`已删除 ${key}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  const parentPrefix = (() => {
    const p = prefix.trim()
    if (!p) return null
    const parts = p.replace(/\/+$/, "").split("/")
    if (parts.length <= 1) return ""
    return parts.slice(0, -1).join("/") + "/"
  })()

  return (
    <List
      navigationTitle={bucketName}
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
                setShowUpload(!showUpload)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showUpload ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={HUE_SKY}
              />
            </Button>
            <Button title="刷新" action={() => load(true)} />
          </HStack>
        ),
      }}
      confirmationDialog={{
        title: "确认删除对象",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDeleteKey(null)
        },
        message: (
          <Text>
            {pendingDeleteKey
              ? `将删除对象：\n${pendingDeleteKey}\n\n此操作不可撤销。`
              : "确认删除该对象？"}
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
            systemName: "externaldrive.fill",
            color: HUE_SKY,
            subtitle: "S3 兼容 R2 对象存储桶",
            chips: [
              { text: `${objects.length} 个对象${truncated ? "+" : ""}`, color: HUE_SKY },
              ...(info?.location
                ? [{ text: `区域 ${info.location.toUpperCase()}`, color: SUCCESS }]
                : []),
            ],
          })}
        </VStack>
      </Section>

      <Section title="存储概览">
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "对象数量",
            value: `${objects.length} 个${truncated ? "+" : ""}`,
            sublabel: truncated ? "还有更多对象" : "当前前缀全部",
            systemName: "doc.fill",
            color: HUE_SKY,
          })}
          {kpiTile({
            label: "存储类别",
            value: info?.storage_class || "Standard",
            sublabel: info?.location ? `区域 ${info.location.toUpperCase()}` : "S3 兼容",
            systemName: "externaldrive",
            color: SUCCESS,
          })}
        </HStack>
      </Section>

      <Section title="筛选">
        <TextField
          title="前缀"
          value={prefix}
          onChanged={setPrefix}
          prompt="如 folder/ 或 assets/"
        />
        <HStack spacing={12} buttonStyle="borderless">
          <Button title="搜索" action={handleSearch} />
          {prefix.trim() ? (
            <Button
              title="清空前缀"
              action={() => {
                setPrefix("")
                load(true, "")
              }}
            />
          ) : null}
          <Spacer />
          {parentPrefix !== null ? (
            <HStack spacing={0} buttonStyle="borderless">
              <Button
                action={() => {
                  setPrefix(parentPrefix)
                  load(true, parentPrefix)
                }}
                buttonStyle="borderless"
              >
                <Image systemName="chevron.left.circle" font={17} foregroundStyle={HUE_SKY} />
              </Button>
            </HStack>
          ) : null}
        </HStack>
      </Section>

      {showUpload ? (
        <Section title="上传文本对象">
          <FormField
            label="对象路径 (Key)"
            value={uploadKey}
            onChanged={setUploadKey}
            prompt="如 notes/hello.txt 或 configs/app.json"
            mono
          />
          <FormField
            label="文件正文"
            value={uploadBody}
            onChanged={setUploadBody}
            prompt="文本内容，保存时自动按文件后缀识别 Content-Type"
            lines={{ min: 3, max: 12 }}
            mono
          />
          <FormActions
            submitTitle={uploading ? "上传中…" : "确认上传"}
            onSubmit={handleUpload}
            onCancel={() => setShowUpload(false)}
            systemName="arrow.up.doc.fill"
          />
        </Section>
      ) : null}

      {prefixes.length > 0 ? (
        <Section title={`文件夹 (${prefixes.length})`}>
          {prefixes.map(p => (
            <HStack key={p} spacing={12} alignment="center">
              {iconBadge({ systemName: "folder.fill", color: WARNING, size: 28, font: 13 })}
              <Text fontWeight="semibold" font={14}>{p}</Text>
              <Spacer />
              <HStack spacing={0} buttonStyle="borderless">
                <Button action={() => enterPrefix(p)} buttonStyle="borderless">
                  <Image systemName="arrow.right.circle" font={17} foregroundStyle={HUE_SKY} />
                </Button>
              </HStack>
            </HStack>
          ))}
        </Section>
      ) : null}

      <Section title={`对象 (${objects.length}${truncated ? "+" : ""})`}>
        {loading ? (
          <HStack spacing={10}>
            <LoadingIcon />
            <Text foregroundStyle={TEXT_SECONDARY}>加载对象列表…</Text>
          </HStack>
        ) : objects.length === 0 ? (
          emptyRow({ text: prefix ? "此前缀下暂无对象" : "桶为空，可点右上角 + 上传", systemName: "doc" })
        ) : (
          objects.map(obj => {
            const isOpen = expandedKey === obj.key
            const isLoadingVal = !!loadingPreview[obj.key]
            const modified = formatDate(obj.uploaded || obj.last_modified)

            return (
              <VStack key={obj.key} alignment="leading" spacing={8}>
                <HStack spacing={12} alignment="center">
                  {iconBadge({
                    systemName: isOpen ? "doc.text.fill" : "doc.fill",
                    color: HUE_SKY,
                    size: 28,
                    font: 13,
                  })}
                  <VStack alignment="leading" spacing={3}>
                    <HStack spacing={6} alignment="center">
                      <Text fontWeight="semibold" font={14} lineLimit={1}>
                        {truncate(obj.key, 38)}
                      </Text>
                      {statusBadge(formatBytes(obj.size), HUE_SKY)}
                    </HStack>
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      {modified ? `更新于 ${modified}` : "R2 对象"}
                    </Text>
                  </VStack>
                  <Spacer />
                  <HStack spacing={12} buttonStyle="borderless">
                    <Button
                      action={() => handleCopy(obj.key)}
                      buttonStyle="borderless"
                    >
                      <Image systemName="link" font={15} foregroundStyle={TEXT_SECONDARY} />
                    </Button>
                    <Button
                      action={() => togglePreview(obj)}
                      buttonStyle="borderless"
                    >
                      <Image
                        systemName={isOpen ? "eye.slash" : "eye"}
                        font={16}
                        foregroundStyle={LINK}
                      />
                    </Button>
                    <Button
                      role="destructive"
                      action={() => requestDelete(obj.key)}
                      buttonStyle="borderless"
                    >
                      <Image systemName="trash" font={16} foregroundStyle={DANGER_STRONG} />
                    </Button>
                  </HStack>
                </HStack>

                {isOpen ? (
                  <VStack alignment="leading" spacing={8}>
                    {isLoadingVal ? (
                      <Text font={12} foregroundStyle={TEXT_SECONDARY}>读取内容…</Text>
                    ) : previewCache[obj.key] === undefined && !isLikelyTextKey(obj.key, obj.size) ? (
                      <Text font={12} foregroundStyle={TEXT_SECONDARY}>
                        未预览二进制/大文件内容
                      </Text>
                    ) : (
                      <R2ObjectBodyEditor
                        key={obj.key}
                        objectKey={obj.key}
                        initialBody={previewCache[obj.key] ?? ""}
                        saving={saving}
                        onCopy={text => void handleCopy(text)}
                        onSave={(key, body) => void handleSaveObject(key, body)}
                      />
                    )}
                  </VStack>
                ) : null}
              </VStack>
            )
          })
        )}

        {truncated && !loading ? (
          <Button
            title={loadingMore ? "加载中…" : "加载更多"}
            action={() => load(false)}
          />
        ) : null}
      </Section>

    </List>
  )
}
