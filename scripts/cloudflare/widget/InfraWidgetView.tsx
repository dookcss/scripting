import {
  HStack, Link, Spacer, Text, VStack, Widget,
  type VirtualNode,
} from "scripting"
import { tunnelStatusText } from "../views/tunnelStatus"
import {
  HEAD_CONTROL_H, pixelFooter, pixelHeader, resolveWidgetSize, scriptRouteUrl,
} from "./pixelChrome"
import {
  PixelHandheldBackdrop, PixelPanel, PixelPill, PixelStatusLed,
} from "./pixelPrimitives"
import { PX, snapPixel, type PixelTone } from "./pixelTokens"
import type { InfraSnapshot, WidgetSnapshot, WidgetViewMode } from "./types"

function tunnelTone(status: string): PixelTone {
  switch (status.toLowerCase()) {
    case "healthy":
      return "success"
    case "degraded":
      return "warning"
    case "down":
      return "danger"
    default:
      return "muted"
  }
}

function pagesStatusLabel(status: string): string {
  switch (status.toLowerCase()) {
    case "success":
    case "active":
      return "就绪"
    case "failure":
    case "failed":
      return "失败"
    case "building":
    case "deploying":
    case "active_deployment":
      return "构建"
    default:
      return "等待"
  }
}

function pagesTone(status: string): PixelTone {
  switch (status.toLowerCase()) {
    case "success":
    case "active":
      return "success"
    case "failure":
    case "failed":
      return "danger"
    case "building":
    case "deploying":
    case "active_deployment":
      return "warning"
    default:
      return "muted"
  }
}

