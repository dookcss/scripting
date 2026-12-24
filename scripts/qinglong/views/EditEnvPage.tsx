import {
  Button,
  List,
  Navigation,
  Section,
  Text,
  TextField,
  type VirtualNode,
  useEffect,
  useState,
} from "scripting"
import { updateEnv, type Env } from "../api"
import { GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

export function EditEnvPage(props: { env: Env; onDone?: () => void }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [name, setName] = useState(props.env.name ?? "")
  const [value, setValue] = useState(props.env.value ?? "")
  const [remarks, setRemarks] = useState(props.env.remarks ?? "")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setName(props.env.name ?? "")
    setValue(props.env.value ?? "")
    setRemarks(props.env.remarks ?? "")
    setBusy(false)
  }, [props.env])

  async function submit() {
    if (busy) return
    const trimmedName = name.trim()
    if (!trimmedName || value.trim().length === 0) {
      await Dialog.alert({ title: "校验失败", message: "请填写变量名与变量值。" })
      return
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmedName)) {
      await Dialog.alert({
        title: "变量名不合法",
        message: "需以字母或下划线开头，仅含字母、数字、下划线。",
      })
      return
    }

    setBusy(true)
    try {
      await updateEnv({
        id: props.env.id,
        name: trimmedName,
        value,
        remarks: remarks.trim() || null,
      })
      await Dialog.alert({ title: "保存成功", message: `已更新 ${trimmedName}` })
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
      navigationTitle="编辑环境变量"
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
      <Section header={<Text>变量信息</Text>}>
        <TextField
          title="名称"
          prompt="JD_COOKIE"
          value={name}
          onChanged={setName}
          textInputAutocapitalization="never"
          axis="vertical"
          lineLimit={{ min: 1, max: 4 }}
        />
        <TextField
          title="值"
          prompt="变量值"
          value={value}
          onChanged={setValue}
          textInputAutocapitalization="never"
          axis="vertical"
          lineLimit={{ min: 2, max: 10 }}
        />
        <TextField
          title="备注"
          prompt="可选"
          value={remarks}
          onChanged={setRemarks}
          axis="vertical"
          lineLimit={{ min: 1, max: 4 }}
        />
      </Section>
    </List>
  )
}
