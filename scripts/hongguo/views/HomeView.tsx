import { HStack, Image, ScrollView, Spacer, Text, VStack, ZStack, useEffect, useState } from "scripting"
import { fetchHome } from "../core/api"
import { loadCachedHome, saveCachedHome } from "../core/feedCache"
import { logError, logInfo } from "../core/logger"
import type { HomeBanner, HomeData, HomeSection, SeriesCard } from "../core/types"
import { BRAND_COLOR, CoverImage, EmptyView, ErrorView, FILL_LEADING, SkeletonHome } from "./Common"

const CARD_WIDTH = 112
const CARD_COVER_HEIGHT = Math.round((CARD_WIDTH * 3) / 2)

const BANNER_WIDTH = 320
const BANNER_HEIGHT = 180

function LandscapeCard({
  series,
  onSelect,
}: {
  series: SeriesCard
  onSelect: (series: SeriesCard) => void
}) {
  return (
    <VStack
      alignment="leading"
      spacing={6}
      frame={{ width: CARD_WIDTH }}
      onTapGesture={() => onSelect(series)}
    >
      <ZStack frame={{ width: CARD_WIDTH, height: CARD_COVER_HEIGHT }}>
        <CoverImage url={series.series_cover} width={CARD_WIDTH} height={CARD_COVER_HEIGHT} />

        {series.rank !== undefined && series.rank <= 3 ? (
          <VStack spacing={0} frame={{ width: CARD_WIDTH, height: CARD_COVER_HEIGHT }}>
            <HStack
              alignment="center"
              frame={{ width: CARD_WIDTH }}
              padding={{ horizontal: 5, vertical: 5 }}
            >
              <Spacer />
              <Text
                font="caption"
                bold
                foregroundStyle="white"
                padding={{ horizontal: 6, vertical: 2 }}
                background={{
                  style: BRAND_COLOR,
                  shape: { type: "rect", cornerRadius: 4 },
                }}
              >
                {`TOP ${series.rank}`}
              </Text>
            </HStack>
            <Spacer />
          </VStack>
        ) : null}

        <VStack spacing={0} frame={{ width: CARD_WIDTH, height: CARD_COVER_HEIGHT }}>
          <Spacer />
          <HStack
            alignment="center"
            frame={{ width: CARD_WIDTH }}
            padding={{ horizontal: 6, vertical: 4 }}
          >
            <Text
              font="caption2"
              foregroundStyle="white"
              padding={{ horizontal: 5, vertical: 2 }}
              background={{ style: "rgba(0,0,0,0.6)", shape: { type: "rect", cornerRadius: 4 } }}
            >
              {series.episode_right_text ?? `全${series.episode_cnt}集`}
            </Text>
            <Spacer />
          </HStack>
        </VStack>
      </ZStack>

      <Text font="caption" lineLimit={2} frame={FILL_LEADING}>
        {series.series_title}
      </Text>
    </VStack>
  )
}

function BannerView({
  banner,
  onSelect,
}: {
  banner: HomeBanner
  onSelect: (banner: HomeBanner) => void
}) {
  const cover = banner.background_cover ?? banner.series_cover ?? ""

  return (
    <ZStack
      frame={{ width: BANNER_WIDTH, height: BANNER_HEIGHT }}
      clipShape={{ type: "rect", cornerRadius: 12 }}
      onTapGesture={() => onSelect(banner)}
    >
      {cover ? (
        <Image
          imageUrl={cover}
          frame={{ width: BANNER_WIDTH, height: BANNER_HEIGHT }}
          resizable={true}
          scaleToFill={true}
        />
      ) : (
        <VStack frame={{ width: BANNER_WIDTH, height: BANNER_HEIGHT }} background="secondarySystemBackground" />
      )}

      <VStack spacing={0} frame={{ width: BANNER_WIDTH, height: BANNER_HEIGHT }}>
        <Spacer />
        <VStack
          alignment="leading"
          spacing={2}
          padding={{ horizontal: 12, vertical: 10 }}
          frame={{ width: BANNER_WIDTH }}
          background={{ style: "rgba(0,0,0,0.45)", shape: { type: "rect", cornerRadius: 0 } }}
        >
          <Text font="subheadline" bold foregroundStyle="white" lineLimit={1}>
            {banner.series_name}
          </Text>
          <Text font="caption2" foregroundStyle="white" lineLimit={2} opacity={0.85}>
            {banner.series_intro}
          </Text>
        </VStack>
      </VStack>
    </ZStack>
  )
}

function SectionRow({
  section,
  onSelect,
}: {
  section: HomeSection
  onSelect: (series: SeriesCard) => void
}) {
  return (
    <VStack alignment="leading" spacing={10} frame={FILL_LEADING}>
      <Text font="headline" bold padding={{ horizontal: 16 }}>
        {section.tab_name}
      </Text>

      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={12} alignment="top" padding={{ horizontal: 16 }}>
          {section.video_list.map(series => (
            <LandscapeCard key={series.series_id} series={series} onSelect={onSelect} />
          ))}
        </HStack>
      </ScrollView>
    </VStack>
  )
}

export function HomeView({
  onSelectSeries,
}: {
  onSelectSeries: (seriesId: string) => void
}) {

  const [cachedHome] = useState(loadCachedHome)
  const [sections, setSections] = useState<HomeSection[]>(cachedHome?.homeSections ?? [])
  const [banners, setBanners] = useState<HomeBanner[]>(cachedHome?.bannerList ?? [])
  const [isLoading, setIsLoading] = useState(!cachedHome)
  const [errorMessage, setErrorMessage] = useState("")
  const hasContent = sections.length > 0 || banners.length > 0

  const applyHome = (data: HomeData) => {
    setSections(data.homeSections)
    setBanners(data.bannerList)
    saveCachedHome(data)
  }

  const load = () => {
    if (!hasContent) setIsLoading(true)
    setErrorMessage("")

    logInfo("home", `加载首页${hasContent ? "（已有缓存内容，后台刷新）" : ""}`)

    fetchHome()
      .then(applyHome)
      .catch(error => {
        logError("home", "加载首页失败:", error)
        setErrorMessage(error instanceof Error ? error.message : String(error))
      })
      .finally(() => setIsLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  if (isLoading && !hasContent) {
    return (
      <ScrollView>
        <SkeletonHome />
      </ScrollView>
    )
  }
  if (errorMessage && !hasContent) return <ErrorView message={errorMessage} onRetry={load} />
  if (!hasContent) return <EmptyView text="暂无内容" />

  return (
    <ScrollView>
      <VStack alignment="leading" spacing={22} padding={{ bottom: 24 }} frame={FILL_LEADING}>
        {errorMessage ? (
          <Text
            font="caption"
            foregroundStyle="systemOrange"
            padding={{ horizontal: 16 }}
            frame={FILL_LEADING}
            onTapGesture={load}
          >
            {"网络不可用，正在显示上次内容，点此重试"}
          </Text>
        ) : null}
        {banners.length > 0 ? (
          <ScrollView axes="horizontal" scrollIndicator="hidden">
            <HStack spacing={12} padding={{ horizontal: 16 }}>
              {banners.map(banner => (
                <BannerView
                  key={banner.series_id}
                  banner={banner}
                  onSelect={item => onSelectSeries(item.series_id)}
                />
              ))}
            </HStack>
          </ScrollView>
        ) : null}

        {sections.map(section => (
          <SectionRow
            key={section.tab_type}
            section={section}
            onSelect={series => onSelectSeries(series.series_id)}
          />
        ))}
      </VStack>
    </ScrollView>
  )
}
