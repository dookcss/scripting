import {
  NavigationLink,
  Button,
  Image,
  List,
  Section,
  Text,
  type VirtualNode,
  useState,
} from "scripting"
import {
  listConfigFiles,
  listSampleFiles,
  type ConfigFile,
} from "../api"
import { BLUE, GRAY, GREEN, ORANGE, PAGE_BG, RED } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"
import { EditConfigPage } from "./EditConfigPage"
import { Loading } from "./Loading"
import { listRow } from "./ListRow"

export function ConfigsPage(): VirtualNode {
  const [items, setItems] = useState<ConfigFile[]>([])
  const [samples, setSamples] = useState<ConfigFile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function reload(silent = false) {
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      const [filesData, samplesData] = await Promise.all([
        listConfigFiles(),
        listSampleFiles().catch(() => []),
      ])
      setItems(filesData)
      setSamples(samplesData)
      setError("")
    } catch (e) {
      if (!silent) {
        setError(errMsg(e))
        setItems([])
        setSamples([])
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }



  return (
    <List
      navigationTitle="配置管理"
      navigationBarTitleDisplayMode="inline"
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      onAppear={() => void reload()}
      toolbar={{
        topBarTrailing: (
          <Button
            action={() => {
              tapFeedback()
              void reload()
            }}
            buttonStyle="borderless"
          >
            <Image systemName="arrow.triangle.2.circlepath" font={17} foregroundStyle={GREEN} />
          </Button>
        ),
      }}
    >
      {loading && items.length === 0 && samples.length === 0 ? (
        <Section>
          <Loading />
        </Section>
      ) : null}

      {error && items.length === 0 && samples.length === 0 ? (
        <Section>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button
            title="重试"
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              void reload()
            }}
          />
        </Section>
      ) : null}

      {!loading && !error && items.length === 0 && samples.length === 0 ? (
        <Section>
          <Text foregroundStyle={GRAY}>暂无配置文件</Text>
        </Section>
      ) : null}

      {items.length > 0 ? (
        <Section header={<Text>配置文件 · {items.length} 项</Text>}>
          {items.map(item => (
            <NavigationLink
              key={item.value || item.title}
              destination={<EditConfigPage name={item.value || item.title} title={item.title} />}
            >
              {listRow({
                icon: { symbol: "gearshape.2.fill", color: BLUE },
                title: <Text font={16} fontWeight="semibold">{item.title}</Text>,
                subtitle: <Text font={12} foregroundStyle={GRAY}>{item.value || item.title}</Text>,
                chevron: true,
              })}
          </NavigationLink>
          ))}
        </Section>
      ) : null}

      {samples.length > 0 ? (
        <Section header={<Text>样例文件 · {samples.length} 项</Text>}>
          {samples.map(item => (
            <NavigationLink
              key={item.value || item.title}
              destination={<EditConfigPage name={item.value || item.title} title={item.title} />}
            >
              {listRow({
                icon: { symbol: "doc.text.fill", color: ORANGE },
                title: <Text font={16} fontWeight="semibold">{item.title}</Text>,
                subtitle: <Text font={12} foregroundStyle={GRAY}>{item.value || item.title}</Text>,
                chevron: true,
              })}
          </NavigationLink>
          ))}
        </Section>
      ) : null}
    </List>
  )
}
