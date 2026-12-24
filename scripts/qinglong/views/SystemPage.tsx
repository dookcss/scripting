import {
  Button,
  Image,
  List,
  Section,
  Text,
  VStack,
  type VirtualNode,
  useState,
} from "scripting"
import {
  checkUpdate,
  getLogRemoveFrequency,
  getSystemInfo,
  updateLogRemoveFrequency,
  updateSystem,
  type UpdateCheckResult,
} from "../api"
import { BLUE, GRAY, GREEN, ORANGE, PAGE_BG, RED } from "../utils/constants"
import { errMsg, formatTime } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"

export function SystemPage(): VirtualNode {
  const [version, setVersion] = useState("")
  const [branch, setBranch] = useState("")
  const [publishTime, setPublishTime] = useState<number | null>(null)
  const [frequency, setFrequency] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)

  async function reload(silent = false) {
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const [info, freq] = await Promise.all([getSystemInfo(), getLogRemoveFrequency()])
      setVersion(info.version)
      setBranch(info.branch ?? "")
      setPublishTime(typeof info.publishTime === "number" ? info.publishTime : null)
      setFrequency(freq)
      setError("")
    } catch (e) {
      if (!silent) {
        setError(errMsg(e))
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }

  async function onEditFrequency() {
    const input = await Dialog.prompt({
      title: "日志删除频率",
      message: "设置自动删除日志的间隔天数，0 表示不自动删除",
      defaultValue: String(frequency ?? 0),
      keyboardType: "numberPad",
      confirmLabel: "保存",
      cancelLabel: "取消",
    })
    if (input == null) return
    const trimmed = input.trim()
    if (!/^\d+$/.test(trimmed)) {
      await Dialog.alert({ title: "输入无效", message: "请输入 0 或正整数天数。" })
      return
    }
    const days = Number.parseInt(trimmed, 10)
    try {
      await updateLogRemoveFrequency(days)
      setFrequency(days)
    } catch (e) {
      await Dialog.alert({ title: "保存失败", message: errMsg(e) })
    }
  }

  async function onCheckUpdate() {
    setChecking(true)
    setUpdateResult(null)
    try {
      const result = await checkUpdate()
      setUpdateResult(result)
      if (!result.hasNewVersion) {
        await Dialog.alert({ title: "已是最新", message: `当前版本 ${version} 已是最新。` })
      }
    } catch (e) {
      await Dialog.alert({ title: "检测失败", message: errMsg(e) })
    } finally {
      setChecking(false)
    }
  }

  async function onUpdateSystem() {
    const ok = await confirmDanger({
      title: "更新面板",
      message: "更新会拉取新版本并重启青龙容器，期间面板短暂不可用。确定继续吗？",
      confirmLabel: "更新",
    })
    if (!ok) return
    await runAction("更新", () => updateSystem(), () =>
      Dialog.alert({
        title: "已触发更新",
        message: "面板正在后台更新并重启，请稍后手动刷新查看版本。",
      }),
    )
  }

  return (
    <List
      navigationTitle="系统设置"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      toolbar={{
        topBarTrailing: (
          <Button
            action={() => {
              tapFeedback()
              void reload()
            }}
            buttonStyle="borderless"
          >
            <Image systemName="arrow.triangle.2.circlepath" font={17} foregroundStyle={GREEN} />
          </Button>
        ),
      }}
    >
      {loading ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      {error ? (
        <Section>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button
            title="重试"
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              void reload()
            }}
          />
        </Section>
      ) : null}

      {!loading ? (
        <Section header={<Text>系统信息</Text>}>
          {listRow({
            icon: { symbol: "info.circle", color: BLUE },
            title: <Text font={16}>当前版本</Text>,
            trailing: <Text font={15} foregroundStyle={GRAY}>{version || "-"}</Text>,
          })}
          {branch ?
            listRow({
              icon: { symbol: "arrow.triangle.branch", color: BLUE },
              title: <Text font={16}>更新分支</Text>,
              trailing: <Text font={15} foregroundStyle={GRAY}>{branch}</Text>,
            })
          : null}
          {publishTime
            ? listRow({
                icon: { symbol: "clock", color: BLUE },
                title: <Text font={16}>发布时间</Text>,
                trailing: <Text font={15} foregroundStyle={GRAY}>{formatTime(publishTime)}</Text>,
              })
            : null}
        </Section>
      ) : null}

      {!loading ? (
        <Section header={<Text>日志</Text>}>
          {listRow({
            icon: { symbol: "trash.circle", color: ORANGE },
            title: <Text font={16}>自动删除频率</Text>,
            subtitle: (
              <Text font={12} foregroundStyle={GRAY}>
                {frequency === 0 ? "不自动删除" : frequency == null ? "-" : `每 ${frequency} 天`}
              </Text>
            ),
            chevron: true,
            onTap: () => {
              tapFeedback()
              void onEditFrequency()
            },
          })}
        </Section>
      ) : null}

      {!loading ? (
        <Section
          header={<Text>版本更新</Text>}
          footer={
            <Text font={12} foregroundStyle={GRAY}>
              更新面板会重启容器，请在空闲时段操作。
            </Text>
          }
        >
          {listRow({
            icon: { symbol: "arrow.down.circle", color: BLUE },
            title: <Text font={16}>{checking ? "检测中..." : "检测更新"}</Text>,
            trailing: updateResult ? (
              <Text
                font={12}
                foregroundStyle={updateResult.hasNewVersion ? ORANGE : GREEN}
              >
                {updateResult.hasNewVersion
                  ? `有新版本 ${updateResult.lastVersion ?? ""}`.trim()
                  : "已是最新"}
              </Text>
            ) : null,
            chevron: true,
            onTap: () => {
              if (checking) return
              tapFeedback()
              void onCheckUpdate()
            },
          })}

          {updateResult?.hasNewVersion && updateResult.lastLog ? (
            <VStack alignment="leading" spacing={2} padding={{ vertical: 2 }}>
              <Text font={12} foregroundStyle={GRAY}>更新日志</Text>
              <Text font={12}>{updateResult.lastLog}</Text>
            </VStack>
          ) : null}

          {listRow({
            icon: { symbol: "square.and.arrow.down.on.square", color: RED },
            title: <Text font={16} foregroundStyle={RED}>更新面板</Text>,
            chevron: true,
            onTap: () => void onUpdateSystem(),
          })}
        </Section>
      ) : null}
    </List>
  )
}
