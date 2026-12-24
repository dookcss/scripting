import {
  Button, HStack, Image, RoundedRectangle, Section, Spacer, Text, Toggle, VStack,
  type VirtualNode,
} from "scripting"
import {
  BENTO_BG, BENTO_BORDER, DANGER, DANGER_SOFT, INFO, SUCCESS_SOFT,
  TEXT_SECONDARY, TEXT_TERTIARY, WARNING, WARNING_SOFT,
  type ColorToken,
} from "../core/theme"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoInfoCard } from "./BentoKit"
import { LoadingIcon } from "./LoadingIcon"
import type { ZoneOperationsState } from "./zoneInsightsData"

function operationRow(props: {
  systemName: string
  color: ColorToken
  colorSoft: ColorToken
  title: string
  subtitle: string
  trailing: VirtualNode
}): VirtualNode {
  return (
    <HStack
      spacing={12}
      alignment="center"
      padding={{ top: 12, bottom: 12, leading: 14, trailing: 14 }}
      frame={{ maxWidth: "infinity" }}
      background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 14 } }}
      overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
    >
      <HStack
        frame={{ width: 32, height: 32, alignment: "center" }}
        background={{ style: props.colorSoft as any, shape: { type: "rect", cornerRadius: 9 } }}
      >
        <Image systemName={props.systemName} font={15} foregroundStyle={props.color as any} />
      </HStack>
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font={14} fontWeight="semibold" lineLimit={1}>{props.title}</Text>
        <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={2}>{props.subtitle}</Text>
      </VStack>
      {props.trailing}
    </HStack>
  )
}

export function zoneOperationsSection(
  props: ZoneOperationsState & {
    pendingPause?: boolean | null
    onRequestPause?: (next: boolean) => void
    onConfirmPause?: () => void
    onCancelPause?: () => void
  },
): VirtualNode {
  const {
    securityLevel, developmentMode, developmentRemaining,
    paused, loading, savingKey, error,
  } = props

  const pendingPause = props.pendingPause ?? null
  const underAttack = securityLevel === "under_attack"
  const developmentOn = developmentMode === "on"

  return (
    <Section title="运维操作">
      <VStack
        spacing={10}
        padding={BENTO_CARD_INSET}
        {...BENTO_ROW_PROPS}
        confirmationDialog={{
          title: pendingPause ? "暂停 Cloudflare" : "恢复 Cloudflare",
          titleVisibility: "visible",
          isPresented: pendingPause !== null,
          onChanged: (v: boolean) => {
            if (!v) props.onCancelPause?.()
          },
          message: (
            <Text>
              {pendingPause
                ? "暂停后该域名的流量将直接回源，安全防护、缓存与优化全部失效，源站 IP 也会暴露。确认暂停吗？"
                : "恢复后流量重新经过 Cloudflare 代理，缓存与安全策略立即生效。"}
            </Text>
          ),
          actions: (
            <>
              <Button
                title={pendingPause ? "暂停" : "恢复"}
                role={pendingPause ? "destructive" : undefined}
                action={() => props.onConfirmPause?.()}
              />
              <Button title="取消" role="cancel" action={() => props.onCancelPause?.()} />
            </>
          ),
        }}
      >
        {error ? bentoInfoCard({
          tone: "warning",
          title: "操作未生效",
          systemName: "exclamationmark.triangle.fill",
          lines: [error],
        }) : null}

        {operationRow({
          systemName: "shield.lefthalf.filled",
          color: DANGER,
          colorSoft: DANGER_SOFT,
          title: "Under Attack 模式",
          subtitle: underAttack
            ? "已对所有访客启用托管质询，建议攻击停止后关闭"
            : "遭受攻击时对全部访客启用质询校验",
          trailing: loading && savingKey === ""
            ? <LoadingIcon />
            : savingKey === "security"
            ? <LoadingIcon />
            : (
              <Toggle
                title="Under Attack 模式"
                labelsHidden
                value={underAttack}
                onChanged={v => void props.setUnderAttack(v)}
              />
            ),
        })}

        {operationRow({
          systemName: "hammer.fill",
          color: WARNING,
          colorSoft: WARNING_SOFT,
          title: "开发模式",
          subtitle: developmentOn
            ? `已绕过缓存${developmentRemaining > 0 ? `，约 ${Math.max(1, Math.round(developmentRemaining / 60))} 分钟后自动关闭` : "，3 小时内自动关闭"}`
            : "临时绕过边缘缓存，便于调试源站改动",
          trailing: savingKey === "development"
            ? <LoadingIcon />
            : (
              <Toggle
                title="开发模式"
                labelsHidden
                value={developmentOn}
                onChanged={v => void props.setDevelopmentMode(v)}
              />
            ),
        })}

        {operationRow({
          systemName: paused ? "pause.circle.fill" : "pause.circle",
          color: paused ? DANGER : INFO,
          colorSoft: paused ? DANGER_SOFT : SUCCESS_SOFT,
          title: paused ? "已暂停 Cloudflare" : "暂停 Cloudflare",
          subtitle: paused
            ? "流量已绕过 Cloudflare，仅保留 DNS 解析"
            : "暂停后流量直连源站，安全防护与缓存全部失效",
          trailing: savingKey === "paused"
            ? <LoadingIcon />
            : (
              <Toggle
                title="暂停 Cloudflare"
                labelsHidden
                value={paused}
                onChanged={v => {
                  if (props.onRequestPause) props.onRequestPause(v)
                  else void props.setPaused(v)
                }}
              />
            ),
        })}

        <HStack spacing={6} alignment="top" padding={{ top: 4, leading: 4, trailing: 4 }}>
          <Image systemName="info.circle" font={10} foregroundStyle={TEXT_TERTIARY} />
          <Text font={10} foregroundStyle={TEXT_TERTIARY} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            {`当前安全级别：${securityLevelLabel(securityLevel)}${paused ? " · 域名已暂停，安全策略不生效" : ""}`}
          </Text>
        </HStack>
      </VStack>
    </Section>
  )
}

export function securityLevelLabel(level: string): string {
  switch (level) {
    case "off": return "关闭"
    case "essentially_off": return "基本关闭"
    case "low": return "低"
    case "medium": return "中"
    case "high": return "高"
    case "under_attack": return "我正受到攻击"
    default: return level || "未知"
  }
}
