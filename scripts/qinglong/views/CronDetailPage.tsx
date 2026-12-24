import {
  Button,
  HStack,
  Image,
  List,
  NavigationLink,
  Section,
  Spacer,
  Text,
  Toggle,
  VStack,
  type VirtualNode,
  useEffect,
  useState,
} from "scripting"
import {
  cronStatusText,
  deleteCrons,
  disableCron,
  enableCron,
  getCron,
  getCronLog,
  isCronDisabled,
  isCronPinned,
  isCronRunning,
  parseLogDirFromCron,
  parseScriptFromCommand,
  pinCron,
  runCron,
  stopCron,
  unpinCron,
  type Cron,
} from "../api"
import { GRAY, GREEN, ORANGE, RED } from "../utils/constants"
import { getNextRunTime } from "../utils/cronNextRun"
import { errMsg, formatDuration, formatTime } from "../utils/helpers"
import { confirmDanger, runAction, tapFeedback } from "../utils/feedback"
import { EditCronPage } from "./EditCronPage"
import { Loading } from "./Loading"
import { EditScriptPage } from "./EditScriptPage"
import { LogPage } from "./LogPage"
import { LogsBrowser } from "./LogsPage"
import { ScriptsBrowser } from "./ScriptsPage"

function InfoCard(props: { text: string }): VirtualNode {
  return (
    <HStack alignment="center" frame={{ maxWidth: "infinity" }}>
      <Text font={15}>{props.text || "-"}</Text>
      <Spacer />
      {props.text ? (
        <Button
          action={() => {
            tapFeedback()
            void Pasteboard.setString(props.text)
          }}
          buttonStyle="borderless"
          accessibilityLabel="复制内容"
        >
          <HStack
            alignment="center"
            frame={{ width: 36, height: 36, alignment: "center" }}
            contentShape={{ kind: "interaction", shape: "rect" }}
          >
            <Image systemName="doc.on.doc" font={16} foregroundStyle={GRAY} />
          </HStack>
        </Button>
      ) : null}
    </HStack>
  )
}

