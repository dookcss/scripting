import {
  Button,
  HStack,
  List,
  Navigation,
  NavigationStack,
  Picker,
  ProgressView,
  Section,
  Text,
  TextField,
  Toggle,
  useState,
} from "scripting"
import { PROVIDER_PRESETS } from "../../core"
import type { EmailAccount, EmailProviderId } from "../../core"
import { SecretField } from "../settings/SecretField"
import { useAccountFormController } from "./accountService"
import type { AccountChannel } from "./accountService"

type AccountFormViewProps = {
  account: EmailAccount | null
  onSaved: (account: EmailAccount) => void
}

export function AccountFormView({ account, onSaved }: AccountFormViewProps) {
  const dismiss = Navigation.useDismiss()
  const controller = useAccountFormController(account)
  const { values } = controller

  const [revealPassword, setRevealPassword] = useState(false)
  const [pickingKeychain, setPickingKeychain] = useState(false)

  const handleRecoverFromKeychain = async () => {
    if (!account || pickingKeychain) return
    setPickingKeychain(true)
    const keyName = `email_pwd_${account.id}`
    await Pasteboard.setString(keyName).catch(() => {})
    try {
      const recovered = await Keychain.pick({
        title: `选 ${account.id}`,
        prompt: `对应旧键：${keyName}（已复制，可在底部搜索栏粘贴）`,
      })
      if (recovered) {
        controller.update("password", recovered)
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      Dialog.alert({
        title: "无法打开钥匙串选择器",
        message: message || "请手动输入邮箱密码或授权码。",
      })
    } finally {
      setPickingKeychain(false)
    }
  }

  const handleSubmit = () => {
    const result = controller.submit()
    if (!result.ok) {
      Dialog.alert({ title: "无法保存", message: result.error.message })
      return
    }

    onSaved(result.data)
    dismiss()
  }

  const handleTest = async () => {

    if (controller.testing) return

    const result = await controller.test()
    if (!result.ok) {
      Dialog.alert({ title: "连接失败", message: result.error.message })
      return
    }

    Dialog.alert({
      title: "连接成功",
      message: `登录成功，收件箱共有 ${result.data.exists} 封邮件。`,
    })
  }

  return (
    <NavigationStack>
      <List
        navigationTitle={controller.isEdit ? "编辑邮箱" : "添加邮箱"}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="取消" action={dismiss} />,
          confirmationAction: <Button title="完成" action={handleSubmit} />,
        }}
      >
        <Section
          header={<Text>基本信息</Text>}
          footer={
            <Text>
              {controller.isEdit && account && !values.password
                ? `当前账号旧钥匙串键名为 email_pwd_${account.id}，点击恢复时会自动复制，可在选择器底部搜索栏粘贴定位。`
                : "QQ、163、126、新浪、阿里云、139 等国内邮箱均需使用邮箱授权码或应用专用密码，而非网页登录密码。"}
            </Text>
          }
        >
          <TextField
            title="邮箱地址"
            prompt="example@qq.com"
            value={values.email}
            keyboardType="emailAddress"
            textContentType="emailAddress"
            textInputAutocapitalization="never"
            onChanged={controller.changeEmail}
          />
          <SecretField
            title="密码 / 授权码"
            prompt="输入授权码或应用专用密码"
            value={values.password}
            revealed={revealPassword}
            onChanged={value => controller.update("password", value)}
            onToggleReveal={() => setRevealPassword(prev => !prev)}
          />
          {controller.isEdit && account && !values.password ? (
            <Button
              title={pickingKeychain ? "正在打开钥匙串…" : "从旧版「邮箱工具」钥匙串恢复"}
              systemImage="key.fill"
              action={handleRecoverFromKeychain}
            />
          ) : null}
          <TextField
            title="备注名称"
            prompt="例如：我的 QQ 邮箱"
            value={values.name}
            onChanged={value => controller.update("name", value)}
          />
        </Section>

        <Section header={<Text>服务商</Text>} footer={<Text>{controller.providerHint}</Text>}>
          <Picker
            title="服务商预设"
            value={values.providerId}
            onChanged={(value: string) =>
              controller.changeProvider(value as EmailProviderId)
            }
          >
            {PROVIDER_PRESETS.map(preset => (
              <Text tag={preset.id} key={preset.id}>
                {preset.name}
              </Text>
            ))}
          </Picker>
        </Section>

        <Section header={<Text>接收（IMAP）</Text>}>
          <TextField
            title="服务器"
            prompt="imap.example.com"
            value={values.imapHost}
            keyboardType="URL"
            textInputAutocapitalization="never"
            onChanged={value => controller.update("imapHost", value)}
          />
          <TextField
            title="端口"
            prompt="993"
            value={values.imapPort}
            keyboardType="numberPad"
            onChanged={value => controller.update("imapPort", value)}
          />
          <Toggle
            title="使用 SSL"
            value={values.imapSecure}
            onChanged={value => controller.update("imapSecure", value)}
          />
        </Section>

        <Section
          header={<Text>发送（SMTP）</Text>}
          footer={<Text>端口 465 通常使用 SSL，587 通常使用 STARTTLS。</Text>}
        >
          <TextField
            title="服务器"
            prompt="smtp.example.com"
            value={values.smtpHost}
            keyboardType="URL"
            textInputAutocapitalization="never"
            onChanged={value => controller.update("smtpHost", value)}
          />
          <TextField
            title="端口"
            prompt="465"
            value={values.smtpPort}
            keyboardType="numberPad"
            onChanged={value => controller.update("smtpPort", value)}
          />
          <Toggle
            title="使用 SSL"
            value={values.smtpSecure}
            onChanged={value => controller.update("smtpSecure", value)}
          />
          <Toggle
            title="使用 STARTTLS"
            value={values.smtpStartTLS}
            onChanged={value => controller.update("smtpStartTLS", value)}
          />
        </Section>

        <Section
          header={<Text>登录用户名</Text>}
          footer={<Text>留空时默认使用邮箱地址。</Text>}
        >
          <TextField
            title="登录用户名"
            prompt="留空则用邮箱地址"
            value={values.username}
            textContentType="username"
            textInputAutocapitalization="never"
            onChanged={value => controller.update("username", value)}
          />
        </Section>

        <Section
          header={<Text>默认邮件签名</Text>}
          footer={<Text>写信时会自动附加在正文末尾，也可以在写信页单封开关。</Text>}
        >
          <TextField
            title="邮件签名"
            prompt="例如：张三 · 产品经理（可留空）"
            value={values.signature}
            axis="vertical"
            lineLimit={{ min: 2, max: 5, reservesSpace: true }}
            onChanged={value => controller.update("signature", value)}
          />
        </Section>

        <Section
          header={<Text>连接方式</Text>}
          footer={<Text>国内常见邮箱默认直接从本机 TLS 直连官方服务器，不经过中转；仅外网受限或使用 STARTTLS 时才需中转。</Text>}
        >
          <Picker
            title="连接通道"
            value={values.channel}
            onChanged={(value: string) =>
              controller.update("channel", value as AccountChannel)
            }
          >
            <Text tag="auto">跟随全局设置</Text>
            <Text tag="direct">强制本机直连</Text>
            <Text tag="proxy">强制 Worker 中转</Text>
          </Picker>
        </Section>

        <Section>
          {controller.testing ? (
            <HStack spacing={8}>
              <ProgressView />
              <Text foregroundStyle="secondaryLabel">正在测试连接…</Text>
            </HStack>
          ) : (
            <Button
              title="测试连接"
              systemImage="antenna.radiowaves.left.and.right"
              action={handleTest}
            />
          )}
        </Section>
      </List>
    </NavigationStack>
  )
}
