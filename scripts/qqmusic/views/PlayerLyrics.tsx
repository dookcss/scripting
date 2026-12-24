import {
  Button, Capsule, GeometryReader, HStack, Image, ProgressView, ScrollView,
  ScrollViewReader, Spacer, Text, VStack, gradient, modifiers, useEffect, useRef,
} from "scripting"
import type { Color, ScrollViewProxy } from "scripting"
import { LyricLine, splitLineByWords } from "../core/lyric"
import { ACCENT } from "./ui"

export const LYRIC_SUNG_COLOR: Color = "#FF5C77"
export const LYRIC_UNSUNG_COLOR: Color = "rgba(255, 255, 255, 0.44)"

interface PlayerLyricsProps {
  lines: LyricLine[]
  activeIndex: number
  sungWordCount: number
  loading: boolean
  error: string | null
  onRetry: () => void
  onCollapse: () => void
}

export function PlayerLyrics({
  lines,
  activeIndex,
  sungWordCount,
  loading,
  error,
  onRetry,
  onCollapse,
}: PlayerLyricsProps) {
  return (
    <VStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>
      <HStack spacing={12}>
        <Text font="subheadline" bold foregroundStyle="rgba(255, 255, 255, 0.76)">歌词</Text>
        <Spacer />
        <Button action={onCollapse} modifiers={modifiers().buttonStyle("plain")
          .accessibilityLabel("收起歌词，返回封面")}>
          <HStack spacing={6} modifiers={modifiers().padding({ horizontal: 12 })
            .frame({ minWidth: 44, minHeight: 44 }).contentShape("rect")}>
            <Image systemName="chevron.down" font="caption" foregroundStyle="white" />
            <Text font="subheadline" foregroundStyle="white">收起</Text>
          </HStack>
        </Button>
      </HStack>

      <GeometryReader>
        {geometry => (
          <LyricsViewport
            width={Math.max(0, geometry.size.width)}
            height={Math.max(0, geometry.size.height)}
            lines={lines}
            activeIndex={activeIndex}
            sungWordCount={sungWordCount}
            loading={loading}
            error={error}
            onRetry={onRetry}
          />
        )}
      </GeometryReader>
    </VStack>
  )
}

