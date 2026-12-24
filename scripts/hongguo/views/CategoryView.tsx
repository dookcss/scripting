import { HStack, ScrollView, Text, VStack, useEffect, useRef, useState } from "scripting"
import { fetchCategory } from "../core/api"
import { logError, logInfo } from "../core/logger"
import { CATEGORY_ROUTES, CATEGORY_PAGE_SIZE } from "../core/config"
import type { CategoryData, SelectorItem } from "../core/types"
import { BRAND_COLOR, EmptyView, ErrorView, FILL_CENTER, FILL_LEADING, PAGE_FRAME, SeriesGrid, SkeletonGrid } from "./Common"

export function CategoryView({
  onSelectSeries,
}: {
  onSelectSeries: (seriesId: string) => void
}) {
  const [routeIndex, setRouteIndex] = useState(0)
  const [tagSlug, setTagSlug] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<CategoryData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState("")

  const route = CATEGORY_ROUTES[routeIndex]
  const requestKeyRef = useRef("")

  const load = (targetRouteIndex: number, targetTagSlug: string, targetPage: number) => {
    const requestKey = `${targetRouteIndex}:${targetTagSlug}:${targetPage}`
    const isSameRequest = requestKeyRef.current === requestKey
    requestKeyRef.current = requestKey

    if (!isSameRequest) setData(null)
    if (!isSameRequest || data == null) setIsLoading(true)
    setErrorMessage("")

    logInfo("category", `加载分类 ${CATEGORY_ROUTES[targetRouteIndex].route} 第 ${targetPage} 页${targetTagSlug ? `（标签 ${targetTagSlug}）` : ""}`)

    fetchCategory(CATEGORY_ROUTES[targetRouteIndex].route, targetPage, targetTagSlug)
      .then(setData)
      .catch(error => {
        logError("category", "加载分类失败:", error)
        setErrorMessage(error instanceof Error ? error.message : String(error))
      })
      .finally(() => setIsLoading(false))
  }

  useEffect(() => {
    load(routeIndex, tagSlug, page)
  }, [routeIndex, tagSlug, page])

  const switchRoute = (index: number) => {
    if (index === routeIndex) return
    setRouteIndex(index)
    setTagSlug("")
    setPage(1)
  }

  const switchTag = (slug: string) => {
    if (slug === tagSlug) return
    setTagSlug(slug)
    setPage(1)
  }

  const totalPages = data?.pagination.totalPages ?? 1

  return (
    <VStack alignment="leading" spacing={0} frame={PAGE_FRAME}>

      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={8} alignment="center" padding={{ horizontal: 16, vertical: 10 }}>
          {CATEGORY_ROUTES.map((item, index) => {

            const labelWidth = item.label.length * 15 + 24

            return (
              <Text
                key={item.route}
                font="footnote"
                foregroundStyle={index === routeIndex ? "white" : "label"}
                lineLimit={1}
                frame={{ width: labelWidth, height: 30 }}
                multilineTextAlignment="center"
                background={{
                  style: index === routeIndex ? BRAND_COLOR : "secondarySystemBackground",
                  shape: { type: "rect", cornerRadius: 14 },
                }}
                onTapGesture={() => switchRoute(index)}
              >
                {item.label}
              </Text>
            )
          })}
        </HStack>
      </ScrollView>

      {isLoading && !data ? (
        <ScrollView>
          <VStack alignment="leading" spacing={14} frame={FILL_LEADING}>
            <SkeletonGrid />
          </VStack>
        </ScrollView>
      ) : null}
      {!isLoading && errorMessage && !data ? (
        <ErrorView message={errorMessage} onRetry={() => load(routeIndex, tagSlug, page)} />
      ) : null}
      {!isLoading && !errorMessage && data && data.recommendList.length === 0 ? (
        <EmptyView text={tagSlug ? "该标签下暂无内容" : "该分类暂无内容"} />
      ) : null}

      {data ? (
        <ScrollView>
          <VStack alignment="leading" spacing={14} frame={FILL_LEADING} padding={{ bottom: 20 }}>
            {errorMessage ? (
              <Text
                font="caption"
                foregroundStyle="systemOrange"
                padding={{ horizontal: 16 }}
                frame={FILL_LEADING}
                onTapGesture={() => load(routeIndex, tagSlug, page)}
              >
                {"网络不可用，正在显示上次内容，点此重试"}
              </Text>
            ) : null}
            <TagStrip tags={data.selectorList} activeSlug={tagSlug} onSelect={switchTag} />

            <SeriesGrid seriesList={data.recommendList} onSelect={series => onSelectSeries(series.series_id)} />

            <Pager
              page={page}
              totalPages={totalPages}
              total={data.pagination.total}
              pageSize={CATEGORY_PAGE_SIZE}
              onPrev={() => page > 1 && setPage(page - 1)}
              onNext={() => page < totalPages && setPage(page + 1)}
            />
          </VStack>
        </ScrollView>
      ) : null}
    </VStack>
  )
}

