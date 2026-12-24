import { observeOperation, OperationLog } from "./operation-log"
import { CookieJar } from "./cookie"
import { gtk } from "./sec"
import { fetchPlaylistSongs } from "./api"
import { loadLiked, peekLikedError, setLiked } from "./liked"
import { describeProbe, probeFavoriteAuth } from "./favorite-probe"
import { describeMusicLogin, refreshMusicKey } from "./music-login"
import { captureClientIds, readLoginFields } from "./web-login"
import { createLogger } from "./logger"

const log = createLogger("diag")

const REQUIRED: Array<{ name: string; length: number }> = [
  { name: "uin", length: 10 },
  { name: "qm_keyst", length: 101 },
  { name: "qqmusic_key", length: 101 },
  { name: "euin", length: 16 },
  { name: "ptcz", length: 64 },
  { name: "ptui_loginuin", length: 10 },
  { name: "login_type", length: 1 },
  { name: "qlogin_uid", length: 32 },
  { name: "psrf_musickey_createtime", length: 10 },
  { name: "_tme_did", length: 45 },
  { name: "_tme_cid", length: 43 },
]

export interface FavoriteDiagnosis {
  hasLogin: boolean
  uin: string

  found: string[]

  missing: string[]

  mismatched: Array<{ name: string; actual: number; expected: number }>
  gtk: number

  dissid: string
  songCount: number

  sample: { name: string; mid: string; songId: number } | null
}

export const diagnoseFavorite = observeOperation("favorite-diagnose", "diagnoseFavorite", async function diagnoseFavorite(diagnostic: OperationLog, ): Promise<FavoriteDiagnosis> {
  const jar = CookieJar.load()

  if (jar.hasLogin() && (!jar.has("_tme_did") || !jar.has("_tme_cid"))) {
    await captureClientIds(jar)
  }

  const found: string[] = []
  const missing: string[] = []
  const mismatched: FavoriteDiagnosis["mismatched"] = []

  for (const item of REQUIRED) {
    const value = jar.get(item.name)
    if (value === undefined) {
      missing.push(item.name)
      continue
    }
    found.push(item.name)
    if (value.length !== item.length) {
      mismatched.push({ name: item.name, actual: value.length, expected: item.length })
    }
  }

  const keyst = jar.get("qm_keyst") || jar.get("qqmusic_key") || ""
  const snap = await loadLiked(true)

  let sample: FavoriteDiagnosis["sample"] = null
  if (snap.dissid) {
    try {
      const detail = await fetchPlaylistSongs(snap.dissid, jar)
      const picked = detail.songs.find(song => song.songId)
      if (picked) sample = { name: picked.name, mid: picked.mid, songId: picked.songId as number }
    } catch (error) {
      log.warn(`读取样本失败：${String(error)}`)
    }
  }

  return {
    hasLogin: jar.hasLogin(),
    uin: jar.uin(),
    found,
    missing,
    mismatched,
    gtk: keyst ? gtk(keyst) : 0,
    dissid: snap.dissid,
    songCount: snap.songCount,
    sample,
  }
})

export function formatDiagnosis(d: FavoriteDiagnosis): string {
  const lines = [
    `登录：${d.hasLogin ? "是" : "否"}（uin=${d.uin || "无"}）`,
    `必需字段：${d.found.length}/11`,
    `g_tk：${d.gtk}`,
    `我喜欢：${d.songCount} 首${d.dissid ? "" : "（未找到歌单）"}`,
    d.sample ? `样本：${d.sample.name} → songId=${d.sample.songId}` : "样本：未取到数字 songId",
  ]
  if (d.missing.length > 0) {
    lines.push(`缺：${d.missing.join("、")}`)
  }
  if (d.mismatched.length > 0) {
    const detail = d.mismatched.map(item => `${item.name} ${item.actual}/${item.expected}`)
    lines.push(`长度异常：${detail.join("、")}`)
  }

  const readError = peekLikedError()
  if (readError) lines.push(`读取失败：${readError}`)

  const fields = readLoginFields()
  if (fields) {
    const useful = ["encryptUin", "musickeyCreateTime", "loginType", "str_musicid", "musicid"]
    const marks = useful.map(key => `${key}=${fields[key] ? "有" : "无"}`)
    lines.push(`登录响应：${marks.join(" ")}`)
  } else {
    lines.push("登录响应：无记录（本次登录用的是旧版逻辑）")
  }

  return lines.join("\n")
}

export async function roundTripFavorite(): Promise<string> {
  const jar = CookieJar.load()
  if (!jar.hasLogin()) return "未登录，无法验证写入"

  const snap = await loadLiked(true)
  if (!snap.dissid) return "未找到「我喜欢」歌单"

  const detail = await fetchPlaylistSongs(snap.dissid, jar)
  const target = detail.songs.find(song => song.songId)
  if (!target?.songId) return "取不到样本歌曲的数字 songId"

  const alreadyLiked = snap.mids.has(target.mid)

  if (alreadyLiked) {

    const off = await setLiked(target, false)
    if (!off.ok) return `取消收藏失败：${off.message}`

    const restore = await setLiked(target, true)
    if (!restore.ok) return `还原收藏失败：${restore.message}`

    return `往返成功：${target.name} 取消→还原收藏`
  }

  const on = await setLiked(target, true)
  if (!on.ok) return `添加收藏失败：${on.message}`

  const back = await setLiked(target, false)
  const rollback = back.ok ? "已还原" : `还原失败：${back.message}`

  return `往返成功：${target.name} 添加→取消，${rollback}`
}

export async function showFavoriteDiagnosis(): Promise<void> {
  const diag = await diagnoseFavorite().catch(error => {
    log.warn(`诊断异常：${String(error)}`)
    return null
  })

  if (!diag) {
    await Dialog.alert({ title: "自检失败", message: "读取配置时出错，详情见控制台" })
    return
  }

  const jar = CookieJar.load()
  const hasMusicKey = Boolean(jar.get("qm_keyst") || jar.get("qqmusic_key"))
  const music = hasMusicKey
    ? null
    : await refreshMusicKey(jar).catch(() => ({
        code: -1,
        fields: [] as string[],
        ok: false,
      }))

  const body = [
    formatDiagnosis(diag),
    music ? `音乐站换票：${describeMusicLogin(music)}` : "音乐站密钥：已就绪",
  ].join("\n")
  await Dialog.alert({ title: "收藏自检", message: body })

  if (!diag.hasLogin) return

  const probe = await Dialog.confirm({
    title: "鉴权探测",
    message:
      "分别向明文与密文通道各发一次空数组请求，不会改动任何歌单。\n\n" +
      "预期：明文返回 1101（该通道不收写操作），密文返回 0（鉴权正常）。",
    confirmLabel: "开始探测",
    cancelLabel: "跳过",
  })

  if (probe) {
    try {
      const results = await probeFavoriteAuth()
      await Dialog.alert({ title: "鉴权探测", message: describeProbe(results) })
    } catch (error) {
      await Dialog.alert({ title: "鉴权探测", message: `探测异常：${String(error)}` })
    }
  }

  if (!diag.sample) return

  const confirmed = await Dialog.confirm({
    title: "测试收藏写入",
    message: `将把《${diag.sample.name}》加入「我喜欢」并立即取消，确认测试？`,
    confirmLabel: "开始测试",
    cancelLabel: "跳过",
  })
  if (!confirmed) return

  const result = await roundTripFavorite().catch(error => `测试异常：${String(error)}`)
  await Dialog.alert({ title: "测试结果", message: result })
}
