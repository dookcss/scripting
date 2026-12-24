import { Button, HStack, Image, NavigationLink, ScrollView, Spacer, TabView, Text, VStack, useEffect, useState } from "scripting"
import { log } from "../../../core/logging/logger"
import { formatCount } from "../../../core/utils/format"
import { Session } from "../../../domain/account/session"
import { Track } from "../../../domain/music/models"
import { artistService, ArtistPage } from "../../../features/artist/artist_service"
import { player } from "../../../features/player/player"
import { ErrorView } from "../../components/error_view"
import { LoadingView } from "../../components/loading_view"
import { TrackRow } from "../../components/track_row"
import { ACCENT } from "../../theme/theme"
import { AlbumDetailView } from "../album/album_detail"
import { MvPlayerView } from "../mv/mv_player"

const PAD = 16

function CoverImagePlaceholder() {
  return (
    <VStack
      frame={{ width: 120, height: 120 }}
      alignment="center"
      background="secondarySystemFill"
      clipShape={{ type: "rect", cornerRadius: 12 }}
    >
      <Image systemName="music.note" font={30} foregroundStyle="secondaryLabel" />
    </VStack>
  )
}

function ArtistBannerSection({ banners }: { banners: { id: string; imageUrl?: string; title?: string }[] }) {
  const [index, setIndex] = useState(0)
  const count = banners.length
  if (count === 0) return null

  return (
    <VStack spacing={8} frame={{ maxWidth: "infinity" }} padding={{ top: 4, bottom: 4 }}>
      <TabView
        tabIndex={index}
        onTabIndexChanged={(i) => setIndex(i)}
        tabViewStyle="pageNeverDisplayIndex"
        frame={{ maxWidth: "infinity", minHeight: 156 }}
      >
        {banners.map((b, i) => (
          <VStack
            key={`banner-${b.id}`}
            tag={i}
            padding={{ horizontal: PAD }}
            frame={{ maxWidth: "infinity", minHeight: 156 }}
            alignment="leading"
          >
            {b.imageUrl ? (
              <Image
                imageUrl={b.imageUrl}
                resizable={true}
                scaleToFill={true}
                frame={{ maxWidth: "infinity", minHeight: 130 }}
                clipShape={{ type: "rect", cornerRadius: 14 }}
                placeholder={
                  <VStack
                    frame={{ maxWidth: "infinity", minHeight: 130 }}
                    alignment="center"
                    background="secondarySystemFill"
                    clipShape={{ type: "rect", cornerRadius: 14 }}
                  >
                    <Image systemName="photo" font={28} foregroundStyle="secondaryLabel" />
                  </VStack>
                }
              />
            ) : null}
            {b.title ? (
              <Text lineLimit={1} font="caption" foregroundStyle="secondaryLabel" padding={{ top: 5, leading: 2 }}>
                {b.title}
              </Text>
            ) : null}
          </VStack>
        ))}
      </TabView>

      {count > 1 ? (
        <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
          {banners.map((_, i) => (
            <VStack
              key={i}
              frame={{ width: i === index ? 16 : 5, height: 5 }}
              background={i === index ? ACCENT : "secondarySystemFill"}
              clipShape={{ type: "capsule", style: "circular" }}
            />
          ))}
        </HStack>
      ) : null}
    </VStack>
  )
}

function SectionHeader({ title, trailing }: { title: string; trailing?: JSX.Element }) {
  return (
    <HStack padding={{ horizontal: PAD, top: 8 }} frame={{ maxWidth: "infinity" }}>
      <Text font="headline" fontWeight="bold">{title}</Text>
      <Spacer />
      {trailing}
    </HStack>
  )
}

