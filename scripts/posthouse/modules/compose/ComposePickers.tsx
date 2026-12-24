import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  ScrollView,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { AvatarBadge, EmptyStateView, avatarInitial, formatMailDate } from "../../common"
import { deleteDraft, listDrafts } from "../../core"
import type { RecentContact, StoredMailDraft } from "../../core"

type ContactPickerViewProps = {
  contacts: RecentContact[]
  fieldLabel: string
  onPick: (email: string) => void
}

export function ContactPickerView({
  contacts,
  fieldLabel,
  onPick,
}: ContactPickerViewProps) {
  const dismiss = Navigation.useDismiss()
  const [keyword, setKeyword] = useState("")

  const filtered = contacts.filter(item => {
    const q = keyword.trim().toLowerCase()
    if (!q) return true
    return (
      item.email.toLowerCase().includes(q) ||
      item.displayName.toLowerCase().includes(q)
    )
  })

  return (
    <NavigationStack>
      <List
        navigationTitle={`添加${fieldLabel}`}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="完成" action={dismiss} />,
        }}
      >
        <Section>
          <HStack spacing={8} alignment="center">
            <Image
              systemName="magnifyingglass"
              font={15}
              foregroundStyle="secondaryLabel"
            />
            <TextField
              title="搜索联系人"
              label={<Spacer />}
              prompt="搜索姓名或邮箱地址"
              value={keyword}
              autocorrectionDisabled={true}
              textInputAutocapitalization="never"
              onChanged={setKeyword}
            />
            {keyword ? (
              <HStack buttonStyle="borderless">
                <Button
                  accessibilityLabel="清空搜索"
                  action={() => setKeyword("")}
                >
                  <Image
                    systemName="xmark.circle.fill"
                    font={15}
                    foregroundStyle="tertiaryLabel"
                  />
                </Button>
              </HStack>
            ) : null}
          </HStack>
        </Section>

        {!keyword.trim() && contacts.length > 0 ? (
          <Section header={<Text>常用快速添加</Text>}>
            <ScrollView
              axes="horizontal"
              scrollIndicator="hidden"
              listRowBackground={<VStack background="clear" />}
              listRowInsets={{ top: 4, bottom: 4, leading: 0, trailing: 0 }}
            >
              <HStack spacing={10} padding={{ horizontal: 4, vertical: 2 }} buttonStyle="borderless">
                {contacts.slice(0, 8).map(contact => (
                  <Button
                    key={`quick-${contact.email}`}
                    action={() => {
                      onPick(contact.email)
                      dismiss()
                    }}
                  >
                    <HStack
                      spacing={6}
                      alignment="center"
                      padding={{ leading: 6, trailing: 12, top: 6, bottom: 6 }}
                      background={{
                        style: "secondarySystemGroupedBackground",
                        shape: { type: "capsule", style: "continuous" },
                      }}
                    >
                      <AvatarBadge
                        text={avatarInitial(contact.displayName || contact.email)}
                        size={24}
                      />
                      <Text font={13} fontWeight="medium" foregroundStyle="label" lineLimit={1}>
                        {contact.displayName || contact.email.split("@")[0]}
                      </Text>
                    </HStack>
                  </Button>
                ))}
              </HStack>
            </ScrollView>
          </Section>
        ) : null}

        <Section
          header={<Text>最近往来联系人</Text>}
          footer={<Text>联系人仅保存在本机数据库，来自已读取和已发送的往来记录。</Text>}
        >
          {filtered.length === 0 ? (
            <EmptyStateView
              systemImage="person.crop.circle.badge.questionmark"
              title="暂无匹配联系人"
              description="收发过邮件后会自动记录常用邮箱地址。"
            />
          ) : (
            filtered.map(contact => (
              <Button
                key={contact.email}
                buttonStyle="plain"
                action={() => {
                  onPick(contact.email)
                  dismiss()
                }}
              >
                <HStack spacing={12} padding={{ vertical: 4 }}>
                  <AvatarBadge
                    text={avatarInitial(contact.displayName || contact.email)}
                    size={32}
                  />
                  <VStack alignment="leading" spacing={2}>
                    <Text font={15} fontWeight="medium" foregroundStyle="label" lineLimit={1}>
                      {contact.displayName || contact.email}
                    </Text>
                    {contact.displayName ? (
                      <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>
                        {contact.email}
                      </Text>
                    ) : null}
                  </VStack>
                  <Spacer />
                  <Image systemName="plus.circle" foregroundStyle="systemBlue" />
                </HStack>
              </Button>
            ))
          )}
        </Section>
      </List>
    </NavigationStack>
  )
}

