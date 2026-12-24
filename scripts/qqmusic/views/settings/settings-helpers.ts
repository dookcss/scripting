import type { Color } from "scripting"
import type { QualityKey } from "../../core/api"
import type { PlaybackMode } from "../../core/player-manager"

export type HealthTone = "green" | "orange" | "red" | "neutral"

export interface TokenHealthInfo {
  status: "healthy" | "warning" | "expired" | "unknown"
  label: string
  shortLabel: string
  detail: string
  daysClamped: number
  tone: HealthTone
}

export interface QualityVisualSpec {
  badge: string
  tag: string
  icon: string
}

export interface AudioRouteSummary {
  icon: string
  category: string
  name: string
}

export interface PlaybackModeOption {
  key: PlaybackMode
  label: string
  icon: string
}

export const PLAYBACK_MODE_OPTIONS: readonly PlaybackModeOption[] = [
  { key: "sequence", label: "顺序", icon: "list.bullet" },
  { key: "repeatAll", label: "循环", icon: "repeat" },
  { key: "shuffle", label: "随机", icon: "shuffle" },
  { key: "repeatOne", label: "单曲", icon: "repeat.1" },
]

export function maskUin(uin: string): string {
  if (!uin) return ""
  if (uin.length <= 6) return uin
  return `${uin.slice(0, 2)}****${uin.slice(-4)}`
}

export function formatRemainingDuration(daysLeft: number): string {
  if (!Number.isFinite(daysLeft) || daysLeft <= 0) return "不足 1 小时"
  const totalHours = Math.max(1, Math.round(daysLeft * 24))
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  if (days <= 0) return `${hours} 小时`
  if (hours === 0) return `${days} 天`
  return `${days} 天 ${hours} 小时`
}

export function describeTokenHealth({
  daysLeft,
  isExpired,
  canAutoRenew = false,
  renewFailed = false,
  renewErrorReason = "",
}: {
  daysLeft: number
  isExpired: boolean
  canAutoRenew?: boolean
  renewFailed?: boolean
  renewErrorReason?: string
}): TokenHealthInfo {
  if (isExpired) {
    return {
      status: "expired",
      label: "已过期",
      shortLabel: "过期",
      detail: renewFailed && renewErrorReason
        ? renewErrorReason
        : canAutoRenew
          ? "当前周期已到期，可点「续期」自动刷新凭据。"
          : "登录已过期，请使用「通用扫码」重新登录以支持自动续期。",
      daysClamped: 0,
      tone: "red",
    }
  }
  if (!Number.isFinite(daysLeft) || daysLeft < 0) {
    return {
      status: renewFailed ? "warning" : "unknown",
      label: renewFailed ? "续期失败" : "到期时间未知",
      shortLabel: "未知",
      detail: renewFailed && renewErrorReason
        ? renewErrorReason
        : canAutoRenew
          ? "支持自动续期，可手动校验连接或点「续期」。"
          : "无法判断凭据到期时间，可手动校验连接。",
      daysClamped: 0,
      tone: renewFailed ? "red" : "neutral",
    }
  }
  if (daysLeft <= 1) {
    if (renewFailed) {
      return {
        status: "warning",
        label: "续期失败",
        shortLabel: `${Math.max(1, Math.round(daysLeft * 24))}h`,
        detail: renewErrorReason || `续期失败，剩余约 ${formatRemainingDuration(daysLeft)}`,
        daysClamped: Math.min(3, Math.max(0.05, daysLeft)),
        tone: "red",
      }
    }
    return {
      status: "warning",
      label: canAutoRenew ? "待自动续期" : "即将到期",
      shortLabel: `${Math.max(1, Math.round(daysLeft * 24))}h`,
      detail: canAutoRenew
        ? `支持自动续期 · 剩余约 ${formatRemainingDuration(daysLeft)}`
        : `剩余约 ${formatRemainingDuration(daysLeft)}，到期后需重新扫码`,
      daysClamped: Math.min(3, Math.max(0.05, daysLeft)),
      tone: "orange",
    }
  }
  if (renewFailed) {
    return {
      status: "warning",
      label: "续期失败",
      shortLabel: `${daysLeft.toFixed(1)}d`,
      detail: renewErrorReason || `续期失败，当前周期剩余约 ${formatRemainingDuration(daysLeft)}`,
      daysClamped: Math.min(3, daysLeft),
      tone: "red",
    }
  }
  return {
    status: "healthy",
    label: canAutoRenew ? "自动续期" : "凭据有效",
    shortLabel: `${daysLeft.toFixed(1)}d`,
    detail: canAutoRenew
      ? `支持自动续期 · 当前周期剩余约 ${formatRemainingDuration(daysLeft)}`
      : `预计约 ${formatRemainingDuration(daysLeft)}后需重新扫码`,
    daysClamped: Math.min(3, daysLeft),
    tone: "green",
  }
}

export function toneColor(tone: HealthTone): Color {
  if (tone === "red") return "systemRed"
  if (tone === "orange") return "systemOrange"
  if (tone === "neutral") return "secondaryLabel"
  return "systemGreen"
}

const QUALITY_VISUAL_MAP: Record<QualityKey, QualityVisualSpec> = {
  m4a: { badge: "AAC · 96K", tag: "省流随听", icon: "waveform" },
  q128: { badge: "MP3 · 128K", tag: "均衡流畅", icon: "waveform.path" },
  q320: { badge: "MP3 · 320K", tag: "饱满细节", icon: "dial.high.fill" },
  flac: { badge: "FLAC · 无损", tag: "母带原声", icon: "sparkles" },
}

export function describeQualityVisual(key: QualityKey): QualityVisualSpec {
  return QUALITY_VISUAL_MAP[key] ?? QUALITY_VISUAL_MAP.q320
}

export function describeAudioOutputPort(port?: { portType?: string; portName?: string } | null): AudioRouteSummary {
  const portType = String(port?.portType ?? "")
  const rawName = String(port?.portName ?? "").trim()

  if (portType === "airPlay") {
    return {
      icon: "airplayaudio",
      category: "隔空播放",
      name: rawName || "隔空播放扬声器",
    }
  }
  if (
    portType === "bluetoothA2DPOutput" ||
    portType === "bluetoothLE" ||
    portType === "bluetoothHFP" ||
    portType.toLowerCase().includes("bluetooth")
  ) {
    return {
      icon: "headphones",
      category: "蓝牙无线",
      name: rawName || "无线音频设备",
    }
  }
  if (portType === "carAudio") {
    return {
      icon: "car.fill",
      category: "车载音频",
      name: rawName || "车载音响",
    }
  }
  if (portType === "usbAudio") {
    return {
      icon: "hifispeaker.fill",
      category: "外置声卡",
      name: rawName || "外接音频设备",
    }
  }
  if (portType === "headphones" || portType === "lineOut") {
    return {
      icon: "headphones",
      category: "有线输出",
      name: rawName || "有线耳机",
    }
  }
  if (portType === "builtInSpeaker" || portType === "builtInReceiver") {
    return {
      icon: "iphone",
      category: "本机扬声器",
      name: "本机扬声器",
    }
  }
  return {
    icon: "speaker.wave.2.fill",
    category: "系统输出",
    name: rawName || "默认音频通道",
  }
}

export function describeOwner(ownerId: string | null, selfId: string): string {
  if (!ownerId) return "空闲"
  return ownerId === selfId ? "本窗口" : "其他窗口"
}
