import { Session } from "../../domain/account/session"
import { Track, normalizeImageUrl } from "../../domain/music/models"
import {
  getAuthorAudios,
  getMvUrl,
  getSingerAlbums,
  getSingerBanners,
  getSingerMvs,
  SingerAlbum,
  SingerBanner,
  SingerMv,
} from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { trackFromAuthorAudio } from "../catalog/track_mapper"

export interface ArtistProfile {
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

export interface ArtistPage {
  profile: ArtistProfile | null
  songs: Track[]
  total: number
  pageTotal: number
  banners: SingerBanner[]
  albums: SingerAlbum[]
  mvs: SingerMv[]
}

function normalizeAvatar(avatar?: string): string | undefined {
  return normalizeImageUrl(avatar?.replace("{size}", "400"))
}

function normalizeBanners(banners: SingerBanner[] | null): SingerBanner[] {
  return (banners ?? []).map((b) => ({ ...b, imageUrl: normalizeImageUrl(b.imageUrl) }))
}

function normalizeAlbums(albums: SingerAlbum[] | null): SingerAlbum[] {
  return (albums ?? []).map((a) => ({ ...a, cover: normalizeImageUrl(a.cover) }))
}

export const artistService = {

  async load(
    session: Session | null,
    singerId: number | string,
    singerName: string
  ): Promise<ArtistPage> {
    const ctx = getSharedDeviceContext()
    const userid = session?.userid ?? "0"
    const token = session?.token ?? ""

    const [audios, banners, albums, mvs] = await Promise.all([
      getAuthorAudios(ctx, userid, token, singerId, singerName, 1, 30),
      getSingerBanners(ctx, userid, token, singerId),
      getSingerAlbums(ctx, userid, token, singerId, 1, 12),
      getSingerMvs(singerId, singerName, 1, 12),
    ])

    const profile: ArtistProfile | null = audios
      ? {
          name: audios.author.name,
          avatar: normalizeAvatar(audios.author.avatar),
          language: audios.author.language,
          intro: audios.author.intro,
          shortIntro: audios.author.shortIntro,
          songcount: audios.author.songcount,
          albumcount: audios.author.albumcount,
          mvcount: audios.author.mvcount,
          fans: audios.author.fans,
        }
      : null

    return {
      profile,
      songs: (audios?.songs ?? []).map((s) => trackFromAuthorAudio(s)),
      total: audios?.total ?? 0,
      pageTotal: audios?.pageTotal ?? 0,
      banners: normalizeBanners(banners),
      albums: normalizeAlbums(albums?.albums ?? null),
      mvs: (mvs ?? []).map((m) => ({ ...m, cover: normalizeImageUrl(m.cover) })),
    }
  },

  async loadSongs(
    session: Session | null,
    singerId: number | string,
    singerName: string,
    page: number,
    pagesize = 30
  ): Promise<Track[]> {
    const ctx = getSharedDeviceContext()
    const result = await getAuthorAudios(
      ctx,
      session?.userid ?? "0",
      session?.token ?? "",
      singerId,
      singerName,
      page,
      pagesize
    )
    return (result?.songs ?? []).map((s) => trackFromAuthorAudio(s))
  },

  async getMvPlaybackUrl(hash: string, session?: Session | null): Promise<string | null> {
    const ctx = getSharedDeviceContext()
    return getMvUrl(ctx, session?.userid ?? "0", session?.token ?? "", hash)
  },
}
