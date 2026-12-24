import { Button, HStack, Image, Spacer, Text, VStack } from "scripting"
import { AD_DAILY_LIMIT, AD_REWARD_HOURS, CheckinStatus } from "../../domain/account/checkin"
import { ACCENT, withAlpha } from "../theme/theme"

const CARD_RADIUS = 16

const GOLD = "#e6c15a"

export type CheckinCardProps = {

  status: CheckinStatus | null

  busy: boolean
  onCheckin: () => void
  onRefresh: () => void
}

export function CheckinCard({ status, busy, onCheckin, onRefresh }: CheckinCardProps) {
  const isLoggedOut = status === null
  const isListenDone = status?.isListenDone ?? false

  const adRemain = status?.adRemain ?? null
  const adTotal = status?.adTotal ?? null
  const adClaimed = adRemain != null && adTotal != null ? Math.max(adTotal - adRemain, 0) : null

  const hasAllowance = adClaimed != null && adTotal != null

  const canAct = Boolean(status?.canCheckin || status?.canClaimAd)
  const actionDisabled = busy || isLoggedOut || !canAct

  const subtitle = isLoggedOut
    ? "登录后可每天领取会员时长"
    : busy
      ? (status?.message || "正在处理…")
      : describeStatus(status!)

  const actionTitle = busy
    ? "处理中…"
    : isLoggedOut
      ? "登录后可领取"
      : canAct
        ? status?.canCheckin
          ? "一键签到"
          : "领取会员时长"
        : "暂不可用"

  return (
    <VStack
      spacing={16}
      padding={{ vertical: 18, horizontal: 20 }}
      background="secondarySystemBackground"
      clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
      frame={{ maxWidth: "infinity" }}
    >

      <HStack spacing={12} frame={{ maxWidth: "infinity" }} alignment="center">
        <VStack
          frame={{ width: 40, height: 40 }}
          background={withAlpha(GOLD, 0.18)}
          clipShape={{ type: "rect", cornerRadius: 12 }}
          alignment="center"
        >
          <Image systemName="gift.fill" font={17} foregroundStyle={GOLD} />
        </VStack>

        <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={8} alignment="center">
            <Text font="body" fontWeight="semibold" lineLimit={1}>
              每日签到
            </Text>
            {isListenDone && (
              <HStack spacing={3} alignment="center">
                <Image systemName="checkmark.circle.fill" font={12} foregroundStyle={ACCENT} />
                <Text font="caption2" foregroundStyle={ACCENT} fontWeight="medium">
                  已签到
                </Text>
              </HStack>
            )}
          </HStack>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
            {subtitle}
          </Text>
        </VStack>

        <Button buttonStyle="plain" action={onRefresh}>
          <VStack
            frame={{ width: 32, height: 32 }}
            background="secondarySystemFill"
            clipShape={{ type: "rect", cornerRadius: 9 }}
            alignment="center"
          >
            <Image systemName="arrow.clockwise" font={14} foregroundStyle={ACCENT} />
          </VStack>
        </Button>
      </HStack>

      {hasAllowance ? (
        <VStack spacing={8} frame={{ maxWidth: "infinity" }}>
          <HStack spacing={8} frame={{ maxWidth: "infinity" }} alignment="center">
            <Image systemName="crown.fill" font={12} foregroundStyle={GOLD} />
            <Text font="footnote" foregroundStyle="secondaryLabel" lineLimit={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              今日会员时长
            </Text>
            <Text font="footnote" fontWeight="semibold" foregroundStyle={adClaimed! > 0 ? GOLD : "tertiaryLabel"}>
              {adClaimed}/{adTotal}
            </Text>
          </HStack>

          <HStack spacing={4} frame={{ maxWidth: "infinity" }}>
            {Array.from({ length: adTotal! }, (_, index) => (
              <VStack
                key={index}
                frame={{ maxWidth: "infinity", minHeight: 6 }}
                background={index < adClaimed! ? GOLD : "tertiarySystemFill"}
                clipShape={{ type: "rect", cornerRadius: 3 }}
              />
            ))}
          </HStack>
        </VStack>
      ) : (

        !isLoggedOut && (
          <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
            <Image systemName="crown.fill" font={12} foregroundStyle={GOLD} />
            <Text font="footnote" foregroundStyle="secondaryLabel" lineLimit={1}>
              每日最多领取 {AD_DAILY_LIMIT} 次，每次 {AD_REWARD_HOURS} 小时会员
            </Text>
          </HStack>
        )
      )}

      <Button
        buttonStyle="plain"
        action={() => {
          if (!actionDisabled) onCheckin()
        }}
      >
        <HStack
          spacing={6}
          padding={{ vertical: 13 }}
          background={actionDisabled ? "tertiarySystemFill" : ACCENT}
          clipShape={{ type: "rect", cornerRadius: 11 }}
          frame={{ maxWidth: "infinity" }}
          alignment="center"
        >
          <Spacer />
          <Image
            systemName={busy ? "hourglass" : "checkmark.seal.fill"}
            font={14}
            foregroundStyle={actionDisabled ? "secondaryLabel" : "white"}
          />
          <Text
            font="subheadline"
            fontWeight="semibold"
            lineLimit={1}
            foregroundStyle={actionDisabled ? "secondaryLabel" : "white"}
          >
            {actionTitle}
          </Text>
          <Spacer />
        </HStack>
      </Button>
    </VStack>
  )
}

function describeStatus(status: CheckinStatus): string {
  if (status.message) return status.message
  if (status.isListenDone) return "今日已签到，可继续领取会员时长"
  return "今日尚未签到，签到可领会员"
}
