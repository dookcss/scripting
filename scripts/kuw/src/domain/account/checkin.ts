export const AD_DAILY_LIMIT = 8

export const AD_REWARD_HOURS = 3

export type CheckinPhase =
  | "idle"
  | "querying"
  | "listening"
  | "claiming"
  | "done"
  | "error"

export interface ClaimProgress {

  claimed: number

  total: number
}

export interface CheckinStatus {

  userid: string
  phase: CheckinPhase

  isListenDone: boolean

  adRemain: number | null

  adTotal: number | null

  claimed: number

  message: string

  canCheckin: boolean

  canClaimAd: boolean
}

export function initialCheckinStatus(): CheckinStatus {
  return {
    userid: "",
    phase: "idle",
    isListenDone: false,
    adRemain: null,
    adTotal: null,
    claimed: 0,
    message: "",
    canCheckin: false,
    canClaimAd: false,
  }
}
