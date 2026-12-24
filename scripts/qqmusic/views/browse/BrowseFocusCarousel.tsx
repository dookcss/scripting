import {
  Button,
  Capsule,
  HStack,
  Image,
  Navigation,
  ScrollView,
  ScrollViewReader,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  modifiers,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { Color, ScrollViewProxy } from "scripting"
import type { FocusItem } from "../../core/api"
import { appLikeUserAgent } from "../../core/config"
import { getSettingsContentWidth } from "../settings/settings-layout"
import { ACCENT } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import { useViewVisible } from "../ViewActivity"
import { WebPageView } from "../WebPageView"
import {
  BROWSE_FOCUS_AUTOPLAY_MS,
  formatFocusAccessibility,
} from "./browse-helpers"
import {
  BROWSE_FOCUS_ASPECT,
  BROWSE_FOCUS_RADIUS,
  browseBorderColor,
} from "./BrowsePrimitives"

export function BrowseFocusCarousel({
  items,
  isDark,
}: {
  items: FocusItem[]
  isDark: boolean
}) {
  const visible = useViewVisible()
  const visibleRef = useRef(visible)
  visibleRef.current = visible

  const cardWidth = getSettingsContentWidth()
  const cardHeight = Math.round(cardWidth / BROWSE_FOCUS_ASPECT)
  const [index, setIndex] = useState(0)
  const proxyRef = useRef<ScrollViewProxy | null>(null)
  const isInteractingRef = useRef(false)
  const current = Math.min(index, Math.max(0, items.length - 1))

  useEffect(() => {
    if (!visible || items.length <= 1) return
    const timer = setInterval(() => {
      if (!visibleRef.current || isInteractingRef.current) return
      setIndex(prev => {
        const next = (prev + 1) % items.length
        proxyRef.current?.scrollTo(String(next), "center")
        return next
      })
    }, BROWSE_FOCUS_AUTOPLAY_MS)
    return () => clearInterval(timer)
  }, [items.length, visible])

  const goTo = useCallback((target: number) => {
    setIndex(target)
    proxyRef.current?.scrollTo(String(target), "center")
  }, [])

  const cards = useMemo(
    () =>
      items.map((item, i) => (
        <BrowseFocusCard
          key={`${item.id}-${i}`}
          item={item}
          width={cardWidth}
          height={cardHeight}
          isDark={isDark}
        />
      )),
    [items, cardWidth, cardHeight, isDark],
  )

  return (
    <VStack
      alignment="center"
      spacing={10}
      modifiers={modifiers().frame({ width: cardWidth, alignment: "center" })}
    >
      <ScrollViewReader>
        {proxy => {
          proxyRef.current = proxy
          return (
            <ScrollView
              axes="horizontal"
              scrollTargetBehavior="paging"
              scrollIndicator="hidden"
              modifiers={modifiers()
                .frame({ width: cardWidth, height: cardHeight })
                .clipShape({ type: "rect", cornerRadius: BROWSE_FOCUS_RADIUS, style: "continuous" })
                .onScrollPhaseChange((_oldPhase, newPhase, context) => {
                  isInteractingRef.current = newPhase === "tracking" || newPhase === "interacting"
                  if (newPhase !== "idle" || cardWidth <= 0 || items.length <= 1) return
                  const offsetX = Number(context?.geometry?.contentOffset?.x ?? 0)
                  const raw = Math.round(offsetX / cardWidth)
                  const clamped = Math.max(0, Math.min(items.length - 1, raw))
                  setIndex(prev => (prev === clamped ? prev : clamped))
                })}
            >
              <HStack spacing={0}>{cards}</HStack>
            </ScrollView>
          )
        }}
      </ScrollViewReader>

      {items.length > 1 ? (
        <HStack spacing={6} modifiers={modifiers().frame({ width: cardWidth, alignment: "center" })}>
          <Spacer />
          {items.map((item, i) => (
            <FocusIndicatorPill
              key={`${item.id}-dot-${i}`}
              index={i}
              active={i === current}
              onSelect={goTo}
            />
          ))}
          <Spacer />
        </HStack>
      ) : null}
    </VStack>
  )
}

function FocusIndicatorPill({
  index,
  active,
  onSelect,
}: {
  index: number
  active: boolean
  onSelect: (index: number) => void
}) {
  return (
    <Button
      action={() => onSelect(index)}
      modifiers={modifiers()
        .buttonStyle("plain")
        .accessibilityLabel(`切换到第 ${index + 1} 张焦点图`)}
    >
      <HStack
        modifiers={modifiers()
          .frame({ width: active ? 20 : 6, height: 6 })
          .background(
            active
              ? <Capsule modifiers={modifiers().foregroundStyle(ACCENT)} />
              : <Capsule modifiers={modifiers().foregroundStyle("tertiaryLabel")} />,
          )
          .contentShape("capsule")}
      />
    </Button>
  )
}

function BrowseFocusCard({
  item,
  width,
  height,
  isDark,
}: {
  item: FocusItem
  width: number
  height: number
  isDark: boolean
}) {
  const cover = useRemoteImage(item.picUrl)
  const borderTint = browseBorderColor(isDark)
  const scrimColors: Color[] = ["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.78)"]

  function open() {
    if (!item.webUrl) {
      void Dialog.alert({
        title: item.title,
        message: "这类内容暂时只能在 QQ 音乐里打开。",
      })
      return
    }
    const page = item.useAppUserAgent
      ? <WebPageView url={item.webUrl} title={item.title} userAgent={appLikeUserAgent()} />
      : <WebPageView url={item.webUrl} title={item.title} />

    Navigation.present({
      element: page,
      modalPresentationStyle: "pageSheet",
    })
  }

  return (
    <ZStack
      alignment="bottomLeading"
      modifiers={modifiers()
        .frame({ width, height })
        .background(borderTint)
        .clipShape({ type: "rect", cornerRadius: BROWSE_FOCUS_RADIUS, style: "continuous" })
        .contentShape({
          kind: "interaction",
          shape: { type: "rect", cornerRadius: BROWSE_FOCUS_RADIUS, style: "continuous" },
        })
        .accessibilityLabel(formatFocusAccessibility(item))
        .onTapGesture(open)}
    >
      {cover ? (
        <Image
          image={cover}
          resizable={true}
          modifiers={modifiers()
            .frame({ width, height })
            .scaleToFill(true)
            .clipped(true)}
        />
      ) : (
        <HStack
          modifiers={modifiers()
            .frame({ width, height })
            .background("secondarySystemBackground")}
        >
          <Image systemName="photo.artframe" font="title" foregroundStyle="tertiaryLabel" />
        </HStack>
      )}

      <HStack
        modifiers={modifiers()
          .frame({ width, height })
          .background(
            gradient("linear", {
              colors: scrimColors,
              startPoint: "center",
              endPoint: "bottom",
            }),
          )}
      />

      <VStack
        alignment="leading"
        spacing={6}
        modifiers={modifiers()
          .padding({ horizontal: 14, vertical: 14 })
          .frame({ width, height, alignment: "bottomLeading" })}
      >
        <HStack spacing={6} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}>
          {item.tag ? (
            <HStack
              spacing={4}
              modifiers={modifiers()
                .padding({ horizontal: 8, vertical: 3 })
                .background(<Capsule modifiers={modifiers().foregroundStyle(ACCENT)} />)}
            >
              <Text font="caption2" bold foregroundStyle="white" lineLimit={1}>
                {item.tag}
              </Text>
            </HStack>
          ) : null}
          <Spacer />
          {item.webUrl ? (
            <HStack
              spacing={3}
              modifiers={modifiers()
                .padding({ horizontal: 8, vertical: 3 })
                .background(<Capsule modifiers={modifiers().foregroundStyle("rgba(0, 0, 0, 0.42)")} />)}
            >
              <Text font="caption2" foregroundStyle="white" lineLimit={1}>
                专题
              </Text>
              <Image systemName="arrow.up.right" font="caption2" foregroundStyle="white" />
            </HStack>
          ) : null}
        </HStack>

        <Text font="headline" bold foregroundStyle="white" lineLimit={2}>
          {item.title}
        </Text>
      </VStack>
    </ZStack>
  )
}
