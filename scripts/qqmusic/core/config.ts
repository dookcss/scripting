export const LIKE_DIR_ID = 201

export const WEB_BASE = "https://y.qq.com"

export const UA_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

export const UA_MOBILE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

const QQMUSIC_CLIENT_VERSION = "20.9.5"

export function appLikeUserAgent(): string {
  const version = String(Device.systemVersion || "17.0")
  const underscored = version.replace(/\./g, "_")
  const scale = Number(Device.screen?.scale) || 3

  return (
    `Mozilla/5.0 (iPhone; CPU iPhone OS ${underscored} like Mac OS X) ` +
    "AppleWebKit/605.1.15 (KHTML, like Gecko) " +
    `Version/${version} Mobile/15E148 Safari/604.1 ` +
    `QQMusic/${QQMUSIC_CLIENT_VERSION} (iPhone; iOS ${version}; Scale/${scale.toFixed(2)})`
  )
}

export const MUSICU_URL = "https://u.y.qq.com/cgi-bin/musicu.fcg"

export const MUSICS_URL = "https://u6.y.qq.com/cgi-bin/musics.fcg"
export const C_BASE = "https://c.y.qq.com"

export const MUSICU_SIGN = "zzannc1o6o9b4i971602f3554385022046ab796512b7012"

export const GUID = "1429839143"

export const TIMEOUT_SECONDS = 20
export const LOGIN_EXPIRED_PROMPT = "登录已过期，请在设置中退出后重新扫码。"

export const MAX_CONSECUTIVE_FAILURES = 3

export const LOGIN_APPID = "716027609"
export const LOGIN_PT_3RD_AID = "100497308"
export const LOGIN_DAID = "383"

export const STORAGE_KEY_COOKIE = "qqmusic.cookie"
export const STORAGE_KEY_PROFILE = "qqmusic.profile"

export const STORAGE_KEY_LAST_SONG = "qqmusic.lastSong"

export const STORAGE_KEY_MIX_WITH_OTHERS = "qqmusic.mixWithOthers"

export const STORAGE_KEY_DEBUG_LOG = "qqmusic.debugLog"

export const STORAGE_KEY_QUALITY = "qqmusic.quality"

export const STORAGE_KEY_PLAYBACK_MODE = "qqmusic.playbackMode"

export const STORAGE_KEY_VOLUME = "qqmusic.volume"

export const STORAGE_KEY_SEARCH_HISTORY = "qqmusic.searchHistory"

export const STORAGE_KEY_BROWSE_FOCUS_BANNER = "qqmusic.browseFocusBanner"

export const DEFAULT_QUALITY = "q320"

export const DEFAULT_VOLUME = 1

export const RUNTIME_DIR_NAME = "qqmusic-runtime"

export const INSTANCE_HEARTBEAT_MS = 10_000
export const INSTANCE_TTL_MS = 35_000

export const MAX_LIVE_INSTANCES = 3

export const LEASE_HEARTBEAT_MS = 1_000
export const LEASE_TTL_MS = 4_000
