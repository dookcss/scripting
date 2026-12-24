import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import { invalidateResourceCache, testConnection } from "../API"
import { deleteConfig, loadConfig, saveConfig } from "../core/config"
import {
  BRAND, DANGER, INFO, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import {
  BENTO_ROW_PROPS, bentoInfoCard, bentoListCard, detailBannerCard,
} from "./BentoKit"
import { shortId, statusBar } from "./DetailKit"
import { FormField, FormGroupHeader, type StatusType } from "./FormKit"
import { hapticSelect, hapticSuccess, hapticWarning } from "./haptics"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"

const ACCOUNT_PERMS = [
  { name: "用户与账户设置", desc: "权限：读取 · 验证凭证有效性与读取账户信息" },
  { name: "Workers 脚本", desc: "权限：读取 / 编辑 · Workers 服务管理与代码部署" },
  { name: "Workers 实时日志", desc: "权限：Workers Observability 读取（或 Workers Tail 读取 / 脚本编辑）· 实时日志流与历史检索" },
  { name: "Cloudflare Pages", desc: "权限：读取 / 编辑 · Pages 项目、部署日志与环境变量" },
  { name: "KV 键值存储", desc: "权限：读取 / 编辑 · 命名空间与键值数据读写" },
  { name: "R2 对象存储", desc: "权限：读取 / 编辑 · 存储桶与文件对象管理" },
  { name: "D1 数据库", desc: "权限：读取 / 编辑 · 数据库管理与 SQL 查询执行" },
  { name: "安全隧道", desc: "权限：读取 / 编辑 · 穿透隧道状态与公网路由配置" },
  { name: "账户分析", desc: "权限：读取 · 首页用量统计监控" },
]

const ZONE_PERMS = [
  { name: "区域管理", desc: "权限：读取 / 编辑 · 域名列表、状态与添加新域名（必需）" },
  { name: "DNS 记录", desc: "权限：读取 / 编辑 · DNS 解析记录增删改与代理状态切换" },
  { name: "WAF 防火墙", desc: "权限：读取 / 编辑 · 自定义 WAF 防火墙安全规则" },
  { name: "路由映射", desc: "权限：读取 / 编辑 · 为域名绑定自定义 Worker 路由规则" },
  { name: "清除缓存", desc: "权限：清除 · 域名详情页的一键刷新 CDN 缓存" },
  { name: "区域分析", desc: "权限：读取 · 域名请求量、带宽、独立访客等图表统计" },
]

const RULES_PERMS = [
  { name: "动态重定向", desc: "权限：读取 / 编辑 · 单一重定向规则（301/302/307/308）" },
  { name: "转换规则", desc: "权限：读取 / 编辑 · URL 路径/查询改写、请求头与响应头改写" },
  { name: "源规则", desc: "权限：读取 / 编辑 · 回源端口修改（企业版可覆写主机名与 Host 头）" },
  { name: "配置规则", desc: "权限：读取 / 编辑 · 路径级覆写 SSL/TLS、安全级别、字体与防盗链" },
  { name: "响应压缩", desc: "权限：读取 / 编辑 · 配置 Brotli / Gzip / Zstandard 压缩算法优先级" },
  { name: "自定义错误", desc: "权限：读取 / 编辑 · 针对 4xx/5xx 错误返回自定义内容或模板（Pro 及以上）" },
]

export function SettingsView(): VirtualNode {
  const [apiToken, setApiToken] = useState("")
  const [accountId, setAccountId] = useState("")
  const [showToken, setShowToken] = useState(false)
  const [testing, setTesting] = useState(false)
  const [showPermGuide, setShowPermGuide] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<StatusType>("info")
  const [showClearConfirm, setShowClearConfirm] = useState(false)

  useEffect(() => {
    loadConfig().then(cfg => {
      if (cfg) {
        setApiToken(cfg.apiToken)
        setAccountId(cfg.accountId)
      }
    })
  }, [])

  async function persistCore(token: string, account: string) {
    const prev = await loadConfig()
    await saveConfig({
      apiToken: token,
      accountId: account,
      zoneId: prev?.zoneId,
      zoneName: prev?.zoneName,
    })
    invalidateResourceCache(undefined, { clearDisk: true })
  }

  async function handleSave() {
    if (!apiToken.trim() || !accountId.trim()) {
      hapticWarning()
      setStatusType("error")
      setStatus("API 令牌与账户 ID 不能为空")
      return
    }
    await persistCore(apiToken.trim(), accountId.trim())
    hapticSuccess()
    setStatusType("success")
    setStatus("配置已成功保存")
  }

  async function handleTest() {
    if (testing) return
    hapticSelect()
    setTesting(true)
    setStatusType("info")
    setStatus("正在测试 API 连接…")
    try {
      if (apiToken.trim() && accountId.trim()) {
        await persistCore(apiToken.trim(), accountId.trim())
      }
      const ok = await testConnection()
      if (ok) {
        hapticSuccess()
        setStatusType("success")
        setStatus("连接成功！凭证有效")
      } else {
        hapticWarning()
        setStatusType("error")
        setStatus("连接失败，请检查 API 令牌与账户 ID")
      }
    } finally {
      setTesting(false)
    }
  }

  async function performClear() {
    setShowClearConfirm(false)
    await deleteConfig()
    invalidateResourceCache(undefined, { clearDisk: true })
    hapticSuccess()
    setApiToken("")
    setAccountId("")
    setStatusType("info")
    setStatus("凭证已从本地清除")
  }

  const configured = Boolean(apiToken.trim() && accountId.trim())

  return (
    <List
      navigationTitle="设置"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      listSectionSpacing={14}
      safeAreaInset={{
        bottom: {
          spacing: 0,
          content: statusBar({ text: status, type: statusType, onDismiss: () => setStatus("") }),
        },
      }}
      confirmationDialog={{
        title: "确认清除本地凭证",
        titleVisibility: "visible",
        isPresented: showClearConfirm,
        onChanged: (v: boolean) => setShowClearConfirm(v),
        message: <Text>将抹除本地存储的 API 令牌与账户 ID，清除后需重新配置方可管理资源。</Text>,
        actions: (
          <>
            <Button title="清除" role="destructive" action={performClear} />
            <Button title="取消" role="cancel" action={() => setShowClearConfirm(false)} />
          </>
        ),
      }}
    >

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: configured ? "key.shield.fill" : "key.fill",
            color: configured ? BRAND : WARNING,
            subtitle: "Cloudflare API 访问配置",
            chips: [
              {
                text: configured ? "已配置本地凭证" : "未配置凭证",
                color: configured ? SUCCESS : WARNING,
              },
            ],
            ...(accountId.trim()
              ? { idLabel: "账户", idValue: shortId(accountId.trim(), 6) }
              : {}),
          })}
        </VStack>
      </Section>

      <Section header={<FormGroupHeader title="API 访问凭证" />}>
        <FormField
          label="API 令牌"
          value={apiToken}
          onChanged={setApiToken}
          prompt="输入 API 令牌"
          mono
          secure={!showToken}
          trailing={
            <Button
              action={() => {
                hapticSelect()
                setShowToken(prev => !prev)
              }}
              buttonStyle="borderless"
            >
              <HStack spacing={4} alignment="center">
                <Image
                  systemName={showToken ? "eye.slash" : "eye"}
                  font={12}
                  foregroundStyle={LINK}
                />
                <Text font={11} fontWeight="medium" foregroundStyle={LINK}>
                  {showToken ? "隐藏" : "显示"}
                </Text>
              </HStack>
            </Button>
          }
        />
        <FormField
          label="账户 ID"
          value={accountId}
          onChanged={setAccountId}
          prompt="32 位哈希字符串"
          mono
        />
      </Section>

      <Section header={<FormGroupHeader title="管理与操作" />}>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoListCard({
            systemName: "checkmark.circle.fill",
            color: SUCCESS,
            title: "保存配置",
            subtitle: "持久化凭证至本地安全容器",
            showChevron: true,
            onPress: () => void handleSave(),
          })}
        </VStack>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoListCard({
            systemName: "bolt.shield.fill",
            color: INFO,
            title: testing ? "正在测试连接…" : "测试 API 连接",
            subtitle: "验证凭证有效性与连通性",
            trailing: testing ? <LoadingIcon /> : undefined,
            showChevron: !testing,
            onPress: () => void handleTest(),
          })}
        </VStack>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoListCard({
            systemName: "trash",
            color: DANGER,
            title: "清除本地凭证",
            titleColor: DANGER,
            subtitle: "抹除本地存储的令牌与账户 ID",
            showChevron: false,
            onPress: () => {
              hapticWarning()
              setShowClearConfirm(true)
            },
          })}
        </VStack>
      </Section>

      <Section header={<FormGroupHeader title="API 令牌权限配置指南" />}>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            tone: "warning",
            title: "权限请按需赋予（最小权限原则）",
            systemName: "shield.lefthalf.filled",
            lines: [
              "请根据您实际需要使用的模块按需勾选权限。如果某功能仅用于浏览查看，仅给「读取」权限即可；若需创建、修改或删除，再给「编辑」权限。未使用的模块无需授权。",
            ],
          })}
        </VStack>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoListCard({
            systemName: showPermGuide ? "chevron.up.circle.fill" : "list.bullet.clipboard.fill",
            color: BRAND,
            title: showPermGuide ? "收起权限参考清单" : "展开完整权限参考清单",
            subtitle: "包含账户权限 9 项、区域权限 6 项与规则引擎 6 项",
            showChevron: false,
            trailing: (
              <Image
                systemName={showPermGuide ? "chevron.up" : "chevron.down"}
                font={12}
                foregroundStyle={TEXT_SECONDARY}
              />
            ),
            onPress: () => {
              hapticSelect()
              setShowPermGuide(prev => !prev)
            },
          })}
        </VStack>
      </Section>

      {showPermGuide ? (
        <>
          <Section header={<FormGroupHeader title="账户权限" />}>
            {ACCOUNT_PERMS.map((p, idx) => (
              <VStack key={idx} spacing={3} alignment="leading">
                <Text font={13} fontWeight="semibold">{p.name}</Text>
                <Text font={11} foregroundStyle="secondaryLabel">{p.desc}</Text>
              </VStack>
            ))}
          </Section>

          <Section header={<FormGroupHeader title="区域权限" />}>
            {ZONE_PERMS.map((p, idx) => (
              <VStack key={idx} spacing={3} alignment="leading">
                <Text font={13} fontWeight="semibold">{p.name}</Text>
                <Text font={11} foregroundStyle="secondaryLabel">{p.desc}</Text>
              </VStack>
            ))}
          </Section>

          <Section header={<FormGroupHeader title="规则引擎权限" />}>
            {RULES_PERMS.map((p, idx) => (
              <VStack key={idx} spacing={3} alignment="leading">
                <Text font={13} fontWeight="semibold">{p.name}</Text>
                <Text font={11} foregroundStyle="secondaryLabel">{p.desc}</Text>
              </VStack>
            ))}
          </Section>
        </>
      ) : null}

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            title: "获取途径说明",
            systemName: "key.fill",
            lines: [
              "1. API 令牌：登录 Cloudflare 控制台 → 右上角「我的个人资料」→「API 令牌」→「创建令牌」→ 选择「创建自定义令牌」。",
              "2. 账户 ID：在 Cloudflare 控制台首页右侧栏或任意 Worker / Pages 页面右侧栏即可复制 32 位哈希字符串。",
              "3. DNS 权限注意：DNS 解析记录管理需要「区域 → DNS」读写权限，账户级的 DNS 视图无法替代。",
              "4. 规则引擎注意：全部 6 类权限都在「区域资源」下拉菜单中，需为具体域名勾选，并确保同时具有「区域 → 读取」权限。",
            ],
          })}
        </VStack>
      </Section>
    </List>
  )
}
