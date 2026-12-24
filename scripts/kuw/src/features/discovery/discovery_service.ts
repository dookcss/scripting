import { Session } from "../../domain/account/session"
import { Track, normalizeImageUrl } from "../../domain/music/models"
import {
  getCardTracks,
  getHomeBanner,
  getHomeCards,
  getRankSongs,
  getSpecialPlaylistTracks,
  getSpecialRecommend,
  HomeBannerItem,
  HomeCard,
  SpecialCard,
  SpecialPlaylistInfo,
} from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { sessionGet } from "../../infrastructure/persistence/session_bus"
import { trackFromCardSong, trackFromRankSong, trackFromSpecialPlaylistSong } from "../catalog/track_mapper"
import { log } from "../../core/logging/logger"

export type { SpecialCard, SpecialPlaylistInfo } from "../../infrastructure/kugou/api"

export interface HomeFeedCard {
  cardId: string
  title: string
  subtitle?: string
  tracks: Track[]
}

export interface HomeFeedBanner {
  id: string
  imageUrl?: string
  title?: string

  kind: "song" | "h5"
  song?: { hash: string; albumAudioId: string }
}

export interface HomeFeed {
  banners: HomeFeedBanner[]
  cards: HomeFeedCard[]
}

function b64DecodeUtf8(input: string): string {
  try {
    const b64 = input.replace(/-/g, "+").replace(/_/g, "/")
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  } catch {
    return ""
  }
}

function parseBanner(item: HomeBannerItem): HomeFeedBanner {
  const decoded = b64DecodeUtf8(item.unified_url ?? "")
  let data: { mixsongid?: string; audio_hash?: string; url?: string } = {}
  if (decoded) {
    try {
      data = JSON.parse(decoded)
    } catch {
      data = {}
    }
  }
  if (item.redirect === "Song" && data.mixsongid && data.audio_hash) {
    return {
      id: String(item.id),
      imageUrl: normalizeImageUrl(item.image),
      title: item.title,
      kind: "song",
      song: { hash: data.audio_hash, albumAudioId: String(data.mixsongid) },
    }
  }
  return { id: String(item.id), imageUrl: normalizeImageUrl(item.image), title: item.title, kind: "h5" }
}

const CARD_TITLE_BY_ID: Record<number, string> = {
  3001: "私人专属好歌",
  3004: "每日推荐",
  3032: "歌词卡",
  3101: "热歌榜",
}

function cardTitleOf(card: HomeCard): string {
  return (
    card.card.card_title ||
    card.card.song_name ||
    CARD_TITLE_BY_ID[Number(card.card.card_id)] ||
    "每日推荐"
  )
}

function cardToFeedCard(card: HomeCard): HomeFeedCard {
  return {
    cardId: String(card.card.card_id ?? "0"),
    title: cardTitleOf(card),
    subtitle: card.card.start_day ? `${card.card.start_day} ~ ${card.card.end_day ?? ""}` : undefined,
    tracks: card.songs.map((song) => trackFromCardSong(song)),
  }
}

export async function loadHomeFeed(session: Session | null): Promise<HomeFeed | null> {
  const ctx = getSharedDeviceContext()
  const userid = session?.userid ?? "0"
  const token = session?.token ?? ""

  const [banners, cards] = await Promise.all([
    getHomeBanner(ctx, userid),
    getHomeCards(ctx, userid, token, 3),
  ])
  let feedCards: HomeCard[] | null = cards
  if (!feedCards || feedCards.length === 0) {

    log.warn("discovery", "聚合接口不可用，降级单卡拉取")
    const fallbackIds = [3001, 3101, 3004]
    const settled = await Promise.all(
      fallbackIds.map(async (cardId) => {
        const songs = await getCardTracks(ctx, userid, token, cardId, 3)
        return songs && songs.length > 0
          ? ({ module: "", card: { card_id: cardId, card_title: CARD_TITLE_BY_ID[cardId] }, songs } as HomeCard)
          : null
      })
    )
    feedCards = settled.filter((c): c is HomeCard => c !== null)
  }

  return {
    banners: banners?.map(parseBanner) ?? [],
    cards: (feedCards ?? []).map(cardToFeedCard),
  }
}

export async function loadCardTracks(
  session: Session | null,
  cardId: string | number,
  pagesize = 30,
  page = 1
): Promise<Track[]> {
  const ctx = getSharedDeviceContext()

  const activeSession = sessionGet<{ userid: string; token: string }>("kuw_session")
  const userid = activeSession?.userid ?? session?.userid ?? "0"
  const token = activeSession?.token ?? session?.token ?? ""
  log.info("discovery", "加载卡片歌曲:", "cardId=", cardId, "userid=", userid)
  const songs = await getCardTracks(
    ctx,
    userid,
    token,
    Number(cardId),
    pagesize,
    "",
    page
  )
  return (songs ?? []).map((song) => trackFromCardSong(song))
}

export async function loadSpecialPlaylists(
  session: Session | null,
  page = 1
): Promise<SpecialCard[] | null> {
  const ctx = getSharedDeviceContext()
  const list = await getSpecialRecommend(ctx, session?.userid ?? "0", session?.token ?? "", page, 30)
  return (list ?? []).map((it) => ({ ...it, cover: normalizeImageUrl(it.cover) }))
}

export async function loadRankTracks(
  session: Session | null,
  rankId: number,
  page = 1,
  pageSize = 100
): Promise<{ tracks: Track[]; total: number } | null> {
  const ctx = getSharedDeviceContext()
  const result = await getRankSongs(
    ctx,
    session?.userid ?? "0",
    session?.token ?? "",
    rankId,
    page,
    pageSize
  )
  if (!result) return null
  return {
    tracks: (result.songs ?? []).map((s) => trackFromRankSong(s)),
    total: result.total ?? 0,
  }
}

export async function loadSpecialPlaylist(
  gid: string,
  suid: string,
  specialid?: number,
  page = 0,
  pageSize = 30
): Promise<{ info: SpecialPlaylistInfo | null; tracks: Track[]; total: number } | null> {
  const ctx = getSharedDeviceContext()
  const result = await getSpecialPlaylistTracks(ctx, gid, suid, specialid, page, pageSize)
  if (!result) return null
  return {
    info: result.info,
    tracks: result.songs.map(trackFromSpecialPlaylistSong),
    total: result.total,
  }
}
