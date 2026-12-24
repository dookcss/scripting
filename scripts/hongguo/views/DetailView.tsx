import {
  Button,
  HStack,
  Image,
  ScrollView,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { fetchDetail } from "../core/api"
import { logError, logInfo } from "../core/logger"
import { formatCount, formatRelativeTime } from "../core/format"
import type { Review, SeriesDetail, SeriesSocialInfo } from "../core/types"
import {
  BRAND_COLOR,
  CoverImage,
  ErrorView,
  FILL_LEADING,
  SkeletonDetail,
  TagChip,
} from "./Common"
import { EpisodeGrid } from "./EpisodeGrid"

const COVER_WIDTH = 108
const COVER_HEIGHT = 162
const EPISODE_PAGE_SIZE = 15

export function DetailView({
  seriesId,
  onPlayEpisode,
  onOpenCache,
  onOpenHistory,
}: {
  seriesId: string
  onPlayEpisode: (seriesId: string, vid: string) => void
  onOpenCache?: () => void
  onOpenHistory?: () => void
}) {
  const [detail, setDetail] = useState<SeriesDetail | null>(null)
  const [social, setSocial] = useState<SeriesSocialInfo | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState("")

  const [tipMessage, setTipMessage] = useState("")
  const [tipVisible, setTipVisible] = useState(false)

  const load = () => {
    setIsLoading(true)
    setErrorMessage("")

    logInfo("detail", `加载剧集详情 series=${seriesId}`)

    fetchDetail(seriesId)
      .then(result => {
        setDetail(result.detail)
        setSocial(result.social)
      })
      .catch(error => {
        logError("detail", `加载剧集详情失败 series=${seriesId}:`, error)
        setErrorMessage(error instanceof Error ? error.message : String(error))
        setDetail(null)
        setSocial(null)
      })
      .finally(() => setIsLoading(false))
  }

  useEffect(() => {
    load()
  }, [seriesId])

  if (isLoading) {
    return (
      <ScrollView navigationTitle="红果剧场" navigationBarTitleDisplayMode="inline">
        <SkeletonDetail />
      </ScrollView>
    )
  }
  if (errorMessage) return <ErrorView message={errorMessage} onRetry={load} />
  if (!detail) return null

  const episodeCount = detail.vid_list.length

  const remaining = episodeCount - EPISODE_PAGE_SIZE

  return (
    <ScrollView
      navigationTitle="红果剧场"
      navigationBarTitleDisplayMode="inline"
      toolbar={
        onOpenCache || onOpenHistory
          ? {
              topBarTrailing: [
                ...(onOpenHistory
                  ? [
                      <Button
                        title=""
                        systemImage="clock.arrow.circlepath"
                        action={onOpenHistory}
                      />,
                    ]
                  : []),
                ...(onOpenCache ? [<Button title="缓存" action={onOpenCache} />] : []),
              ],
            }
          : undefined
      }
      toast={{
        message: tipMessage,
        isPresented: tipVisible,
        onChanged: setTipVisible,
        position: "center",
        duration: 1.8,
      }}
    >
      <VStack alignment="leading" spacing={18} padding={{ bottom: 24 }} frame={FILL_LEADING}>

        <HStack spacing={14} alignment="top" padding={{ horizontal: 16, top: 12 }} frame={FILL_LEADING}>
          <CoverImage url={detail.series_cover} width={COVER_WIDTH} height={COVER_HEIGHT} cornerRadius={10} />

          <VStack alignment="leading" spacing={8} frame={FILL_LEADING}>
            <Text font="title3" bold lineLimit={2} frame={FILL_LEADING}>
              {detail.series_name}
            </Text>

            <HStack spacing={8} alignment="center">
              <Text font="caption" foregroundStyle={BRAND_COLOR}>
                {detail.episode_right_text ?? `全${detail.episode_cnt}集`}
              </Text>
            </HStack>

            <SocialStats social={social} />

            {detail.tags.length > 0 ? (
              <HStack spacing={4} alignment="center">
                {detail.tags.slice(0, 4).map(tag => (
                  <TagChip key={tag} text={tag} />
                ))}
              </HStack>
            ) : null}

            <Text
              font="footnote"
              foregroundStyle="white"
              padding={{ horizontal: 16, vertical: 7 }}
              background={{ style: BRAND_COLOR, shape: { type: "rect", cornerRadius: 8 } }}
              onTapGesture={() => {
                const firstVid = detail.vid_list[0]
                if (firstVid) onPlayEpisode(detail.series_id, firstVid)
              }}
            >
              播放第 1 集
            </Text>
          </VStack>
        </HStack>

        {detail.series_intro ? (
          <VStack alignment="leading" spacing={6} padding={{ horizontal: 16 }} frame={FILL_LEADING}>
            <Text font="headline" bold>
              剧情简介
            </Text>
            <Text font="footnote" foregroundStyle="secondaryLabel" frame={FILL_LEADING}>
              {detail.series_intro}
            </Text>
          </VStack>
        ) : null}

        {detail.celebrities.length > 0 ? (
          <VStack alignment="leading" spacing={8} frame={FILL_LEADING}>
            <Text font="headline" bold padding={{ horizontal: 16 }}>
              演职人员
            </Text>
            <ScrollView axes="horizontal" scrollIndicator="hidden">
              <HStack spacing={14} alignment="top" padding={{ horizontal: 16 }}>
                {detail.celebrities.map(celebrity => (
                  <VStack key={celebrity.celebrity_id} alignment="center" spacing={4} frame={{ width: 64 }}>
                    <Image
                      imageUrl={celebrity.avatar}
                      frame={{ width: 56, height: 56 }}
                      clipShape="circle"
                      resizable={true}
                      scaleToFill={true}
                    />
                    <Text font="caption2" lineLimit={1} frame={FILL_LEADING}>
                      {celebrity.nickname}
                    </Text>
                    <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1} frame={FILL_LEADING}>
                      {celebrity.sub_title}
                    </Text>
                  </VStack>
                ))}
              </HStack>
            </ScrollView>
          </VStack>
        ) : null}

        <VStack alignment="leading" spacing={10} padding={{ horizontal: 16 }} frame={FILL_LEADING}>
          <HStack spacing={8} alignment="center" frame={FILL_LEADING}>
            <Text font="headline" bold>
              选集
            </Text>
            <Text font="caption" foregroundStyle="tertiaryLabel">
              {`共 ${episodeCount} 集`}
            </Text>
          </HStack>

          <Text font="caption2" foregroundStyle="secondaryLabel" frame={FILL_LEADING}>
            剧集首次播放均需下载并解密，带 ↓ 标记的表示尚未缓存
          </Text>

          <EpisodeGrid
            vids={detail.vid_list}
            onSelect={vid => onPlayEpisode(detail.series_id, vid)}
          />

          {remaining > 0 ? (
            <Text font="caption2" foregroundStyle="tertiaryLabel" frame={FILL_LEADING}>
              {`左右滑动翻页查看全部 ${episodeCount} 集`}
            </Text>
          ) : null}
        </VStack>

        <ReviewList
          reviews={social?.reviews?.reviews ?? []}
          totalCount={social?.reviews?.total_count}
        />
      </VStack>
    </ScrollView>
  )
}