export function TagStrip({
  tags,
  activeSlug,
  onSelect,
}: {
  tags: SelectorItem[]
  activeSlug: string
  onSelect: (slug: string) => void
}) {
  if (tags.length === 0) return null

  return (
    <VStack alignment="leading" spacing={6} padding={{ horizontal: 16 }} frame={FILL_LEADING}>
      <HStack spacing={6} alignment="center" frame={FILL_LEADING}>
        <Text font="caption2" foregroundStyle="tertiaryLabel">
          分类标签
        </Text>
        {activeSlug ? (
          <Text
            font="caption2"
            foregroundStyle={BRAND_COLOR}
            onTapGesture={() => onSelect("")}
          >
            清除筛选
          </Text>
        ) : null}
      </HStack>

      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={6} alignment="center">
          {tags.map(tag => {

            const labelWidth = Math.max(44, tag.show_name.length * 13 + 16)
            const isActive = tag.selector_item_id === activeSlug

            return (
              <Text
                key={tag.selector_item_id}
                font="caption2"
                foregroundStyle={isActive ? "white" : "secondaryLabel"}
                lineLimit={1}
                frame={{ width: labelWidth, height: 24 }}
                multilineTextAlignment="center"
                background={{
                  style: isActive ? BRAND_COLOR : "secondarySystemBackground",
                  shape: { type: "rect", cornerRadius: 6 },
                }}

                onTapGesture={() => onSelect(isActive ? "" : tag.selector_item_id)}
              >
                {tag.show_name}
              </Text>
            )
          })}
        </HStack>
      </ScrollView>
    </VStack>
  )
}

export function Pager({
  page,
  totalPages,
  total,
  pageSize,
  onPrev,
  onNext,
}: {
  page: number
  totalPages: number
  total: number
  pageSize: number
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <VStack alignment="center" spacing={6} padding={{ top: 6 }} frame={FILL_CENTER}>
      <HStack spacing={10} alignment="center">
        <HStack
          spacing={4}
          alignment="center"
          padding={{ horizontal: 14, vertical: 7 }}
          background={{ style: "secondarySystemBackground", shape: { type: "rect", cornerRadius: 8 } }}
          onTapGesture={onPrev}
        >
          <Text font="footnote" foregroundStyle={page > 1 ? BRAND_COLOR : "tertiaryLabel"}>
            上一页
          </Text>
        </HStack>

        <Text font="caption" foregroundStyle="secondaryLabel">
          {`${page} / ${totalPages}`}
        </Text>

        <HStack
          spacing={4}
          alignment="center"
          padding={{ horizontal: 14, vertical: 7 }}
          background={{ style: "secondarySystemBackground", shape: { type: "rect", cornerRadius: 8 } }}
          onTapGesture={onNext}
        >
          <Text font="footnote" foregroundStyle={page < totalPages ? BRAND_COLOR : "tertiaryLabel"}>
            下一页
          </Text>
        </HStack>
      </HStack>

      <Text font="caption2" foregroundStyle="tertiaryLabel">
        {`共 ${total} 部 · 每页 ${pageSize} 部`}
      </Text>
    </VStack>
  )
}
