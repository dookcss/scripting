import {
  Button,
  Divider,
  HStack,
  Image,
  Markdown,
  Menu,
  Navigation,
  NavigationStack,
  Picker,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import {
  AvatarBadge,
  ErrorStateView,
  avatarInitial,
  parseRecipientChips,
  parseRecipients,
} from "../../common"
import type { DraftRewriteMode } from "../../ai"
import { countDrafts } from "../../core"
import type { RelayChannel } from "../../core"
import { SettingsView } from "../settings"
import { ComposeAttachmentList } from "./ComposeAttachmentList"
import { ComposeBottomBar } from "./ComposeBottomBar"
import { ContactPickerView, DraftBoxView } from "./ComposePickers"
import { ComposeSendProgress } from "./ComposeSendProgress"
import { useComposeController } from "./useComposeController"
import type { ComposeInitialValues } from "./useComposeController"

type MailComposeViewProps = {
  accountId: string
  initial?: ComposeInitialValues
}

const CHANNEL_DOT: Record<
  RelayChannel,
  { label: string; color: "systemGreen" | "systemBlue" | "systemOrange" }
> = {
  direct: { label: "本机直连", color: "systemGreen" },
  local: { label: "本地中转", color: "systemBlue" },
  worker: { label: "云端中转", color: "systemOrange" },
}

export function MailComposeView({ accountId, initial }: MailComposeViewProps) {
  const dismiss = Navigation.useDismiss()
  const controller = useComposeController(accountId, initial)
  const [draftCount, setDraftCount] = useState(0)

  const refreshDraftCount = async () => {
    try {
      const total = await countDrafts()
      setDraftCount(total)
    } catch {

    }
  }

  useEffect(() => {
    void refreshDraftCount()
  }, [controller.lastSavedAt])

  const toChips = useMemo(
    () => parseRecipientChips(controller.draft.to),
    [controller.draft.to],
  )
  const ccChips = useMemo(
    () => parseRecipientChips(controller.draft.cc),
    [controller.draft.cc],
  )
  const bccChips = useMemo(
    () => parseRecipientChips(controller.draft.bcc),
    [controller.draft.bcc],
  )
  const ccCount = useMemo(
    () => parseRecipients(controller.draft.cc).length,
    [controller.draft.cc],
  )
  const bccCount = useMemo(
    () => parseRecipients(controller.draft.bcc).length,
    [controller.draft.bcc],
  )
  const extraRecipientCount = ccCount + bccCount

  if (!controller.account) {
    return (
      <NavigationStack>
        <ErrorStateView
          title="未找到发件账号"
          error={{
            kind: "notConfigured",
            message: "请先在账号管理中配置可用邮箱后再写信。",
          }}
          onConfigure={dismiss}
        />
      </NavigationStack>
    )
  }

  const currentAccount = controller.account
  const channelInfo = CHANNEL_DOT[controller.channel]
  const signatureText = currentAccount.signature?.trim() ?? ""
  const bodyCharCount = controller.draft.body.trim().length

  const handleDismiss = async () => {
    if (controller.sending) return
    if (!controller.hasContent) {
      await controller.discardDraftNow()
      dismiss()
      return
    }

    const choice = await Dialog.actionSheet({
      title: "是否保留当前邮件？",
      message: "保存后可随时从草稿箱继续编辑。",
      actions: [
        { label: "保存草稿并离开" },
        { label: "放弃并删除草稿", destructive: true },
      ],
      cancelLabel: "继续编辑",
    })

    if (choice === 0) {
      const err = await controller.saveDraftNow()
      if (err) {
        await Dialog.alert({ title: "保存草稿失败", message: err.message })
        return
      }
      void Haptics.transient(0.7, 0.5).catch(() => {})
      dismiss()
    } else if (choice === 1) {
      await controller.discardDraftNow()
      dismiss()
    }
  }

  const handleSend = async () => {
    if (controller.sending) return

    const checkMessage = controller.validateBeforeSend()
    if (checkMessage) {
      void Haptics.transient(0.9, 0.8).catch(() => {})
      await Dialog.alert({
        title: "请完善发件信息",
        message: checkMessage,
      })
      return
    }

    const outcome = await controller.send()
    if (outcome.status === "sent") {
      void Haptics.transient(0.7, 0.4).catch(() => {})
      dismiss()
      return
    }

    void Haptics.transient(0.9, 0.8).catch(() => {})
    await Dialog.alert({ title: "发送失败", message: outcome.error.message })
  }

  const handlePickFiles = async () => {
    const error = await controller.addFileAttachments()
    if (error) {
      await Dialog.alert({ title: "添加附件失败", message: error.message })
    }
  }

  const handlePickPhotos = async () => {
    const error = await controller.addPhotoAttachments()
    if (error) {
      await Dialog.alert({ title: "添加照片失败", message: error.message })
    }
  }

  const openContactPicker = (field: "to" | "cc" | "bcc", label: string) => {
    void controller.refreshContacts()
    Navigation.present({
      element: (
        <ContactPickerView
          contacts={controller.recentContacts}
          fieldLabel={label}
          onPick={email => controller.addRecipientFromContact(field, email)}
        />
      ),
    })
  }

  const openDraftBox = () => {
    Navigation.present({
      element: (
        <DraftBoxView
          currentDraftId={controller.draftId}
          onSelectDraft={stored => controller.loadStoredDraft(stored)}
          onCountChanged={setDraftCount}
        />
      ),
    })
  }

  const handleAiRewrite = async (mode: DraftRewriteMode) => {
    if (!controller.checkAiReady()) {
      const goConfig = await Dialog.confirm({
        title: "尚未配置 AI 模型",
        message: "请先前往「设置」填写 AI Base URL、模型名与 API Key。",
        confirmLabel: "去配置",
      })
      if (goConfig) {
        Navigation.present({ element: <SettingsView /> })
      }
      return
    }

    const result = await controller.runAiRewrite(mode)
    if (result.error) {
      await Dialog.alert({ title: "AI 写作失败", message: result.error.message })
      return
    }

    void Haptics.transient(0.7, 0.5).catch(() => {})
    if (result.truncated) {
      await Dialog.alert({
        title: "正文已按上限截断",
        message: "输入内容较长，AI 仅参考前 6000 字符；如需还原可点击底部「撤销还原」。",
      })
    }
  }

  const handlePickAiTone = async () => {
    const modes: DraftRewriteMode[] = ["formal", "friendly", "assertive", "gentle"]
    const index = await Dialog.actionSheet({
      title: "选择改写语气",
      actions: [
        { label: "正式得体" },
        { label: "友好亲切" },
        { label: "简明坚定" },
        { label: "委婉柔和" },
      ],
    })
    if (index == null || index < 0 || index >= modes.length) return
    await handleAiRewrite(modes[index])
  }

  const renderRecipientChipStrip = (
    field: "to" | "cc" | "bcc",
    chips: ReturnType<typeof parseRecipientChips>,
  ) => {
    if (chips.length === 0) return null
    return (
      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack
          spacing={6}
          padding={{ horizontal: 16, bottom: 10 }}
          buttonStyle="borderless"
        >
          {chips.map(chip => (
            <HStack
              key={`${field}-${chip.raw}`}
              spacing={6}
              alignment="center"
              padding={{ leading: 5, trailing: 8, top: 4, bottom: 4 }}
              background={{
                style: chip.valid
                  ? "tertiarySystemGroupedBackground"
                  : "rgba(255,59,48,0.10)",
                shape: { type: "capsule", style: "continuous" },
              }}
            >
              {chip.valid ? (
                <AvatarBadge text={avatarInitial(chip.display)} size={20} />
              ) : (
                <Image
                  systemName="exclamationmark.circle.fill"
                  font={16}
                  foregroundStyle="systemRed"
                />
              )}
              <Text
                font={12}
                fontWeight="medium"
                foregroundStyle={chip.valid ? "label" : "systemRed"}
                lineLimit={1}
              >
                {chip.display}
              </Text>
              <Button
                accessibilityLabel={`移除 ${chip.email}`}
                action={() => controller.removeRecipient(field, chip.email)}
              >
                <Image
                  systemName="xmark"
                  font={10}
                  foregroundStyle={chip.valid ? "tertiaryLabel" : "systemRed"}
                />
              </Button>
            </HStack>
          ))}
        </HStack>
      </ScrollView>
    )
  }

  return (
    <NavigationStack>
      <ZStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle="写新邮件"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: (
            <Button
              accessibilityLabel="关闭写信页"
              action={() => void handleDismiss()}
            >
              <Image
                systemName="xmark"
                font={15}
                foregroundStyle="label"
              />
            </Button>
          ),
          topBarTrailing: (
            <HStack spacing={12} alignment="center" buttonStyle="borderless">
              <Button accessibilityLabel="草稿箱" action={openDraftBox}>
                <HStack spacing={3} alignment="center">
                  <Image
                    systemName="doc.text"
                    font={15}
                    foregroundStyle="secondaryLabel"
                  />
                  {draftCount > 0 ? (
                    <Text font={12} foregroundStyle="systemBlue" fontWeight="semibold">
                      {draftCount}
                    </Text>
                  ) : null}
                </HStack>
              </Button>

              <Button
                action={() => void handleSend()}
                accessibilityLabel={controller.sending ? "正在发送" : "发送邮件"}
              >
                <HStack
                  spacing={4}
                  alignment="center"
                  padding={{ horizontal: 12, vertical: 6 }}
                  frame={{ minWidth: 64 }}
                  background={{
                    style: controller.canSend
                      ? "systemBlue"
                      : "secondarySystemFill",
                    shape: { type: "capsule", style: "continuous" },
                  }}
                >
                  <Image
                    systemName="paperplane.fill"
                    font={12}
                    foregroundStyle={
                      controller.canSend ? "white" : "secondaryLabel"
                    }
                  />
                  <Text
                    font={14}
                    fontWeight="semibold"
                    lineLimit={1}
                    fixedSize={{ horizontal: true, vertical: false }}
                    foregroundStyle={
                      controller.canSend ? "white" : "secondaryLabel"
                    }
                  >
                    {controller.sending ? "发送中" : "发送"}
                  </Text>
                </HStack>
              </Button>
            </HStack>
          ),
        }}
        {...(controller.sendStage
          ? {
              safeAreaInset: {
                top: { content: <ComposeSendProgress stage={controller.sendStage} /> },
              },
            }
          : {})}
        overlay={{
          alignment: "bottom",
          content: (
            <ComposeBottomBar
              markdownEnabled={controller.draft.markdownEnabled}
              previewMode={controller.previewMode}
              aiBusy={controller.aiBusy}
              aiMode={controller.aiMode}
              hasAiUndo={controller.aiUndoSnapshot !== null}
              attachmentCount={controller.attachments.length}
              onPickFiles={() => void handlePickFiles()}
              onPickPhotos={() => void handlePickPhotos()}
              onToggleMarkdown={() =>
                controller.updateField(
                  "markdownEnabled",
                  !controller.draft.markdownEnabled,
                )
              }
              onInsertSnippet={controller.insertSnippet}
              onAiRewrite={mode => void handleAiRewrite(mode)}
              onPickAiTone={() => void handlePickAiTone()}
              onUndoAi={controller.undoAiRewrite}
              onDismissAiUndo={controller.dismissAiUndoHint}
            />
          ),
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
            spacing={12}
            padding={{ horizontal: 14, top: 8, bottom: 132 }}
            frame={{ maxWidth: "infinity", alignment: "topLeading" }}
          >

            <VStack
              spacing={0}
              alignment="leading"
              background={{
                style: "secondarySystemGroupedBackground",
                shape: { type: "rect", cornerRadius: 18, style: "continuous" },
              }}
              shadow={{ color: "rgba(0,0,0,0.035)", radius: 10, x: 0, y: 2 }}
            >

              <HStack
                spacing={10}
                padding={{ horizontal: 16, vertical: 10 }}
                frame={{ minHeight: 46 }}
                alignment="center"
              >
                <Text
                  font={14}
                  fontWeight="medium"
                  foregroundStyle="secondaryLabel"
                  frame={{ width: 34, alignment: "leading" }}
                >
                  发件
                </Text>
                {controller.accounts.length > 1 ? (
                  <Menu
                    label={
                      <HStack spacing={4} alignment="center">
                        <Text
                          font={14}
                          fontWeight="medium"
                          foregroundStyle="label"
                          lineLimit={1}
                          truncationMode="middle"
                        >
                          {currentAccount.email}
                        </Text>
                        <Image
                          systemName="chevron.down"
                          font={10}
                          foregroundStyle="secondaryLabel"
                        />
                      </HStack>
                    }
                  >
                    {controller.accounts.map(item => (
                      <Button
                        key={item.id}
                        title={item.email}
                        systemImage={
                          item.id === currentAccount.id ? "checkmark" : undefined
                        }
                        action={() => controller.selectAccount(item.id)}
                      />
                    ))}
                  </Menu>
                ) : (
                  <Text
                    font={14}
                    fontWeight="medium"
                    foregroundStyle="label"
                    lineLimit={1}
                    truncationMode="middle"
                  >
                    {currentAccount.email}
                  </Text>
                )}
                <Spacer />
                <HStack
                  spacing={4}
                  alignment="center"
                  padding={{ horizontal: 8, vertical: 3 }}
                  background={{
                    style: "tertiarySystemGroupedBackground",
                    shape: { type: "capsule", style: "continuous" },
                  }}
                >
                  <Image
                    systemName="circle.fill"
                    font={6}
                    foregroundStyle={channelInfo.color}
                  />
                  <Text
                    font={11}
                    fontWeight="medium"
                    foregroundStyle="secondaryLabel"
                    lineLimit={1}
                    fixedSize={{ horizontal: true, vertical: false }}
                  >
                    {channelInfo.label}
                  </Text>
                </HStack>
              </HStack>

              <Divider padding={{ leading: 16 }} />

              <HStack
                spacing={10}
                padding={{ horizontal: 16, vertical: 10 }}
                frame={{ minHeight: 46 }}
                alignment="center"
              >
                <Text
                  font={14}
                  fontWeight="medium"
                  foregroundStyle="secondaryLabel"
                  frame={{ width: 34, alignment: "leading" }}
                >
                  收件
                </Text>
                <TextField
                  title="收件人"
                  label={<Spacer />}
                  prompt="输入邮箱，逗号分隔多人"
                  value={controller.draft.to}
                  keyboardType="emailAddress"
                  textInputAutocapitalization="never"
                  autocorrectionDisabled={true}
                  onChanged={value => controller.updateField("to", value)}
                />
                <HStack spacing={10} alignment="center" buttonStyle="borderless">
                  <Button
                    accessibilityLabel={
                      controller.ccBccExpanded ? "收起抄送与密送" : "展开抄送与密送"
                    }
                    action={controller.toggleCcBcc}
                  >
                    <HStack
                      spacing={3}
                      padding={{ horizontal: 8, vertical: 4 }}
                      background={{
                        style: controller.ccBccExpanded
                          ? "rgba(0,122,255,0.12)"
                          : "tertiarySystemGroupedBackground",
                        shape: { type: "capsule", style: "continuous" },
                      }}
                    >
                      <Text
                        font={12}
                        fontWeight="medium"
                        foregroundStyle={
                          controller.ccBccExpanded ? "systemBlue" : "secondaryLabel"
                        }
                      >
                        {controller.ccBccExpanded
                          ? "收起"
                          : extraRecipientCount > 0
                            ? `抄/密 ${extraRecipientCount}`
                            : "抄送"}
                      </Text>
                    </HStack>
                  </Button>
                  <Button
                    accessibilityLabel="从最近联系人添加收件人"
                    action={() => openContactPicker("to", "收件人")}
                  >
                    <Image
                      systemName="plus.circle.fill"
                      font={20}
                      foregroundStyle="systemBlue"
                    />
                  </Button>
                </HStack>
              </HStack>

              {renderRecipientChipStrip("to", toChips)}

              {controller.ccBccExpanded ? (
                <VStack spacing={0}>
                  <Divider padding={{ leading: 16 }} />
                  <HStack
                    spacing={10}
                    padding={{ horizontal: 16, vertical: 8 }}
                    frame={{ minHeight: 44 }}
                    alignment="center"
                  >
                    <Text
                      font={14}
                      fontWeight="medium"
                      foregroundStyle="secondaryLabel"
                      frame={{ width: 34, alignment: "leading" }}
                    >
                      抄送
                    </Text>
                    <TextField
                      title="抄送"
                      label={<Spacer />}
                      prompt="可选，多个邮箱用逗号分隔"
                      value={controller.draft.cc}
                      keyboardType="emailAddress"
                      textInputAutocapitalization="never"
                      autocorrectionDisabled={true}
                      onChanged={value => controller.updateField("cc", value)}
                    />
                    <HStack buttonStyle="borderless">
                      <Button
                        accessibilityLabel="从最近联系人添加抄送人"
                        action={() => openContactPicker("cc", "抄送人")}
                      >
                        <Image
                          systemName="plus.circle"
                          font={19}
                          foregroundStyle="systemBlue"
                        />
                      </Button>
                    </HStack>
                  </HStack>
                  {renderRecipientChipStrip("cc", ccChips)}

                  <Divider padding={{ leading: 16 }} />
                  <HStack
                    spacing={10}
                    padding={{ horizontal: 16, vertical: 8 }}
                    frame={{ minHeight: 44 }}
                    alignment="center"
                  >
                    <Text
                      font={14}
                      fontWeight="medium"
                      foregroundStyle="secondaryLabel"
                      frame={{ width: 34, alignment: "leading" }}
                    >
                      密送
                    </Text>
                    <TextField
                      title="密送"
                      label={<Spacer />}
                      prompt="可选，对其他收件人隐藏"
                      value={controller.draft.bcc}
                      keyboardType="emailAddress"
                      textInputAutocapitalization="never"
                      autocorrectionDisabled={true}
                      onChanged={value => controller.updateField("bcc", value)}
                    />
                    <HStack buttonStyle="borderless">
                      <Button
                        accessibilityLabel="从最近联系人添加密送人"
                        action={() => openContactPicker("bcc", "密送人")}
                      >
                        <Image
                          systemName="plus.circle"
                          font={19}
                          foregroundStyle="systemBlue"
                        />
                      </Button>
                    </HStack>
                  </HStack>
                  {renderRecipientChipStrip("bcc", bccChips)}
                </VStack>
              ) : null}

              {controller.invalidRecipients.length > 0 ? (
                <VStack spacing={0}>
                  <Divider padding={{ leading: 16 }} />
                  <HStack
                    spacing={6}
                    padding={{ horizontal: 16, vertical: 8 }}
                    alignment="center"
                  >
                    <Image
                      systemName="exclamationmark.triangle.fill"
                      font={13}
                      foregroundStyle="systemRed"
                    />
                    <Text font={12} foregroundStyle="systemRed" lineLimit={2}>
                      请核对邮箱格式：{controller.invalidRecipients.join("、")}
                    </Text>
                  </HStack>
                </VStack>
              ) : null}

              <Divider padding={{ leading: 16 }} />

              <HStack
                padding={{ horizontal: 16, vertical: 12 }}
                alignment="center"
              >
                <TextField
                  title="主题"
                  label={<Spacer />}
                  prompt="输入邮件主题"
                  value={controller.draft.subject}
                  font={18}
                  fontWeight="semibold"
                  axis="vertical"
                  lineLimit={{ min: 1, max: 3 }}
                  onChanged={value => controller.updateField("subject", value)}
                />
              </HStack>
            </VStack>

            <VStack
              alignment="leading"
              spacing={14}
              padding={{ vertical: 16 }}
              frame={{ maxWidth: "infinity", minHeight: 340, alignment: "topLeading" }}
              background={{
                style: "secondarySystemGroupedBackground",
                shape: { type: "rect", cornerRadius: 20, style: "continuous" },
              }}
              shadow={{ color: "rgba(0,0,0,0.035)", radius: 12, x: 0, y: 2 }}
            >

              <HStack spacing={8} alignment="center" padding={{ horizontal: 16 }}>
                <HStack spacing={5} alignment="center">
                  <Image
                    systemName="circle.fill"
                    font={6}
                    foregroundStyle={
                      controller.lastSavedAt ? "systemGreen" : "tertiaryLabel"
                    }
                  />
                  <Text font={12} foregroundStyle="secondaryLabel">
                    {controller.lastSavedAt
                      ? `已暂存草稿 · ${bodyCharCount} 字`
                      : bodyCharCount > 0
                        ? `${bodyCharCount} 字`
                        : "正文"}
                  </Text>
                </HStack>

                <Spacer />

                {controller.draft.markdownEnabled ? (
                  <Picker
                    title="模式"
                    pickerStyle="segmented"
                    value={controller.previewMode ? "preview" : "edit"}
                    frame={{ width: 136 }}
                    onChanged={(val: string) =>
                      controller.setPreviewMode(val === "preview")
                    }
                  >
                    <Text tag="edit">编辑</Text>
                    <Text tag="preview">预览</Text>
                  </Picker>
                ) : null}
              </HStack>

              {controller.attachments.length > 0 ? (
                <VStack spacing={10}>
                  <ComposeAttachmentList
                    attachments={controller.attachments}
                    totalBytes={controller.totalAttachmentBytes}
                    totalLabel={controller.totalAttachmentLabel}
                    overLimit={controller.attachmentOverLimit}
                    onRemove={controller.removeAttachment}
                  />
                  <Divider padding={{ horizontal: 16 }} />
                </VStack>
              ) : null}

              <VStack
                alignment="leading"
                spacing={16}
                padding={{ horizontal: 16 }}
                frame={{ maxWidth: "infinity", alignment: "topLeading" }}
              >
                {controller.previewMode && controller.draft.markdownEnabled ? (
                  <Markdown
                    content={controller.draft.body.trim() || "（正文为空）"}
                  />
                ) : (
                  <TextField
                    title="正文"
                    label={<Spacer />}
                    prompt={
                      controller.draft.markdownEnabled
                        ? "开始写信（支持 Markdown 语法排版）…"
                        : "写下你想说的内容…"
                    }
                    value={controller.draft.body}
                    axis="vertical"
                    lineLimit={{ min: 8, max: 36, reservesSpace: true }}
                    onChanged={value => controller.updateField("body", value)}
                  />
                )}

                {signatureText &&
                (!controller.previewMode || controller.draft.includeSignature) ? (
                  <VStack alignment="leading" spacing={4} padding={{ top: 4 }}>
                    <HStack spacing={8} alignment="center" buttonStyle="borderless">
                      <Text font={11} foregroundStyle="tertiaryLabel">
                        {controller.draft.includeSignature
                          ? "— 默认签名"
                          : "已省略默认签名"}
                      </Text>
                      <Spacer />
                      {!controller.previewMode ? (
                        <Button
                          action={() =>
                            controller.updateField(
                              "includeSignature",
                              !controller.draft.includeSignature,
                            )
                          }
                        >
                          <Text font={12} foregroundStyle="systemBlue">
                            {controller.draft.includeSignature ? "移除" : "恢复"}
                          </Text>
                        </Button>
                      ) : null}
                    </HStack>
                    {controller.draft.includeSignature ? (
                      <Text font={13} foregroundStyle="secondaryLabel" lineLimit={3}>
                        {signatureText}
                      </Text>
                    ) : null}
                  </VStack>
                ) : null}

                {controller.draft.quotedText.trim() ? (
                  <VStack
                    alignment="leading"
                    spacing={5}
                    padding={{ leading: 12, top: 2, bottom: 2 }}
                    frame={{ maxWidth: "infinity", alignment: "leading" }}
                    overlay={{
                      alignment: "leading",
                      content: (
                        <VStack
                          frame={{ width: 2.5, maxHeight: "infinity" }}
                          background={{
                            style: "systemGray4",
                            shape: { type: "capsule", style: "continuous" },
                          }}
                        >
                          <Spacer />
                        </VStack>
                      ),
                    }}
                  >
                    <HStack spacing={12} alignment="center" buttonStyle="borderless">
                      <Text font={12} fontWeight="medium" foregroundStyle="secondaryLabel">
                        引用原邮件
                      </Text>
                      <Spacer />
                      <Button action={controller.toggleQuoteExpanded}>
                        <Text font={12} foregroundStyle="systemBlue">
                          {controller.quoteExpanded ? "收起" : "展开"}
                        </Text>
                      </Button>
                      {!controller.previewMode ? (
                        <Button action={controller.removeQuotedText}>
                          <Text font={12} foregroundStyle="systemRed">
                            移除
                          </Text>
                        </Button>
                      ) : null}
                    </HStack>
                    <Text
                      font={12}
                      foregroundStyle="tertiaryLabel"
                      lineLimit={controller.quoteExpanded ? undefined : 4}
                    >
                      {controller.draft.quotedText}
                    </Text>
                  </VStack>
                ) : null}
              </VStack>
            </VStack>
          </VStack>
        </ScrollView>
      </ZStack>
    </NavigationStack>
  )
}
