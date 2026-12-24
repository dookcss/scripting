import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  createPagesProject, deletePagesProject, getCachedPagesProjects, listPagesProjects,
  type PagesProject,
} from "../API"
import {
  BRAND, HUE_ORANGE, LINK, SUCCESS,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { formatDateCompact, listLoading, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader, FormHint } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { PagesDetailView } from "./PagesDetailView"
import { glassListProps } from "./glass"
import { getPagesDeploymentStatus, getPagesStatusDisplay } from "./pagesDeploymentStatus"

function pagesHost(subdomain?: string, fallbackName?: string): string {
  const raw = (subdomain || fallbackName || "").trim().replace(/\.$/, "")
  if (!raw) return ""
  return raw.endsWith(".pages.dev") ? raw : `${raw}.pages.dev`
}

function projectUrl(p: PagesProject): string {
  const host = pagesHost(p.subdomain, p.name)
  if (host) return `https://${host}`
  const domains = p.domains ?? []
  if (domains.length > 0) return `https://${domains[0]}`
  return p.latest_deployment?.url || p.canonical_deployment?.url || ""
}

function isValidPagesProjectName(name: string): boolean {
  return /^[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?$/.test(name)
}

export function PagesView(): VirtualNode {
  const [projects, setProjects] = useState<PagesProject[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState("")
  const [newBranch, setNewBranch] = useState("main")

  const [pendingDelete, setPendingDelete] = useState<PagesProject | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const [selectedProject, setSelectedProject] = useState<string | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openProject(name: string) {
    setRouteKey(k => k + 1)
    setSelectedProject(name)
  }

  async function load(silent = false) {
    let hasShownData = projects.length > 0
    if (!silent && !hasShownData) {
      const cached = await getCachedPagesProjects()
      if (cached && cached.length > 0) {
        cached.sort((a, b) => a.name.localeCompare(b.name))
        setProjects(cached)
        setLoading(false)
        hasShownData = true
      } else {
        setLoading(true)
      }
    }
    if (hasShownData || silent) {
      setRefreshing(true)
    }
    setStatus("")
    try {
      const list = await listPagesProjects(silent ? { force: true } : undefined)
      list.sort((a, b) => a.name.localeCompare(b.name))
      setProjects(list)
    } catch (e) {
      if (!hasShownData) {
        setStatusType("error")
        setStatus(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  if (loading && projects.length === 0 && !status) {
    return listLoading({
      text: "加载 Pages 项目…",
      navigationTitle: "Pages",
    })
  }

  async function handleCreate() {
    const name = newName.trim().toLowerCase()
    if (!name) {
      setStatusType("error")
      setStatus("请输入项目名称")
      return
    }
    if (!isValidPagesProjectName(name)) {
      setStatusType("error")
      setStatus("项目名需 1–58 个小写字母/数字/连字符，且不能以连字符开头或结尾")
      return
    }

    setLoading(true)
    try {
      await createPagesProject({
        name,
        production_branch: newBranch.trim() || "main",
      })
      setShowCreate(false)
      setNewName("")
      setNewBranch("main")
      setStatusType("success")
      setStatus(`已创建 Pages 项目：${name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function requestDelete(p: PagesProject) {
    setPendingDelete(p)
    setShowDeleteConfirm(true)
  }

  async function performDelete() {
    const p = pendingDelete
    setShowDeleteConfirm(false)
    setPendingDelete(null)
    if (!p) return
    setLoading(true)
    try {
      await deletePagesProject(p.name)
      setStatusType("success")
      setStatus(`已删除项目：${p.name}`)
      await load(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy(url: string) {
    if (!url) {
      setStatusType("error")
      setStatus("无可复制链接")
      return
    }
    try {
      await Pasteboard.setString(url)
      setStatusType("success")
      setStatus("链接已复制")
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  const readyProjects = projects.filter(project =>
    getPagesDeploymentStatus(project.latest_deployment ?? project.canonical_deployment) === "success"
  ).length

  return (
    <List
      navigationTitle="Pages"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedProject ? (
          <PagesDetailView key={routeKey} projectName={selectedProject} />
        ) : (
          <VStack />
        ),
        isPresented: selectedProject !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedProject(null)
        },
      }}
      confirmationDialog={{
        title: "确认删除项目",
        titleVisibility: "visible",
        isPresented: showDeleteConfirm,
        onChanged: (v: boolean) => {
          setShowDeleteConfirm(v)
          if (!v) setPendingDelete(null)
        },
        message: (
          <Text>
            {pendingDelete
              ? `将永久删除 Pages 项目「${pendingDelete.name}」及其部署记录。\n此操作不可撤销。`
              : "确认删除该 Pages 项目？"}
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
                setShowCreate(!showCreate)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={BRAND}
              />
            </Button>
            <Button action={() => void load(true)} buttonStyle="borderless">
              {refreshing ? (
                <LoadingIcon />
              ) : (
                <Image systemName="arrow.clockwise" font={17} foregroundStyle={BRAND} />
              )}
            </Button>
          </HStack>
        ),
      }}
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "Pages 项目",
            value: String(projects.length),
            sublabel: "静态站点与全栈应用",
            systemName: "doc.richtext.fill",
            color: HUE_ORANGE,
          })}
          {kpiTile({
            label: "线上就绪",
            value: String(readyProjects),
            sublabel: "最新部署成功项目",
            systemName: "checkmark.circle.fill",
            color: SUCCESS,
          })}
        </HStack>
      </Section>

      {showCreate ? (
        <Section
          header={<FormGroupHeader title="新建 Pages 项目" />}
          footer={
            <FormHint text="名称须为小写（输入大写会自动转换）。创建后可通过本页上传目录、wrangler pages deploy 或 Git 集成部署。" />
          }
        >
          <FormField
            label="项目名称"
            value={newName}
            onChanged={setNewName}
            prompt="my-site"
            mono
          />
          <FormField
            label="生产分支"
            value={newBranch}
            onChanged={setNewBranch}
            prompt="main"
            mono
          />
          <FormActions
            submitTitle="创建项目"
            onSubmit={handleCreate}
            onCancel={() => setShowCreate(false)}
            systemName="plus.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`全部项目 (${projects.length})`}>
        {projects.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "doc.richtext",
              title: "暂无 Pages 项目",
              subtitle: "点击右上角 + 创建你的第一个静态站点",
            })}
          </VStack>
        ) : (
          projects.map(p => {
            const latest = p.latest_deployment ?? p.canonical_deployment
            const display = getPagesStatusDisplay(getPagesDeploymentStatus(latest))
            const url = projectUrl(p)
            const sourceType = p.source?.type || (p.source ? "git" : "direct")
            const sourceLabel = sourceType === "github" || sourceType === "gitlab" ? sourceType : "直接上传"
            const metaText = latest?.created_on
              ? `${sourceLabel} · ${formatDateCompact(latest.created_on)}`
              : sourceLabel

            return (
              <VStack
                key={p.name}
                {...BENTO_ROW_PROPS}
                trailingSwipeActions={{
                  allowsFullSwipe: false,
                  actions: [
                    <Button
                      title="删除"
                      role="destructive"
                      systemImage="trash"
                      action={() => requestDelete(p)}
                    />,
                  ],
                }}
              >
                {bentoListCard({
                  systemName: "doc.richtext.fill",
                  color: HUE_ORANGE,
                  title: p.name,
                  badges: statusBadge(display.label, display.color),
                  subtitle: url || p.subdomain || "尚未部署",
                  meta: metaText,
                  trailing: (
                    <HStack spacing={10} buttonStyle="borderless">
                      <Button action={() => handleCopy(url)} buttonStyle="borderless">
                        <Image systemName="doc.on.doc" font={15} foregroundStyle={LINK} />
                      </Button>
                    </HStack>
                  ),
                  showChevron: true,
                  onPress: () => openProject(p.name),
                })}
              </VStack>
            )
          })
        )}
      </Section>
    </List>
  )
}
