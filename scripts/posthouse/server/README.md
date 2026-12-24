# Cloudflare Worker 邮件中转服务

国内邮箱由客户端本机直接加密连接 IMAP/SMTP；外网邮箱（如 Gmail、Outlook、iCloud）或需 SMTP 587 STARTTLS 升级的邮箱，可通过 Cloudflare Worker 中转代理收发。

```
server/
├── worker.js   可直接部署到 Cloudflare Workers 控制台的源码
└── README.md   部署与配置说明
```

## 部署步骤（控制台复制粘贴）

无需本地构建工具或安装依赖，直接复制 `worker.js` 源码即可部署：

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，进入 **Workers & Pages** → **Create** → **Create Worker**。
2. 确认新建的是 **Module Worker**（默认模板包含 `export default { ... }`）。
3. 点击 **Edit code**，清空默认代码，将本目录下的 [`worker.js`](worker.js) 全文复制粘贴进去，点击右上角 **Deploy**。
4. 进入该 Worker 的 **Settings** → **Variables and Secrets** → **Add**：
   - **Type**：选择 **Secret**
   - **Variable name**：填写 `AUTH_TOKEN`
   - **Value**：填写你自己生成的强随机令牌（例如 32 位以上随机字符串），保存并部署。
5. 若国内直接访问受阻，建议在 Worker 的 **Domains & Routes** 中绑定自定义域名。

> 注意：`worker.js` 使用 `export default` 与 `cloudflare:sockets` 的 Module Worker 语法。若粘贴到旧式 Service Worker（`addEventListener("fetch", ...)`）编辑器会报 `Unexpected token 'export'`，请新建或使用新版 Module Worker 编辑器。

## 客户端配置

1. 打开 **邮驿** → 账号管理 → **服务器与 AI 设置**。
2. **中转策略**：选择「自动」或「始终经 Worker」。
3. **Worker 地址**：填写部署好的 Worker URL（末尾不加 `/`）。
4. **访问令牌**：填写与上方 `AUTH_TOKEN` 一致的令牌。
5. 保存后添加邮箱并点击「测试连接」。

## HTTP 接口契约

所有端点均为 `POST`，请求头携带 `Authorization: Bearer <AUTH_TOKEN>`：

| 端点 | 用途 |
|------|------|
| `/v1/test` | 校验凭据并返回收件箱邮件数 |
| `/v1/folders` | 列出邮件文件夹 |
| `/v1/messages` | 分页拉取邮件摘要，支持关键字与未读过滤 |
| `/v1/message` | 获取单封邮件详情（含正文与附件） |
| `/v1/send` | 发送邮件 |
| `/v1/action` | 标记已读、星标、删除、移动 |

响应统一为 `{ ok: true, data }` 或 `{ ok: false, error, code? }`。

## 安全说明

- 邮箱账号与授权码/密码仅由客户端逐次请求携带，Worker 不落盘、不缓存任何凭据。
- `AUTH_TOKEN` 请务必使用 Secret 类型保存，不要直接硬编码进源码或公开分享。
- Worker 仅允许连接标准邮件端口（`143`、`993`、`465`、`587`）。
