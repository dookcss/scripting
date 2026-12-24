import { api, unwrapList } from "./client"
import { parseScriptFromCommand } from "./scripts"
import type { ScriptFile } from "./types"

async function fetchLogTree(): Promise<ScriptFile[]> {
  const data = await api<ScriptFile[] | { data?: ScriptFile[] }>("/logs")
  return unwrapList(data)
}

function findChildren(tree: ScriptFile[], key: string): ScriptFile[] | null {
  for (const node of tree) {
    if (node.key === key) return node.children ?? []
    if (node.children && node.children.length > 0) {
      const found = findChildren(node.children, key)
      if (found !== null) return found
    }
  }
  return null
}

export async function listLogFiles(path = ""): Promise<ScriptFile[]> {
  const tree = await fetchLogTree()
  if (!path) return tree
  return findChildren(tree, path) ?? []
}

export async function getLogContent(file: string, path: string): Promise<string> {
  const q = new URLSearchParams({ file, path })
  const data = await api<string | { content?: string; data?: string } | null>(
    `/logs/detail?${q.toString()}`,
  )
  if (typeof data === "string") return data
  if (data && typeof data === "object") {
    if (typeof data.content === "string") return data.content
    if (typeof data.data === "string") return data.data
  }
  return data == null ? "" : String(data)
}

export async function deleteLog(path: string, filename: string): Promise<void> {
  await api("/logs", { method: "DELETE", body: { path, filename } })
}

export function parseLogDirFromCron(cron: {
  log_name?: string | null
  log_path?: string | null
  command?: string
}): string {
  const logName = cron.log_name?.trim()
  if (logName === "/dev/null") return ""
  if (logName) {
    return logName
  }
  if (cron.log_path && cron.log_path.trim()) {
    const cleaned = cron.log_path.trim().replace(/\\/g, "/")
    if (cleaned === "/dev/null") return ""
    const idx = cleaned.lastIndexOf("/")
    if (idx > 0) return cleaned.slice(0, idx)
  }
  if (cron.command) {
    const target = parseScriptFromCommand(cron.command)
    if (target) {
      const full = target.path ? `${target.path}/${target.file}` : target.file
      const noExt = full.replace(/\.[^/.]+$/, "")
      return noExt.replace(/\//g, "_")
    }
  }
  return ""
}
