import { MUSICU_SIGN, MUSICU_URL } from "./config"
import { CookieJar } from "./cookie"
import { qs, requestJSON } from "./http"
import { observeOperation, OperationLog } from "./operation-log"
import type { SongItem } from "./api"
import { coverUrl, musicu, readMusicuBlock, secureUrl } from "./music-rpc"

export interface RecommendFeedSongItem extends SongItem {

  coverUrl: string

  reason: string

  likeCountText: string
}

export interface RecommendSongShelf {

  id: string

  title: string

  songs: RecommendFeedSongItem[]
}

const RECOMMEND_FEED_CLIENT_VERSION = 200905
const RECOMMEND_SONG_SHELF_ID = 207
const SONGS_PER_COLUMN = 3

export const fetchRecommendSongShelves = observeOperation("api", "fetchRecommendSongShelves", async function fetchRecommendSongShelves(
  diagnostic: OperationLog,
  jar: CookieJar = CookieJar.load(),
): Promise<RecommendSongShelf[]> {
  const uin = jar.uin() || "0"
  const nowSec = Math.floor(Date.now() / 1000)
  const baseExt = {
    song_play_status: "0",
    client_time_zone: "Asia/Shanghai",
    charging_status: "1",
    radiostation_show_little_man: "1",
    radiostation_id_reminder_click: "0",
    phone_volume: "34",
    nopack_people: "1",
    auto_folding_time: "5",
    has_login: uin !== "0" ? "1" : "0",
    phone_language: "zh-CN",
    is_20_style: "1",
    no_need_sound_quality: "0",
  }

  const payload = {
    comm: {
      uin,
      format: "json",
      ct: 1,
      cv: RECOMMEND_FEED_CLIENT_VERSION,
      platform: "ios",
      needNewCode: 0,
    },
    req_0: {
      module: "music.recommend.RecommendFeed",
      method: "get_recommend_feed",
      param: {
        direction: 0,
        page: 1,
        s_num: 0,
        v_cache: ["301", "207"],
        client_time: nowSec,
        ext: { ...baseExt, first_req_time: "1" },
      },
    },
    req_1: {
      module: "music.recommend.RecommendFeed",
      method: "get_recommend_feed",
      param: {
        direction: 1,
        page: 2,
        s_num: 3,
        v_cache: ["301", "207"],
        client_time: nowSec,
        ext: { ...baseExt, first_req_time: "0" },
      },
    },
    loginUin: uin,
  }

  const url = `${MUSICU_URL}?${qs({
    format: "json",
    sign: MUSICU_SIGN,
    data: JSON.stringify(payload),
  })}`

  const res = await requestJSON<unknown>(url, { traceId: diagnostic.id, jar })
  const first = readMusicuBlock(res, "req_0")
  const second = readMusicuBlock(res, "req_1")
  if (!Array.isArray(first.v_shelf) || !Array.isArray(second.v_shelf)) throw new Error("推荐列表格式无效")
  const rawShelves: any[] = [...first.v_shelf, ...second.v_shelf]
    .filter((s: any) => Number(s?.id) === RECOMMEND_SONG_SHELF_ID)

  if (!rawShelves.length) return []

  const parsedShelves = buildDualSongShelves(rawShelves)
  await hydrateRecommendShelfTracks(parsedShelves, jar, diagnostic.id)

  return parsedShelves.filter(shelf => shelf.songs.length > 0)
})

function buildDualSongShelves(rawShelves: any[]): RecommendSongShelf[] {
  const rawList = rawShelves
    .map((shelf, index) => parseRawSongShelf(shelf, index))
    .filter(shelf => shelf.songs.length >= SONGS_PER_COLUMN)

  if (!rawList.length) return []

  const first = rawList[0]
  const firstSongIds = new Set(first.songs.map(s => s.songId))

  for (let i = 1; i < rawList.length; i++) {
    const candidate = rawList[i]
    if (candidate.id === first.id || candidate.title === first.title) continue
    const uniqueSongs = candidate.songs.filter(s => !firstSongIds.has(s.songId))
    if (uniqueSongs.length >= SONGS_PER_COLUMN) {
      return [
        first,
        {
          ...candidate,
          songs: uniqueSongs,
        },
      ]
    }
  }

  const half = Math.floor(first.songs.length / (SONGS_PER_COLUMN * 2)) * SONGS_PER_COLUMN
  if (half < SONGS_PER_COLUMN) return [first]

  return [
    {
      id: `${first.id}-part1`,
      title: first.title === "大家都在听" ? "换个频道听听看📻" : first.title,
      songs: first.songs.slice(0, half),
    },
    {
      id: `${first.id}-part2`,
      title: "给耳朵换个口味🎧",
      songs: first.songs.slice(half),
    },
  ]
}

