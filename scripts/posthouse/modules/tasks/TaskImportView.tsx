import {
  Button,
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
import { EmptyStateView, formatDueDate } from "../../common"
import type { ExtractedTask } from "../../ai"
import { importTasksToReminders } from "./taskImportService"

type TaskImportViewProps = {
  tasks: ExtractedTask[]
  sourceSubject: string
}

export function TaskImportView({ tasks, sourceSubject }: TaskImportViewProps) {
  const dismiss = Navigation.useDismiss()

  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(tasks.map((_, index) => index)),
  )
  const [importing, setImporting] = useState(false)

  const allSelected = tasks.length > 0 && selected.size === tasks.length

  const toggle = (index: number) => {

    if (importing) return

    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(index)) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }

  const toggleAll = () => {
    if (importing) return
    setSelected(prev =>
      prev.size === tasks.length
        ? new Set<number>()
        : new Set(tasks.map((_, index) => index)),
    )
  }

  const handleImport = async () => {

    if (importing) return

    const chosen = tasks.filter((_, index) => selected.has(index))
    if (chosen.length === 0) {
      Dialog.alert({ title: "未选择待办", message: "请至少选择一项再导入。" })
      return
    }

    setImporting(true)
    try {
      const result = await importTasksToReminders(chosen, sourceSubject)
      if (!result.ok) {
        Dialog.alert({ title: "无法导入", message: result.error.message })
        return
      }

      await Dialog.alert({
        title: "导入成功",
        message: `已将 ${result.data.imported} 项待办写入系统提醒事项。`,
      })
      dismiss()
    } finally {
      setImporting(false)
    }
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="提取待办"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="取消" action={dismiss} />,
          topBarTrailing: (
            <Button
              accessibilityLabel="导入选中待办"
              action={handleImport}
            >
              <Text
                font={16}
                fontWeight="semibold"
                foregroundStyle={importing ? "tertiaryLabel" : "systemBlue"}
              >
                {importing ? "导入中…" : "导入"}
              </Text>
            </Button>
          ),
        }}
      >
        {tasks.length === 0 ? (
          <Section>
            <EmptyStateView
              systemImage="checklist"
              title="没有识别出待办"
              description="这封邮件中未发现明确的任务或截止时间。"
            />
          </Section>
        ) : (
          <Section
            header={<Text>选择要导入的待办</Text>}
            footer={<Text>写入系统默认提醒事项列表，截止时间来自邮件内容。</Text>}
          >
            <HStack spacing={12} padding={{ vertical: 4 }} onTapGesture={toggleAll}>
              <Image
                systemName={allSelected ? "checkmark.circle.fill" : "circle"}
                font={20}
                foregroundStyle={allSelected ? "systemBlue" : "tertiaryLabel"}
              />
              <Text fontWeight="medium">{allSelected ? "取消全选" : "全选"}</Text>
              <Spacer />
              <Text font={13} foregroundStyle="secondaryLabel">
                已选 {selected.size}/{tasks.length}
              </Text>
            </HStack>

            {tasks.map((task, index) => {
              const checked = selected.has(index)

              return (
                <HStack
                  key={`${task.task}-${index}`}
                  spacing={12}
                  padding={{ vertical: 4 }}
                  onTapGesture={() => toggle(index)}
                >
                  <Image
                    systemName={checked ? "checkmark.circle.fill" : "circle"}
                    font={20}
                    foregroundStyle={checked ? "systemBlue" : "tertiaryLabel"}
                  />
                  <VStack alignment="leading" spacing={2}>
                    <Text font={15} fontWeight={checked ? "semibold" : "regular"}>
                      {task.task}
                    </Text>
                    <Text
                      font={12}
                      foregroundStyle={task.due ? "secondaryLabel" : "tertiaryLabel"}
                    >
                      {task.due ? `截止：${formatDueDate(task.due)}` : "无明确截止时间"}
                    </Text>
                  </VStack>
                </HStack>
              )
            })}
          </Section>
        )}
      </List>
    </NavigationStack>
  )
}
