import { FormData } from "scripting"
import { api, apiFormData, unwrapList } from "./client"
import type { ScriptFile } from "./types"
import { sortScriptFiles } from "../utils/helpers"

export async function getScriptContent(file: string, path: string): Promise<string> {
  const q = new URLSearchParams({ file, path })
  const data = await api<string | { content?: string; data?: string } | null>(
    `/scripts/detail?${q.toString()}`,
  )
  if (typeof data === "string") return data
  if (data && typeof data === "object") {
    if (typeof data.content === "string") return data.content
    if (typeof data.data === "string") return data.data
  }
  return ""
}

function fileNameOf(filePath: string): string {
  const cleaned = filePath.replace(/\\/g, "/")
  const idx = cleaned.lastIndexOf("/")
  return idx >= 0 ? cleaned.slice(idx + 1) : cleaned
}

export async function uploadScript(
  localPath: string,
  remotePath = "",
  filename?: string,
): Promise<void> {
  if (FileManager.isFileStoredIniCloud(localPath) && !FileManager.isiCloudFileDownloaded(localPath)) {
    const ok = await FileManager.downloadFileFromiCloud(localPath)
    if (!ok) throw new Error("iCloud 文件下载失败，请稍后重试")
  }

  const name = (filename?.trim() || fileNameOf(localPath)).trim()
  if (!name) throw new Error("无法识别文件名")

  const data = await FileManager.readAsData(localPath)
  if (!data) throw new Error(`${name} 读取失败`)

  const mime = FileManager.mimeType(localPath) || "application/octet-stream"
  await apiFormData("/scripts", () => {
    const form = new FormData()
    form.append("filename", name)
    form.append("path", remotePath || "")
    form.append("file", data, mime, name)
    return form
  })
}

export async function uploadScripts(
  localPaths: string[],
  remotePath = "",
): Promise<{ ok: string[]; fail: Array<{ name: string; error: string }> }> {
  const ok: string[] = []
  const fail: Array<{ name: string; error: string }> = []
  for (const localPath of localPaths) {
    const name = fileNameOf(localPath)
    try {
      await uploadScript(localPath, remotePath, name)
      ok.push(name)
    } catch (e) {
      fail.push({
        name,
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }
  return { ok, fail }
}

export async function listScriptFiles(path = ""): Promise<ScriptFile[]> {
  const q = new URLSearchParams({ path })
  const res = await api<ScriptFile[] | { data?: ScriptFile[] }>(`/scripts?${q.toString()}`)
  return sortScriptFiles(unwrapList(res))
}

export async function deleteScript(path: string, filename: string): Promise<void> {
  await api("/scripts", { method: "DELETE", body: { path, filename } })
}

export async function createScript(
  path: string,
  filename: string,
  content = "",
): Promise<void> {
  await api("/scripts", { method: "POST", body: { path, filename, content } })
}

export async function createDirectory(path: string, directory: string): Promise<void> {
  await api("/scripts", { method: "POST", body: { path, directory } })
}

export async function saveScriptContent(
  filename: string,
  path: string,
  content: string,
): Promise<void> {
  await api("/scripts", { method: "PUT", body: { filename, path, content } })
}

const RUNNERS = new Set([
  "task",
  "node",
  "ts-node",
  "tsx",
  "bun",
  "python",
  "python3",
  "bash",
  "sh",
  "zsh",
  "deno",
  "npx",
  "ql",
  "env",
  "timeout",
])

const VERSIONED_RUNNER_RE = /^(?:python|node)\d+(?:\.\d+)*$/i
const ENV_ASSIGN_RE = /^[A-Za-z_][A-Za-z0-9_]*=/

function tokenizeCommand(command: string): string[] {
  const tokens: string[] = []
  const re = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(command)) !== null) {
    if (m[1] !== undefined) tokens.push(m[1].replace(/\\(["\\])/g, "$1"))
    else if (m[2] !== undefined) tokens.push(m[2])
    else if (m[3] !== undefined) tokens.push(m[3])
  }
  return tokens
}

export function formatTaskCommand(path: string, filename: string): string {
  const relPath = path ? `${path}/${filename}` : filename
  if (/\s/.test(relPath)) {
    return `task "${relPath.replace(/(["\\])/g, "\\$1")}"`
  }
  return `task ${relPath}`
}

export function parseScriptFromCommand(command: string): { file: string; path: string } | null {
  const tokens = tokenizeCommand(command.trim())
  const candidate = tokens.find(t => {
    if (!t || t.startsWith("-")) return false
    if (ENV_ASSIGN_RE.test(t)) return false
    const base = t.split("/").pop() ?? t
    const lower = base.toLowerCase()
    if (RUNNERS.has(lower) || VERSIONED_RUNNER_RE.test(lower)) return false
    return /\.[A-Za-z][A-Za-z0-9]*$/.test(base)
  })
  if (!candidate) return null
  const normalized = candidate.replace(/\\/g, "/")
  const idx = normalized.lastIndexOf("/")
  if (idx < 0) return { file: normalized, path: "" }
  return { file: normalized.slice(idx + 1), path: normalized.slice(0, idx) }
}