function parseRawSongShelf(shelf: any, index: number): RecommendSongShelf {
  const moduleId = String(shelf?.extra_info?.moduleID || `recommend-shelf-${index}`)
  const title = formatRecommendShelfTitle(
    String(shelf?.title_template || ""),
    String(shelf?.title_content || ""),
    index,
  )
  if (!Array.isArray(shelf?.v_niche)) throw new Error("推荐歌曲分组格式无效")
  const cards: any[] = shelf.v_niche.flatMap((niche: any) => {
    if (!Array.isArray(niche?.v_card)) throw new Error("推荐歌曲卡片格式无效")
    return niche.v_card
  })
  const seenIds = new Set<number>()
  const songs: RecommendFeedSongItem[] = []

  for (const card of cards) {
    const songId = Number(card?.id ?? 0)
    if (!Number.isSafeInteger(songId) || songId <= 0 || seenIds.has(songId)) continue
    seenIds.add(songId)

    const rawTag = String(card?.tags?.[0]?.Tag || card?.miscellany?.rcmd_reason || "").trim()
    songs.push({
      mid: "",
      name: String(card?.title || "").trim(),
      singer: String(card?.subtitle || "").trim(),
      album: "",
      albumMid: "",
      duration: 0,
      songId,
      coverUrl: secureUrl(String(card?.cover || "")),
      reason: rawTag,
      likeCountText: String(card?.miscellany?.song_cnt || "").trim(),
    })
  }

  return { id: moduleId, title, songs }
}

function formatRecommendShelfTitle(template: string, content: string, index: number): string {
  const cleanTemplate = template.trim()
  const cleanContent = content.trim()
  const fallback = index === 0 ? "换个频道听听看📻" : "给耳朵换个口味🎧"

  if (!cleanTemplate) return cleanContent || fallback
  if (cleanTemplate === "{String}") return cleanContent || fallback

  if (cleanTemplate.includes("{String}")) {

    if (!cleanContent || /^[\s"“”'‘’]+$/.test(cleanContent)) {
      const stripped = cleanTemplate.replace(/^「\{String\}」[，,\s]*/, "").replace(/\{String\}/g, "").trim()
      return stripped || fallback
    }
    return cleanTemplate.replace(/\{String\}/g, cleanContent)
  }

  return cleanTemplate
}

async function hydrateRecommendShelfTracks(
  shelves: RecommendSongShelf[],
  jar: CookieJar,
  traceId?: string,
): Promise<void> {
  const allSongIds: number[] = []
  for (const shelf of shelves) {
    for (const song of shelf.songs) {
      if (song.songId && !allSongIds.includes(song.songId)) {
        allSongIds.push(song.songId)
      }
    }
  }
  if (!allSongIds.length) return

  const data = await musicu<any>(
    "music.trackInfo.UniformRuleCtrl",
    "CgiGetTrackInfo",
    {
      ids: allSongIds,
      types: allSongIds.map(() => 0),
    },
    jar,
    traceId,
  )

  if (!Array.isArray(data?.tracks)) throw new Error("推荐歌曲详情格式无效")
  const tracks: any[] = data.tracks
  const trackById = new Map<number, any>()
  for (const track of tracks) {
    const id = Number(track?.id ?? 0)
    if (id > 0) trackById.set(id, track)
  }

  for (const shelf of shelves) {
    shelf.songs = shelf.songs
      .map(song => {
        const detail = song.songId ? trackById.get(song.songId) : undefined
        const mid = String(detail?.mid || song.mid || "")
        if (!mid) return null
        const albumMid = String(detail?.album?.mid || "")
        return {
          ...song,
          mid,
          name: song.name || String(detail?.name || detail?.title || ""),
          singer:
            song.singer ||
            (Array.isArray(detail?.singer) ? detail.singer.map((s: any) => s?.name || "").join(" / ") : ""),
          album: String(detail?.album?.name || ""),
          albumMid,
          duration: Number(detail?.interval ?? 0),
          coverUrl: song.coverUrl || (albumMid ? coverUrl(albumMid) : ""),
        }
      })
      .filter((item): item is RecommendFeedSongItem => item !== null)
  }
}
