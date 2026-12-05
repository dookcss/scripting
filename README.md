# Scripting 脚本合集

面向 iOS **Scripting** 应用的一组 `.scripting` 脚本包，覆盖云服务管理、邮箱收发、音乐播放与自动化运维。

所有包均可直接在 Scripting 中导入运行，无需额外依赖。

---

## 脚本列表

| 脚本 | 说明 | 大小 |
| :--- | :--- | ---: |
| [Cloudflare](cloudflare.scripting) | 通过 Cloudflare API 管理域名、流量分析、Workers、Pages、KV、R2、D1、路由、Secrets、Tunnel、DNS、WAF 与规则引擎 | 242 KB |
| [邮驿 Posthouse](posthouse.scripting) | 多邮箱账号管理。QQ、163/126、企业邮、新浪、阿里云、139 等国内邮箱本机加密直连收发；Gmail、Outlook 等可经 Cloudflare Worker 中转 | 210 KB |
| [青龙](qinglong.scripting) | 管理订阅、定时任务与环境变量 | 357 KB |
| [kuw 酷狗概念版](kuw.scripting) | 搜索歌曲、在线播放、歌词查看、每日签到领会员 | 160 KB |
| [红果](hongguo.scripting) | 短剧浏览与播放：推荐、热播榜、分类与标签筛选、关键词搜索、选集翻页、连播自动切集、播放历史与续播、内嵌播放与付费集本地解密、缓存管理 | 127 KB |
| [QQ音乐](qqmusic.scripting) | QQ 音乐第三方客户端：扫码登录、个性化首页推荐、歌单管理、多类目搜索、多档音质播放与歌词 | 270 KB |

---

## 安装

1. 下载所需的 `.scripting` 文件（点击上表链接，或直接访问本仓库 Raw 地址）。
2. 在文件 App 中点击该文件，选择用 **Scripting** 打开。
3. 首次运行按提示填写对应服务的凭据（如 Cloudflare API Token、邮箱授权码、青龙面板地址等），凭据仅保存在本机钥匙串。

单个脚本也可用 Raw 直连地址安装：

```
https://raw.githubusercontent.com/dookcss/scripting/main/<文件名>.scripting
```

---

## 源码

**所有 `.scripting` 包内均为明文源码**，未做压缩、加密或混淆，也不含编译产物。`.scripting` 本质上就是一个 zip 归档，解压即得完整的 TypeScript 源文件：

```sh
unzip cloudflare.scripting -d cloudflare
```

解压后可直接用任意文本编辑器查看、检索与修改，包括界面布局、请求逻辑与默认配置。修改完成后重新打包并保持扩展名为 `.scripting`，即可导入 Scripting 运行：

```sh
cd cloudflare && zip -r -9 ../cloudflare.scripting . -x '.*' && cd ..
```

代码公开透明，欢迎自行审阅、按需调整或二次开发。

---

## 目录结构

```
scripting/
├── cloudflare.scripting          Cloudflare 管理面板
├── posthouse.scripting           邮驿 · 多邮箱客户端
├── qinglong.scripting            青龙面板管理
├── kuw.scripting                 酷狗概念版
├── hongguo.scripting             红果短剧
├── qqmusic.scripting             QQ 音乐客户端
├── icons/                        脚本图标资源
│   ├── qinglong.png
│   └── qqmusic.png
└── sap/                          独立部署包
    └── sapserver-deploy.zip
```

### 图标

`icons/` 下的图片用于脚本列表图标，引用地址：

```
https://raw.githubusercontent.com/dookcss/scripting/main/icons/<图片名>
```

### sap/

`sap/sapserver-deploy.zip` 不属于 Scripting 脚本，是配套 `ipa-downloader` 的独立 Apple SAP 签名微服务部署包：基于 Unicorn 引擎模拟 CoreFP 例程，为登录请求生成 `X-Apple-ActionSignature` 签名。内含 FreeBSD amd64 预编译二进制、启动/停止/保活脚本与完整 Go 源码。部署方式见压缩包内的 `README.md`。

---

## 说明

- 本仓库仅存放脚本分发包与配套部署资源，各脚本功能依赖对应服务商的官方接口。
- 使用第三方服务的脚本时，请遵守该服务的使用条款；账号凭据由使用者自行保管。
- 脚本按现状提供，不对因使用造成的账号或数据损失负责。
