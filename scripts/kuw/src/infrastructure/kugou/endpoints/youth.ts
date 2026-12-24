import { request } from "../../network/request"
import { baseParams, buildSignature, buildUrl, DeviceContext } from "../sign"
import { commonHeaders } from "./common"
import { log } from "../../../core/logging/logger"

const TAG = "youth"

const GATEWAY_BASE = "https://gateway.kugou.com"

export const UNION_VIP_BASE = "https://kugouvip.kugou.com"

const AD_ID = 12307537187

const AD_PLAY_DURATION_MS = 30_000

const CHECKIN_MIXSONGID = 666075191

const LISTEN_CLIENTVER = "10566"

export const YouthErrorCode = {

  AlreadyCheckedIn: 130012,

  TooFrequent: 30000,

  NoRemain: 30002,

  InvalidToken: 51002,
} as const

export interface YouthResponse<T> {
  status: number
  error_code: number
  error_msg?: string
  data?: T
}

export type ListenSongResult = YouthResponse<unknown>

export interface AdRewardData {

  remain_vip_hour: number

  total: number

  done: number

  remain: number

  award_vip_hour: number
}

export type AdRewardResult = YouthResponse<AdRewardData>

export interface DailyVipRecord {
  day: string
  receive_vip: number
  recharge_num: number
  vip_type: string
}

export interface MonthVipRecordData {
  list: DailyVipRecord[]
  month: string

  server_time: number
}

export type MonthVipRecordResult = YouthResponse<MonthVipRecordData>

type YouthCallOptions = {

  ctx: DeviceContext
  userid: string
  token: string

  path: string
  method?: "GET" | "POST"

  params?: Record<string, string>

  body?: Record<string, unknown>

  clientver?: string

  baseUrl?: string
}

async function callYouth<T>(options: YouthCallOptions): Promise<YouthResponse<T> | null> {
  const { ctx, userid, token, path, method = "GET", params = {}, body, clientver, baseUrl } = options

  const query = baseParams(ctx, userid, token)
  if (clientver) query.clientver = clientver
  Object.assign(query, params)

  const bodyStr = body ? JSON.stringify(body) : ""
  query.signature = buildSignature(query, bodyStr)

  const url = buildUrl(`${baseUrl ?? GATEWAY_BASE}${path}`, query)
  const headers: Record<string, string> = { ...commonHeaders(ctx) }
  if (body) headers["Content-Type"] = "application/json; charset=utf-8"

  try {
    const resp = await request(url, {
      method,
      headers,
      body: body ? bodyStr : undefined,
    })
    if (!resp.ok) {
      log.warn(TAG, `${path} HTTP`, resp.status)
      return null
    }
    const json = (await resp.json()) as YouthResponse<T>
    log.info(TAG, `${path} 结果: status=`, json.status, "error_code=", json.error_code, "error_msg=", json.error_msg ?? "")
    return json
  } catch (e) {
    log.error(TAG, `${path} 异常:`, e)
    return null
  }
}

export function reportListenSong(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<ListenSongResult | null> {
  return callYouth<unknown>({
    ctx,
    userid,
    token,
    path: "/youth/v2/report/listen_song",
    method: "POST",
    clientver: LISTEN_CLIENTVER,
    body: { mixsongid: CHECKIN_MIXSONGID },
  })
}

export function claimAdVipReward(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<AdRewardResult | null> {
  const playEnd = Date.now()
  return callYouth<AdRewardData>({
    ctx,
    userid,
    token,
    path: "/youth/v1/ad/play_report",
    method: "POST",
    body: {
      ad_id: AD_ID,
      play_start: playEnd - AD_PLAY_DURATION_MS,
      play_end: playEnd,
    },
  })
}

export function getMonthVipRecord(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<MonthVipRecordResult | null> {
  return callYouth<MonthVipRecordData>({
    ctx,
    userid,
    token,
    path: "/youth/v1/activity/get_month_vip_record",
  })
}

export interface UnionVipProduct {
  busi_type: string

  is_vip: number

  product_type: string
  vip_begin_time: string
  vip_end_time: string
}

export interface UnionVipData {
  userid: number
  busi_vip: UnionVipProduct[]
}

export type UnionVipResult = YouthResponse<UnionVipData>

export function getUnionVip(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<UnionVipResult | null> {
  return callYouth<UnionVipData>({
    ctx,
    userid,
    token,
    baseUrl: UNION_VIP_BASE,
    path: "/v1/get_union_vip",
    params: { busi_type: "concept" },
  })
}
