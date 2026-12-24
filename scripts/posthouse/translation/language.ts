const LANGUAGE_NAME_TO_CODE: Record<string, string> = {
  "简体中文": "zh-Hans",
  "中文": "zh-Hans",
  "繁体中文": "zh-Hant",
  "繁体": "zh-Hant",
  "英语": "en",
  "英文": "en",
  "日语": "ja",
  "日文": "ja",
  "韩语": "ko",
  "韩文": "ko",
  "法语": "fr",
  "法文": "fr",
  "德语": "de",
  "德文": "de",
  "西班牙语": "es",
  "俄语": "ru",
  "葡萄牙语": "pt",
  "意大利语": "it",
  "阿拉伯语": "ar",
  "泰语": "th",
  "越南语": "vi",
  "印地语": "hi",
  "土耳其语": "tr",
  "荷兰语": "nl",
  "波兰语": "pl",
}

function isLikelyBcp47(value: string): boolean {
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value)
}

export function toLanguageCode(languageName: string): string {
  const trimmed = languageName.trim()
  if (!trimmed) return ""
  if (isLikelyBcp47(trimmed)) return trimmed
  return LANGUAGE_NAME_TO_CODE[trimmed] ?? trimmed
}
