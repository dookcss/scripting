import {
  Button,
  List,
  Navigation,
  Section,
  Text,
  TextField,
  type VirtualNode,
  useState,
} from "scripting"
import { createEnv } from "../api"
import { GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

export function CreateEnvPage(props: { onDone?: () => void }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [name, setName] = useState("")
  const [value, setValue] = useState("")
  const [remarks, setRemarks] = useState("")
  const [busy, setBusy] = useState(false)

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
      await createEnv({
        name: trimmedName,
        value,
        remarks: remarks.trim() || undefined,
      })
      await Dialog.alert({ title: "创建成功", message: `已添加 ${trimmedName}` })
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
      navigationTitle="新建环境变量"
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