export function SingerView({
  singerId,
  singerName,
  session,
}: {
  singerId: string | number
  singerName: string
  session: Session | null
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pageData, setPageData] = useState<ArtistPage | null>(null)
  const [songs, setSongs] = useState<Track[]>([])
  const [songPage, setSongPage] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await artistService.load(session, singerId, singerName)
        setPageData(data)
        setSongs(data.songs)
        setSongPage(1)
        log.info("artist", "加载歌手主页:", singerName, "歌曲=", data.songs.length, "专辑=", data.albums.length, "MV=", data.mvs.length)
      } catch (e) {
        log.error("artist", "歌手主页加载异常:", e)
        setError("加载失败，请稍后重试")
      } finally {
        setLoading(false)
      }
    })()
  }, [singerId])

  const handleLoadMore = async () => {
    if (!pageData || loadingMore) return
    const next = songPage + 1
    setLoadingMore(true)
    try {
      const more = await artistService.loadSongs(session, singerId, singerName, next, 30)
      if (more.length > 0) {
        setSongs((prev) => [...prev, ...more])
        setSongPage(next)
      }
    } catch (e) {
      log.warn("artist", "加载更多失败:", e)
    } finally {
      setLoadingMore(false)
    }
  }

  const profile = pageData?.profile

  return (
    <ScrollView navigationTitle={singerName} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {loading ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <LoadingView />
        </VStack>
      ) : error ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ErrorView message={error} onRetry={() => { setLoading(true); setError(null); void artistService.load(session, singerId, singerName).then(setPageData).finally(() => setLoading(false)) }} />
        </VStack>
      ) : (
        <VStack spacing={0} padding={{ top: 4, bottom: 110 }}>

          {profile ? (
            <HStack spacing={14} padding={{ horizontal: PAD, vertical: 12 }}>
              {profile.avatar ? (
                <Image
                  imageUrl={profile.avatar}
                  resizable={true}
                  scaleToFill={true}
                  frame={{ width: 72, height: 72 }}
                  clipShape={{ type: "rect", cornerRadius: 36 }}
                />
              ) : (
                <VStack
                  frame={{ width: 72, height: 72 }}
                  background="tertiarySystemFill"
                  clipShape={{ type: "rect", cornerRadius: 36 }}
                  alignment="center"
                >
                  <Image systemName="person.fill" font={30} foregroundStyle="secondaryLabel" />
                </VStack>
              )}
              <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font="title2" fontWeight="bold" lineLimit={1}>{profile.name}</Text>
                <HStack spacing={10}>
                  {profile.fans !== undefined ? (
                    <Text font="caption" foregroundStyle="secondaryLabel">{formatCount(profile.fans)} 粉丝</Text>
                  ) : null}
                  {profile.songcount !== undefined ? (
                    <Text font="caption" foregroundStyle="secondaryLabel">{profile.songcount} 首歌</Text>
                  ) : null}
                </HStack>
                {profile.shortIntro ? (
                  <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={2}>
                    {profile.shortIntro}
                  </Text>
                ) : null}
              </VStack>
            </HStack>
          ) : null}

          {pageData && pageData.banners.length > 0 ? (
            <ArtistBannerSection banners={pageData.banners} />
          ) : null}

          <SectionHeader
            title="热门歌曲"
            trailing={
              songs.length > 0 ? (
                <Button buttonStyle="plain" action={() => void player.playTracks(songs, 0)}>
                  <HStack spacing={4}>
                    <Image systemName="play.fill" font={12} foregroundStyle={ACCENT} />
                    <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>播放全部</Text>
                  </HStack>
                </Button>
              ) : undefined
            }
          />
          <VStack spacing={0}>
            {songs.map((track) => (
              <TrackRow key={`singer-${track.id}`} track={track} />
            ))}
          </VStack>
          {pageData && songPage * 30 < pageData.pageTotal ? (
            <VStack padding={{ horizontal: PAD, top: 10 }} frame={{ maxWidth: "infinity" }}>

              <Button
                title={loadingMore ? "加载中…" : "加载更多"}
                tint={ACCENT}
                buttonStyle="bordered"
                action={handleLoadMore}
              >
                <HStack frame={{ maxWidth: "infinity" }}>
                  <Spacer />
                  <Text font="body" foregroundStyle={ACCENT}>
                    {loadingMore ? "加载中…" : "加载更多"}
                  </Text>
                  <Spacer />
                </HStack>
              </Button>
            </VStack>
          ) : pageData && songs.length > 0 ? (
            <Text font="caption" foregroundStyle="tertiaryLabel" padding={{ horizontal: PAD, top: 8 }}>
              共 {pageData.pageTotal} 首歌曲
            </Text>
          ) : null}

          {pageData && pageData.albums.length > 0 ? (
            <>
              <SectionHeader title="专辑" trailing={
                <Text font="subheadline" foregroundStyle="secondaryLabel">{pageData.albums.length} 张</Text>
              } />
              <ScrollView axes="horizontal" padding={{ horizontal: PAD, top: 8 }}>
                <HStack spacing={14} alignment="top">
                  {pageData.albums.map((album) => (
                    <NavigationLink
                      key={`album-${album.albumId}`}
                      destination={
                        <AlbumDetailView
                          albumId={album.albumId}
                          title={album.name}
                          cover={album.cover}
                          subtitle={album.publishTime ? `${album.publishTime.slice(0, 4)} 年发行` : undefined}
                          session={session}
                        />
                      }
                    >
                      <VStack spacing={5} frame={{ width: 120 }}>
                        {album.cover ? (
                          <Image
                            imageUrl={album.cover.replace("{size}", "400")}
                            resizable={true}
                            scaleToFill={true}
                            frame={{ width: 120, height: 120 }}
                            clipShape={{ type: "rect", cornerRadius: 12 }}
                            placeholder={<CoverImagePlaceholder />}
                          />
                        ) : (
                          <CoverImagePlaceholder />
                        )}
                        <Text lineLimit={1} font="subheadline" fontWeight="medium">{album.name}</Text>
                        <Text lineLimit={1} font="caption" foregroundStyle="secondaryLabel">
                          {album.publishTime ? album.publishTime.slice(0, 4) : "年份未知"} · {album.songcount} 首
                        </Text>
                      </VStack>
                    </NavigationLink>
                  ))}
                </HStack>
              </ScrollView>
            </>
          ) : null}

          {pageData && pageData.mvs.length > 0 ? (
            <>
              <SectionHeader title="MV" trailing={<Text font="subheadline" foregroundStyle="secondaryLabel">{pageData.mvs.length} 个</Text>} />
              <ScrollView axes="horizontal" padding={{ horizontal: PAD, top: 4 }}>
                <HStack spacing={12} alignment="top">
                  {pageData.mvs.map((mv) => (
                    <NavigationLink
                      key={`mv-${mv.hash}`}
                      destination={<MvPlayerView hash={mv.hash} title={mv.title} artist={singerName} session={session} />}
                    >
                      <VStack spacing={4} frame={{ width: 160 }}>
                        {mv.cover ? (
                          <Image
                            imageUrl={mv.cover}
                            resizable={true}
                            scaleToFill={true}
                            frame={{ width: 160, height: 100 }}
                            clipShape={{ type: "rect", cornerRadius: 10 }}
                            placeholder={<VStack frame={{ width: 160, height: 100 }} alignment="center" background="secondarySystemFill" clipShape={{ type: "rect", cornerRadius: 10 }}>
                              <Image systemName="play.rectangle.fill" font={28} foregroundStyle="secondaryLabel" />
                            </VStack>}
                          />
                        ) : (
                          <VStack frame={{ width: 160, height: 100 }} alignment="center" background="secondarySystemFill" clipShape={{ type: "rect", cornerRadius: 10 }}>
                            <Image systemName="play.rectangle.fill" font={28} foregroundStyle="secondaryLabel" />
                          </VStack>
                        )}
                        <Text lineLimit={1} font="caption" foregroundStyle="secondaryLabel">{mv.title}</Text>
                      </VStack>
                    </NavigationLink>
                  ))}
                </HStack>
              </ScrollView>
            </>
          ) : null}
        </VStack>
      )}
    </ScrollView>
  )
}
