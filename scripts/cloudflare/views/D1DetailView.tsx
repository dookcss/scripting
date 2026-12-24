import {
  List, Text, TextField, Button, Section, HStack, VStack, Image, Spacer,
  useCallback, useEffect, useRef, useState,
  type VirtualNode,
} from "scripting"
import { LoadingIcon } from "./LoadingIcon"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, detailBannerCard, kpiTile } from "./BentoKit"
import {
  emptyRow, listLoading, shortId, statusBar, tagBadge, iconBadge,
} from "./DetailKit"
import {
  getD1Database, listD1Tables, queryD1,
  type D1Database, type D1TableInfo, type D1QueryResult,
} from "../API"
import { formatBytes } from "../core/usageLimits"
import {
  HUE_PURPLE, INFO, LINK, SUCCESS, TEXT_SECONDARY,
} from "../core/theme"
import { glassListProps } from "./glass"

function shortCell(v: any, max = 40): string {
  if (v === null || v === undefined) return "NULL"
  const s = typeof v === "object" ? JSON.stringify(v) : String(v)
  if (s.length <= max) return s
  return s.slice(0, max - 1) + "…"
}

function metaLine(r: D1QueryResult): string {
  const m = r.meta
  if (!m) return `${r.results.length} 行`
  const parts = [
    `${r.results.length} 行`,
    m.duration != null ? `${m.duration.toFixed?.(2) ?? m.duration} ms` : null,
    m.rows_read != null ? `读 ${m.rows_read}` : null,
    m.rows_written != null ? `写 ${m.rows_written}` : null,
    m.changes != null ? `变更 ${m.changes}` : null,
  ]
  return parts.filter(Boolean).join(" · ")
}

function D1QueryResultsSection(props: {
  queryResults: D1QueryResult[]
  onCopy: (text: string) => void
}): VirtualNode {
  const { queryResults, onCopy } = props
  if (queryResults.length === 0) return <VStack />
  return (
    <Section title={`查询结果 (${queryResults.length} 批)`}>
      {queryResults.map((batch, bi) => {
        const cols =
          batch.results.length > 0
            ? Object.keys(batch.results[0]!)
            : []
        const showRows = batch.results.slice(0, 30)

        return (
          <VStack key={bi} alignment="leading" spacing={6}>
            <HStack spacing={8}>
              <Image systemName="tablecells" font={13} foregroundStyle={SUCCESS} />
              <Text font={12} fontWeight="semibold" foregroundStyle="label">
                批次 {bi + 1}
              </Text>
              <Spacer />
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {metaLine(batch)}
              </Text>
            </HStack>

            {cols.length > 0 ? (
              <Text font={10} foregroundStyle={TEXT_SECONDARY}>
                列: {cols.join(", ")}
              </Text>
            ) : (
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>无返回行</Text>
            )}

            {showRows.map((row, ri) => (
              <VStack key={ri} alignment="leading" spacing={2}>
                <Text font={11} fontWeight="medium" foregroundStyle={TEXT_SECONDARY}>
                  #{ri + 1}
                </Text>
                {cols.map(c => (
                  <HStack key={c} spacing={6}>
                    <Text font={11} foregroundStyle={TEXT_SECONDARY} fontWeight="medium">
                      {c}
                    </Text>
                    <Text font={11}>{shortCell(row[c], 60)}</Text>
                  </HStack>
                ))}
              </VStack>
            ))}

            {batch.results.length > 30 ? (
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                仅显示前 30 行，共 {batch.results.length} 行
              </Text>
            ) : null}

            <HStack spacing={0} buttonStyle="borderless">
              <Button
                action={() =>
                  onCopy(JSON.stringify(batch.results, null, 2))
                }
                buttonStyle="borderless"
              >
                <Image systemName="doc.on.doc" font={16} foregroundStyle={INFO} />
              </Button>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}> 复制 JSON</Text>
            </HStack>
          </VStack>
        )
      })}
    </Section>
  )
}

