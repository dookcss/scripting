import {
  Button,
  List,
  Section,
  SecureField,
  Text,
  TextField,
  type VirtualNode,
  useEffect,
  useState,
} from "scripting"
import {
  saveServer,
  testConnection,
  validateSettings,
  type Server,
} from "../api"
import { GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

export function EditServerPage(props: {
  server?: Server
  onDone?: (saved: Server) => void
}): VirtualNode {
  const editing = props.server != null && !!props.server.id
  const [name, setName] = useState(props.server?.name ?? "")
  const [baseUrl, setBaseUrl] = useState(props.server?.baseUrl ?? "")
  const [clientId, setClientId] = useState(props.server?.clientId ?? "")
  const [clientSecret, setClientSecret] = useState(props.server?.clientSecret ?? "")
  const [adminUsername, setAdminUsername] = useState(props.server?.adminUsername ?? "")
  const [adminPassword, setAdminPassword] = useState(props.server?.adminPassword ?? "")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setName(props.server?.name ?? "")
    setBaseUrl(props.server?.baseUrl ?? "")
    setClientId(props.server?.clientId ?? "")
    setClientSecret(props.server?.clientSecret ?? "")
    setAdminUsername(props.server?.adminUsername ?? "")
    setAdminPassword(props.server?.adminPassword ?? "")
    setBusy(false)
  }, [props.server])

  async function onSave() {
    tapFeedback()
    const s: Server = {
      id: props.server?.id ?? "",
      name: name.trim() || "青龙面板",
      baseUrl: baseUrl.trim(),
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim(),
      adminUsername: adminUsername.trim() || undefined,
      adminPassword: adminPassword.trim() || undefined,
    }
    const invalid = validateSettings(s)
    if (invalid) {
      await Dialog.alert({ title: "无法保存", message: invalid })
      return
    }
    const saved = saveServer(s)
    props.onDone?.(saved)
  }

  async function onTest() {
    if (busy) return
    tapFeedback()
    const s: Server = {
      id: props.server?.id ?? "",
      name: name.trim() || "青龙面板",
      baseUrl: baseUrl.trim(),
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim(),
      adminUsername: adminUsername.trim() || undefined,
      adminPassword: adminPassword.trim() || undefined,
    }
    const invalid = validateSettings(s)
    if (invalid) {
      await Dialog.alert({ title: "无法测试", message: invalid })
      return
    }
    setBusy(true)
    try {
      await testConnection(s)
      HapticFeedback.notificationSuccess()
      await Dialog.alert({ title: "连接成功", message: `面板「${s.name}」连通性良好。` })
    } catch (e) {
      HapticFeedback.notificationError()
      await Dialog.alert({ title: "连接失败", message: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <List
      navigationTitle={editing ? "编辑面板" : "添加面板"}
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        confirmationAction: (
          <Button title="保存" foregroundStyle={GREEN} action={() => void onSave()} />
        ),
      }}
    >
      <Section header={<Text>基础配置</Text>}>
        <TextField
          title="面板别名"
          prompt="例如：家庭 NAS / 云服务器"
          value={name}
          onChanged={setName}
        />
        <TextField
          title="面板地址"
          prompt="http://192.168.1.100:5700"
          value={baseUrl}
          onChanged={setBaseUrl}
          keyboardType="URL"
          textInputAutocapitalization="never"
        />
      </Section>

      <Section
        header={<Text>OpenAPI 凭证</Text>}
        footer={<Text>在青龙「系统设置 → 应用设置」创建应用获取 Client ID 与 Secret。</Text>}
      >
        <TextField
          title="Client ID"
          value={clientId}
          onChanged={setClientId}
          textInputAutocapitalization="never"
        />
        <SecureField
          title="Client Secret"
          value={clientSecret}
          onChanged={setClientSecret}
        />
      </Section>

      <Section
        header={<Text>管理员账号（可选）</Text>}
        footer={<Text>仅「应用管理」等需要登录态的功能使用。填写青龙登录用户名与密码。</Text>}
      >
        <TextField
          title="用户名"
          prompt="admin"
          value={adminUsername}
          onChanged={setAdminUsername}
          textInputAutocapitalization="never"
        />
        <SecureField
          title="密码"
          value={adminPassword}
          onChanged={setAdminPassword}
        />
      </Section>

      <Section>
        <Button
          title={busy ? "测试中..." : "测试面板连接"}
          foregroundStyle={GREEN}
          action={() => void onTest()}
        />
      </Section>
    </List>
  )
}
