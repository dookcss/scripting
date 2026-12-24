import { useState } from "scripting"
import type { VirtualNode } from "scripting"
import { QualityKey } from "../core/api"
import { isMixWithOthersEnabled, setMixWithOthersEnabled } from "../core/audio"
import { readQuality, saveQuality } from "../core/player-manager"
import { PageHeader, PageScroll } from "./ui"
import { AudioRouteAndModeCard } from "./settings/AudioRouteAndModeCard"
import { BrowseDisplayCard } from "./settings/BrowseDisplayCard"
import { DiagnosticsLabCard } from "./settings/DiagnosticsLabCard"
import { MemoryCacheCard } from "./settings/MemoryCacheCard"
import { QualityMatrixCard } from "./settings/QualityMatrixCard"
import { SettingsFooter } from "./settings/SettingsFooter"
import { SettingsHeroCard } from "./settings/SettingsHeroCard"

export function SettingsView({
  nickname,
  uin,
  onLogout,
  trailingAction,
}: {
  nickname: string
  uin: string
  onLogout: () => void
  trailingAction?: VirtualNode
}) {
  const [mixEnabled, setMixEnabled] = useState(() => isMixWithOthersEnabled())
  const [quality, setQuality] = useState<QualityKey>(() => readQuality())

  function handleSelectQuality(nextQuality: QualityKey) {
    setQuality(nextQuality)
    saveQuality(nextQuality)
  }

  async function handleToggleMix(enabled: boolean) {
    setMixEnabled(enabled)
    await setMixWithOthersEnabled(enabled)
  }

  return (
    <PageScroll>
      <PageHeader title="设置" subtitle="账号状态、音质偏好与界面显示" trailingAction={trailingAction} />

      <SettingsHeroCard nickname={nickname} uin={uin} />

      <QualityMatrixCard
        quality={quality}
        onSelectQuality={handleSelectQuality}
      />

      <AudioRouteAndModeCard
        mixEnabled={mixEnabled}
        onToggleMix={handleToggleMix}
      />

      <BrowseDisplayCard />

      <MemoryCacheCard />

      <DiagnosticsLabCard />

      <SettingsFooter onLogout={onLogout} />
    </PageScroll>
  )
}
