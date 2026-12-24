import {
  Button,
  ContentUnavailableView,
  Group,
  HStack,
  Image,
  List,
  Navigation,
  NavigationLink,
  ProgressView,
  Section,
  Spacer,
  Text,
  VStack,
} from "scripting"
import { EmptyStateView, ErrorStateView, ToolRail, isBusy } from "../../common"
import type { RailAction } from "../../common"
import type { MailMessageSummary } from "../../core"
import { AccountFormView } from "../account/AccountFormView"
import { MailDetailView } from "../mail-detail/MailDetailView"
import { SettingsView } from "../settings/SettingsView"
import { MailFolderPicker } from "./MailFolderPicker"
import { MailRow } from "./MailRow"
import { MailListSkeleton } from "./MailRowSkeleton"
import { MailSelectionBar } from "./MailSelectionBar"
import { MAIL_PAGE_SIZE, hasMorePages, isAllSelected } from "./mailListState"
import { useMailListController } from "./useMailListController"

type MailListViewProps = {
  accountId: string
  onWriteMail: () => void
}

export function MailListView({ accountId, onWriteMail }: MailListViewProps) {
  const controller = useMailListController(accountId)
  const { account, state } = controller

  if (!account) {
    return (
      <ContentUnavailableView
        title="账号不存在"
        systemImage="envelope.badge.shield.halffilled"
        description="该邮箱可能已被删除，请返回后重新选择。"
      />
    )
  }

  const selecting = state.selecting
  const allSelected = isAllSelected(state)
  const loadingFirstPage = state.status === "loading" && state.messages.length === 0
  const searching = state.query.keyword.trim().length > 0
  const paged = state.messages.length >= MAIL_PAGE_SIZE
  const unreadMessagesCount = state.messages.filter(item => !item.seen).length
  const hasUnreadSelected = state.messages.some(
    item => state.selectedUids.has(item.uid) && !item.seen,
  )
  const hasReadSelected = state.messages.some(
    item => state.selectedUids.has(item.uid) && item.seen,
  )

  const openSettings = () => {
    Navigation.present(<SettingsView />).then(controller.reload)
  }

  const openAccountEdit = () => {
    Navigation.present(
      <AccountFormView account={account} onSaved={controller.reload} />,
    )
  }

  const handleMarkSelectedSeen = async (seen: boolean) => {
    const error = await controller.markSelectedSeen(seen)
    if (error) {
      Dialog.alert({
        title: seen ? "标记已读失败" : "标记未读失败",
        message: error.message,
      })
    }
  }

  const handleMarkAllRead = async () => {
    if (unreadMessagesCount === 0) return

    const confirmed = await Dialog.confirm({
      title: "全部标为已读",
      message: `确认将当前列表中的 ${unreadMessagesCount} 封未读邮件标记为已读？`,
      confirmLabel: "标为已读",
      cancelLabel: "取消",
    })
    if (!confirmed) return

    const error = await controller.markAllLoadedRead()
    if (error) {
      Dialog.alert({ title: "标记已读失败", message: error.message })
    }
  }

  const handleDeleteSelected = async () => {
    const confirmed = await Dialog.confirm({
      title: "批量删除",
      message: `确认删除选中的 ${state.selectedUids.size} 封邮件？此操作不可撤销。`,
      confirmLabel: "删除",
      cancelLabel: "取消",
    })
    if (!confirmed) return

    const error = await controller.deleteSelected()
    if (error) {
      Dialog.alert({ title: "删除失败", message: error.message })
    }
  }

  const handleExitSelection = () => {
    if (state.batchAction != null) return
    controller.exitSelectionMode()
  }

  const handleToggleSeen = async (message: MailMessageSummary) => {
    const error = await controller.toggleSeen(message)
    if (error) {
      Dialog.alert({ title: "操作失败", message: error.message })
    }
  }

  const handleDeleteOne = async (uid: number) => {
    const error = await controller.deleteMessage(uid)
    if (error) {
      Dialog.alert({ title: "删除失败", message: error.message })
    }
  }

  const railActions: RailAction[] = [
    {
      id: "unseen",
      systemImage: "line.3.horizontal.decrease.circle",
      label: "未读",
      group: "filter",
      active: state.query.unseenOnly,
      activeSystemImage: "line.3.horizontal.decrease.circle.fill",
      activeLabel: "全部",
      action: controller.toggleUnseenOnly,
    },
    {
      id: "select",
      systemImage: "checkmark.circle",
      label: "选择",
      group: "batch",
      action: controller.enterSelectionMode,
    },
    {
      id: "markAllRead",
      systemImage: "envelope.open",
      label: "全部已读",
      group: "batch",
      disabled: unreadMessagesCount === 0,
      runningLabel: "标记中",
      action: handleMarkAllRead,
    },
  ]

  return (
    <List
      navigationTitle={selecting ? `已选择 ${state.selectedUids.size} 封` : account.email}
      navigationBarTitleDisplayMode="inline"
      listSectionSpacing={10}
      contentMargins={{ edges: "top", insets: 0 }}
      refreshable={controller.refresh}
      searchable={{
        placement: "navigationBarDrawerAlwaysDisplay",
        prompt: "搜索发件人、主题或邮件内容",
        value: state.query.keyword,
        onChanged: controller.changeKeyword,
        presented: {
          value: state.searchPresented,
          onChanged: controller.setSearchPresented,
        },
      }}
      overlay={{
        alignment: "bottom",
        content: selecting ? (
          <MailSelectionBar
            selectedCount={state.selectedUids.size}
            allSelected={allSelected}
            hasUnreadSelected={hasUnreadSelected}
            hasReadSelected={hasReadSelected}
            batchAction={state.batchAction}
            onToggleSelectAll={controller.toggleSelectAll}
            onMarkRead={() => handleMarkSelectedSeen(true)}
            onMarkUnread={() => handleMarkSelectedSeen(false)}
            onDelete={handleDeleteSelected}
          />
        ) : (
          <ToolRail
            systemImage="slider.horizontal.3"
            accessibilityLabel="列表工具"
            storageKey="mail_rail_anchor_list"
            actions={railActions}
            activeId={state.batchAction === "markingRead" ? "markAllRead" : null}
          />
        ),
      }}
      toolbar={{
        topBarTrailing: selecting ? (
          <Button title="完成" action={handleExitSelection} />
        ) : (
          <HStack spacing={10} alignment="center" buttonStyle="borderless">
            <Button
              accessibilityLabel={state.query.unseenOnly ? "显示全部邮件" : "仅看未读"}
              action={controller.toggleUnseenOnly}
            >
              <Image
                systemName={
                  state.query.unseenOnly
                    ? "line.3.horizontal.decrease.circle.fill"
                    : "line.3.horizontal.decrease.circle"
                }
                font={16}
                foregroundStyle={state.query.unseenOnly ? "systemBlue" : "secondaryLabel"}
              />
            </Button>
            <Button
              accessibilityLabel="写邮件"
              action={onWriteMail}
            >
              <Image
                systemName="square.and.pencil"
                font={16}
                foregroundStyle="systemBlue"
              />
            </Button>
          </HStack>
        ),
      }}
    >
      <Section
        header={
          <VStack alignment="leading" spacing={8}>
            <MailFolderPicker
              folders={state.folders}
              currentFolder={state.query.folder}
              onSelect={controller.selectFolder}
            />
            {loadingFirstPage ? (
              <HStack spacing={6}>
                <ProgressView />
                <Text font={13} foregroundStyle="secondaryLabel">
                  正在同步邮件…
                </Text>
              </HStack>
            ) : (
              <Text font={13} foregroundStyle="secondaryLabel">
                {searching
                  ? `搜索到 ${state.total} 封邮件`
                  : `共 ${state.total} 封${state.query.unseenOnly ? "未读" : ""}邮件`}
              </Text>
            )}
          </VStack>
        }
      >
        {state.error ? (
          <ErrorStateView
            title="邮件加载失败"
            error={state.error}
            onRetry={controller.reload}
            onConfigure={
              state.error.code === "no_password" ? openAccountEdit : openSettings
            }
          />
        ) : null}

        {loadingFirstPage ? (
          <MailListSkeleton count={7} />
        ) : state.messages.length === 0 && !state.error ? (
          searching ? (
            <EmptyStateView
              systemImage="magnifyingglass"
              title="没有匹配的邮件"
              description="换个关键字试试，或清空搜索条件。"
            />
          ) : (
            <EmptyStateView
              systemImage="tray"
              title="此文件夹没有邮件"
              description={
                state.query.unseenOnly
                  ? "当前只显示未读邮件，可通过边缘工具轨切回全部。"
                  : undefined
              }
            />
          )
        ) : (
          state.messages.map(message => {
            const row = (
              <MailRow
                message={message}
                selecting={selecting}
                selected={state.selectedUids.has(message.uid)}
              />
            )

            if (selecting) {
              return (
                <Button
                  key={message.uid}
                  buttonStyle="plain"
                  action={() => controller.toggleSelection(message.uid)}
                >
                  {row}
                </Button>
              )
            }

            return (
              <NavigationLink
                key={message.uid}
                destination={
                  <MailDetailView
                    account={account}
                    uid={message.uid}
                    folder={state.query.folder}
                    siblingMessages={state.messages}
                    onMailChanged={controller.refresh}
                  />
                }
                trailingSwipeActions={{
                  allowsFullSwipe: false,
                  actions: [
                    <Button
                      key="unread"
                      title={message.seen ? "标记未读" : "标记已读"}
                      systemImage={message.seen ? "envelope.badge" : "envelope.open"}
                      tint="systemBlue"
                      action={() => handleToggleSeen(message)}
                    />,
                    <Button
                      key="flag"
                      title={message.flagged ? "取消星标" : "标记星标"}
                      systemImage={message.flagged ? "star.slash" : "star"}
                      tint="systemOrange"
                      action={() => controller.toggleFlagged(message)}
                    />,
                    <Button
                      key="delete"
                      title="删除"
                      systemImage="trash"
                      tint="systemRed"
                      action={() => handleDeleteOne(message.uid)}
                    />,
                  ],
                }}
                contextMenu={{
                  menuItems: (
                    <Group>
                      <Button
                        title={message.seen ? "标记未读" : "标记已读"}
                        systemImage={message.seen ? "envelope.badge" : "envelope.open"}
                        action={() => handleToggleSeen(message)}
                      />
                      <Button
                        title={message.flagged ? "取消星标" : "标记星标"}
                        systemImage={message.flagged ? "star.slash" : "star"}
                        action={() => controller.toggleFlagged(message)}
                      />
                      <Button
                        title="删除"
                        systemImage="trash"
                        role="destructive"
                        action={() => handleDeleteOne(message.uid)}
                      />
                    </Group>
                  ),
                }}
              >
                {row}
              </NavigationLink>
            )
          })
        )}
      </Section>

      {state.messages.length > 0 && !state.error ? (
        hasMorePages(state) ? (
          <Section>
            {isBusy(state.status) ? (
              <HStack spacing={8}>
                <ProgressView />
                <Text font={14} foregroundStyle="secondaryLabel">
                  正在加载更多…
                </Text>
              </HStack>
            ) : (
              <Button
                title="加载更多"
                systemImage="arrow.down.circle"
                action={controller.loadMore}
              />
            )}
          </Section>
        ) : paged ? (
          <Section>
            <HStack>
              <Spacer />
              <Text font={12} foregroundStyle="tertiaryLabel">
                已加载全部 {state.total} 封
              </Text>
              <Spacer />
            </HStack>
          </Section>
        ) : null
      ) : null}
    </List>
  )
}
