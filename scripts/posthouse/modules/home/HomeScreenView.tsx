import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationLink,
  NavigationStack,
  Section,
  Spacer,
  Text,
  VStack,
  ZStack,
  useColorScheme,
  useEffect,
  useState,
} from "scripting"
import {
  AvatarBadge,
  EmptyStateView,
  avatarInitial,
} from "../../common"
import {
  getActiveAccountId,
  hasAccountPassword,
  listAccounts,
  migrateLegacyScriptStorage,
  pruneLegacyStorage,
  resolveRelayChannel,
} from "../../core"
import type { EmailAccount, RelayChannel } from "../../core"
import { AccountManageView } from "../account/AccountManageView"
import { MailComposeView } from "../compose"
import { UsageNoticeView } from "../help/UsageNoticeView"
import { MailListView } from "../mail-list/MailListView"
import { HomeMailboxCardSurface } from "./HomeMailboxCardSurface"
import { PostalRouteBackground } from "./PostalRouteBackground"
import { HOME_PALETTES } from "./home-palette"

type HomeScreenViewProps = {

  showExitButton?: boolean
}

const CHANNEL_META: Record<
  RelayChannel,
  { text: string; color: "systemGreen" | "systemBlue" | "systemOrange" }
> = {
  direct: { text: "本机直连", color: "systemGreen" },
  local: { text: "本地中转", color: "systemBlue" },
  worker: { text: "云端中转", color: "systemOrange" },
}

export function HomeScreenView({ showExitButton = false }: HomeScreenViewProps) {
  const dismiss = Navigation.useDismiss()
  const colorScheme = useColorScheme() === "dark" ? "dark" : "light"
  const palette = HOME_PALETTES[colorScheme]
  const [accounts, setAccounts] = useState<EmailAccount[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)

  const reload = () => {
    setAccounts(listAccounts())
    setActiveId(getActiveAccountId())
  }

  useEffect(() => {
    migrateLegacyScriptStorage()
    pruneLegacyStorage()
    reload()
  }, [])

  const openAccountManage = () => {
    Navigation.present(<AccountManageView />).then(reload)
  }

  const openUsageNotice = () => {
    Navigation.present(<UsageNoticeView />)
  }

  const openCompose = (accountId: string) => {
    Navigation.present({
      element: <MailComposeView accountId={accountId} />,
      modalPresentationStyle: "fullScreen",
    }).then(reload)
  }

  const hasAccounts = accounts.length > 0
  const primaryAccount =
    accounts.find(a => a.id === activeId) ?? accounts[0] ?? null

  const toolbar = {
    ...(showExitButton ? { cancellationAction: <Button title="退出" action={dismiss} /> } : {}),
    topBarTrailing: (
      <HStack spacing={12} alignment="center" buttonStyle="borderless">
        {primaryAccount ? (
          <Button accessibilityLabel="写新邮件" action={() => openCompose(primaryAccount.id)}>
            <Image systemName="square.and.pencil" font={16} foregroundStyle="systemBlue" />
          </Button>
        ) : null}
        <Button accessibilityLabel="使用与部署提示" action={openUsageNotice}>
          <Image systemName="info.circle" font={16} foregroundStyle="secondaryLabel" />
        </Button>
        <Button accessibilityLabel="账号与设置" action={openAccountManage}>
          <Image systemName="gearshape" font={16} foregroundStyle="label" />
        </Button>
      </HStack>
    ),
  }

  const accountList = (
    <List
      scrollContentBackground="hidden"
      contentMargins={{ edges: "top", insets: 0, placement: "scrollContent" }}
    >

        <Section
          header={
            <HStack>
              <Text>我的邮箱</Text>
              <Spacer />
              {hasAccounts ? (
                <Text font={12} foregroundStyle="tertiaryLabel">
                  共 {accounts.length} 个
                </Text>
              ) : null}
            </HStack>
          }
        >
          {hasAccounts ? (
            accounts.map((account, index) => {
              const channel = resolveRelayChannel(account)
              const meta = CHANNEL_META[channel]
              const missingPassword = !hasAccountPassword(account.id)
              const hasCustomName =
                Boolean(account.name.trim()) &&
                account.name.trim().toLowerCase() !== account.email.trim().toLowerCase()

              return (
                <NavigationLink
                  key={account.id}
                  listRowBackground={
                    <HomeMailboxCardSurface
                      colors={palette.card}
                      isFirst={index === 0}
                      isLast={index === accounts.length - 1}
                    />
                  }
                  destination={
                    <MailListView
                      accountId={account.id}
                      onWriteMail={() => openCompose(account.id)}
                    />
                  }
                >
                  <HStack spacing={12} padding={{ vertical: 4 }} alignment="center">
                    <AvatarBadge text={avatarInitial(account.name || account.email)} size={38} />

                    <VStack alignment="leading" spacing={3}>
                      <Text
                        font={15}
                        fontWeight="semibold"
                        foregroundStyle="label"
                        lineLimit={1}
                      >
                        {hasCustomName ? account.name : account.email}
                      </Text>

                      <HStack spacing={6} alignment="center">
                        {hasCustomName ? (
                          <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>
                            {account.email}
                          </Text>
                        ) : null}
                        <HStack spacing={4} alignment="center">
                          <Image
                            systemName="circle.fill"
                            font={5}
                            foregroundStyle={meta.color}
                          />
                          <Text
                            font={12}
                            foregroundStyle="tertiaryLabel"
                            lineLimit={1}
                            fixedSize={{ horizontal: true, vertical: false }}
                          >
                            {meta.text}
                          </Text>
                        </HStack>
                        {missingPassword ? (
                          <Text
                            font={12}
                            foregroundStyle="systemOrange"
                            lineLimit={1}
                            fixedSize={{ horizontal: true, vertical: false }}
                          >
                            · 需恢复密码
                          </Text>
                        ) : null}
                      </HStack>
                    </VStack>

                    <Spacer />
                  </HStack>
                </NavigationLink>
              )
            })
          ) : (
            <VStack listRowBackground={<HomeMailboxCardSurface colors={palette.card} isFirst isLast />}>
              <EmptyStateView
                systemImage="envelope.badge"
                title="欢迎使用邮驿"
                description="QQ、163/126、企业邮、新浪、阿里云、139 等国内邮箱支持本机 TLS 加密直连，密码只留在设备钥匙串。"
                actionTitle="绑定第一个邮箱"
                actionSystemImage="plus"
                onAction={openAccountManage}
              />
            </VStack>
          )}
        </Section>
    </List>
  )

  return (
    <NavigationStack>
      <ZStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle="邮驿"
        navigationBarTitleDisplayMode="inline"
        toolbar={toolbar}
      >
        <PostalRouteBackground palette={palette} />
        {accountList}
      </ZStack>
    </NavigationStack>
  )
}