export function D1DetailView(props: {
  databaseId: string
  databaseName: string
}): VirtualNode {
  const { databaseId, databaseName } = props

  const [info, setInfo] = useState<D1Database | null>(null)
  const [tables, setTables] = useState<D1TableInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [sql, setSql] = useState("SELECT name FROM sqlite_master WHERE type='table';")
  const [running, setRunning] = useState(false)
  const [queryResults, setQueryResults] = useState<D1QueryResult[]>([])
  const [showConsole, setShowConsole] = useState(true)

  const [previewTable, setPreviewTable] = useState<string | null>(null)
  const [previewRows, setPreviewRows] = useState<Record<string, any>[]>([])
  const [previewMeta, setPreviewMeta] = useState("")
  const [loadingPreview, setLoadingPreview] = useState(false)

  async function load() {
    setLoading(true)
    setStatus("")
    try {
      const [detail, tableList] = await Promise.all([
        getD1Database(databaseId).catch(() => null),
        listD1Tables(databaseId),
      ])
      if (detail) setInfo(detail)
      setTables(tableList)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function handleRunSql() {
    const q = sql.trim()
    if (!q) {
      setStatusType("error")
      setStatus("请输入 SQL")
      return
    }
    setRunning(true)
    setStatus("")
    setPreviewTable(null)
    try {
      const res = await queryD1(databaseId, q)
      setQueryResults(res)
      const totalRows = res.reduce((n, b) => n + (b.results?.length ?? 0), 0)
      setStatusType("success")
      setStatus(`查询完成 · ${res.length} 批 · 共 ${totalRows} 行结果`)
      if (/\b(create|drop|alter)\b/i.test(q)) {
        await listD1Tables(databaseId).then(setTables).catch(() => {})
      }
    } catch (e) {
      setQueryResults([])
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(false)
    }
  }

  async function handlePreviewTable(name: string) {
    if (previewTable === name) {
      setPreviewTable(null)
      setPreviewRows([])
      setPreviewMeta("")
      return
    }
    setPreviewTable(name)
    setLoadingPreview(true)
    setQueryResults([])
    setStatus("")
    try {
      const safe = name.replace(/"/g, '""')
      const res = await queryD1(databaseId, `SELECT * FROM "${safe}" LIMIT 50;`)
      const batch = res[0]
      setPreviewRows(batch?.results ?? [])
      setPreviewMeta(batch ? metaLine(batch) : "")
      setStatusType("info")
      setStatus(`预览表 ${name}（最多 50 行）`)
    } catch (e) {
      setPreviewRows([])
      setPreviewMeta("")
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingPreview(false)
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

  function setQuickSql(q: string) {
    setSql(q)
    setShowConsole(true)
  }

  const copyRef = useRef(handleCopy)
  copyRef.current = handleCopy
  const stableCopy = useCallback((text: string) => {
    void copyRef.current(text)
  }, [])

  const displayInfo = info ?? {
    uuid: databaseId,
    name: databaseName,
  }

  if (loading && tables.length === 0 && !info && !status) {
    return listLoading({ text: "加载 D1 数据库详情…", navigationTitle: databaseName })
  }

  return (
    <List
      navigationTitle={databaseName}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={load}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => setShowConsole(!showConsole)}
              buttonStyle="borderless"
            >
              <Image
                systemName={showConsole ? "chevron.up.circle" : "terminal"}
                font={17}
                foregroundStyle={SUCCESS}
              />
            </Button>
            <Button title="刷新" action={load} />
          </HStack>
        ),
      }}
    >
      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: "cylinder.split.1x2",
            color: SUCCESS,
            subtitle: "边缘 Serverless SQLite 数据库",
            chips: [
              { text: `${displayInfo.num_tables ?? tables.length} 张表`, color: SUCCESS },
              { text: `体积 ${formatBytes(displayInfo.file_size)}`, color: INFO },
            ],
            idLabel: "数据库 ID",
            idValue: shortId(databaseId, 6),
            onCopyId: () => handleCopy(databaseId),
          })}
        </VStack>
      </Section>

      <Section title="数据库概览">
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "数据表",
            value: `${displayInfo.num_tables ?? tables.length} 张`,
            sublabel: "本地架构",
            systemName: "tablecells",
            color: SUCCESS,
          })}
          {kpiTile({
            label: "存储占用",
            value: formatBytes(displayInfo.file_size),
            sublabel: "磁盘空间",
            systemName: "internaldrive",
            color: INFO,
          })}
          {kpiTile({
            label: "数据库 ID",
            value: shortId(databaseId, 5),
            sublabel: "轻点复制",
            systemName: "number",
            color: LINK,
            action: () => handleCopy(databaseId),
          })}
        </HStack>
      </Section>

      {showConsole ? (
        <Section title="SQL 控制台">
          <TextField
            title="SQL"
            value={sql}
            onChanged={setSql}
            prompt="输入 SQL 语句…"
            axis="vertical"
            lineLimit={{ min: 3, max: 10 }}
          />

          <HStack spacing={8} buttonStyle="borderless">
            <Button
              action={() =>
                setQuickSql(
                  "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%';"
                )
              }
              buttonStyle="borderless"
            >
              <HStack
                padding={{ top: 4, bottom: 4, leading: 8, trailing: 8 }}
                background={{ style: "rgba(59, 130, 246, 0.12)", shape: "capsule" }}
              >
                <Text font={11} fontWeight="medium" foregroundStyle={INFO}>查所有表</Text>
              </HStack>
            </Button>
            {tables.length > 0 ? (
              <Button
                action={() =>
                  setQuickSql(
                    `SELECT * FROM "${tables[0]!.name.replace(/"/g, '""')}" LIMIT 20;`
                  )
                }
                buttonStyle="borderless"
              >
                <HStack
                  padding={{ top: 4, bottom: 4, leading: 8, trailing: 8 }}
                  background={{ style: "rgba(16, 185, 129, 0.12)", shape: "capsule" }}
                >
                  <Text font={11} fontWeight="medium" foregroundStyle={SUCCESS}>
                    {`查 ${tables[0]!.name} 20条`}
                  </Text>
                </HStack>
              </Button>
            ) : null}
            <Spacer />
          </HStack>
          <HStack spacing={16} buttonStyle="borderless">
            <Button
              title={running ? "执行中…" : "执行 SQL"}
              action={handleRunSql}
            />
            <Spacer />
            <HStack spacing={14} buttonStyle="borderless">
              <Button
                action={() => handleCopy(sql)}
                buttonStyle="borderless"
              >
                <Image systemName="doc.on.doc" font={17} foregroundStyle={TEXT_SECONDARY} />
              </Button>
            </HStack>
          </HStack>
        </Section>
      ) : null}

      {queryResults.length > 0 ? (
        <D1QueryResultsSection queryResults={queryResults} onCopy={stableCopy} />
      ) : null}

      <Section title={`表与视图 (${tables.length})`}>
        {loading ? (
          <HStack spacing={10}>
            <LoadingIcon />
            <Text foregroundStyle={TEXT_SECONDARY}>加载表结构…</Text>
          </HStack>
        ) : tables.length === 0 ? (
          emptyRow({ text: "暂无用户表，可在 SQL 控制台创建", systemName: "tablecells" })
        ) : (
          tables.map(t => {
            const open = previewTable === t.name
            return (
              <VStack key={t.name} alignment="leading" spacing={8}>
                <HStack spacing={12} alignment="center">
                  {iconBadge({
                    systemName: t.type === "view" ? "eye" : "tablecells.fill",
                    color: t.type === "view" ? HUE_PURPLE : SUCCESS,
                  })}
                  <VStack alignment="leading" spacing={3}>
                    <HStack spacing={6} alignment="center">
                      <Text fontWeight="semibold" font={14}>{t.name}</Text>
                      {tagBadge(t.type === "view" ? "VIEW" : "TABLE", t.type === "view" ? HUE_PURPLE : SUCCESS, { minWidth: 44 })}
                    </HStack>
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      {t.type === "view" ? "边缘视图" : "物理数据表"}
                    </Text>
                  </VStack>
                  <Spacer />
                  <HStack spacing={12} buttonStyle="borderless">
                    <Button
                      action={() =>
                        setQuickSql(`SELECT * FROM "${t.name.replace(/"/g, "\"\"")}" LIMIT 50;`)
                      }
                      buttonStyle="borderless"
                    >
                      <Image systemName="terminal" font={16} foregroundStyle={INFO} />
                    </Button>
                    <Button
                      action={() => handlePreviewTable(t.name)}
                      buttonStyle="borderless"
                    >
                      <Image
                        systemName={open ? "eye.slash" : "eye"}
                        font={17}
                        foregroundStyle={LINK}
                      />
                    </Button>
                  </HStack>
                </HStack>

                {open ? (
                  <VStack alignment="leading" spacing={6}>
                    {loadingPreview ? (
                      <Text font={12} foregroundStyle={TEXT_SECONDARY}>加载预览…</Text>
                    ) : previewRows.length === 0 ? (
                      <Text font={12} foregroundStyle={TEXT_SECONDARY}>空表或无数据</Text>
                    ) : (
                      <>
                        <Text font={11} foregroundStyle={TEXT_SECONDARY}>{previewMeta}</Text>
                        {previewRows.slice(0, 20).map((row, ri) => {
                          const cols = Object.keys(row)
                          return (
                            <VStack key={ri} alignment="leading" spacing={2}>
                              <Text font={11} fontWeight="medium" foregroundStyle={TEXT_SECONDARY}>
                                行 {ri + 1}
                              </Text>
                              {cols.map(c => (
                                <HStack key={c} spacing={6}>
                                  <Text font={11} foregroundStyle={TEXT_SECONDARY}>{c}</Text>
                                  <Text font={11}>{shortCell(row[c], 48)}</Text>
                                </HStack>
                              ))}
                            </VStack>
                          )
                        })}
                        {previewRows.length > 20 ? (
                          <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                            仅显示前 20 行
                          </Text>
                        ) : null}
                      </>
                    )}
                  </VStack>
                ) : null}
              </VStack>
            )
          })
        )}
      </Section>

    </List>
  )
}