function renderSmallInfra(props: {
  infra: InfraSnapshot | null | undefined
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const inf = props.infra
  const padX = 10
  const padY = 9
  const gap = 6
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - 22 - gap
  const heroH = snapPixel(bodyH * 0.52)
  const pagesH = Math.max(40, bodyH - heroH - gap)
  const healthy = inf?.tunnelsHealthy ?? 0
  const totalT = inf?.tunnelsTotal ?? 0
  const pagesOk = inf?.pagesSuccess ?? 0
  const totalP = inf?.pagesTotal ?? 0

  const tunnelBadge = !inf
    ? { label: "待同步", tone: "muted" as PixelTone }
    : inf.tunnelsDegraded > 0
      ? { label: "降级", tone: "warning" as PixelTone }
      : healthy > 0 && inf.tunnelsDown > 0
        ? { label: "部分", tone: "warning" as PixelTone }
        : healthy > 0
          ? { label: "在线", tone: "success" as PixelTone }
          : { label: "离线", tone: "danger" as PixelTone }

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "服务",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "tunnels",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!(inf?.tunnelsError || inf?.pagesError),
          compact: true,
        })}

        <Link url={scriptRouteUrl("tunnels")} buttonStyle="plain">
          <PixelPanel
            variant="hero"
            padding={{ top: 6, bottom: 10, leading: 8, trailing: 8 }}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: contentW, height: heroH }}
          >
            <VStack alignment="leading" spacing={4} frame={{ width: contentW - 16, height: heroH - 16, alignment: "topLeading" }}>
              <HStack alignment="center" frame={{ width: contentW - 16 }}>
                <Text font={10.5} fontWeight="heavy" foregroundStyle={PX.textMain}>Tunnel 隧道</Text>
                <Spacer />
                {PixelPill({ text: tunnelBadge.label, tone: tunnelBadge.tone, width: 38, height: 15 })}
              </HStack>
              <HStack alignment="firstTextBaseline" spacing={4} frame={{ width: contentW - 16 }}>
                <Text font={18} fontWeight="heavy" monospacedDigit foregroundStyle={PX.textMain} lineLimit={1}>
                  {inf ? `${healthy}/${totalT}` : "—"}
                </Text>
                <Spacer />
                <Text font={9.5} foregroundStyle={PX.textMuted} lineLimit={1}>
                  活跃在线
                </Text>
              </HStack>
            </VStack>
          </PixelPanel>
        </Link>

        <Link url={scriptRouteUrl("pages")} buttonStyle="plain">
          <PixelPanel
            variant="card"
            padding={{ top: 6, bottom: 10, leading: 8, trailing: 8 }}
            cornerRadiusSteps={2}
            depth={2}
            frame={{ width: contentW, height: pagesH }}
          >
            <VStack alignment="leading" spacing={4} frame={{ width: contentW - 16, height: pagesH - 16, alignment: "topLeading" }}>
              <HStack alignment="center" frame={{ width: contentW - 16 }}>
                <Text font={10.5} fontWeight="heavy" foregroundStyle={PX.textMain}>Pages 项目</Text>
                <Spacer />
                <Text font={11} fontWeight="heavy" monospacedDigit foregroundStyle={PX.accentBrand}>
                  {inf ? `${pagesOk}/${totalP}` : "—"}
                </Text>
              </HStack>
              <HStack spacing={4} alignment="center" frame={{ width: contentW - 16, alignment: "leading" }}>
                <PixelStatusLed tone={inf?.pages[0] ? pagesTone(inf.pages[0].status) : "muted"} unit={1} />
                <Text font={10} foregroundStyle={PX.textSub} lineLimit={1}>
                  {inf?.pages[0]
                    ? `${inf.pages[0].name} · ${pagesStatusLabel(inf.pages[0].status)}`
                    : "轻点查看构建状态"}
                </Text>
              </HStack>
            </VStack>
          </PixelPanel>
        </Link>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderMediumInfra(props: {
  infra: InfraSnapshot | null | undefined
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const inf = props.infra
  const padX = 11
  const padY = 8
  const gapHead = 6
  const gapCol = 7
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - HEAD_CONTROL_H - gapHead
  const colW = snapPixel((contentW - gapCol) / 2)
  const rightW = contentW - colW - gapCol

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gapHead}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "Tunnel 与 Pages 状态",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "tunnels",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!(inf?.tunnelsError || inf?.pagesError),
        })}

        <HStack spacing={gapCol} alignment="top" frame={{ width: contentW, height: bodyH }}>
          <Link url={scriptRouteUrl("tunnels")} buttonStyle="plain">
            <PixelPanel
              variant="hero"
              padding={{ top: 6, bottom: 8, leading: 8, trailing: 8 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: colW, height: bodyH }}
            >
              <VStack alignment="leading" spacing={5} frame={{ width: colW - 16, height: bodyH - 14, alignment: "topLeading" }}>
                <HStack alignment="center" frame={{ width: colW - 16 }}>
                  <Text font={11.5} fontWeight="heavy" foregroundStyle={PX.textMain}>Tunnels</Text>
                  <Spacer />
                  {PixelPill({
                    text: inf ? `${inf.tunnelsHealthy}/${inf.tunnelsTotal}` : "—",
                    tone: inf && inf.tunnelsHealthy > 0 ? "success" : "muted",
                    width: 36,
                    height: 15,
                  })}
                </HStack>

                {inf?.tunnelsError ? (
                  <Text font={10.5} foregroundStyle={PX.accentWarning} lineLimit={3}>
                    {inf.tunnelsError}
                  </Text>
                ) : inf && inf.tunnels.length > 0 ? (
                  <VStack alignment="leading" spacing={5} frame={{ width: colW - 16 }}>
                    {inf.tunnels.slice(0, 3).map(t => (
                      <HStack key={t.id} spacing={4} alignment="center" frame={{ width: colW - 16 }}>
                        <PixelStatusLed tone={tunnelTone(t.status)} unit={1} />
                        <Text font={11} fontWeight="semibold" foregroundStyle={PX.textMain} lineLimit={1}>
                          {t.name}
                        </Text>
                        <Spacer />
                        <Text font={10} fontWeight="bold" foregroundStyle={PX.textSub} lineLimit={1}>
                          {tunnelStatusText(t.status)}
                        </Text>
                      </HStack>
                    ))}
                  </VStack>
                ) : (
                  <Text font={10.5} foregroundStyle={PX.textMuted}>暂无隧道实例</Text>
                )}
              </VStack>
            </PixelPanel>
          </Link>

          <Link url={scriptRouteUrl("pages")} buttonStyle="plain">
            <PixelPanel
              variant="card"
              padding={{ top: 6, bottom: 8, leading: 8, trailing: 8 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: rightW, height: bodyH }}
            >
              <VStack alignment="leading" spacing={5} frame={{ width: rightW - 16, height: bodyH - 14, alignment: "topLeading" }}>
                <HStack alignment="center" frame={{ width: rightW - 16 }}>
                  <Text font={11.5} fontWeight="heavy" foregroundStyle={PX.textMain}>Pages</Text>
                  <Spacer />
                  {PixelPill({
                    text: inf ? `${inf.pagesSuccess}/${inf.pagesTotal}` : "—",
                    tone: inf && inf.pagesFailed > 0 ? "danger" : "accent",
                    width: 36,
                    height: 15,
                  })}
                </HStack>

                {inf?.pagesError ? (
                  <Text font={10.5} foregroundStyle={PX.accentWarning} lineLimit={3}>
                    {inf.pagesError}
                  </Text>
                ) : inf && inf.pages.length > 0 ? (
                  <VStack alignment="leading" spacing={5} frame={{ width: rightW - 16 }}>
                    {inf.pages.slice(0, 3).map(p => (
                      <HStack key={p.name} spacing={4} alignment="center" frame={{ width: rightW - 16 }}>
                        <PixelStatusLed tone={pagesTone(p.status)} unit={1} />
                        <Text font={11} fontWeight="semibold" foregroundStyle={PX.textMain} lineLimit={1}>
                          {p.name}
                        </Text>
                        <Spacer />
                        <Text
                          font={10}
                          fontWeight="bold"
                          foregroundStyle={pagesTone(p.status) === "danger" ? PX.accentDanger : PX.textSub}
                          lineLimit={1}
                        >
                          {pagesStatusLabel(p.status)}
                        </Text>
                      </HStack>
                    ))}
                  </VStack>
                ) : (
                  <Text font={10.5} foregroundStyle={PX.textMuted}>暂无 Pages 项目</Text>
                )}
              </VStack>
            </PixelPanel>
          </Link>
        </HStack>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderLargeInfra(props: {
  infra: InfraSnapshot | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const inf = props.infra
  const padX = 12
  const padY = 10
  const gap = 8
  const contentW = props.size.width - padX * 2
  const footerH = 14
  const bodyH = props.size.height - padY * 2 - HEAD_CONTROL_H - footerH - gap * 2
  const tunnelH = snapPixel((bodyH - gap) / 2)
  const pagesH = bodyH - tunnelH - gap

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "Tunnel 与 Pages 运行状态",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "tunnels",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!(inf?.tunnelsError || inf?.pagesError),
        })}

        <Link url={scriptRouteUrl("tunnels")} buttonStyle="plain">
          <PixelPanel
            variant="hero"
            padding={{ top: 7, bottom: 9, leading: 10, trailing: 10 }}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: contentW, height: tunnelH }}
          >
            <VStack alignment="leading" spacing={6} frame={{ width: contentW - 20, height: tunnelH - 16, alignment: "topLeading" }}>
              <HStack alignment="center" frame={{ width: contentW - 20 }}>
                <Text font={12} fontWeight="heavy" foregroundStyle={PX.textMain}>安全隧道 Tunnels</Text>
                <Spacer />
                {PixelPill({
                  text: inf ? `${inf.tunnelsHealthy}/${inf.tunnelsTotal}` : "—",
                  tone: inf && inf.tunnelsDegraded > 0 ? "warning" : "success",
                  width: 40,
                  height: 15,
                })}
              </HStack>

              {inf?.tunnelsError ? (
                <Text font={11} foregroundStyle={PX.accentWarning} lineLimit={2}>{inf.tunnelsError}</Text>
              ) : inf && inf.tunnels.length > 0 ? (
                <VStack alignment="leading" spacing={5} frame={{ width: contentW - 20 }}>
                  {inf.tunnels.slice(0, 4).map(t => (
                    <HStack key={t.id} spacing={6} alignment="center" frame={{ width: contentW - 20 }}>
                      <PixelStatusLed tone={tunnelTone(t.status)} unit={1} />
                      <Text font={11.5} fontWeight="semibold" foregroundStyle={PX.textMain} lineLimit={1}>{t.name}</Text>
                      <Spacer />
                      <Text font={10.5} monospacedDigit foregroundStyle={PX.textMuted} lineLimit={1}>
                        {`${t.connCount} 连接`}
                      </Text>
                      {PixelPill({ text: tunnelStatusText(t.status), tone: tunnelTone(t.status), width: 38, height: 14 })}
                    </HStack>
                  ))}
                </VStack>
              ) : (
                <Text font={11} foregroundStyle={PX.textMuted}>暂无 Tunnel 实例</Text>
              )}
            </VStack>
          </PixelPanel>
        </Link>

        <Link url={scriptRouteUrl("pages")} buttonStyle="plain">
          <PixelPanel
            variant="card"
            padding={{ top: 7, bottom: 9, leading: 10, trailing: 10 }}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: contentW, height: pagesH }}
          >
            <VStack alignment="leading" spacing={6} frame={{ width: contentW - 20, height: pagesH - 16, alignment: "topLeading" }}>
              <HStack alignment="center" frame={{ width: contentW - 20 }}>
                <Text font={12} fontWeight="heavy" foregroundStyle={PX.textMain}>Pages 部署项目</Text>
                <Spacer />
                {PixelPill({
                  text: inf ? `${inf.pagesSuccess}/${inf.pagesTotal}` : "—",
                  tone: inf && inf.pagesFailed > 0 ? "danger" : "accent",
                  width: 40,
                  height: 15,
                })}
              </HStack>

              {inf?.pagesError ? (
                <Text font={11} foregroundStyle={PX.accentWarning} lineLimit={2}>{inf.pagesError}</Text>
              ) : inf && inf.pages.length > 0 ? (
                <VStack alignment="leading" spacing={5} frame={{ width: contentW - 20 }}>
                  {inf.pages.slice(0, 4).map(p => (
                    <HStack key={p.name} spacing={6} alignment="center" frame={{ width: contentW - 20 }}>
                      <PixelStatusLed tone={pagesTone(p.status)} unit={1} />
                      <Text font={11.5} fontWeight="semibold" foregroundStyle={PX.textMain} lineLimit={1}>{p.name}</Text>
                      <Spacer />
                      {p.branch ? (
                        <Text font={10.5} foregroundStyle={PX.textMuted} lineLimit={1}>{p.branch}</Text>
                      ) : null}
                      {PixelPill({ text: pagesStatusLabel(p.status), tone: pagesTone(p.status), width: 38, height: 14 })}
                    </HStack>
                  ))}
                </VStack>
              ) : (
                <Text font={11} foregroundStyle={PX.textMuted}>暂无 Pages 项目</Text>
              )}
            </VStack>
          </PixelPanel>
        </Link>

        {pixelFooter({
          fetchedAt: props.snapshot?.fetchedAt,
          hint: "点击分组进入管理",
          width: contentW,
        })}
      </VStack>
    </PixelHandheldBackdrop>
  )
}

export function InfraWidgetView(props: {
  family: string
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  displaySize?: { width: number; height: number }
}): VirtualNode {
  const infra = props.snapshot?.infra
  const size = resolveWidgetSize(props.displaySize ?? Widget.displaySize, props.family)
  if (props.family === "systemSmall") {
    return renderSmallInfra({ ...props, infra, size })
  }
  if (props.family === "systemMedium") {
    return renderMediumInfra({ ...props, infra, size })
  }
  return renderLargeInfra({ ...props, infra, size })
}