export function CronDetailPage(props: {
  cron: Cron
  onChanged?: () => void
  onDeleted?: () => void
}): VirtualNode {
  const [item, setItem] = useState<Cron>(props.cron)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setItem(props.cron)
  }, [props.cron])

  async function refresh(silent = true) {
    if (!silent) setLoading(true)
    try {
      setItem(await getCron(props.cron.id))
    } catch {
    } finally {
      if (!silent) setLoading(false)
    }
  }

  async function act(title: string, work: () => Promise<void>) {
    await runAction(title, work, async () => {
      await refresh()
      props.onChanged?.()
    })
  }

  async function onDelete() {
    const ok = await confirmDanger({
      title: "删除任务",
      message: `确定删除「${item.name || item.command}」吗？此操作不可恢复。`,
      confirmLabel: "删除",
    })
    if (!ok) return

    try {
      await deleteCrons([item.id])
      HapticFeedback.notificationSuccess()
      props.onChanged?.()
      props.onDeleted?.()
    } catch (e) {
      HapticFeedback.notificationError()
      await Dialog.alert({ title: "删除失败", message: errMsg(e) })
    }
  }

  const disabled = isCronDisabled(item)
  const running = isCronRunning(item)
  const pinned = isCronPinned(item)
  const nextRunTime = disabled ? null : getNextRunTime(item.schedule, item.extra_schedules)
  const displayName = item.name || item.command || "任务详情"

  return (
    <List
      navigationTitle={displayName}
      navigationBarTitleDisplayMode="inline"
      onAppear={() => void refresh()}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <NavigationLink destination={<EditCronPage cron={item} onDone={() => { void refresh(); props.onChanged?.() }} />}>
              <Image systemName="square.and.pencil" font={17} foregroundStyle={GREEN} />
            </NavigationLink>
            <Button
              action={() => {
                tapFeedback()
                void refresh()
              }}
              buttonStyle="borderless"
            >
              <Image systemName="arrow.triangle.2.circlepath" font={17} foregroundStyle={GREEN} />
            </Button>
            {running ? (
              <Button action={() => void act("停止", () => stopCron(item.id))} buttonStyle="borderless">
                <Image systemName="stop.fill" font={17} foregroundStyle={RED} />
              </Button>
            ) : (
              <Button action={() => void act("运行", () => runCron(item.id))} buttonStyle="borderless">
                <Image systemName="play.fill" font={17} foregroundStyle={GREEN} />
              </Button>
            )}
          </HStack>
        ),
      }}
    >
      {loading ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      <Section header={<Text>通用</Text>}>
        <Toggle
          title="启用"
          value={!disabled}
          onChanged={(on: boolean) =>
            void act(on ? "启用" : "禁用", () => (on ? enableCron(item.id) : disableCron(item.id)))
          }
          tint={GREEN}
        />
        <Toggle
          title="置顶"
          value={pinned}
          onChanged={(on: boolean) =>
            void act(on ? "置顶" : "取消置顶", () => (on ? pinCron(item.id) : unpinCron(item.id)))
          }
          tint={GREEN}
        />
        <HStack alignment="center">
          <Text font={15}>状态</Text>
          <Spacer />
          <Text
            font={15}
            foregroundStyle={disabled ? RED : running ? GREEN : item.status === 3 ? ORANGE : GRAY}
          >
            {cronStatusText(item)}
          </Text>
        </HStack>
        <NavigationLink destination={<LogPage title={displayName} load={() => getCronLog(item.id)} />}>
          <Text font={15}>运行日志</Text>
        </NavigationLink>
        {(() => {
          if (item.log_name?.trim() === "/dev/null") return null
          const logDir = parseLogDirFromCron(item)
          return (
            <NavigationLink
              destination={
                <LogsBrowser
                  path={logDir}
                  title={logDir || "运行日志目录"}
                />
              }
            >
              <Text font={15}>运行日志目录</Text>
            </NavigationLink>
          )
        })()}
        {(() => {
          const target = parseScriptFromCommand(item.command)
          if (!target) return null
          return (
            <>
              <NavigationLink destination={<EditScriptPage file={target.file} path={target.path} />}>
                <Text font={15}>编辑脚本</Text>
              </NavigationLink>
              <NavigationLink
                destination={
                  <ScriptsBrowser
                    path={target.path}
                    title={target.path.split("/").pop() || "根目录"}
                  />
                }
              >
                <Text font={15}>脚本目录</Text>
              </NavigationLink>
            </>
          )
        })()}
      </Section>

      <Section header={<Text>命令</Text>}>
        <InfoCard text={item.command} />
      </Section>

      <Section header={<Text>定时规则</Text>}>
        <InfoCard text={item.schedule} />
        {item.extra_schedules && item.extra_schedules.length > 0 ? (
          <InfoCard text={item.extra_schedules.map((s) => s.schedule).join("\n")} />
        ) : null}
      </Section>

      {(item.task_before || item.task_after || item.work_dir || item.log_name || item.allow_multiple_instances === 1) ? (
        <Section header={<Text>执行配置</Text>}>
          {item.work_dir ? (
            <HStack alignment="center">
              <Text font={15} foregroundStyle={GRAY}>工作目录</Text>
              <Spacer />
              <Text font={15}>{item.work_dir}</Text>
            </HStack>
          ) : null}
          {item.log_name ? (
            <HStack alignment="center">
              <Text font={15} foregroundStyle={GRAY}>日志名称</Text>
              <Spacer />
              <Text font={15}>{item.log_name}</Text>
            </HStack>
          ) : null}
          <HStack alignment="center">
            <Text font={15} foregroundStyle={GRAY}>多实例</Text>
            <Spacer />
            <Text font={15}>{item.allow_multiple_instances === 1 ? "允许" : "单实例"}</Text>
          </HStack>
          {item.task_before ? (
            <VStack alignment="leading" spacing={4}>
              <Text font={13} foregroundStyle={GRAY}>前置任务</Text>
              <Text font={15}>{item.task_before}</Text>
            </VStack>
          ) : null}
          {item.task_after ? (
            <VStack alignment="leading" spacing={4}>
              <Text font={13} foregroundStyle={GRAY}>后置任务</Text>
              <Text font={15}>{item.task_after}</Text>
            </VStack>
          ) : null}
        </Section>
      ) : null}

      <Section header={<Text>运行信息</Text>}>
        <HStack alignment="center">
          <Text font={15} foregroundStyle={GRAY}>上次运行时间</Text>
          <Spacer />
          <Text font={15}>{formatTime(item.last_execution_time)}</Text>
        </HStack>
        <HStack alignment="center">
          <Text font={15} foregroundStyle={GRAY}>上次运行时长</Text>
          <Spacer />
          <Text font={15}>{formatDuration(item.last_running_time)}</Text>
        </HStack>
        <HStack alignment="center">
          <Text font={15} foregroundStyle={GRAY}>下次运行时间</Text>
          <Spacer />
          <Text font={15}>{formatTime(nextRunTime)}</Text>
        </HStack>
        <HStack alignment="center">
          <Text font={15} foregroundStyle={GRAY}>创建时间</Text>
          <Spacer />
          <Text font={15}>{formatTime(item.createdAt)}</Text>
        </HStack>
        {item.labels && item.labels.length > 0 ? (
          <HStack alignment="center">
            <Text font={15} foregroundStyle={GRAY}>标签</Text>
            <Spacer />
            <Text font={15}>{item.labels.join(", ")}</Text>
          </HStack>
        ) : null}
      </Section>

      <Section footer={<Text>删除后不可恢复，请谨慎操作</Text>}>
        <Button
          title="删除任务"
          systemImage="trash"
          role="destructive"
          foregroundStyle={RED}
          action={() => void onDelete()}
        />
      </Section>
    </List>
  )
}
