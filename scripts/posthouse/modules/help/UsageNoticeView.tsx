import {
  Button,
  Divider,
  HStack,
  Image,
  Navigation,
  NavigationStack,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"
import type { Color } from "scripting"
import { TagBadge } from "../../common"

type ServerPreset = {
  name: string
  channel: "direct" | "relay"
  imap: string
  smtp: string
}

const SERVER_PRESETS: readonly ServerPreset[] = [
  { name: "QQ 邮箱", channel: "direct", imap: "imap.qq.com:993 (SSL)", smtp: "smtp.qq.com:465 (SSL)" },
  { name: "腾讯企业邮", channel: "direct", imap: "imap.exmail.qq.com:993 (SSL)", smtp: "smtp.exmail.qq.com:465 (SSL)" },
  { name: "网易 163 / 126 / Yeah", channel: "direct", imap: "imap.163.com:993 (SSL)", smtp: "smtp.163.com:465 (SSL)" },
  { name: "网易企业邮", channel: "direct", imap: "imap.qiye.163.com:993 (SSL)", smtp: "smtp.qiye.163.com:465 (SSL)" },
  { name: "新浪邮箱", channel: "direct", imap: "imap.sina.com:993 (SSL)", smtp: "smtp.sina.com:465 (SSL)" },
  { name: "阿里云邮箱", channel: "direct", imap: "imap.aliyun.com:993 (SSL)", smtp: "smtp.aliyun.com:465 (SSL)" },
  { name: "中国移动 139 邮箱", channel: "direct", imap: "imap.139.com:993 (SSL)", smtp: "smtp.139.com:465 (SSL)" },
  { name: "Gmail", channel: "relay", imap: "imap.gmail.com:993 (SSL)", smtp: "smtp.gmail.com:465 (SSL)" },
  { name: "Outlook / Hotmail", channel: "relay", imap: "outlook.office365.com:993 (SSL)", smtp: "smtp.office365.com:587 (STARTTLS)" },
  { name: "iCloud 邮箱", channel: "relay", imap: "imap.mail.me.com:993 (SSL)", smtp: "smtp.mail.me.com:587 (STARTTLS)" },
]

const CREDENTIAL_LINKS: readonly {
  title: string
  url: string
  failMessage: string
}[] = [
  {
    title: "生成 Google 应用专用密码",
    url: "https://myaccount.google.com/apppasswords",
    failMessage: "无法打开 Google 应用专用密码页面",
  },
  {
    title: "打开 Microsoft 应用密码设置",
    url: "https://account.live.com/proofs/manage/additional",
    failMessage: "无法打开 Microsoft 高级安全设置页面",
  },
]

async function openExternal(url: string, failMessage: string): Promise<void> {
  const opened = await Safari.openURL(url)
  if (!opened) {
    Dialog.alert({ title: "打开失败", message: failMessage })
  }
}

function GuideCard({
  children,
}: {
  children: JSX.Element | JSX.Element[]
}) {
  return (
    <VStack
      alignment="leading"
      spacing={12}
      padding={16}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: "secondarySystemGroupedBackground",
        shape: { type: "rect", cornerRadius: 18, style: "continuous" },
      }}
      shadow={{ color: "rgba(0,0,0,0.03)", radius: 8, x: 0, y: 2 }}
    >
      {children}
    </VStack>
  )
}

function CardTitle({
  systemImage,
  tint,
  title,
}: {
  systemImage: string
  tint: Color
  title: string
}) {
  return (
    <HStack spacing={8} alignment="center">
      <HStack
        alignment="center"
        frame={{ width: 28, height: 28 }}
        background={{
          style: "tertiarySystemGroupedBackground",
          shape: { type: "rect", cornerRadius: 8, style: "continuous" },
        }}
      >
        <Image systemName={systemImage} font={14} foregroundStyle={tint} />
      </HStack>
      <Text font={16} fontWeight="bold" foregroundStyle="label">
        {title}
      </Text>
    </HStack>
  )
}

