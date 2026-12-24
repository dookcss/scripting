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
import { createCron } from "../api"
import { GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"
import {
  buildCronPayload,
  hasChineseChar,
  resolveSchedule,
  validateLogName,
  type ScheduleMode,
} from "../utils/cronForm"
import { CommandField } from "./CommandField"

export function CreateCronPage(props: {
  initialName?: string
  initialCommand?: string
  onCancel?: () => void
  onDone?: () => void
}): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [name, setName] = useState(props.initialName ?? "")
  const [command, setCommand] = useState(props.initialCommand ?? "")
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("normal")
  const [schedule, setSchedule] = useState("0 8 * * *")
  const [extraSchedules, setExtraSchedules] = useState("")
  const [labels, setLabels] = useState("")
  const [taskBefore, setTaskBefore] = useState("")
  const [taskAfter, setTaskAfter] = useState("")
  const [logName, setLogName] = useState("")
  const [workDir, setWorkDir] = useState("")
  const [multiInstance, setMultiInstance] = useState(false)
  const [busy, setBusy] = useState(false)

  function currentValues() {
    return {
      name,
      command,
      scheduleMode,
      schedule,
      extraSchedules,
      labels,
      taskBefore,
      taskAfter,
      logName,
      workDir,
      multiInstance,
    }
  }

  async function submit() {
    if (busy) return
    const finalSchedule = resolveSchedule(currentValues())
    if (!command.trim()) {
      await Dialog.alert({ title: "校验失败", message: "请填写命令。" })
      return
    }
    if (!finalSchedule) {
      await Dialog.alert({ title: "校验失败", message: "请填写定时规则。" })
      return
    }
    const logNameError = validateLogName(logName)
    if (logNameError) {
      await Dialog.alert({ title: "校验失败", message: logNameError })
      return
    }
    setBusy(true)
    try {
      await createCron(buildCronPayload(currentValues()))
      await Dialog.alert({ title: "创建成功", message: "定时任务已添加。" })
      props.onDone?.()
      if (!props.onCancel) dismiss()
    } catch (e) {
      const msg = errMsg(e)
      const hint = hasChineseChar(logName)
        ? `\n\n提示：较旧版本的青龙面板可能不支持中文日志名称，可改为英文/数字或留空。`
        : ""
      await Dialog.alert({ title: "创建失败", message: msg + hint })
    } finally {
      setBusy(false)
    }
  }

  return (
    <List
      navigationTitle="新建任务"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        ...(props.onCancel
          ? {
              cancellationAction: (
                <Button
                  title="取消"
                  action={() => {
                    tapFeedback()
                    props.onCancel?.()
                  }}
                />
              ),
            }
          : {}),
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
      <Section header={<Text>任务信息</Text>}>
        <TextField title="名称" prompt="可选" value={name} onChanged={setName} />
        <CommandField value={command} onChanged={setCommand} />
        <TextField
          title="标签"
          prompt="多个用逗号分隔"
          value={labels}
          onChanged={setLabels}
          textInputAutocapitalization="never"
        />
      </Section>

      <Section header={<Text>定时</Text>}>
        <Picker
          title="方式"
          value={scheduleMode}
          onChanged={(v: string | number) => setScheduleMode(String(v) as ScheduleMode)}
          pickerStyle="segmented"
        >
          <Text tag="normal">常规定时</Text>
          <Text tag="once">手动运行</Text>
          <Text tag="boot">开机运行</Text>
        </Picker>
        {scheduleMode === "normal" ? (
          <>
            <TextField
              title="定时规则"
              prompt="0 8 * * *"
              value={schedule}
              onChanged={setSchedule}
              textInputAutocapitalization="never"
            />
            <TextField
              title="额外规则"
              prompt="每行一条，可选"
              value={extraSchedules}
              onChanged={setExtraSchedules}
              textInputAutocapitalization="never"
              axis="vertical"
              lineLimit={{ min: 2, max: 6 }}
            />
          </>
        ) : null}
      </Section>

      <Section header={<Text>执行配置</Text>}>
        <Toggle title="允许多实例" value={multiInstance} onChanged={setMultiInstance} tint={GREEN} />
        <TextField
          title="工作目录"
          prompt="可选"
          value={workDir}
          onChanged={setWorkDir}
          textInputAutocapitalization="never"
        />
        <TextField
          title="日志名称"
          prompt="可选，或 /dev/null"
          value={logName}
          onChanged={setLogName}
          textInputAutocapitalization="never"
        />
      </Section>

      <Section header={<Text>钩子命令</Text>}>
        <TextField
          title="前置任务"
          prompt="运行前执行，可选"
          value={taskBefore}
          onChanged={setTaskBefore}
          textInputAutocapitalization="never"
        />
        <TextField
          title="后置任务"
          prompt="运行后执行，可选"
          value={taskAfter}
          onChanged={setTaskAfter}
          textInputAutocapitalization="never"
        />
      </Section>
    </List>
  )
}
