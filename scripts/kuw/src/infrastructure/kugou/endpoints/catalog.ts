import { request } from "../../network/request"
import { buildSignature, baseParams, buildUrl, DeviceContext } from "../sign"
import { md5 } from "../device"
import { commonHeaders } from "./common"
import { log } from "../../../core/logging/logger"

export interface CommentItem {
  id: number
  content: string
  addtime: string
  user_name: string
  user_pic?: string
  like_num?: number
  reply_num?: number

  special_child_id?: string
}

export interface CommentListResult {
  status: number

  err_code?: number
  msg?: string
  count?: number
  weightList?: CommentItem[]

  list?: CommentItem[]
}

export interface AuthorAudio {
  audio_id?: number | string
  album_audio_id?: number | string
  audio_name?: string
  author_name?: string
  album_id?: number | string
  album_info?: { album_name?: string; cover?: string }
  audio_info?: { hash?: string; timelength?: number; filesize?: number }
  audio_tag?: { type?: number; desc?: string }[]
  publish_date?: string
}

export interface AuthorAudiosResult {
  total: number
  pageTotal: number
  author: {
    name: string
    avatar?: string
    language?: string
    intro?: string
    shortIntro?: string
    songcount?: number
    albumcount?: number
    mvcount?: number
    fans?: number
  }
  songs: AuthorAudio[]
}

export async function getAuthorAudios(
  ctx: DeviceContext,
  userid: string,
  token: string,
  authorId: number | string,
  authorName: string,
  page = 1,
  pagesize = 30
): Promise<AuthorAudiosResult | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    area_code: "1",
    author_id: String(authorId),
    author_name: authorName,
    mvdata_need: "1",
    need_song_list: "1",
    page: String(page),
    pagesize: String(pagesize),
    replace_need: "1",
    show_audio_honor: "1",
    show_audio_tag: "1",
    singer_role: "0,1,2,7,8,9,10,11,12",
    sort: "1",
    token,
    userid,
    uuid: ctx.mid,
  }
  params.signature = buildSignature(params)
  const url = buildUrl("https://gateway.kugou.com/openapi/v2/union/author/audios", params)
  log.info("api", "getAuthorAudios: author=", authorName, "page=", page)
  try {
    const resp = await request(url, {
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "kgyouth/5.2.4 (iPhone; iOS 17.4; Scale/3.00)",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getAuthorAudios HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      extra?: { page_total?: number }
      data?: {
        total?: number
        author_info?: {
          base?: { author_id?: number; author_name?: string; avatar?: string; language?: string }
          extra?: { short_intro?: string }
          singer_info?: {
            songcount?: number
            albumcount?: number
            mvcount?: number
            profile?: string
          }
          fans_info?: { fans?: number }
        }
        songs?: AuthorAudio[]
      }
    }
    const d = json.data
    if (json.status !== 1 || !d) {
      log.warn("api", "getAuthorAudios 异常: status=", json.status)
      return null
    }
    const base = d.author_info?.base
    const singerInfo = d.author_info?.singer_info
    return {
      total: d.total ?? 0,
      pageTotal: json.extra?.page_total ?? 0,
      author: {
        name: base?.author_name || authorName,
        avatar: base?.avatar,
        language: base?.language,
        intro: singerInfo?.profile,
        shortIntro: d.author_info?.extra?.short_intro,
        songcount: singerInfo?.songcount,
        albumcount: singerInfo?.albumcount,
        mvcount: singerInfo?.mvcount,
        fans: d.author_info?.fans_info?.fans,
      },
      songs: d.songs ?? [],
    }
  } catch (e) {
    log.error("api", "getAuthorAudios 异常:", e)
    return null
  }
}

export interface SingerBanner {
  id: string
  title: string
  subTitle: string
  imageUrl?: string
  jumpUrl?: string
}

