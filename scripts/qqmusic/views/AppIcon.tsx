import { HStack, Image, RoundedRectangle, modifiers, useState } from "scripting"
import { loadAppIcon } from "../core/image"
import { ACCENT } from "./ui"

export function AppIcon({ size = 64 }: { size?: number }) {
  const [image] = useState(loadAppIcon)

  return (
    <HStack
      modifiers={modifiers()
        .frame({ width: size, height: size })
        .background(
          <RoundedRectangle
            cornerRadius={size * 0.28}
            style="continuous"
            modifiers={modifiers().foregroundStyle(image ? "clear" : "rgba(255, 59, 48, 0.12)")}
          />,
        )}
    >
      {image ? (
        <Image
          image={image}
          resizable
          scaleToFit
          modifiers={modifiers().frame({ width: size, height: size })}
        />
      ) : (
        <Image systemName="music.note" font={size * 0.45} foregroundStyle={ACCENT} />
      )}
    </HStack>
  )
}
