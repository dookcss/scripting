import { HStack, Image, modifiers } from "scripting"
import type { Color } from "scripting"

export function CoverBox({
  image,
  size,
  cornerRadius,
  fallbackSymbol = "music.note",
  fallbackBackground = "secondarySystemBackground",
}: {
  image: UIImage | null
  size: number
  cornerRadius: number
  fallbackSymbol?: string
  fallbackBackground?: Color
}) {
  if (image) {
    return (
      <Image
        image={image}
        resizable={true}
        modifiers={
          modifiers()
            .frame({ width: size, height: size })
            .clipShape({ type: "rect", cornerRadius })
        }
      />
    )
  }

  return (
    <HStack
      modifiers={
        modifiers()
          .frame({ width: size, height: size })
          .background(fallbackBackground)
          .clipShape({ type: "rect", cornerRadius })
      }
    >
      <Image systemName={fallbackSymbol} foregroundStyle="secondaryLabel" />
    </HStack>
  )
}
