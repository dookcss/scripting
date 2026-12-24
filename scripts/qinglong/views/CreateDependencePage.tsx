import {
  Button,
  List,
  Navigation,
  Picker,
  Section,
  Text,
  TextField,
  type VirtualNode,
  useState,
} from "scripting"
import {
  DEPENDENCE_TYPES,
  createDependencies,
  type DependenceType,
} from "../api"
import { GRAY, GREEN } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

const TYPE_PROMPTS: Record<string, string> = {
  "0": "例如 lodash、axios、crypto-js、cheerio",
  "1": "例如 requests、aiohttp、pycryptodome、bs4",
  "2": "例如 curl、gcc、python3-dev、ffmpeg",
}

function parseNames(raw: string): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const part of raw.split(/[\s,，;；]+/)) {
    const name = part.trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

export function CreateDependencePage(props: { onDone?: () => void }): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const [name, setName] = useState("")
  const [type, setType] = useState<string>("0")
  const [remark, setRemark] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (busy) return
    const names = parseNames(name)
    if (names.length === 0) {
      await Dialog.alert({ title: "校验失败", message: "请填写依赖名称。" })
      return
    }

    setBusy(true)
    try {
      const depType = Number(type) as DependenceType
      const remarkText = remark.trim() || undefined
      await createDependencies(
        names.map(n => ({ name: n, type: depType, remark: remarkText })),
      )
      await Dialog.alert({
        title: "已提交安装",
        message:
          names.length === 1
            ? `${names[0]} 已加入安装队列，可在列表查看进度。`
            : `已提交 ${names.length} 个依赖到安装队列。`,
      })
      props.onDone?.()
      dismiss()
    } catch (e) {
      await Dialog.alert({ title: "创建失败", message: errMsg(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <List
      navigationTitle="新建依赖"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        confirmationAction: (
          <Button
            title={busy ? "提交中" : "安装"}
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              void submit()
            }}
          />
        ),
      }}
    >
      <Section header={<Text>安装类型</Text>}>
        <Picker
          title="安装类型"
          value={type}
          onChanged={(v: string | number) => setType(String(v))}
          pickerStyle="segmented"
        >
          {DEPENDENCE_TYPES.map(t => (
            <Text key={t.value} tag={String(t.value)}>
              {t.label}
            </Text>
          ))}
        </Picker>
      </Section>

      <Section
        header={<Text>依赖名称</Text>}
        footer={
          <Text font={12} foregroundStyle={GRAY}>
            支持批量添加：每行一个名称，或使用空格、逗号分隔。
          </Text>
        }
      >
        <TextField
          title="依赖名称"
          prompt={TYPE_PROMPTS[type] ?? "输入依赖包名"}
          value={name}
          onChanged={setName}
          textInputAutocapitalization="never"
          axis="vertical"
          lineLimit={{ min: 2, max: 6 }}
        />
      </Section>

      <Section header={<Text>备注（可选）</Text>}>
        <TextField
          title="备注"
          prompt="说明依赖用途"
          value={remark}
          onChanged={setRemark}
          axis="vertical"
          lineLimit={{ min: 1, max: 3 }}
        />
      </Section>
    </List>
  )
}
