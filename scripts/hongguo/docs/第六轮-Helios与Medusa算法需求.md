# 第六轮：X-Helios 与 X-Medusa 的纯算法复刻

> 前置：`lab5/FINAL-REPORT.txt`（删头实验结论）。
> 目标：拿到这两个头的算法，让我方在 **Scripting 内用纯 TypeScript 独立算出**，
> 不依赖任何外部设备、进程、库或网络服务。

---

## 一、最终形态（先明确，后面所有交付都按这个来）

最终产物是一段 TypeScript 函数，跑在 iOS 的 Scripting 运行时里：

```ts
// 输入：请求上下文
// 输出：两个头的字符串值
export function buildHelios(input: HeliosInput): string
export function buildMedusa(input: MedusaInput): string
```

**允许使用**：`Uint8Array`、`DataView`、`BigInt`、`Math`、字符串运算、手写 MD5/SHA/AES/CRC 等纯算法。

**不能使用**（这些一律视为「外物」，方案作废）：

- Android 手机、LSPosed、任何转发或代理
- `.so` / `.dylib` / `dlopen` / JNI / FFI
- WebAssembly、WebView、`evaluateJavaScript`
- 外部 HTTP 服务、局域网、自建服务器
- 需要编译的原生代码（iOS 上没有编译器）

判断标准很简单：**断网、只有一台 iPhone、只有 Scripting App，也必须能算出结果。**

---

## 二、现状（lab5 已确认的事实）

删头实验（native 层删、真实域名）结论：

| 头 | 删掉后 |
| --- | --- |
| `X-Helios` | **30 次全空** → 必需 |
| `X-Medusa` | **10 次全空** → 必需 |
| `X-Gorgon` / `X-Khronos` | 9 次成功 → 可通过 |
| `X-Argus` / `X-Ladon` / `x-tt-trace-id` / `User-Agent` | 可通过 |

最小可用集合（实测返回 105175 字节）：

```
Content-Type, Content-Encoding, X-Gorgon, X-Helios, X-Khronos, X-Medusa
```

**所以只需攻克 `X-Helios` 与 `X-Medusa` 两个算法**，Gorgon 不必再逆。

已知形态：

| 头 | 长度 | 形态 | 是否每次变 |
| --- | --- | --- | --- |
| `X-Helios` | 48 字符 | Base64（解码 36 字节） | 每次变 |
| `X-Medusa` | 1220–1236 字符 | Base64 | 每次变 |

样本（lab4 同一次播放，时间 1792640054）：

```
X-Helios: HqoGTwvV1R6xX7CcWCRrcCPavlSzNMmuiqHAnUDZg0hdJvlK
X-Medusa: M4TZahvPlqB/8dQpCTF3RhTpFTxBeAABRsoBZ4MbgeANWIm3i96gi5eGk9LwcmnUTeAwxU3Kg9eJDBZnGXAp8f/BW1hDH2lvzWVCdwjhKSnXvs2Tgstf1vcBPTHSah9D+9295H7M1b9T0AwDUqB9Kg6WXTEX+n3AOb9aaLZyT80GeYAu7LE6YLbt3sPA7CVXw9Pj05D/UDwcqi6yOdPtzYEbXvGNQ0JgWk423CZrQ57ER8XnYKXzq/7u5lIMsjXGHVSg7LHyrXRqm8vJyhGUOvjzhEf8bc2DV1S0otYdfC5quwDUex0enDprxKidfRMeqmaGeDwD586TqD9bhDDO4XpI5cMgzRqB0KvMCjkhmGHAN+mnkueTP7dUrtEovo63eDeGmokyCGnl9+BZ
```

---

## 三、需要的交付物（按优先级）

### 交付 1：算法的完整描述（最重要）

形式任选，但必须**足够我逐行写成 TS**：

- **C / Rust 源码**（最理想）—— 只要不依赖系统调用、不依赖第三方库，我可以直接翻译
- **反编译伪代码** —— 注明函数地址、是否 OLLVM、常量表从哪取
- **逐步文字描述** —— 输入怎么拼、每步做什么运算、常量是多少、输出怎么编码

必须回答的四个问题：

1. **输入是什么**：哪些字段参与计算（时间、URL、body、device_id、iid、随机数、计数器…），各自的编码方式（原文 / UTF-8 / hex / 小端）
2. **有没有随机性**：如果有，随机数从哪来、占几个字节、在输出里的位置
3. **有没有状态**：是否依赖上一次请求的结果（计数器、会话、缓存的密钥）
4. **密钥/常量表**：如果用了固定密钥或 S 盒，请给完整 hex

### 交付 2：控制变量样本（至少 20 组）

格式：一行一组，字段如下：

```
采集时刻(ms) | URL(完整含 query) | body 原始字节的 base64 | X-Helios | X-Medusa
```

分组要求（每组 3–5 条）：

- **A 组**：同一 URL、同一 body，间隔 1 秒连发 5 次 → 看时间/随机性
- **B 组**：同一秒内，换 3 个不同 video_id → 看是否与 body 绑定
- **C 组**：同一秒内，改 query 里的 `_rticket` → 看是否与 URL 绑定
- **D 组**：杀掉 App 重启后再发（`iid`/`device_id` 不变）→ 看是否有跨进程状态
- **E 组**：同一条请求重复发 3 次，不改任何东西 → 看是否纯函数

### 交付 3：设备参数清单（如果算法依赖设备信息）

如果算法里用到了设备字段，请列出**具体字段名与取值**（例如 `device_id`、`iid`、`cdid`、`openudid`、`rom_version`、`resolution`…），
并说明这些字段在算法中的**拼接顺序与分隔符**。

我这边会用同一套常量写死在代码里，所以取值必须准确。

---

## 四、验收标准（我方自测，不依赖对方）

拿到算法后，我会按这个顺序验证，任一步失败都会回头找对方：

1. **离线单测**：用对方给的样本，输入同样的参数，输出逐字节比对；
2. **重放测试**：用算出来的头 + 自研 TLS/HTTP2，请求 `player` 接口，看是否返回 `code:0`；
3. **稳定性**：连续 10 次不同剧集请求，全部成功；
4. **时间边界**：改系统时间 ±5 分钟，确认是否有时效限制（若有时效，需要对方说明窗口大小）。

这四步全部在 iPhone 上、只用 Scripting 完成，不需要 Android 参与。

---

## 五、明确不需要的东西

- 不需要整包 `libsscronet.so`
- 不需要 wasm、不需要 WebView 桥接
- 不需要 `X-Gorgon` 的算法（lab5 已证可通过）
- 不需要 `X-Argus` / `X-Ladon` / `x-tt-trace-id` 的算法
- 不需要任何形式的代理、转发、局域网服务

---

## 六、如果算法确实无法用纯代码表达

只有一种情况可以例外：算法里包含了**必须由真实硬件产生**的值（例如安全芯片密钥、指纹传感器数据）。
真出现这种情况，请明确指出是哪个字段、为什么无法用常量替代 —— 我们再讨论降级方案。
否则，一律按「纯算法」交付。
