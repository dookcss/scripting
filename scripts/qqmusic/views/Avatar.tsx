import { HStack, Image, Text, modifiers } from "scripting"
import type { Color } from "scripting"
import { avatarUrl } from "../core/api"
import { useRemoteImage } from "./useRemoteImage"

export function Avatar({
  uin,
  nickname,
  size,
  fallbackColor = "systemRed",
}: {
  uin: string
  nickname: string
  size: number
  fallbackColor?: Color
}) {

  const url = avatarUrl(uin, size >= 100 ? 640 : 140)
  const image = useRemoteImage(url)

  if (image) {
    return (
      <Image
        image={image}
        resizable={true}
        modifiers={modifiers()
          .frame({ width: size, height: size })
          .clipShape("circle")}
      />
    )
  }

  return (
    <HStack
      modifiers={modifiers()
        .frame({ width: size, height: size })
        .background(fallbackColor)
        .clipShape("circle")}
    >
      <Text
        font={size >= 48 ? "title3" : "subheadline"}
        bold
        foregroundStyle="white"
        lineLimit={1}
      >
        {initialOf(nickname)}
      </Text>
    </HStack>
  )
}

export function initialOf(nickname: string): string {
  const trimmed = (nickname || "").trim()
  if (!trimmed) return "音"
  const first = Array.from(trimmed)[0]
  return /[a-z]/.test(first) ? first.toUpperCase() : first
}
