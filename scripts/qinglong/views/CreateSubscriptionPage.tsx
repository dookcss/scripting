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
  useState,
} from "scripting"
import { createSubscription, type CreateSubscriptionBody } from "../api"
import { GRAY, GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

export function CreateSubscriptionPage(props: { onDone?: () => void }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [name, setName] = useState("")
  const [alias, setAlias] = useState("")
  const [url, setUrl] = useState("")
  const [type, setType] = useState<string>("public-repo")
  const [scheduleType, setScheduleType] = useState<string>("crontab")
  const [schedule, setSchedule] = useState("0 8 * * *")
  const [intervalValue, setIntervalValue] = useState("1")
  const [intervalUnit, setIntervalUnit] = useState("hours")
  const [branch, setBranch] = useState("")
  const [whitelist, setWhitelist] = useState("")
  const [blacklist, setBlacklist] = useState("")
  const [autoAddCron, setAutoAddCron] = useState(true)
  const [autoDelCron, setAutoDelCron] = useState(true)
  const [busy, setBusy] = useState(false)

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

    const body: CreateSubscriptionBody = {
      type,
      url: trimmedUrl,
      alias: trimmedAlias,
      schedule_type: scheduleType,
      name: name.trim() || null,
      ...(scheduleType === "crontab"
        ? { schedule: schedule.trim() }
        : { interval_schedule: { type: intervalUnit, value: parsedInterval } }),
      branch: type !== "file" ? (branch.trim() || null) : null,
      whitelist: type !== "file" ? (whitelist.trim() || null) : null,
      blacklist: type !== "file" ? (blacklist.trim() || null) : null,
      autoAddCron,
      autoDelCron,
    }

    setBusy(true)
    try {
      await createSubscription(body)
      await Dialog.alert({ title: "创建成功", message: `订阅 ${trimmedAlias} 已添加。` })
      props.onDone?.()
      dismiss()
    } catch (e) {
      await Dialog.alert({ title: "创建失败", message: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <List
      navigationTitle="新建订阅"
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
      <Section header={<Text>基本信息</Text>}>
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
