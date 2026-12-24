import {
  Button,
  List,
  Navigation,
  Section,
  Text,
  TextField,
  Toggle,
  type VirtualNode,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import {
  APP_SCOPES,
  SCOPE_LABELS,
  createApp,
  updateApp,
  type App,
} from "../api"
import { GRAY, GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

export function EditAppPage(props: { app?: App; onDone?: () => void }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const editing = props.app != null
  const [name, setName] = useState(props.app?.name ?? "")
  const [scopes, setScopes] = useState<string[]>(props.app?.scopes ?? [])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setName(props.app?.name ?? "")
    setScopes(props.app?.scopes ?? [])
    setBusy(false)
  }, [props.app])

  const availableScopes = useMemo(() => {
    const list: string[] = [...APP_SCOPES]
    for (const s of props.app?.scopes ?? []) {
      if (s && !list.includes(s)) list.push(s)
    }
    return list
  }, [props.app])

  function toggleScope(scope: string, on: boolean) {
    setScopes(prev => (on ? [...new Set([...prev, scope])] : prev.filter(s => s !== scope)))
  }

  async function submit() {
    if (busy) return
    const trimmed = name.trim()
    if (!trimmed) {
      await Dialog.alert({ title: "校验失败", message: "请填写应用名称。" })
      return
    }
    if (trimmed.toLowerCase() === "system") {
      await Dialog.alert({ title: "名称不合法", message: "应用名称不能为 system。" })
      return
    }
    if (scopes.length === 0) {
      await Dialog.alert({ title: "校验失败", message: "请至少选择一个权限范围。" })
      return
    }

    setBusy(true)
    try {
      if (editing && props.app) {
        await updateApp(props.app.id, { name: trimmed, scopes })
      } else {
        await createApp({ name: trimmed, scopes })
      }
      await Dialog.alert({
        title: editing ? "更新成功" : "创建成功",
        message: `应用 ${trimmed} 已${editing ? "更新" : "创建"}。`,
      })
      if (props.onDone) props.onDone()
      dismiss()
    } catch (e) {
      await Dialog.alert({ title: editing ? "更新失败" : "创建失败", message: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <List
      navigationTitle={editing ? "编辑应用" : "新建应用"}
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
      <Section header={<Text>应用信息</Text>}>
        <TextField
          title="名称"
          prompt="my-app"
          value={name}
          onChanged={setName}
          textInputAutocapitalization="never"
        />
      </Section>

      <Section
        header={<Text>权限范围</Text>}
        footer={
          <Text font={12} foregroundStyle={GRAY}>
            已选 {scopes.length} 项，决定该应用可访问的接口。
          </Text>
        }
      >
        {availableScopes.map(scope => (
          <Toggle
            key={scope}
            title={SCOPE_LABELS[scope] ?? scope}
            value={scopes.includes(scope)}
            onChanged={on => toggleScope(scope, on)}
          />
        ))}
      </Section>
    </List>
  )
}
