import { HStack, ScrollView, Text, VStack, useEffect, useState } from "scripting"
import { fetchRank } from "../core/api"
import { RANK_BOARDS } from "../core/config"
import { loadCachedRank, saveCachedRank } from "../core/feedCache"
import { logError, logInfo } from "../core/logger"
import type { RankData, RankItem } from "../core/types"
import { BRAND_COLOR, CoverImage, EmptyView, ErrorView, FILL_CENTER, FILL_LEADING, PAGE_FRAME, SkeletonRankList } from "./Common"

const COVER_WIDTH = 72
const COVER_HEIGHT = 100

function RankBadge({ rank }: { rank: number }) {
  const isTop = rank <= 3

  return (
    <Text
      font="caption"
      bold
      foregroundStyle="white"
      frame={{ width: 24, height: 24 }}
      background={{
        style: isTop ? BRAND_COLOR : "rgba(120,120,128,0.35)",
        shape: { type: "rect", cornerRadius: 6 },
      }}
      multilineTextAlignment="center"
    >
      {String(rank)}
    </Text>
  )
}

function RankRow({
  item,
  onSelect,
}: {
  item: RankItem
  onSelect: (item: RankItem) => void
}) {
  return (
    <HStack
      spacing={12}
      alignment="top"
      padding={{ horizontal: 16, vertical: 10 }}
      frame={FILL_LEADING}
      onTapGesture={() => onSelect(item)}
    >
      <VStack alignment="center" spacing={0} frame={{ width: 24 }} padding={{ top: 38 }}>
        <RankBadge rank={item.rank} />
      </VStack>

      <CoverImage url={item.cover} width={COVER_WIDTH} height={COVER_HEIGHT} />

      <VStack alignment="leading" spacing={6} frame={FILL_LEADING}>
        <Text font="subheadline" bold lineLimit={1} frame={FILL_LEADING}>
          {item.title}
        </Text>

        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2} frame={FILL_LEADING}>
          {item.description}
        </Text>

        <HStack spacing={10} alignment="center">
          {item.heatText ? (
            <HStack spacing={3} alignment="center">
              <Text font="caption2" foregroundStyle={BRAND_COLOR}>
                {item.heatText}
              </Text>
            </HStack>
          ) : null}
          {item.scoreText ? (
            <Text font="caption2" foregroundStyle="secondaryLabel">
              {item.scoreText}
            </Text>
          ) : null}
        </HStack>

        {item.tags.length > 0 ? (
          <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1} frame={FILL_LEADING}>
            {item.tags.slice(0, 4).join(" · ")}
          </Text>
        ) : null}
      </VStack>
    </HStack>
  )
}