export function UsageNoticeView() {
  const dismiss = Navigation.useDismiss()

  const copyPreset = async (preset: ServerPreset) => {
    await Pasteboard.setString(`${preset.name}\nIMAP: ${preset.imap}\nSMTP: ${preset.smtp}`)
    void Haptics.transient(0.6, 0.4).catch(() => {})
    Dialog.alert({
      title: "已复制参数",
      message: `${preset.name} 的 IMAP/SMTP 参数已复制到剪贴板。`,
    })
  }

  return (
    <NavigationStack>
      <ZStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle="使用与部署指南"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          confirmationAction: <Button title="完成" action={dismiss} />,
        }}
      >
        <VStack
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          background="systemGroupedBackground"
          ignoresSafeArea={{ regions: "all", edges: "all" }}
        />

        <ScrollView frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <VStack
            spacing={14}
            padding={{ horizontal: 16, top: 10, bottom: 28 }}
            frame={{ maxWidth: "infinity", alignment: "topLeading" }}
          >

            <GuideCard>
              <HStack spacing={12} alignment="center">
                <HStack
                  alignment="center"
                  frame={{ width: 44, height: 44 }}
                  background={{
                    style: "rgba(52,199,89,0.14)",
                    shape: { type: "rect", cornerRadius: 12, style: "continuous" },
                  }}
                >
                  <Image
                    systemName="lock.shield.fill"
                    font={22}
                    foregroundStyle="systemGreen"
                  />
                </HStack>
                <VStack alignment="leading" spacing={3}>
                  <Text font={17} fontWeight="bold">
                    零中转 · 本机加密直连
                  </Text>
                  <Text font={13} foregroundStyle="secondaryLabel" lineLimit={1}>
                    密码只存系统 Keychain，国内邮箱直收直发
                  </Text>
                </VStack>
              </HStack>
              <Text font={13} foregroundStyle="secondaryLabel">
                QQ、163/126/Yeah、腾讯/网易企业邮、新浪、阿里云、139 等均通过手机 TLS 直连官方 993 / 465 端口完成，避免中转延迟、丢失与泄露风险。使用前请在网页版开启 IMAP/SMTP 并生成授权码。
              </Text>
            </GuideCard>

            <GuideCard>
              <CardTitle
                systemImage="cloud.fill"
                tint="systemBlue"
                title="外网邮箱与可选中转"
              />
              <Text font={13} foregroundStyle="secondaryLabel">
                Gmail、Outlook、iCloud 或使用 SMTP 587 STARTTLS 的服务器，可在「服务器与 AI 设置」中接入 Cloudflare Worker（server/worker.js）或自建本地 HTTP 中转服务。
              </Text>
              <Text font={13} foregroundStyle="secondaryLabel">
                部署 Worker：在 Cloudflare Workers 控制台新建 Module Worker，将 server/worker.js 全文复制粘贴部署，并在 Variables and Secrets 中添加 AUTH_TOKEN（Secret）。
              </Text>
            </GuideCard>

            <GuideCard>
              <HStack alignment="center">
                <CardTitle
                  systemImage="server.rack"
                  tint="systemIndigo"
                  title="常用邮箱参数速查"
                />
                <Spacer />
                <Text font={11} foregroundStyle="tertiaryLabel">
                  轻点可复制
                </Text>
              </HStack>

              <VStack spacing={0}>
                {SERVER_PRESETS.map((preset, index) => (
                  <VStack key={preset.name} spacing={0}>
                    {index > 0 ? <Divider /> : null}
                    <Button
                      buttonStyle="plain"
                      action={() => void copyPreset(preset)}
                    >
                      <VStack
                        alignment="leading"
                        spacing={4}
                        padding={{ vertical: 10 }}
                        frame={{ maxWidth: "infinity", alignment: "leading" }}
                      >
                        <HStack spacing={6} alignment="center">
                          <Text font={14} fontWeight="semibold" foregroundStyle="label">
                            {preset.name}
                          </Text>
                          <TagBadge
                            text={preset.channel === "direct" ? "直连" : "建议中转"}
                            tone={preset.channel === "direct" ? "info" : "neutral"}
                          />
                          <Spacer />
                          <Image
                            systemName="doc.on.doc"
                            font={12}
                            foregroundStyle="tertiaryLabel"
                          />
                        </HStack>
                        <Text font={12} foregroundStyle="secondaryLabel">
                          IMAP: {preset.imap}
                        </Text>
                        <Text font={12} foregroundStyle="secondaryLabel">
                          SMTP: {preset.smtp}
                        </Text>
                      </VStack>
                    </Button>
                  </VStack>
                ))}
              </VStack>
            </GuideCard>

            <GuideCard>
              <CardTitle
                systemImage="key.fill"
                tint="systemOrange"
                title="应用专用密码与安全须知"
              />
              <Text font={13} foregroundStyle="secondaryLabel">
                多数邮箱登录客户端需先开启两步验证并生成专用授权码，切勿直接填写网页登录密码；同时请勿将无 HTTPS 或弱令牌的中转服务暴露至公网。
              </Text>
              <VStack spacing={8} padding={{ top: 2 }}>
                {CREDENTIAL_LINKS.map(link => (
                  <Button
                    key={link.url}
                    buttonStyle="plain"
                    action={() => void openExternal(link.url, link.failMessage)}
                  >
                    <HStack
                      spacing={8}
                      padding={{ horizontal: 12, vertical: 10 }}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}
                      background={{
                        style: "tertiarySystemGroupedBackground",
                        shape: { type: "rect", cornerRadius: 10, style: "continuous" },
                      }}
                    >
                      <Image systemName="safari" font={14} foregroundStyle="systemBlue" />
                      <Text font={14} fontWeight="medium" foregroundStyle="systemBlue">
                        {link.title}
                      </Text>
                      <Spacer />
                      <Image
                        systemName="arrow.up.right"
                        font={12}
                        foregroundStyle="tertiaryLabel"
                      />
                    </HStack>
                  </Button>
                ))}
              </VStack>
            </GuideCard>
          </VStack>
        </ScrollView>
      </ZStack>
    </NavigationStack>
  )
}
