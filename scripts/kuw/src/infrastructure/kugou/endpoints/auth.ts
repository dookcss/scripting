import { request } from "../../network/request"
import { buildSignature, baseParams, buildUrl, DeviceContext } from "../sign"
import {
  buildSendCrypto,
  buildLoginCrypto,
  midTokenP,
  decryptLoginToken,
  md5,
  HAR_CLIENTTIME_SEND,
  HAR_CLIENTTIME_LOGIN,
} from "../device"
import { rsaEncryptToHexUpper, DEVICE_RSA_MODULUS_HEX } from "../rsa"
import { aesCbcDecryptZeroPad } from "../aes"
import { commonHeaders, midTokenHeaders, loginFormHeaders } from "./common"
import { log } from "../../../core/logging/logger"

export interface SendCodeResult {
  status: number
  error_code: number
  error_msg?: string
  data?: {
    count: number
    rest_sec: number
  }
}

export interface CandidateAccount {
  userid: number
  nickname?: string
  username?: string
  pic?: string
  appid?: number
}

export interface LoginResult {
  status: number
  error_code: number
  error_msg?: string
  data?: {
    userid?: number
    username?: string
    token?: string
    secu_params?: string
    t1?: string
    is_vip?: number
    vip_type?: number
    reg_time?: string
    info_list?: CandidateAccount[]
  }
}

export interface MidTokenResult {
  status: number
  error_code: number
  data?: {
    mid_token: string
  }
}

export interface VipEntranceResult {
  status: number
  error_code: number
  data: {
    copywriting: string
    vip_end_date_with_unclaimed: string
    unclaimed_vip_days: number
    user_type: number
    busi_vip: {
      busi_type: string
      is_vip: number
      vip_begin_time: string
      vip_end_time: string
      product_type: string
    }[]
  }
}

export interface MyInfoResult {
  status: number
  error_code: number
  data?: {
    userid?: number
    nickname?: string
    pic?: string
    gender?: number
    vip_type?: number
    follows?: number
    fans?: number
    city?: string
    province?: string
    birthday?: string
    occupation?: string
    descri?: string
  }
}

export interface UserProfileResult {
  status: number
  error_code: number
  data?: {
    userid: number

    user_pic?: string

    nick_name?: string
    list?: unknown[]
  }
}

export interface UserProfile {
  avatarUrl: string
  nickname: string

  gender?: number
}

export async function sendMobileCode(
  ctx: DeviceContext,
  mobile: string
): Promise<SendCodeResult | null> {

  const crypto = buildSendCrypto(mobile)
  const params: Record<string, string> = {
    appid: "3114",
    clienttime: HAR_CLIENTTIME_SEND,
    clientver: "12440",
    dfid: "-",
    mid: ctx.mid,
  }

  const bodyStr = JSON.stringify({
    pk: crypto.pk,
    mobile: crypto.mobile,
    businessid: 5,
    plat: 2,
    clienttime_ms: crypto.clienttime_ms,
    params: crypto.params,
  })
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "http://login.user.kugou.com/v8/send_mobile_code",
    params
  )

  try {
    log.info("api", "sendMobileCode 请求: mobile=", mobile)
    log.debug("api", "sendMobileCode url=", url)
    const resp = await request(url, {
      method: "POST",
      headers: loginFormHeaders(ctx),
      body: bodyStr,
    })
    const raw = await resp.text()
    log.info("api", "sendMobileCode HTTP", resp.status, "响应:", raw.slice(0, 300))
    if (!resp.ok) {
      log.error("api", "sendMobileCode HTTP 非 2xx:", resp.status)
      return null
    }
    try {
      const parsed = JSON.parse(raw) as SendCodeResult
      log.info("api", "sendMobileCode 结果: status=", parsed.status, "error_code=", parsed.error_code, "error_msg=", parsed.error_msg)
      return parsed
    } catch (e) {
      log.error("api", "sendMobileCode JSON 解析失败:", e, "raw:", raw.slice(0, 500))
      return null
    }
  } catch (e) {
    log.error("api", "sendMobileCode 网络异常:", e)
    return null
  }
}

