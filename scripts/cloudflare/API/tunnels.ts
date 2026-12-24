import { cfRequest, getConfig, isAuthError, mapAuthError } from "./client"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

export interface CFTunnel {
  id: string
  name: string
  created_at: string
  deleted_at: string | null
  status?: string
  conns_active_at?: string | null
  conns_inactive_at?: string | null
  tun_type?: string
  remote_config?: boolean
  connections?: CFTunnelConnection[]
}

export interface CFTunnelConnection {
  id: string
  colo_name: string
  is_pending_reconnect: boolean
  uuid: string
  opened_at: string
  origin_ip: string
}

export interface CFTunnelConfig {
  tunnel_id: string
  version: number
  config?: {
    ingress?: Array<{
      hostname?: string
      service?: string
      path?: string
    }>
  }
}

function mapTunnelAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare Tunnel 权限。" +
      "请在 API Token 中添加 Account → Cloudflare Tunnel：读取 / 编辑。",
  )
}

export async function getCachedTunnels(): Promise<CFTunnel[] | null> {
  return getCachedResourceList<CFTunnel>("tunnels")
}

export async function listTunnels(isDeleted = false, options?: { force?: boolean }): Promise<CFTunnel[]> {
  const fetchList = async () => {
    const cfg = await getConfig()
    try {
      return await cfRequest<CFTunnel[]>(
        "GET",
        `/accounts/${cfg.accountId}/tunnels?is_deleted=${isDeleted}`
      )
    } catch (e) {
      mapTunnelAuthError(e)
    }
  }
  if (isDeleted) return fetchList()
  return fetchCachedResourceList<CFTunnel>("tunnels", fetchList, options)
}

export async function getTunnel(tunnelId: string): Promise<CFTunnel> {
  const cfg = await getConfig()
  try {
    return await cfRequest<CFTunnel>(
      "GET",
      `/accounts/${cfg.accountId}/tunnels/${encodeURIComponent(tunnelId)}`
    )
  } catch (e) {
    mapTunnelAuthError(e)
  }
}

export async function createTunnel(name: string, configSrc: "cloudflare" | "local" = "cloudflare"): Promise<CFTunnel> {
  const cfg = await getConfig()
  try {
    const created = await cfRequest<CFTunnel>("POST", `/accounts/${cfg.accountId}/tunnels`, {
      name,
      config_src: configSrc,
    })
    invalidateResourceCache("tunnels")
    return created
  } catch (e) {
    mapTunnelAuthError(e)
  }
}

export async function deleteTunnel(tunnelId: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest("DELETE", `/accounts/${cfg.accountId}/tunnels/${encodeURIComponent(tunnelId)}`)
    invalidateResourceCache("tunnels")
  } catch (e) {
    mapTunnelAuthError(e)
  }
}

async function tunnelTokenFromPath(accountId: string, segment: string, tunnelId: string): Promise<string> {
  const res = await cfRequest<any>(
    "GET",
    `/accounts/${accountId}/${segment}/${encodeURIComponent(tunnelId)}/token`
  )
  if (typeof res === "string") return res
  if (res && typeof res.token === "string") return res.token
  if (typeof res === "object" && res !== null) return JSON.stringify(res)
  return String(res ?? "")
}

export async function getTunnelToken(tunnelId: string): Promise<string> {
  const cfg = await getConfig()
  try {
    try {
      return await tunnelTokenFromPath(cfg.accountId, "cfd_tunnel", tunnelId)
    } catch (primaryError) {
      try {
        return await tunnelTokenFromPath(cfg.accountId, "tunnels", tunnelId)
      } catch {

        throw primaryError
      }
    }
  } catch (e) {
    mapTunnelAuthError(e)
  }
}

export async function getTunnelConfiguration(tunnelId: string): Promise<CFTunnelConfig | null> {
  const cfg = await getConfig()
  try {
    return await cfRequest<CFTunnelConfig>("GET", `/accounts/${cfg.accountId}/cfd_tunnel/${encodeURIComponent(tunnelId)}/configurations`)
  } catch (primaryError) {
    try {
      return await cfRequest<CFTunnelConfig>("GET", `/accounts/${cfg.accountId}/tunnels/${encodeURIComponent(tunnelId)}/configurations`)
    } catch (e) {

      if (isAuthError(primaryError) && isAuthError(e)) mapTunnelAuthError(e)
      return null
    }
  }
}