export function RankView({
  onSelectSeries,
}: {
  onSelectSeries: (seriesId: string, vid?: string) => void
}) {
  const [boardIndex, setBoardIndex] = useState(0)
  const [page, setPage] = useState(1)

  const [initialCache] = useState(() => loadCachedRank(RANK_BOARDS[0].board, 1))
  const [data, setData] = useState<RankData | null>(initialCache)
  const [isLoading, setIsLoading] = useState(!initialCache)
  const [errorMessage, setErrorMessage] = useState("")

  const board = RANK_BOARDS[boardIndex]

  const load = (targetBoardIndex: number, targetPage: number) => {
    const targetBoard = RANK_BOARDS[targetBoardIndex].board
    const cached = loadCachedRank(targetBoard, targetPage)
    setData(cached)
    if (!cached) setIsLoading(true)
    setErrorMessage("")

    logInfo("rank", `加载榜单 ${targetBoard} 第 ${targetPage} 页${cached ? "（已命中快照）" : ""}`)

    fetchRank(targetBoard, targetPage)
      .then(next => {
        setData(next)
        saveCachedRank(targetBoard, targetPage, next)
      })
      .catch(error => {
        logError("rank", `加载榜单失败 ${targetBoard} 第 ${targetPage} 页:`, error)
        setErrorMessage(error instanceof Error ? error.message : String(error))
        if (!cached) setData(null)
      })
      .finally(() => setIsLoading(false))
  }

  useEffect(() => {
    load(boardIndex, page)
  }, [boardIndex, page])

  const switchBoard = (index: number) => {
    if (index === boardIndex) return
    setBoardIndex(index)
    setPage(1)
  }

  const totalPages = data?.pagination.totalPages ?? 1

  return (
    <VStack alignment="leading" spacing={0} frame={PAGE_FRAME}>
      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={8} alignment="center" padding={{ horizontal: 16, vertical: 10 }}>
          {RANK_BOARDS.map((item, index) => {

            const labelWidth = item.label.length * 15 + 24

            return (
              <Text
                key={item.board}
                font="footnote"
                foregroundStyle={index === boardIndex ? "white" : "label"}
                lineLimit={1}
                frame={{ width: labelWidth, height: 30 }}
                multilineTextAlignment="center"
                background={{
                  style: index === boardIndex ? BRAND_COLOR : "secondarySystemBackground",
                  shape: { type: "rect", cornerRadius: 14 },
                }}
                onTapGesture={() => switchBoard(index)}
              >
                {item.label}
              </Text>
            )
          })}
        </HStack>
      </ScrollView>

      {isLoading && !data ? (
        <ScrollView>
          <SkeletonRankList />
        </ScrollView>
      ) : null}
      {!isLoading && errorMessage && !data ? <ErrorView message={errorMessage} onRetry={() => load(boardIndex, page)} /> : null}
      {!isLoading && !errorMessage && data && data.rankList.length === 0 ? <EmptyView text="榜单暂无数据" /> : null}

      {data && (data.rankList.length > 0 || errorMessage) ? (
        <ScrollView>
          <VStack alignment="leading" spacing={0} frame={FILL_LEADING} padding={{ bottom: 20 }}>
            {errorMessage ? (
              <Text
                font="caption"
                foregroundStyle="systemOrange"
                padding={{ horizontal: 16, bottom: 8 }}
                frame={FILL_LEADING}
                onTapGesture={() => load(boardIndex, page)}
              >
                {"网络不可用，正在显示上次内容，点此重试"}
              </Text>
            ) : null}
            {data.updatedText ? (
              <Text font="caption2" foregroundStyle="tertiaryLabel" padding={{ horizontal: 16, bottom: 6 }} frame={FILL_LEADING}>
                {data.updatedText}
              </Text>
            ) : null}

            {data.rankList.map(item => (
              <RankRow
                key={item.seriesId}
                item={item}
                onSelect={selected => {

                  const firstVid = selected.episodeVids?.[0]
                  onSelectSeries(selected.seriesId, firstVid)
                }}
              />
            ))}

          <HStack spacing={10} alignment="center" padding={{ vertical: 16 }} frame={FILL_CENTER}>
              <Text
                font="footnote"
                foregroundStyle={page > 1 ? BRAND_COLOR : "tertiaryLabel"}
                padding={{ horizontal: 14, vertical: 7 }}
                background={{ style: "secondarySystemBackground", shape: { type: "rect", cornerRadius: 8 } }}
                onTapGesture={() => {
                  if (page > 1) setPage(page - 1)
                }}
              >
                上一页
              </Text>

              <Text font="caption" foregroundStyle="secondaryLabel">
                {`${page} / ${totalPages}`}
              </Text>

              <Text
                font="footnote"
                foregroundStyle={page < totalPages ? BRAND_COLOR : "tertiaryLabel"}
                padding={{ horizontal: 14, vertical: 7 }}
                background={{ style: "secondarySystemBackground", shape: { type: "rect", cornerRadius: 8 } }}
                onTapGesture={() => {
                  if (page < totalPages) setPage(page + 1)
                }}
              >
                下一页
              </Text>
            </HStack>
          </VStack>
        </ScrollView>
      ) : null}
    </VStack>
  )
}
