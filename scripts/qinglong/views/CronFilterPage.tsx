import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  Section,
  Spacer,
  Text,
  Toggle,
  type VirtualNode,
  useEffect,
  useState,
} from "scripting"
import type { CronCategory } from "../api"
import { GRAY, GREEN } from "../utils/constants"
import { tapFeedback } from "../utils/feedback"

export type PinFilter = "all" | "pinned" | "unpinned"

export type CronFilter = {
  categories: CronCategory[]
  labels: string[]
  pin: PinFilter
}

export const EMPTY_CRON_FILTER: CronFilter = {
  categories: [],
  labels: [],
  pin: "all",
}

export function isFilterActive(f: CronFilter): boolean {
  return f.categories.length > 0 || f.labels.length > 0 || f.pin !== "all"
}
const FILTER_KEY = "ql.cronFilter"

export function loadCronFilter(): CronFilter {
  return Storage.get<CronFilter>(FILTER_KEY) ?? EMPTY_CRON_FILTER
}

export function saveCronFilter(filter: CronFilter): void {
  Storage.set(FILTER_KEY, filter)
}


const CATEGORY_OPTIONS: { key: CronCategory; label: string }[] = [
  { key: "running", label: "运行中" },
  { key: "idle", label: "空闲" },
  { key: "queued", label: "队列中" },
  { key: "disabled", label: "已禁用" },
]

const PIN_OPTIONS: { key: PinFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "pinned", label: "仅置顶" },
  { key: "unpinned", label: "非置顶" },
]

export function CronFilterPage(props: {
  initial: CronFilter
  allLabels: string[]
  onApply: (filter: CronFilter) => void
}): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [categories, setCategories] = useState<CronCategory[]>(props.initial.categories)
  const [labels, setLabels] = useState<string[]>(props.initial.labels)
  const [pin, setPin] = useState<PinFilter>(props.initial.pin)

  useEffect(() => {
    setCategories(props.initial.categories)
    setLabels(props.initial.labels)
    setPin(props.initial.pin)
  }, [props.initial])

  function toggleCategory(key: CronCategory, on: boolean) {
    setCategories(prev => (on ? [...new Set([...prev, key])] : prev.filter(c => c !== key)))
  }

  function toggleLabel(key: string, on: boolean) {
    setLabels(prev => (on ? [...new Set([...prev, key])] : prev.filter(l => l !== key)))
  }

  function apply() {
    tapFeedback()
    props.onApply({ categories, labels, pin })
    dismiss()
  }

  function reset() {
    tapFeedback()
    setCategories([])
    setLabels([])
    setPin("all")
  }

  return (
    <List
      navigationTitle="筛选任务"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        confirmationAction: <Button title="应用" foregroundStyle={GREEN} action={apply} />,
        topBarLeading: <Button title="重置" foregroundStyle={GRAY} action={reset} />,
      }}
    >
      <Section header={<Text>状态（多选）</Text>}>
        {CATEGORY_OPTIONS.map(opt => (
          <Toggle
            key={opt.key}
            title={opt.label}
            value={categories.includes(opt.key)}
            onChanged={on => toggleCategory(opt.key, on)}
          />
        ))}
      </Section>

      <Section header={<Text>置顶</Text>}>
        {PIN_OPTIONS.map(opt => (
          <Button
            key={opt.key}
            buttonStyle="plain"
            action={() => {
              tapFeedback()
              setPin(opt.key)
            }}
          >
            <HStack
              alignment="center"
              frame={{ maxWidth: "infinity" }}
              padding={{ vertical: 4 }}
              contentShape={{ kind: "interaction", shape: "rect" }}
            >
              <Text foregroundStyle={pin === opt.key ? GREEN : "label"}>{opt.label}</Text>
              <Spacer />
              {pin === opt.key ? <Image systemName="checkmark" font={14} foregroundStyle={GREEN} /> : null}
            </HStack>
          </Button>
        ))}
      </Section>

      {props.allLabels.length > 0 ? (
        <Section header={<Text>标签（多选，满足任一）</Text>}>
          {props.allLabels.map(label => (
            <Toggle
              key={label}
              title={label}
              value={labels.includes(label)}
              onChanged={on => toggleLabel(label, on)}
            />
          ))}
        </Section>
      ) : (
        <Section footer={<Text foregroundStyle={GRAY}>当前任务无可用标签</Text>}>
          <Text foregroundStyle={GRAY}>无标签</Text>
        </Section>
      )}
    </List>
  )
}