function LyricsViewport({
  width,
  height,
  lines,
  activeIndex,
  sungWordCount,
  loading,
  error,
  onRetry,
}: Omit<PlayerLyricsProps, "onCollapse"> & {
  width: number
  height: number
}) {
  const proxyRef = useRef<ScrollViewProxy | null>(null)
  const ready = !loading && !error && lines.some(line => line.text.trim().length > 0)
  const target = activeIndex >= 0 && activeIndex < lines.length ? activeIndex : 0
  const scrollState = useRef({ ready, target })
  scrollState.current = { ready, target }
  if (!ready) proxyRef.current = null

  function followCurrentLine() {
    const current = scrollState.current
    if (current.ready) proxyRef.current?.scrollTo(String(current.target), "center")
  }

  useEffect(() => {
    followCurrentLine()
    if (!ready) return
    const timer = setTimeout(followCurrentLine, 60)
    return () => clearTimeout(timer)
  }, [target, lines, ready, width, height])

  if (!ready) {
    const title = loading ? "歌词加载中…" : error ? "歌词加载失败" : "暂无歌词"
    const message = loading ? "正在获取这首歌的歌词" : error ? "请重试，或返回封面继续播放" : "这首歌暂时没有可显示的歌词"
    return (
      <ScrollView axes="vertical" modifiers={modifiers().frame({ width, height })}>
        <VStack spacing={12} modifiers={modifiers().frame({ minHeight: height, maxWidth: "infinity" }).padding({ horizontal: 16 })}>
          {loading ? <ProgressView progressViewStyle="circular" modifiers={modifiers().tint("white")} /> :
            <Image systemName={error ? "exclamationmark.bubble" : "text.alignleft"} font="title2" foregroundStyle="rgba(255, 255, 255, 0.76)" />}
          <Text font="headline" foregroundStyle="white" multilineTextAlignment="center">{title}</Text>
          <Text font="subheadline" foregroundStyle="rgba(255, 255, 255, 0.76)" multilineTextAlignment="center"
            modifiers={modifiers().fixedSize({ horizontal: false, vertical: true })}>{message}</Text>
          {!loading && error ? <Button action={onRetry} modifiers={modifiers().buttonStyle("plain").accessibilityLabel("重新加载歌词")}>
            <Text font="subheadline" bold foregroundStyle="white" modifiers={modifiers()
              .padding({ horizontal: 20 }).frame({ minWidth: 44, minHeight: 44 })
              .background(<Capsule modifiers={modifiers().foregroundStyle("rgba(255, 255, 255, 0.16)")} />)}>重试</Text>
          </Button> : null}
        </VStack>
      </ScrollView>
    )
  }

  return (
    <ScrollViewReader>
      {proxy => {
        proxyRef.current = proxy
        return (
          <ScrollView axes="vertical" modifiers={modifiers().frame({ width, height })
            .scrollIndicator("hidden").onAppear(followCurrentLine)
            .mask(<VStack modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })
              .background(gradient("linear", {
                stops: [
                  { color: "clear", location: 0 }, { color: "white", location: 0.06 },
                  { color: "white", location: 0.94 }, { color: "clear", location: 1 },
                ], startPoint: "top", endPoint: "bottom",
              }))} />)}>
            <VStack alignment="leading" spacing={22} modifiers={modifiers()
              .frame({ maxWidth: "infinity", alignment: "leading" })
              .padding({ vertical: Math.max(16, height / 2 - 20), horizontal: 4 })}>
              {lines.map((line, index) => {
                const active = index === activeIndex
                const hasText = line.text.trim().length > 0
                let activeSegments: Array<{ content: string; foregroundColor: Color }> | null = null
                if (active && hasText) {
                  const { sung, unsung } = splitLineByWords(line, sungWordCount)
                  const segs: Array<{ content: string; foregroundColor: Color }> = []
                  if (sung) segs.push({ content: sung, foregroundColor: LYRIC_SUNG_COLOR })
                  if (unsung) segs.push({ content: unsung, foregroundColor: LYRIC_UNSUNG_COLOR })
                  if (segs.length > 0) activeSegments = segs
                }

                return (
                  <HStack
                    key={String(index)}
                    alignment="top"
                    spacing={12}
                    modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                  >
                    <Capsule
                      modifiers={modifiers()
                        .foregroundStyle(active ? ACCENT : "clear")
                        .frame({ width: 3, height: 22 })
                        .padding({ top: 3 })}
                    />
                    {activeSegments ? (
                      <Text
                        styledText={{
                          font: "title3",
                          bold: true,
                          paragraphStyle: { alignment: "left", lineSpacing: 5 },
                          content: activeSegments,
                        }}
                        multilineTextAlignment="leading"
                        modifiers={modifiers()
                          .frame({ maxWidth: "infinity", alignment: "leading" })
                          .fixedSize({ horizontal: false, vertical: true })}
                      />
                    ) : (
                      <Text
                        font="title3"
                        bold
                        foregroundStyle={
                          active
                            ? LYRIC_SUNG_COLOR
                            : index < activeIndex
                              ? "rgba(255, 255, 255, 0.38)"
                              : "rgba(255, 255, 255, 0.62)"
                        }
                        multilineTextAlignment="leading"
                        lineSpacing={5}
                        modifiers={modifiers()
                          .frame({ maxWidth: "infinity", alignment: "leading" })
                          .fixedSize({ horizontal: false, vertical: true })}
                      >
                        {line.text || " "}
                      </Text>
                    )}
                  </HStack>
                )
              })}
            </VStack>
          </ScrollView>
        )
      }}
    </ScrollViewReader>
  )
}
