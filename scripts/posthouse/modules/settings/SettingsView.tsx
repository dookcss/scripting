import {
  Button,
  HStack,
  List,
  Navigation,
  NavigationStack,
  Picker,
  ProgressView,
  Section,
  Spacer,
  Text,
  TextField,
  Toggle,
  useState,
} from "scripting"
import type { ProxyMode, TranslationEngineId } from "../../core"
import { TRANSLATION_ENGINES } from "../../translation"
import { SecretField } from "./SecretField"
import { useSettingsController } from "./useSettingsController"

export function SettingsView() {
  const dismiss = Navigation.useDismiss()
  const controller = useSettingsController()
  const { relay, ai, translation } = controller

  const selectedEngine = TRANSLATION_ENGINES.find(
    engine => engine.id === translation.engineId,
  )

  const engineBlockedReason = selectedEngine
    ? selectedEngine.checkAvailability()
    : "未知翻译引擎"
  const engineFooter = engineBlockedReason
    ? "当前选择的引擎暂不可用，翻译时会自动回退到其他可用引擎。"
    : "AI 引擎译文更贴合语境；系统翻译离线可用且免费，受系统语言包限制。"

  const engineStatusText = engineBlockedReason ?? selectedEngine?.description ?? ""
  const engineStatusColor = engineBlockedReason ? "systemOrange" : "secondaryLabel"

  const [revealAuthToken, setRevealAuthToken] = useState(false)
  const [revealLocalToken, setRevealLocalToken] = useState(false)
  const [revealApiKey, setRevealApiKey] = useState(false)

  const handleSave = async () => {
    const error = controller.save()
    if (error) {
      Dialog.alert({ title: "无法保存", message: error.message })
      return
    }

    await Dialog.alert({ title: "已保存", message: "设置已更新。" })
    dismiss()
  }

  const handleFetchModels = async () => {

    if (controller.fetchingModels) return

    const result = await controller.fetchModels()
    if (!result.ok) {
      Dialog.alert({ title: "拉取模型失败", message: result.error.message })
      return
    }

    const index = await Dialog.actionSheet({
      title: "选择模型",
      message: `共获取到 ${result.data.length} 个可用模型`,
      actions: result.data.map(id => ({ label: id })),
    })
    if (index == null) return

    const picked = result.data[index]
    if (picked) {
      controller.updateAi("model", picked)
    }
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="服务器与 AI 设置"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="取消" action={dismiss} />,
          confirmationAction: <Button title="保存" action={handleSave} />,
        }}
      >
        <Section
          header={<Text>连接策略</Text>}
          footer={
            <Text>
              自动模式下，QQ、163、企业邮、新浪、阿里云、139 等国内邮箱直接由本机 TLS 直连官方服务器（不经过任何中转，避免延迟与泄露）；Gmail、Outlook、iCloud 等外网邮箱走 Worker 中转。
            </Text>
          }
        >
          <Picker
            title="通道策略"
            value={relay.mode}
            onChanged={(value: string) => controller.updateRelay("mode", value as ProxyMode)}
          >
            <Text tag="auto">自动（国内直连）</Text>
            <Text tag="direct">始终本机直连</Text>
            <Text tag="proxy">始终 Worker 中转</Text>
          </Picker>
          <TextField
            title="超时时间（秒）"
            prompt="默认 45"
            value={relay.timeoutSeconds}
            keyboardType="numberPad"
            onChanged={value => controller.updateRelay("timeoutSeconds", value)}
          />
        </Section>

        {relay.mode !== "proxy" ? (
          <Section
            header={<Text>本地辅助中转（可选）</Text>}
            footer={
              <Text>
                仅当直连账号使用 SMTP 587 STARTTLS（如 iCloud / Outlook 直连）且不想走云端 Worker 时才需填写；使用 993/465 SSL 的国内邮箱无需配置此项。
              </Text>
            }
          >
            <TextField
              title="服务地址"
              prompt="http://192.168.1.100:8000"
              value={relay.localUrl}
              keyboardType="URL"
              textInputAutocapitalization="never"
              onChanged={value => controller.updateRelay("localUrl", value)}
            />
            <SecretField
              title="访问令牌"
              prompt="与服务端 AUTH_TOKEN 一致"
              value={relay.localToken}
              revealed={revealLocalToken}
              onChanged={value => controller.updateRelay("localToken", value)}
              onToggleReveal={() => setRevealLocalToken(prev => !prev)}
            />
          </Section>
        ) : null}

        {relay.mode !== "direct" ? (
          <Section
            header={<Text>Worker 中转服务（仅外网邮箱需要）</Text>}
            footer={<Text>在 Cloudflare 控制台新建 Module Worker，复制粘贴项目 server/worker.js 并配置 AUTH_TOKEN（Secret）；地址末尾无需斜杠。</Text>}
          >
            <TextField
              title="Worker 地址"
              prompt="https://your-worker.workers.dev"
              value={relay.workerUrl}
              keyboardType="URL"
              textInputAutocapitalization="never"
              onChanged={value => controller.updateRelay("workerUrl", value)}
            />
            <SecretField
              title="访问令牌"
              prompt="与 Worker AUTH_TOKEN 一致"
              value={relay.authToken}
              revealed={revealAuthToken}
              onChanged={value => controller.updateRelay("authToken", value)}
              onToggleReveal={() => setRevealAuthToken(prev => !prev)}
            />
          </Section>
        ) : null}

        <Section
          header={<Text>AI 助手</Text>}
          footer={
            <Text>
              邮件内容会发送至你配置的 AI 服务，请先确认其隐私政策。关闭鉴权开关后不会发送 Authorization。
            </Text>
          }
        >
          <TextField
            title="接口地址"
            prompt="https://api.openai.com/v1"
            value={ai.baseUrl}
            keyboardType="URL"
            textInputAutocapitalization="never"
            onChanged={value => controller.updateAi("baseUrl", value)}
          />
          <Toggle
            title="接口需要 API Key"
            value={ai.requiresApiKey}
            onChanged={value => controller.updateAi("requiresApiKey", value)}
          />
          {ai.requiresApiKey ? (
            <SecretField
              title="API Key"
              prompt="sk-…"
              value={ai.apiKey}
              revealed={revealApiKey}
              onChanged={value => controller.updateAi("apiKey", value)}
              onToggleReveal={() => setRevealApiKey(prev => !prev)}
            />
          ) : null}

          <TextField
            title="模型名称"
            prompt="gpt-4o-mini"
            value={ai.model}
            onChanged={value => controller.updateAi("model", value)}
            overlay={{
              alignment: "trailing",
              content: controller.fetchingModels ? (
                <HStack spacing={6} padding={{ trailing: 16 }}>
                  <ProgressView />
                  <Text font={13} foregroundStyle="secondaryLabel">
                    拉取中…
                  </Text>
                </HStack>
              ) : (
                <HStack buttonStyle="borderless" padding={{ trailing: 16 }}>
                  <Button
                    title="拉取模型"
                    font={13}
                    foregroundStyle="systemBlue"
                    action={handleFetchModels}
                  />
                </HStack>
              ),
            }}
          />

          <TextField
            title="超时时间（秒）"
            prompt="默认 60"
            value={ai.timeoutSeconds}
            keyboardType="numberPad"
            onChanged={value => controller.updateAi("timeoutSeconds", value)}
          />
        </Section>

        <Section
          header={<Text>翻译</Text>}
          footer={<Text>{engineFooter}</Text>}
        >
          <Picker
            title="翻译引擎"
            value={translation.engineId}
            onChanged={(value: string) =>
              controller.updateTranslation("engineId", value as TranslationEngineId)
            }
          >
            {TRANSLATION_ENGINES.map(engine => (
              <Text key={engine.id} tag={engine.id}>
                {engine.label}
              </Text>
            ))}
          </Picker>

          <TextField
            title="目标语言"
            prompt="简体中文"
            value={translation.targetLanguage}
            onChanged={value => controller.updateTranslation("targetLanguage", value)}
          />

          <Text font={13} foregroundStyle={engineStatusColor}>
            {engineStatusText}
          </Text>
        </Section>
      </List>
    </NavigationStack>
  )
}