function SocialStats({ social }: { social: SeriesSocialInfo | null }) {
  if (!social) return null

  const parts: string[] = []
  if (typeof social.rating === "number" && social.rating > 0) parts.push(`评分 ${social.rating}`)
  if (social.hot_score_data?.text) parts.push(social.hot_score_data.text)
  if (social.series_like_count) parts.push(`${formatCount(social.series_like_count)} 点赞`)
  if (social.series_favorite_count) parts.push(`${formatCount(social.series_favorite_count)} 收藏`)

  if (parts.length === 0 && !social.rank_label) return null

  return (
    <VStack alignment="leading" spacing={3} frame={FILL_LEADING}>
      {parts.length > 0 ? (
        <Text font="caption2" foregroundStyle="secondaryLabel" frame={FILL_LEADING}>
          {parts.join(" · ")}
        </Text>
      ) : null}
      {social.rank_label ? (
        <Text font="caption2" foregroundStyle={BRAND_COLOR} frame={FILL_LEADING}>
          {social.rank_label}
        </Text>
      ) : null}
    </VStack>
  )
}

export function ReviewList({
  reviews,
  totalCount,
}: {
  reviews: Review[]
  totalCount?: string | number
}) {
  if (reviews.length === 0) return null

  return (
    <VStack alignment="leading" spacing={12} padding={{ horizontal: 16 }} frame={FILL_LEADING}>
      <HStack spacing={8} alignment="center" frame={FILL_LEADING}>
        <Text font="headline" bold>
          热门评论
        </Text>
        {totalCount !== undefined ? (
          <Text font="caption" foregroundStyle="tertiaryLabel">
            {`共 ${formatCount(totalCount)} 条`}
          </Text>
        ) : null}
      </HStack>

      {reviews.map((review, index) => (
        <HStack key={`${review.user_name}-${index}`} spacing={10} alignment="top" frame={FILL_LEADING}>
          <Image
            imageUrl={review.user_avatar}
            frame={{ width: 32, height: 32 }}
            clipShape="circle"
            resizable={true}
            scaleToFill={true}
          />

          <VStack alignment="leading" spacing={4} frame={FILL_LEADING}>
            <HStack spacing={8} alignment="center">
              <Text font="caption" foregroundStyle="secondaryLabel">
                {review.user_name}
              </Text>
              <Text font="caption2" foregroundStyle="tertiaryLabel">
                {formatRelativeTime(review.create_time)}
              </Text>
            </HStack>

            <Text font="footnote" frame={FILL_LEADING}>
              {review.content}
            </Text>

            {review.digg_count ? (
              <Text font="caption2" foregroundStyle="tertiaryLabel">
                {`${formatCount(review.digg_count)} 赞`}
              </Text>
            ) : null}
          </VStack>
        </HStack>
      ))}
    </VStack>
  )
}
