# 第四轮：native 层请求头差异

> 前置：`07` / `08` / `09`。
> 本轮我方已完成自研传输层，结论需要修正 08 号的机制判断。

---

## 一、我方已实现并验证的部分

iOS 端自研的传输栈已经跑通，不再依赖任何系统 TLS 实现：

| 模块 | 内容 | 验证 |
| --- | --- | --- |
| `core/tlsCrypto.ts` | SHA-256 / HMAC / HKDF / AES-128-GCM / X25519 | 官方向量 14 项全过 |
| `core/tls.ts` | TLS 1.3 客户端（BoringSSL 形 ClientHello：GREASE / ALPS / 扩展顺序）+ PSK 会话恢复 | 握手成功，服务端 Finished 校验通过 |
| `core/h2.ts` | HTTP/2 帧层 + HPACK（编码字面量 / 解码含 Huffman） | 多流并发正常 |

实测结果（同一连接、同一 TLS 会话）：

| 请求 | 结果 |
| --- | --- |
| `GET /reading/bookapi/search/cue/v/` | **200 / 1677 字节真实 JSON** |
| `GET /reading/bookapi/search/cue/v/`（同连接第二条流） | **200 / 1677 字节** |
| `POST /novel/player/multi_video_model/preload/v1` | **200 / 0 字节** |
| `POST /novel/player/multi_video_detail/preload/v1` | **200 / 0 字节** |

已经排除的变量（都试过，仍然 0 字节）：

- 补齐 08 号报告的 14 个请求头（`x-reading-request` / `lc` / `x-vc-bdturing-sdk-version` / `x-ttnet-bypass-to` / `passport-sdk-version` …）
- 带上 08 号报告里的完整设备 Cookie（含 `odin_tt` / `ttreq` / `install_id`）
- 用 `NewSessionTicket` 做 PSK 会话恢复后再发（服务端确实接受了票据，握手成功）
- 换 host、换流序、换请求头顺序

**结论：`/novel/player/*` 的判定既不在 TLS 层，也不在 Java 层可见的请求头里。**

---

## 二、08 号报告的机制判断需要修正

08 号写「同进程 okhttp 空、cronet 通 → 只认 cronet 连接指纹」。
但那条 okhttp 实验本身是**假阴性**（报告自己也承认，第 1 版走了 okhttp 且 STUB 未配对）。

现在的证据是：

- 我方自研 TLS（非 cronet、非 okhttp）+ h2 能正常拿到 `bookapi` 数据 → **连接层不是 player 的门槛**
- 同一连接上 `bookapi` 通、`player` 空 → **门槛在 `/novel/player/` 前缀的请求校验上**

既然 Java 层可见的头全部可以删（08 实验 1）、Cookie 可以不带，
那么剩下的唯一可能位置就是：**TTNet native 层在编码 HEADERS 时自动注入的头**。
这类头不会出现在 Java 层的 `CronetHttpURLConnection` 上，08 号 hook Java 层自然看不到。

---

## 三、本轮需要的资料（就一件事）

### 3.1 App 实际发出的 h2 HEADERS 帧（player 与 bookapi 各一份）

需要**解码后的完整 header 列表**（顺序保持原样），来源必须是 native 层真正写进 h2 的那一份：

**player 请求**：`/novel/player/multi_video_model/preload/v1`
**对照请求**：任意一个能正常返回数据的接口，例如 `/reading/bookapi/search/cue/v/`

交付格式：

```
=== player HEADERS（stream 1）===
:method: POST
:scheme: https
:authority: reading.snssdk.com
:path: /novel/player/multi_video_model/preload/v1?...
user-agent: ...
...（全部，逐行）

=== bookapi HEADERS（stream 3）===
...（全部，逐行）
```

重点是**两份的差集** —— player 多出来哪些头，那就是门槛所在。

### 3.2 实现路径（任选其一）

1. **SSLKEYLOGFILE**：TTNet 的 cronet 若支持，设置环境变量后抓包用 Wireshark 解出 h2；
2. **hook BoringSSL 的写出口**：在 `SSL_write` / `SSL_write_ex` 处 dump 明文（此时已是 h2 帧，HEADERS 的 payload 就是 HPACK 块，可用任何 HPACK 解码器还原）；
3. **hook TTNet 的 h2 编码层**：若 Java 层有 `Headers` 构造点，在其上游（native 回调）dump；
4. **退而求其次**：hook `SSL_write` 只 dump 出 HPACK 块 hex，我方用现成解码器还原。

> 我方已有完整的 HPACK 解码器（含 Huffman），拿到 hex 就能解，不必对方实现解码。

### 3.3 如果拿不到 native 层

备选方案：把 App 的 `CronetEngine` 换成一个「记录所有 header 的包装」再发一次 player 请求。
若 TTNet 的注入发生在 Java 层之上（即 native 不注入），那么包装就能看到全部头。

---

## 四、如果最后确认是 native 注入的设备头

那就要看注入的是哪一类：

- **静态字符串类**（如固定 UA 片段、`x-tt-store-region`）：可直接复刻
- **设备指纹签名类**（如 `x-argus`、`x-bdturing` 的 sign）：需要算法，我方可以在 TS 里实现纯算法部分
- **依赖 so 的 native 计算**：需要对方提供可移植的算法描述

请一并说明该头的**取值是否每次变化**、**是否与 body/路径相关**，这决定了复刻难度。
