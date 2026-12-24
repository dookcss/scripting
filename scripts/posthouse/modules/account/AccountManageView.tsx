import {
  Button,
  Group,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  Section,
  Spacer,
  Text,
  VStack,
  useState,
} from "scripting"
import {
  AvatarBadge,
  EmptyStateView,
  TagBadge,
  avatarInitial,
} from "../../common"
import type { EmailAccount } from "../../core"
import { hasAccountPassword, resolveRelayChannel } from "../../core"
import { SettingsView } from "../settings/SettingsView"
import { AccountFormView } from "./AccountFormView"
import { useAccountListController } from "./accountService"

function channelMeta(account: EmailAccount): {
  label: string
  tone: "info" | "neutral" | "warning"
} {
  const channel = resolveRelayChannel(account)
  if (channel === "direct") return { label: "本机直连", tone: "info" }
  if (channel === "local") return { label: "本地中转", tone: "neutral" }
  return { label: "Worker 中转", tone: "warning" }
}

export function AccountManageView() {
  const dismiss = Navigation.useDismiss()
  const controller = useAccountListController()
  const [pendingDeleteAccount, setPendingDeleteAccount] =
    useState<EmailAccount | null>(null)

  const openForm = (account: EmailAccount | null) => {
    Navigation.present(
      <AccountFormView account={account} onSaved={controller.reload} />,
    )
  }

  const openSettings = () => {
    Navigation.present(<SettingsView />).then(controller.reload)
  }

  const handleConfirmDelete = () => {
    const target = pendingDeleteAccount
    setPendingDeleteAccount(null)
    if (!target) return
    controller.remove(target.id)
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="账号与服务器"
        navigationBarTitleDisplayMode="inline"
        confirmationDialog={{
          title: pendingDeleteAccount
            ? `删除「${pendingDeleteAccount.name}」`
            : "删除账号",
          titleVisibility: "visible",
          isPresented: pendingDeleteAccount != null,
          onChanged: isPresented => {
            if (!isPresented) {
              setPendingDeleteAccount(null)
            }
          },
          message: (
            <Text>
              确认删除该邮箱账号？本机钥匙串中保存的密码会同时清除。
            </Text>
          ),
          actions: (
            <Group>
              <Button
                title="删除账号"
                role="destructive"
                action={handleConfirmDelete}
              />
              <Button
                title="保留"
                role="cancel"
                action={() => setPendingDeleteAccount(null)}
              />
            </Group>
          ),
        }}
        toolbar={{
          cancellationAction: <Button title="完成" action={dismiss} />,
          topBarTrailing: (
            <Button
              accessibilityLabel="添加账号"
              action={() => openForm(null)}
            >
              <Image systemName="plus" font={16} foregroundStyle="systemBlue" />
            </Button>
          ),
        }}
      >
        <Section header={<Text>传输通道与智能服务</Text>}>
          <Button buttonStyle="plain" action={openSettings}>
            <HStack spacing={12} padding={{ vertical: 4 }} alignment="center">
              <HStack
                alignment="center"
                frame={{ width: 34, height: 34 }}
                background={{
                  style: "rgba(0,122,255,0.12)",
                  shape: { type: "rect", cornerRadius: 9, style: "continuous" },
                }}
              >
                <Image systemName="server.rack" font={15} foregroundStyle="systemBlue" />
              </HStack>
              <VStack alignment="leading" spacing={2}>
                <Text font={15} fontWeight="semibold" foregroundStyle="label">
                  服务器、AI 与翻译设置
                </Text>
                <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>
                  {controller.relaySummary}
                </Text>
              </VStack>
              <Spacer />
              <Image
                systemName="chevron.right"
                font={12}
                foregroundStyle="tertiaryLabel"
              />
            </HStack>
          </Button>
        </Section>

        <Section
          header={<Text>已绑定邮箱（{controller.accounts.length}）</Text>}
          footer={<Text>轻点账号设为默认发件身份；轻点右侧图标或左滑可编辑、删除。</Text>}
        >
          {controller.accounts.length === 0 ? (
            <EmptyStateView
              key="empty"
              systemImage="envelope"
              title="暂无绑定的邮箱"
              description="点击右上角添加第一个邮箱账号。"
              actionTitle="添加账号"
              actionSystemImage="plus"
              onAction={() => openForm(null)}
            />
          ) : (
            controller.accounts.map(account => {
              const isActive = account.id === controller.activeId
              const meta = channelMeta(account)
              const missingPassword = !hasAccountPassword(account.id)
              const hasCustomName =
                Boolean(account.name.trim()) &&
                account.name.trim().toLowerCase() !== account.email.trim().toLowerCase()

              return (
                <HStack
                  key={account.id}
                  spacing={12}
                  padding={{ vertical: 4 }}
                  alignment="center"
                  trailingSwipeActions={{
                    allowsFullSwipe: false,
                    actions: [
                      <Button
                        key="edit"
                        title="编辑"
                        systemImage="pencil"
                        action={() => openForm(account)}
                      />,
                      <Button
                        key="delete"
                        title="删除"
                        systemImage="trash"
                        tint="systemRed"
                        action={() => setPendingDeleteAccount(account)}
                      />,
                    ],
                  }}
                >
                  <HStack
                    spacing={10}
                    alignment="center"
                    onTapGesture={() => controller.activate(account.id)}
                  >
                    <AvatarBadge text={avatarInitial(account.name || account.email)} size={36} />
                    <VStack alignment="leading" spacing={3}>
                      <HStack spacing={6} alignment="center">
                        <Text font={15} fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
                          {hasCustomName ? account.name : account.email}
                        </Text>
                        {isActive ? <TagBadge text="默认" tone="info" /> : null}
                      </HStack>
                      <HStack spacing={6} alignment="center">
                        {hasCustomName ? (
                          <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>
                            {account.email}
                          </Text>
                        ) : null}
                        <TagBadge text={meta.label} tone={meta.tone} />
                        {missingPassword ? (
                          <TagBadge text="需恢复密码" tone="warning" />
                        ) : null}
                      </HStack>
                    </VStack>
                  </HStack>

                  <Spacer />

                  <HStack buttonStyle="borderless">
                    <Button
                      accessibilityLabel={`编辑 ${account.name}`}
                      action={() => openForm(account)}
                    >
                      <Image
                        systemName="slider.horizontal.3"
                        font={15}
                        foregroundStyle="secondaryLabel"
                      />
                    </Button>
                  </HStack>
                </HStack>
              )
            })
          )}
        </Section>
      </List>
    </NavigationStack>
  )
}
