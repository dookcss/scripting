import { api, isRouteUnsupportedError, unwrapList } from "./client"

export type ConfigFile = {
  title: string
  value: string
}

export async function listConfigFiles(): Promise<ConfigFile[]> {
  const data = await api<ConfigFile[] | { data?: ConfigFile[] }>("/configs/files")
  return unwrapList(data)
}

export async function listSampleFiles(): Promise<ConfigFile[]> {
  try {
    const data = await api<ConfigFile[] | { data?: ConfigFile[] }>("/configs/samples")
    return unwrapList(data)
  } catch (e) {
    if (!isRouteUnsupportedError(e)) throw e
    const data = await api<ConfigFile[] | { data?: ConfigFile[] }>("/configs/sample")
    return unwrapList(data)
  }
}

export async function getConfigFileContent(nameOrPath: string): Promise<string> {
  const q = new URLSearchParams({ path: nameOrPath })
  const data = await api<string | { content?: string; data?: string } | null>(
    `/configs/detail?${q.toString()}`,
  )
  if (typeof data === "string") return data
  if (data && typeof data === "object") {
    if (typeof data.content === "string") return data.content
    if (typeof data.data === "string") return data.data
  }
  return data == null ? "" : String(data)
}

export async function saveConfigFile(name: string, content: string): Promise<void> {
  await api("/configs/save", { method: "POST", body: { name, content } })
}
