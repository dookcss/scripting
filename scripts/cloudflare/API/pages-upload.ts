import { fetch } from "scripting"
import { BASE, CFError, cfRequest, getConfig, safeJson } from "./client"
import type { PagesDeployment } from "./pages"

const MAX_FILE_COUNT = 20_000
const MAX_FILE_SIZE = 25 * 1024 * 1024
const MAX_BATCH_SIZE = 8 * 1024 * 1024

export interface PagesUploadProgress {
  phase: "scanning" | "checking" | "uploading" | "deploying"
  completed: number
  total: number
}

type Asset = {
  filePath: string
  path: string
  type: string
  size: number
  hash: string
}

function relativePath(root: string, path: string): string {
  const normalizedRoot = root.replace(/\\/g, "/").replace(/\/+$/, "")
  const normalizedPath = path.replace(/\\/g, "/")
  return normalizedPath.startsWith(`${normalizedRoot}/`)
    ? normalizedPath.slice(normalizedRoot.length + 1)
    : normalizedPath.replace(/^\/+/, "")
}

function isIgnored(path: string): boolean {
  const parts = path.split("/")
  return path === ".DS_Store" || parts.includes(".git") || parts.includes("node_modules") || parts.includes(".wrangler")
}

function resolveDirectoryItem(directory: string, item: string): string {
  const normalizedDirectory = directory.replace(/\\/g, "/").replace(/\/+$/, "")
  const normalizedItem = item.replace(/\\/g, "/")
  return normalizedItem === normalizedDirectory || normalizedItem.startsWith(`${normalizedDirectory}/`)
    ? normalizedItem
    : `${normalizedDirectory}/${normalizedItem.replace(/^\/+/, "")}`
}

async function request<T>(path: string, jwt: string, body: unknown): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const json = await safeJson(response)
  if (!response.ok || json?.success === false) {
    throw new CFError(json?.errors?.map((e: any) => e.message).join("; ") ?? `HTTP ${response.status}`, response.status, json?.errors ?? [])
  }
  return (json?.result ?? json) as T
}

async function deploy(projectName: string, manifest: Record<string, string>): Promise<PagesDeployment> {
  const config = await getConfig()
  const boundary = `----ScriptingPages${Date.now().toString(16)}`
  const body = `--${boundary}\r\nContent-Disposition: form-data; name="manifest"\r\n\r\n${JSON.stringify(manifest)}\r\n--${boundary}--\r\n`
  const response = await fetch(`${BASE}/accounts/${config.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiToken}`, "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body,
  })
  const json = await safeJson(response)
  if (!response.ok || json?.success === false) {
    throw new CFError(json?.errors?.map((e: any) => e.message).join("; ") ?? `HTTP ${response.status}`, response.status, json?.errors ?? [])
  }
  return json.result as PagesDeployment
}

export async function uploadPagesDirectory(projectName: string, directory: string, onProgress?: (value: PagesUploadProgress) => void): Promise<PagesDeployment> {
  if (!(await FileManager.isDirectory(directory))) throw new CFError("请选择有效的构建目录", 0, [])
  onProgress?.({ phase: "scanning", completed: 0, total: 0 })
  const assets: Asset[] = []

  async function scan(currentDirectory: string): Promise<void> {
    for (const item of await FileManager.readDirectory(currentDirectory)) {
      const itemPath = resolveDirectoryItem(currentDirectory, item)
      const path = relativePath(directory, itemPath)
      if (!path || isIgnored(path)) continue

      if (await FileManager.isDirectory(itemPath)) {
        await scan(itemPath)
        continue
      }
      if (!(await FileManager.isFile(itemPath))) continue

      if (FileManager.isFileStoredIniCloud(itemPath) && !FileManager.isiCloudFileDownloaded(itemPath)) {
        const downloaded = await FileManager.downloadFileFromiCloud(itemPath)
        if (!downloaded) throw new CFError(`无法下载 iCloud 文件：${path}`, 0, [])
      }
      const data = await FileManager.readAsData(itemPath)
      if (data.size > MAX_FILE_SIZE) throw new CFError(`文件超过 25 MiB：${path}`, 0, [])
      assets.push({
        filePath: itemPath,
        path,
        type: FileManager.mimeType(itemPath) || "application/octet-stream",
        size: data.size,
        hash: Crypto.md5(data).toHexString(),
      })
      onProgress?.({ phase: "scanning", completed: assets.length, total: assets.length })
      if (assets.length > MAX_FILE_COUNT) throw new CFError("单次部署最多支持 20,000 个文件", 0, [])
    }
  }

  await scan(directory)
  if (!assets.length) {
    throw new CFError("目录中没有可部署文件。请确认直接选择了包含 index.html 的文件夹，而不是 ZIP 文件。", 0, [])
  }

  const config = await getConfig()
  const token = await cfRequest<{ jwt?: string }>("GET", `/accounts/${config.accountId}/pages/projects/${encodeURIComponent(projectName)}/upload-token`)
  if (!token?.jwt) throw new CFError("无法获取 Pages 临时上传令牌，请检查 Pages 编辑权限", 0, [])

  onProgress?.({ phase: "checking", completed: 0, total: assets.length })
  const missing = new Set(await request<string[]>("/pages/assets/check-missing", token.jwt, { hashes: assets.map(a => a.hash) }))
  const pending = assets.filter(a => missing.has(a.hash))
  let completed = assets.length - pending.length
  onProgress?.({ phase: "uploading", completed, total: assets.length })
  let batch: Asset[] = []
  let bytes = 0
  const flush = async () => {
    if (!batch.length) return
    await request(
      "/pages/assets/upload",
      token.jwt!,
      await Promise.all(batch.map(async a => ({
        key: a.hash,
        value: (await FileManager.readAsData(a.filePath)).toBase64String(),
        metadata: { contentType: a.type },
        base64: true,
      }))),
    )
    completed += batch.length
    onProgress?.({ phase: "uploading", completed, total: assets.length })
    batch = []; bytes = 0
  }
  for (const asset of pending) {
    const size = Math.ceil(asset.size * 4 / 3)
    if (batch.length && bytes + size > MAX_BATCH_SIZE) await flush()
    batch.push(asset); bytes += size
  }
  await flush()
  await request("/pages/assets/upsert-hashes", token.jwt, { hashes: assets.map(a => a.hash) })
  const manifest = Object.fromEntries(assets.map(a => [`/${a.path}`, a.hash]))
  onProgress?.({ phase: "deploying", completed: assets.length, total: assets.length })
  return deploy(projectName, manifest)
}
