import {
  Button,
  HStack,
  Image,
  ScrollView,
  Spacer,
  Text,
  VStack,
  useState,
} from "scripting"
import {
  clearPlayHistory,
  formatHistoryTime,
  loadPlayHistory,
  removePlayHistoryItem,
  type HistoryRecord,
} from "../core/history"
import {
  BRAND_COLOR,
  CoverImage,
  EmptyView,
  FILL_LEADING,
  PAGE_FRAME,
} from "./Common"

const COVER_WIDTH = 58
const COVER_HEIGHT = 78

const ROW_ACTION_WIDTH = 36

function HistoryRow({
  record,
  onPlay,
  onRemove,
}: {
  record: HistoryRecord
  onPlay: (record: HistoryRecord) => void
  onRemove: (record: HistoryRecord) => void
}) {
  const currentEpNum = record.lastEpisodeIndex + 1
  const totalEpNum = record.totalEpisodes > 0 ? record.totalEpisodes : currentEpNum

  return (
    <HStack
      spacing={12}
      alignment="center"
      padding={{ horizontal: 16, vertical: 10 }}
      frame={FILL_LEADING}
    >

      <HStack
        spacing={12}
        alignment="center"
        frame={FILL_LEADING}
        onTapGesture={() => onPlay(record)}
      >
        <CoverImage
          url={record.cover}
          width={COVER_WIDTH}
          height={COVER_HEIGHT}
          cornerRadius={6}
        />

        <VStack alignment="leading" spacing={6} frame={FILL_LEADING}>
          <Text font="headline" lineLimit={1} frame={FILL_LEADING}>
            {record.title}
          </Text>

          <HStack spacing={6} alignment="center">
            <Text font="subheadline" foregroundStyle={BRAND_COLOR} bold>
              {`看到第 ${currentEpNum} 集`}
            </Text>
            <Text font="caption" foregroundStyle="tertiaryLabel">
              {`/ 共 ${totalEpNum} 集`}
            </Text>
          </HStack>

          <HStack spacing={4} alignment="center">
            <Image systemName="clock" font="caption2" foregroundStyle="tertiaryLabel" />
            <Text font="caption2" foregroundStyle="tertiaryLabel">
              {formatHistoryTime(record.updatedAt)}
            </Text>
          </HStack>
        </VStack>
      </HStack>

      <Button
        action={() => onRemove(record)}
        buttonStyle="borderless"
        frame={{ width: ROW_ACTION_WIDTH }}
      >
        <Image systemName="trash" font="subheadline" foregroundStyle="systemRed" />
      </Button>
    </HStack>
  )
}

export function HistoryView({
  onPlaySeries,
}: {
  onPlaySeries: (seriesId: string, vid?: string) => void
}) {
  const [records, setRecords] = useState<HistoryRecord[]>(() => loadPlayHistory())

  const refresh = () => setRecords(loadPlayHistory())

  const handleRemove = async (record: HistoryRecord) => {
    const confirmed = await Dialog.confirm({
      title: "删除历史",
      message: `确定从播放历史中移除「${record.title}」？`,
      confirmLabel: "删除",
      cancelLabel: "取消",
    })
    if (!confirmed) return

    removePlayHistoryItem(record.seriesId)
    refresh()
  }

  const handleClear = async () => {
    if (records.length === 0) return

    const confirmed = await Dialog.confirm({
      title: "清空历史",
      message: `确定清空全部 ${records.length} 条播放历史记录？`,
      confirmLabel: "清空",
      cancelLabel: "取消",
    })
    if (!confirmed) return

    clearPlayHistory()
    refresh()
  }

  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={PAGE_FRAME}
      navigationTitle="播放历史"
      navigationBarTitleDisplayMode="inline"
      onAppear={refresh}
    >
      <ScrollView>
        <VStack alignment="leading" spacing={12} padding={{ bottom: 32 }} frame={FILL_LEADING}>

          {records.length > 0 ? (
            <HStack
              spacing={8}
              alignment="center"
              padding={{ horizontal: 16, top: 12, bottom: 4 }}
              frame={FILL_LEADING}
            >
              <Text font="footnote" foregroundStyle="secondaryLabel">
                {`共 ${records.length} 部短剧`}
              </Text>
              <Spacer />
              <Button title="清空历史" action={handleClear} buttonStyle="bordered" />
            </HStack>
          ) : null}

          {records.length === 0 ? (
            <EmptyView text="暂无播放历史，去看看短剧吧" />
          ) : (
            <VStack alignment="leading" spacing={0} frame={FILL_LEADING}>
              {records.map(record => (
                <HistoryRow
                  key={record.seriesId}
                  record={record}
                  onPlay={r => onPlaySeries(r.seriesId, r.lastVid)}
                  onRemove={handleRemove}
                />
              ))}
            </VStack>
          )}
        </VStack>
      </ScrollView>
    </VStack>
  )
}
