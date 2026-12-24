import {
  Button,
  List,
  Navigation,
  Picker,
  Section,
  Text,
  TextField,
  Toggle,
  type VirtualNode,
  useEffect,
  useState,
} from "scripting"
import {
  updateSubscription,
  type Subscription,
  type UpdateSubscriptionBody,
} from "../api"
import { GRAY, GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

function initFlag(value: number | boolean | null | undefined): boolean {
  if (value === null || value === undefined) return true
  return value === true || value === 1
}

export function EditSubscriptionPage(props: {
  subscription: Subscription
  onDone?: () => void
}): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const sub = props.subscription

  const [name, setName] = useState(sub.name ?? "")
  const [alias, setAlias] = useState(sub.alias ?? "")
  const [url, setUrl] = useState(sub.url ?? "")
  const [type, setType] = useState<string>(sub.type ?? "public-repo")
  const [scheduleType, setScheduleType] = useState<string>(
    sub.schedule_type === "interval" ? "interval" : "crontab",
  )
  const [schedule, setSchedule] = useState(sub.schedule ?? "")
  const [intervalValue, setIntervalValue] = useState(
    String(sub.interval_schedule?.value ?? 1),
  )
  const [intervalUnit, setIntervalUnit] = useState(
    sub.interval_schedule?.type ?? "hours",
  )
  const [branch, setBranch] = useState(sub.branch ?? "")
  const [whitelist, setWhitelist] = useState(sub.whitelist ?? "")
  const [blacklist, setBlacklist] = useState(sub.blacklist ?? "")
  const [autoAddCron, setAutoAddCron] = useState(initFlag(sub.autoAddCron))
  const [autoDelCron, setAutoDelCron] = useState(initFlag(sub.autoDelCron))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const s = props.subscription
    setName(s.name ?? "")
    setAlias(s.alias ?? "")
    setUrl(s.url ?? "")
    setType(s.type ?? "public-repo")
    setScheduleType(s.schedule_type === "interval" ? "interval" : "crontab")
    setSchedule(s.schedule ?? "")
    setIntervalValue(String(s.interval_schedule?.value ?? 1))
    setIntervalUnit(s.interval_schedule?.type ?? "hours")
    setBranch(s.branch ?? "")
    setWhitelist(s.whitelist ?? "")
    setBlacklist(s.blacklist ?? "")
    setAutoAddCron(initFlag(s.autoAddCron))
    setAutoDelCron(initFlag(s.autoDelCron))
    setBusy(false)
  }, [props.subscription])

  async function submit() {
    if (busy) return
    const trimmedUrl = url.trim()
    const trimmedAlias = alias.trim()
    if (!trimmedUrl || !trimmedAlias) {
      await Dialog.alert({ title: "校验失败", message: "请填写别名与订阅链接。" })
      return
    }
    if (!/^(https?:\/\/|git@|ssh:\/\/)/i.test(trimmedUrl)) {
      await Dialog.alert({
        title: "校验失败",
        message: "订阅链接需以 http://、https://、ssh:// 或 git@ 开头。",
      })
      return
    }
    if (scheduleType === "crontab" && !schedule.trim()) {
      await Dialog.alert({ title: "校验失败", message: "请填写 Cron 表达式。" })
      return
    }
    let parsedInterval = 1
    if (scheduleType === "interval") {
      const iv = intervalValue.trim()
      if (!/^\d+$/.test(iv) || Number.parseInt(iv, 10) < 1) {
        await Dialog.alert({ title: "校验失败", message: "定时间隔数值需为大于等于 1 的整数。" })
        return
      }
      parsedInterval = Number.parseInt(iv, 10)
    }

    const body: UpdateSubscriptionBody = {
      id: sub.id,
      type,
      url: trimmedUrl,
      alias: trimmedAlias,
      name: name.trim() || null,
      schedule_type: scheduleType,
      schedule: scheduleType === "crontab" ? schedule.trim() : null,
      interval_schedule:
        scheduleType === "interval"
          ? {
              type: intervalUnit,
              value: parsedInterval,
            }
          : null,
      branch: type !== "file" ? (branch.trim() || null) : null,
      whitelist: type !== "file" ? (whitelist.trim() || null) : null,
      blacklist: type !== "file" ? (blacklist.trim() || null) : null,
      autoAddCron,
      autoDelCron,
    }

    setBusy(true)
    try {
      await updateSubscription(body)
      await Dialog.alert({
        title: "保存成功",
        message: `订阅 ${trimmedAlias} 已更新。`,
      })
      props.onDone?.()
      dismiss()
    } catch (e) {
      await Dialog.alert({ title: "保存失败", message: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <List
      navigationTitle="编辑订阅"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        confirmationAction: (
          <Button
            title={busy ? "提交中" : "保存"}
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              void submit()
            }}
          />
        ),
      }}
    >
      <Section
        header={<Text>基本信息</Text>}
        footer={
          <Text font={12} foregroundStyle={GRAY}>
            别名用于区分脚本目录与定时任务前缀，建议保持唯一。
          </Text>
        }
      >
        <TextField
          title="名称"
          prompt="可选备注名"
          value={name}
          onChanged={setName}
        />

        <TextField
          title="别名"
          prompt="唯一标识 (必填)"
          value={alias}
          onChanged={setAlias}
          textInputAutocapitalization="never"
        />

        <TextField
          title="链接"
          prompt="Git 仓库或文件 URL"
          value={url}
          onChanged={setUrl}
          keyboardType="URL"
          textInputAutocapitalization="never"
        />

        <Picker
          title="类型"
          value={type}
          onChanged={(v: string | number) => setType(String(v))}
          pickerStyle="menu"
        >
          <Text tag="public-repo">公开仓库</Text>
          <Text tag="private-repo">私有仓库</Text>
          <Text tag="file">单文件</Text>
        </Picker>
      </Section>

      <Section
        header={<Text>定时调度</Text>}
        footer={
          <Text font={12} foregroundStyle={GRAY}>
            {scheduleType === "crontab"
              ? "标准 Cron 表达式（分 时 日 月 周），例如「0 8 * * *」代表每天 8 点拉取。"
              : "按固定时间周期重复执行拉取任务。"}
          </Text>
        }
      >
        <Picker
          title="调度方式"
          value={scheduleType}
          onChanged={(v: string | number) => setScheduleType(String(v))}
          pickerStyle="segmented"
        >
          <Text tag="crontab">Crontab</Text>
          <Text tag="interval">定时间隔</Text>
        </Picker>

        {scheduleType === "crontab" ? (
          <TextField
            title="规则"
            prompt="0 8 * * *"
            value={schedule}
            onChanged={setSchedule}
            textInputAutocapitalization="never"
          />
        ) : (
          <>
            <TextField
              title="间隔数值"
              prompt="1"
              value={intervalValue}
              onChanged={setIntervalValue}
              keyboardType="numberPad"
            />
            <Picker
              title="间隔单位"
              value={intervalUnit}
              onChanged={(v: string | number) => setIntervalUnit(String(v))}
              pickerStyle="menu"
            >
              <Text tag="days">天</Text>
              <Text tag="hours">小时</Text>
              <Text tag="minutes">分钟</Text>
              <Text tag="seconds">秒</Text>
            </Picker>
          </>
        )}
      </Section>

      <Section
        header={<Text>拉取与同步配置</Text>}
        footer={
          <Text font={12} foregroundStyle={GRAY}>
            白名单与黑名单支持正则匹配（如 jd_|jr_），多个用空格或竖线分隔。
          </Text>
        }
      >
        {type !== "file" ? (
          <TextField
            title="分支"
            prompt="main / master (可选)"
            value={branch}
            onChanged={setBranch}
            textInputAutocapitalization="never"
          />
        ) : null}

        {type !== "file" ? (
          <TextField
            title="白名单"
            prompt="匹配包含文件 (可选)"
            value={whitelist}
            onChanged={setWhitelist}
            textInputAutocapitalization="never"
          />
        ) : null}

        {type !== "file" ? (
          <TextField
            title="黑名单"
            prompt="排除过滤文件 (可选)"
            value={blacklist}
            onChanged={setBlacklist}
            textInputAutocapitalization="never"
          />
        ) : null}

        <Toggle
          title="自动添加任务"
          value={autoAddCron}
          onChanged={setAutoAddCron}
          tint={GREEN}
        />
        <Toggle
          title="自动删除任务"
          value={autoDelCron}
          onChanged={setAutoDelCron}
          tint={GREEN}
        />
      </Section>
    </List>
  )
}
