import type { EmailProviderId, ProviderPreset } from "./types"

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "qq",
    name: "QQ 邮箱",
    domainHints: ["qq.com", "foxmail.com"],
    imapHost: "imap.qq.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.qq.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发（不经中转）。请在 QQ 邮箱设置中开启 IMAP/SMTP 服务并使用授权码",
  },
  {
    id: "exmail",
    name: "腾讯企业邮",
    domainHints: ["exmail.qq.com"],
    imapHost: "imap.exmail.qq.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.exmail.qq.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发。若开启了安全登录/微信绑定，请使用客户端专用密码",
  },
  {
    id: "163",
    name: "网易 163 / 126 / Yeah",
    domainHints: ["163.com", "126.com", "yeah.net"],
    imapHost: "imap.163.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.163.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发。163/126/yeah 会自动匹配对应主机，需在网页版开启 IMAP/SMTP 并使用授权码",
  },
  {
    id: "qiye163",
    name: "网易企业邮",
    domainHints: ["qiye.163.com"],
    imapHost: "imap.qiye.163.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.qiye.163.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发。若管理员开启客户端授权密码，请使用专用授权密码",
  },
  {
    id: "sina",
    name: "新浪邮箱",
    domainHints: ["sina.com", "sina.cn", "vip.sina.com"],
    imapHost: "imap.sina.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.sina.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发。请在邮箱设置中开启 POP3/IMAP/SMTP 服务，部分账号需使用客户端授权码",
  },
  {
    id: "aliyun",
    name: "阿里云邮箱",
    domainHints: ["aliyun.com", "alibaba-inc.com", "mxhichina.com"],
    imapHost: "imap.aliyun.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.aliyun.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发。个人/企业阿里邮箱可按需修改为 imap.qiye.aliyun.com / smtp.qiye.aliyun.com",
  },
  {
    id: "139",
    name: "中国移动 139 邮箱",
    domainHints: ["139.com"],
    imapHost: "imap.139.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.139.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "支持本机 TLS 直连收发。请在 139 邮箱设置中开启 POP/IMAP/SMTP 并使用客户端授权码",
  },
  {
    id: "gmail",
    name: "Gmail",
    domainHints: ["gmail.com", "googlemail.com"],
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: true,
    hint: "需开启两步验证并使用「应用专用密码」，建议经 Cloudflare Worker 中转",
  },
  {
    id: "outlook",
    name: "Outlook / Hotmail",
    domainHints: ["outlook.com", "hotmail.com", "live.com", "msn.com"],
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpSecure: false,
    smtpStartTLS: true,
    preferProxy: true,
    hint: "微软账号可能需要应用密码或 OAuth；SMTP 587 STARTTLS 需经 Worker 或本地中转",
  },
  {
    id: "icloud",
    name: "iCloud",
    domainHints: ["icloud.com", "me.com", "mac.com"],
    imapHost: "imap.mail.me.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.mail.me.com",
    smtpPort: 587,
    smtpSecure: false,
    smtpStartTLS: true,
    preferProxy: true,
    hint: "需在 appleid.apple.com 生成 App 专用密码；SMTP 587 STARTTLS 需经中转服务",
  },
  {
    id: "custom",
    name: "自定义",
    domainHints: [],
    imapHost: "",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
    smtpStartTLS: false,
    preferProxy: false,
    hint: "手动填写 IMAP / SMTP 服务器信息；SSL 端口（993 / 465）默认可本机直连",
  },
]

const NETEASE_HOST_BY_DOMAIN: Record<string, { imapHost: string; smtpHost: string }> = {
  "163.com": { imapHost: "imap.163.com", smtpHost: "smtp.163.com" },
  "126.com": { imapHost: "imap.126.com", smtpHost: "smtp.126.com" },
  "yeah.net": { imapHost: "imap.yeah.net", smtpHost: "smtp.yeah.net" },
}

export function getPreset(id: EmailProviderId): ProviderPreset {
  return PROVIDER_PRESETS.find(item => item.id === id) ?? PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1]
}

export function guessProviderByEmail(email: string): ProviderPreset {
  const domain = email.split("@")[1]?.toLowerCase() ?? ""
  if (!domain) return getPreset("custom")

  let matched: ProviderPreset | undefined
  let bestScore = -1
  for (const preset of PROVIDER_PRESETS) {
    for (const hint of preset.domainHints) {
      const isExact = domain === hint
      const isSub = domain.endsWith(`.${hint}`)
      if (!isExact && !isSub) continue

      const score = (isExact ? 1000 : 0) + hint.length
      if (score > bestScore) {
        bestScore = score
        matched = preset
      }
    }
  }
  if (!matched) return getPreset("custom")

  if (matched.id === "163" && NETEASE_HOST_BY_DOMAIN[domain]) {
    return {
      ...matched,
      ...NETEASE_HOST_BY_DOMAIN[domain],
    }
  }
  return matched
}