type DraftBoxViewProps = {
  currentDraftId: string
  onSelectDraft: (draft: StoredMailDraft) => void
  onCountChanged?: (count: number) => void
}

export function DraftBoxView({
  currentDraftId,
  onSelectDraft,
  onCountChanged,
}: DraftBoxViewProps) {
  const dismiss = Navigation.useDismiss()
  const [drafts, setDrafts] = useState<StoredMailDraft[]>([])
  const [loading, setLoading] = useState(true)

  const reload = async () => {
    setLoading(true)
    try {
      const items = await listDrafts()
      setDrafts(items)
      onCountChanged?.(items.length)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [])

  const handleDelete = async (draftId: string) => {
    await deleteDraft(draftId)
    await reload()
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="草稿箱"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="关闭" action={dismiss} />,
        }}
      >
        <Section
          header={<Text>本地暂存草稿（{drafts.length}）</Text>}
          footer={<Text>草稿自动保存在本机，最多保留最近 50 封；左滑可删除。</Text>}
        >
          {!loading && drafts.length === 0 ? (
            <EmptyStateView
              systemImage="doc.text"
              title="草稿箱为空"
              description="写信过程中输入内容会自动保存草稿，防止误关闭丢失。"
            />
          ) : (
            drafts.map(item => {
              const titleText = item.subject.trim() || "(无主题)"
              const targetText = item.to.trim() || "未填写收件人"
              const snippetText = item.body.trim().replace(/\s+/g, " ")
              const isCurrent = item.id === currentDraftId

              return (
                <HStack
                  key={item.id}
                  spacing={0}
                  trailingSwipeActions={{
                    allowsFullSwipe: false,
                    actions: [
                      <Button
                        key="delete"
                        title="删除"
                        systemImage="trash"
                        tint="systemRed"
                        action={() => void handleDelete(item.id)}
                      />,
                    ],
                  }}
                >
                  <Button
                    buttonStyle="plain"
                    action={() => {
                      onSelectDraft(item)
                      dismiss()
                    }}
                  >
                    <VStack alignment="leading" spacing={4} padding={{ vertical: 4 }}>
                      <HStack spacing={6}>
                        <Text font={15} fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
                          {titleText}
                        </Text>
                        {isCurrent ? (
                          <Text font={11} foregroundStyle="systemBlue" fontWeight="medium">
                            当前
                          </Text>
                        ) : null}
                        <Spacer />
                        {item.attachments.length > 0 ? (
                          <HStack spacing={2} alignment="center">
                            <Image
                              systemName="paperclip"
                              font={11}
                              foregroundStyle="tertiaryLabel"
                            />
                            <Text font={11} foregroundStyle="tertiaryLabel">
                              {item.attachments.length}
                            </Text>
                          </HStack>
                        ) : null}
                        <Text font={12} foregroundStyle="tertiaryLabel">
                          {formatMailDate(new Date(item.updatedAt).toISOString())}
                        </Text>
                      </HStack>
                      <Text font={13} foregroundStyle="secondaryLabel" lineLimit={1}>
                        收件：{targetText}
                      </Text>
                      {snippetText ? (
                        <Text font={12} foregroundStyle="tertiaryLabel" lineLimit={2}>
                          {snippetText}
                        </Text>
                      ) : null}
                    </VStack>
                  </Button>
                </HStack>
              )
            })
          )}
        </Section>
      </List>
    </NavigationStack>
  )
}