export async function loginByVerifyCode(
  ctx: DeviceContext,
  mobile: string,
  code: string,
  selectedUserId?: string | number
): Promise<LoginResult | null> {

  const crypto = buildLoginCrypto(ctx.mid, mobile, code)
  const params: Record<string, string> = {
    appid: "3114",
    clienttime: HAR_CLIENTTIME_LOGIN,
    clientver: "12440",
    dfid: "-",
    mid: ctx.mid,
  }

  const bodyObj: Record<string, unknown> = {
    dev: "iPhone13,2",
    support_multi: 1,
    dfid: "-",
    gitversion: "19bc1eb772",
    t2: crypto.t2,
    plat: 2,
    clienttime_ms: crypto.clienttime_ms,
    params: crypto.params,
    businessid: 5,
    pk: crypto.pk,
    t1: crypto.t1,
  }
  if (selectedUserId != null && String(selectedUserId).trim() !== "") {
    bodyObj.userid = String(selectedUserId).trim()
  }
  const bodyStr = JSON.stringify(bodyObj)
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "http://login.user.kugou.com/v7/login_by_verifycode",
    params
  )

  try {
    log.info(
      "api",
      "loginByVerifyCode 请求: mobile=",
      mobile,
      "code长度=",
      code.length,
      "selectedUserId=",
      selectedUserId ?? "none"
    )
    log.debug("api", "loginByVerifyCode url=", url)
    const resp = await request(url, {
      method: "POST",
      headers: {
        ...loginFormHeaders(ctx),
        "User-Agent": "IPhone-12440-User",
        "SUPPORT-CALM": "1",
      },
      body: bodyStr,
    })
    const raw = await resp.text()
    log.info("api", "loginByVerifyCode HTTP", resp.status, "响应:", raw.slice(0, 300))
    if (!resp.ok) {
      log.error("api", "loginByVerifyCode HTTP 非 2xx:", resp.status)
      return null
    }
    try {
      const result = JSON.parse(raw) as LoginResult
      log.info("api", "loginByVerifyCode 结果: status=", result.status, "error_code=", result.error_code, "userid=", result.data?.userid)

      if (result?.data?.secu_params && !result.data.token) {
        const token = decryptLoginToken(result.data.secu_params)
        if (token) {
          result.data.token = token
          log.info("api", "token 已从 secu_params 解密:", token)
        } else {
          log.error("api", "secu_params 解密失败: secu_params=", result.data.secu_params?.slice(0, 40), "…")
        }
      }
      return result
    } catch (e) {
      log.error("api", "loginByVerifyCode JSON 解析失败:", e, "raw:", raw.slice(0, 500))
      return null
    }
  } catch (e) {
    log.error("api", "loginByVerifyCode 网络异常:", e)
    return null
  }
}

export async function getMidToken(
  ctx: DeviceContext
): Promise<MidTokenResult | null> {
  const clienttime = Math.floor(Date.now() / 1000)
  const p = midTokenP(ctx.mid, clienttime)

  const bodyStr = JSON.stringify({
    clienttime,
    p,
    mid: ctx.mid,
    clientver: Number("12440"),
    uuid: ctx.uuid,
    key: "c298a7c6f269e7cabbd40a31987da35a",
    appid: Number("3114"),
  })

  try {
    log.info("api", "getMidToken 请求: mid=", ctx.mid)
    const resp = await request(
      "http://token.user.kugou.com/v1/get_mid_token",
      {
        method: "POST",
        headers: midTokenHeaders(ctx),
        body: bodyStr,
      }
    )
    if (!resp.ok) {
      log.warn("api", "getMidToken HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as MidTokenResult
    log.info("api", "getMidToken 结果: status=", json.status, "error_code=", json.error_code, "mid_token=", json.data?.mid_token?.slice(0, 16))
    return json
  } catch (e) {
    log.error("api", "getMidToken 异常:", e)
    return null
  }
}

export async function getVipEntrance(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<VipEntranceResult | null> {
  const params = baseParams(ctx, userid, token)
  params.ios_first_discountv2 = "0"
  params.ios_promotion_discount = "0"
  params.signature = buildSignature(params)

  const url = buildUrl(
    "https://gateway.kugou.com/youth/v1/user/get_vip_entrance",
    params
  )
  try {
    log.info("api", "getVipEntrance 请求: userid=", userid)
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "getVipEntrance HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as VipEntranceResult
    log.info("api", "getVipEntrance 结果: status=", json.status, "error_code=", json.error_code)
    return json
  } catch (e) {
    log.error("api", "getVipEntrance 异常:", e)
    return null
  }
}

export async function getMyInfo(
  _ctx: DeviceContext,
  _userid: string,
  _token: string
): Promise<MyInfoResult | null> {
  log.warn("api", "getMyInfo 不可用：p 为服务端 RSA 加密（20006），请用 getUserProfile")
  return null
}

export async function getUserProfile(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<UserProfile | null> {
  const params = baseParams(ctx, userid, token)
  params.apiver = "3"
  params.page = "1"
  params.pagesize = "6"
  params.type = "1"
  params.signature = buildSignature(params)

  const url = buildUrl(
    "https://gateway.kugou.com/youth/api/channel/v1/get_user_song",
    params
  )
  try {
    log.info("api", "getUserProfile 请求: userid=", userid)
    const resp = await request(url, {
      headers: {
        ...commonHeaders(ctx),

        "User-Agent": "IPhone-12440-getChannelSongID",
        "KG-FAKE": userid,
      },
    })
    if (!resp.ok) {
      log.warn("api", "getUserProfile HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as UserProfileResult
    const d = json.data
    if (json.status === 1 && d?.user_pic) {
      log.info("api", "getUserProfile 成功: avatar=", d.user_pic.slice(0, 60), "nickname=", d.nick_name)
      return { avatarUrl: d.user_pic.replace(/^http:\/\//, "https://"), nickname: d.nick_name || "" }
    }
    log.warn("api", "getUserProfile 无数据: status=", json.status, "error_code=", json.error_code)
    return null
  } catch (e) {
    log.error("api", "getUserProfile 异常:", e)
    return null
  }
}