export async function getSingerBanners(
  ctx: DeviceContext,
  userid: string,
  token: string,
  singerId: number | string
): Promise<SingerBanner[] | null> {
  const params = baseParams(ctx, userid, token)
  params.singer_id = String(singerId)
  params.uuid = ctx.mid
  params.signature = buildSignature(params)
  const url = buildUrl("https://gateway.kugou.com/youth/v1/singer/banner_list", params)
  try {
    const resp = await request(url, {
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "kgyouth/5.2.4 (iPhone; iOS 17.4; Scale/3.00)",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getSingerBanners HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: {
        list?: {
          id?: string | number
          title?: string
          sub_title?: string
          image_url?: string
          jump_extra?: { url?: string }
        }[]
      }
    }
    const list = json.data?.list ?? []
    return list.map((it) => ({
      id: String(it.id ?? ""),
      title: it.title ?? "",
      subTitle: it.sub_title ?? "",
      imageUrl: it.image_url,
      jumpUrl: it.jump_extra?.url,
    }))
  } catch (e) {
    log.error("api", "getSingerBanners 异常:", e)
    return null
  }
}

export interface SingerAlbum {
  albumId: string
  name: string
  publishTime: string
  songcount: number
  cover?: string
  intro?: string
}

export async function getSingerAlbums(
  ctx: DeviceContext,
  userid: string,
  token: string,
  singerId: number | string,
  page = 1,
  pagesize = 12
): Promise<{ total: number; albums: SingerAlbum[] } | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    area_code: "1",
    category: "1",
    page: String(page),
    pagesize: String(pagesize),
    plat: "2",
    show_album_tag: "0",
    singerid: String(singerId),
    token,
    userid,
    version: "12440",
  }
  params.signature = buildSignature(params)
  const url = buildUrl("http://ocean.kugou.com/v6/singer/album", params)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-SingerAlbumList",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getSingerAlbums HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      data?: {
        total?: number
        info?: {
          albumid?: number | string
          albumname?: string
          publishtime?: string
          songcount?: number
          imgurl?: string
          intro?: string
        }[]
      }
    }
    const info = json.data?.info ?? []
    return {
      total: json.data?.total ?? 0,
      albums: info.map((it) => ({
        albumId: String(it.albumid ?? ""),
        name: it.albumname ?? "未知专辑",
        publishTime: it.publishtime ?? "",
        songcount: it.songcount ?? 0,
        cover: it.imgurl,
        intro: it.intro,
      })),
    }
  } catch (e) {
    log.error("api", "getSingerAlbums 异常:", e)
    return null
  }
}

export interface SingerMv {
  hash: string
  title: string
  cover?: string
}

export async function getSingerMvs(
  singerId: number | string,
  singerName: string,
  page = 1,
  pagesize = 12
): Promise<SingerMv[] | null> {
  const params: Record<string, string> = {
    singerid: String(singerId),
    singername: singerName,
    page: String(page),
    pagesize: String(pagesize),
  }
  const url = buildUrl("http://mobilecdnbj.kugou.com/api/v3/singer/mv", params)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-SingerMVList",
        "KG-FAKE": String(singerId),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getSingerMvs HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: {
        info?: { hash?: string; filename?: string; imgurl?: string }[]
      }
    }
    const info = json.data?.info ?? []
    return info.map((it) => ({
      hash: it.hash ?? "",
      title: it.filename ?? "未知 MV",
      cover: it.imgurl,
    }))
  } catch (e) {
    log.error("api", "getSingerMvs 异常:", e)
    return null
  }
}

export interface AlbumSong {

  hash?: string

  audio_id?: number | string

  album_audio_id?: number | string

  audio_name?: string

  author_name?: string

  album_id?: number | string

  album_name?: string

  duration?: number

  union_cover?: string
}

