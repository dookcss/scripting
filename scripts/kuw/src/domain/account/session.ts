export interface Session {
  userid: string
  token: string
  username: string
  isVip: number
  vipEndTime: string
  avatarUrl?: string
}

export interface Prefs {
  quality: "128" | "320" | "high" | "flac"
}
