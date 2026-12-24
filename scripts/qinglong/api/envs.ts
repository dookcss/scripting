import { api, unwrapList } from "./client"
import type { CreateEnvBody, Env, UpdateEnvBody } from "./types"

export type EnvSearchOptions = {
  caseSensitive?: boolean
  exact?: boolean
}

export async function listEnvs(searchValue?: string): Promise<Env[]> {
  const q = searchValue?.trim()
    ? `?searchValue=${encodeURIComponent(searchValue.trim())}`
    : ""
  const data = await api<Env[] | { data?: Env[] }>(`/envs${q}`)
  return unwrapList(data)
}

function normalize(text: string, caseSensitive: boolean): string {
  return caseSensitive ? text : text.toLowerCase()
}

function fieldMatch(
  field: string | undefined | null,
  keyword: string,
  options: Required<EnvSearchOptions>,
): boolean {
  const raw = field ?? ""
  const hay = normalize(raw, options.caseSensitive)
  const needle = normalize(keyword, options.caseSensitive)
  if (!needle) return true
  return options.exact ? hay === needle : hay.includes(needle)
}

export function filterEnvs(
  items: Env[],
  keyword?: string,
  options: EnvSearchOptions = {},
): Env[] {
  const raw = keyword?.trim() ?? ""
  if (!raw) return items

  const opts: Required<EnvSearchOptions> = {
    caseSensitive: !!options.caseSensitive,
    exact: !!options.exact,
  }

  const tokens = raw.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return items

  return items.filter(item =>
    tokens.every(
      token =>
        fieldMatch(item.name, token, opts) ||
        fieldMatch(item.value, token, opts) ||
        fieldMatch(item.remarks, token, opts),
    ),
  )
}

export async function createEnv(body: CreateEnvBody): Promise<void> {
  await api("/envs", { method: "POST", body: [body] })
}

export async function updateEnv(body: UpdateEnvBody): Promise<Env> {
  return api<Env>("/envs", { method: "PUT", body })
}

export async function deleteEnvs(ids: number[]): Promise<void> {
  await api("/envs", { method: "DELETE", body: ids })
}

export async function enableEnv(id: number): Promise<void> {
  await api("/envs/enable", { method: "PUT", body: [id] })
}

export async function disableEnv(id: number): Promise<void> {
  await api("/envs/disable", { method: "PUT", body: [id] })
}

export function isEnvEnabled(env: Env): boolean {
  return env.status === 0
}