export async function getAlbumSongs(
  ctx: DeviceContext,
  userid: string,
  token: string,
  albumId: number | string,
  page = 1,
  pagesize = 50
): Promise<{ total: number; songs: AlbumSong[] } | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    plat: "2",
  }
  const body = {
    fields: "musical",
    is_buy: 0,
    area_code: "1",
    page_id: 0,
    album_id: String(albumId),
    pagesize: String(pagesize),
    ppage_id: "",
    page: String(page),
  }
  const bodyStr = JSON.stringify(body)
  params.signature = buildSignature(params, bodyStr)
  const url = buildUrl("https://openapi.kugou.com/kmr/v1/album_songlist", params)
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "kgyouth/5.2.4 (iPhone; iOS 16.6.1; Scale/3.00)",
        "KG-FAKE": userid,
        "KG-TID": "232",
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getAlbumSongs HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      error_code: number
      data?: {
        total?: number
        songs?: {
          audio_info?: { hash?: string; duration?: number }
          base?: {
            audio_id?: number | string
            album_audio_id?: number | string
            audio_name?: string
            author_name?: string
            album_id?: number | string
          }
          album_info?: { album_name?: string }
          trans_param?: { union_cover?: string }
        }[]
      }
    }
    const songs = (json.data?.songs ?? []).map((s) => ({
      hash: s.audio_info?.hash,
      audio_id: s.base?.audio_id,
      album_audio_id: s.base?.album_audio_id,
      audio_name: s.base?.audio_name,
      author_name: s.base?.author_name,
      album_id: s.base?.album_id,
      album_name: s.album_info?.album_name,
      duration: s.audio_info?.duration,
      union_cover: s.trans_param?.union_cover,
    }))
    log.info("api", "getAlbumSongs album_id=", albumId, "歌曲数=", songs.length, "total=", json.data?.total)
    return { total: json.data?.total ?? songs.length, songs }
  } catch (e) {
    log.error("api", "getAlbumSongs 异常:", e)
    return null
  }
}

export async function getMvUrl(
  ctx: DeviceContext,
  userid: string,
  token: string,
  mvHash: string
): Promise<string | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    backupdomain: "1",
    clienttime,
    clientver: "12440",
    cmd: "123",
    dfid: ctx.dfid,
    ext: "mp4",
    hash: mvHash,
    kcard: "0",

    key: md5(mvHash.toLowerCase()),
    mid: ctx.mid,
    pid: "3",
    token,
    type: "1",
    userid,
  }

  params.signature = buildSignature(params)
  const url = buildUrl("http://trackermv.kugou.com/v2/interface/index", params)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "kgyouth/5.2.4 (iPhone; iOS 16.6.1; Scale/3.00)",
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getMvUrl HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: {
        [hash: string]: { downurl?: string; backupdownurl?: string[] }
      }
    }
    const item = json.data?.[mvHash]
    const urlOut = item?.downurl || item?.backupdownurl?.[0] || null
    log.info("api", "getMvUrl hash=", mvHash, "状态=", json.status, "url=", urlOut ? "有" : "无")
    return urlOut
  } catch (e) {
    log.error("api", "getMvUrl 异常:", e)
    return null
  }
}

export async function getSongComments(
  ctx: DeviceContext,
  userid: string,
  token: string,
  mixsongid: string,
  page = 1,
  pagesize = 20
): Promise<CommentListResult | null> {
  const params = baseParams(ctx, userid, token)
  delete params.uuid
  params.area_code = "1"
  params.clienttoken = token
  params.code = "articulossong"
  params.content_type = "0"
  params.kugouid = userid
  params.mixsongid = mixsongid
  params.p = String(page)
  params.pagesize = String(pagesize)
  params.show_admin_tags = "1"
  params.show_weightlist = "1"
  params.ver = "6"
  params.signature = buildSignature(params)

  const url = buildUrl("https://gateway.kugou.com/mcomment/v1/cmtlist", params)
  try {
    log.info("api", "getSongComments 请求: mixsongid=", mixsongid, "page=", page, "pagesize=", pagesize)
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "getSongComments HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as CommentListResult
    log.info("api", "getSongComments 结果: status=", json.status, "count=", json.count, "热评数=", json.weightList?.length ?? 0, "普通数=", json.list?.length ?? 0)
    if (json.status !== 1) {

      log.warn("api", "getSongComments 失败: status=", json.status, "err_code=", json.err_code, "msg=", json.msg)
    }
    return json
  } catch (e) {
    log.error("api", "getSongComments 异常:", e)
    return null
  }
}
