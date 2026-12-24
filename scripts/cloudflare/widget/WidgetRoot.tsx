import { VStack, Widget, type VirtualNode } from "scripting"
import { InfraWidgetView } from "./InfraWidgetView"
import { UsageWidgetView } from "./UsageWidgetView"
import { ZoneWidgetView } from "./ZoneWidgetView"
import { pixelUnconfiguredView, resolveWidgetSize } from "./pixelChrome"
import { PIXEL_BACKDROP_GRADIENT } from "./pixelTokens"
import type { WidgetLoadResult } from "./types"

export function CloudflareWidgetRoot(props: {
  result: WidgetLoadResult
  family: string
  rawParameter?: string
  displaySize?: { width: number; height: number }
}): VirtualNode {
  const { result, family, rawParameter } = props
  const size = resolveWidgetSize(props.displaySize ?? Widget.displaySize, family)

  let body: VirtualNode
  if (!result.configured) {
    body = pixelUnconfiguredView({ compact: family === "systemSmall", size })
  } else if (result.mode === "zone") {
    body = (
      <ZoneWidgetView
        family={family}
        snapshot={result.snapshot}
        mode={result.mode}
        modeLocked={result.modeLockedByParam}
        zoneLocked={result.zoneLockedByParam}
        rawParameter={rawParameter}
        displaySize={size}
      />
    )
  } else if (result.mode === "infra") {
    body = (
      <InfraWidgetView
        family={family}
        snapshot={result.snapshot}
        mode={result.mode}
        modeLocked={result.modeLockedByParam}
        rawParameter={rawParameter}
        displaySize={size}
      />
    )
  } else {
    body = (
      <UsageWidgetView
        family={family}
        snapshot={result.snapshot}
        mode={result.mode}
        modeLocked={result.modeLockedByParam}
        rawParameter={rawParameter}
        displaySize={size}
      />
    )
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{
        style: PIXEL_BACKDROP_GRADIENT as any,
        shape: "rect",
      }}
    >
      {body}
    </VStack>
  )
}
