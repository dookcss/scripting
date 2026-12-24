# 第七轮 · 红果 X-Helios / X-Medusa 常量提取与纯算法落地

> 前置：`docs/12-红果Medusa结构与公开成果核验.md`
> 本轮目标变了：**不再要求「从零逆向 4.5MB OLLVM」，而是「按已公开的骨架，把红果的参数填进去」。**

---

## 一、最终形态（硬约束，先看这一节）

交付的终点是**两个纯 TypeScript 函数**，跑在 iPhone 的 Scripting App 里：

```ts
buildHelios(input: { url: string; body: Uint8Array; khronos: number }): string
buildMedusa(input: { url: string; body: Uint8Array; khronos: number }): string
```

允许使用：`Uint8Array` / `DataView` / `BigInt` / `Math` / 手写的 SM3、MD5、CRC32、AES 变体、base64。

**禁止**（出现任何一条即判定本轮失败）：

- Android 设备、LSPosed、Frida、代理转发
- `.so` / `.dylib` / `dlopen` / JNI / FFI / unidbg
- WebAssembly / WebView / `evaluateJavaScript`
- 外部 HTTP 服务、局域网、自建服务器、任何「签名服务」
- 需要编译的原生代码

**判断标准只有一句**：断网、只有一台 iPhone、只有 Scripting App，也必须能算出结果。

运行时不允许依赖的输入（这三项在纯算法实现里自己生成即可，服务端不校验具体值）：

- `rand@0x18c788` / `rand@0x18e408` / `rand@0x18ec30`
- `pid`
- 设备 UUID（可固定成常量）

---

## 二、已经确认的事实（不用再验）

### 2.1 服务端只校验 (URL, gzip_body) ↔ (Helios, Medusa) 的一致性

我方在 iPhone 上实测：

| 实验 | 结果 |
|---|---|
| 用 Android 采集的签名在 iPhone 上重放 | HTTP 200，9134 字节，`code:0` |
| 采集后 24 分钟重放 | 仍然成功 |
| 只改 Medusa 第 0 字节 | 0 字节 |
| 只改 Medusa body 最后一字节 | 0 字节 |
| 改 URL 任一 query 参数 | 0 字节 |
| 相同 JSON 重新 gzip | 0 字节 |

**签名不绑 TLS 指纹、不绑设备、无时效。** 只需要算对。

### 2.2 红果的 Medusa 报文结构与抖音同代

```
packet = fixed20(20B) || var2(2B) || 00 01 || body_first(1B) || body
```

红果实测：`[1..3] = 84 d9 6a` 小端 = `0x6AD984`，等于 X-Khronos `1792640054` 的低 3 字节。
`[22..23]` 恒为 `00 01`。与抖音文章的 `fixed20 || var2 || 00 || 01 || body_first || body` 逐字段对齐。

### 2.3 公开的算法骨架（看雪 291105，2026-05）

```
src_a        = protobuf 明文
d71bc_key    = SM3(sign_key || uint32_le(rand_b) || sign_key)
d71bc_out    = block_d71bc_encode(src_a, d71bc_key)     // 自定义字节状态机
reverse_src  = 8 × 0x00 || d71bc_out
intermediate = reverse_xor(reverse_src, key4)           // dst[i] = src[n-1-i] ^ key4[i&3]
key4         = 由 tail2 派生的 4 字节循环异或密钥
second_buf   = 0xa6 || seed8 || intermediate || tail2
seed8        = uint32_le(rand_c) || 01 3a 0b 00
aes32        = medusa_aes_like_transform32(extract31(second_buf), material16)
packet       = fixed20 || tail2 || 00 01 || aes32[31] || patch(second_buf)
```

抖音的常量（**红果大概率不同，需要提取**）：

```
sign_key_b64 = rBrarpWnr5SlEUqzs6l92ABQqgo5MUxAUoyuyVJWwow=
material16   = d31e3718288a1027baab59f146a09a9c
iv16         = ea180a0336ed352fcd24e4d50018ae54
```

---

## 三、本轮要交付的东西

按优先级排序，**第 1 项和第 2 项是阻塞项**。

### 交付 1 · 红果的 X-Medusa 常量表（阻塞）

从红果的 `libmetasec_ml.so` 里取，逐项给出 hex：

| # | 常量 | 长度 | 说明 |
|---|---|---|---|
| 1 | `sign_key` | 32B | 抖音是 44 字符 base64，红果的可能也是明文 base64 字符串，**先在 so 里搜 base64 形态的 44 字符串** |
| 2 | `material16` | 16B | AES-like 的轮密钥材料 |
| 3 | `iv16` | 16B | CBC-like 链的初始向量 |
| 4 | 自定义 S-box | 256B | 不是标准 AES S-box |
| 5 | state permutation | 16 个下标 | ShiftRows 的变体 |
| 6 | round-key byte order | 16 个下标 | 轮密钥取字节的顺序 |
| 7 | round 数 | 1B | |
| 8 | bit-slice 提取/回填映射 | 8 条 bit 映射 + 31 个 word 的掩码 | 文章给了抖音的，需确认红果是否相同 |
| 9 | `fixed20` 的三组取值 | 3 × 20B | 我方实测红果有 3 组：`3284d96a1acf96a07ef1d4290831774615e9153c` / `3384d96a1bcf96a07ff1d4290931774614e9153c` / `3d84d96a15cf96a071f1d429073177461ae9153c`，需确认生成规则（是否随机选） |

**如果第 1 项在 so 里是明文 base64，直接抄下来就行，不用逆向。**

### 交付 2 · X-Helios 的算法（阻塞，最大风险）

文章**没有覆盖 Helios**。红果的 Helios 是 36 字节（48 字符 base64），lab5 确认必需。

需要回答：

1. 36 字节怎么构成？是 `4B 头 + 32B SM3`，还是 `32B + 4B`，还是别的切分？
2. 输入是什么？（URL？body？Medusa 的中间值？三者组合？）
3. 是否与 Medusa 共享密钥？
4. 有无随机性？

**如果 Helios 也走 metasec 的 VM，请用与 Medusa 相同的「动态 trace + 局部 lift」方法还原。**

> 提示：抖音样本里 Helios 也是 36 字节，说明结构与红果一致。可以先在抖音样本上验证，
> 再套红果的常量。

### 交付 3 · src_a 的 protobuf 字段模板

给出红果的完整字段表（字段号、类型、取值来源）：

| 字段 | 抖音的取值 | 红果需要给出 |
|---|---|---|
| f1 | 16 字节 `f7e85ffad7d7dc3bd62ac87057cf6118` | 红果的值，以及它是不是 body 的哈希 |
| f2 | varint 6 | |
| f3 | `zigzag32(rand_a)` | 确认 |
| f4 | string `"3019"` | 红果的 aid / app id |
| f6 | string `"1611921764"` | |
| f7 | string `"29.3.0"` | **红果的 version_name** |
| f8 | string `"v04.05.05-ml-android"` | **红果的 SDK 版本串** |
| f9 | varint `0x80a0a00` | |
| f10 | 8 个零字节 | |
| f12 | varint `0xd3e825e8` | |
| f13 | 20 字节 `ea24463898fd615efc1982685c362167a1a349ba` | 红果的值，来源是什么 |
| f14 | `SM3(URL query)[0:6]` | 已确认是 query（不含 path、不含问号） |
| f15 | 嵌套 message | 完整字段表 |
| f20 | string `"none"` | |
| f21 | varint 738 | |
| f23 | 设备/时间环境 message | **完整字段表**，含 `f7 = zigzag32(getpid())`、`f23.12.f28 = zigzag64(khronos*1000)`、`f23.12.f40 = zigzag64(epoch_ms)` |
| f24 | JSON 字符串 | **完整模板**，含 `kd` 常量（抖音是 694367）、`cmr`/`cmr2`（16777216）、`un_h`/`vpn`/`dyn`/`do`/`tk` |

**关键**：body 绑定在哪？抖音的 f1 是 16 字节，很可能是 body 的哈希。
我方实测「相同 JSON 重新 gzip 就失效」，说明绑定的是 **gzip 后的原始字节**。请确认是哪个字段承载。

### 交付 4 · 20 组控制变量样本（用于我方离线比对）

每组给：

```json
{
  "url_query": "klink_egdi=...&iid=...&device_id=...&_rticket=...",
  "body_gzip_hex": "...",
  "khronos": 1792640054,
  "helios": "...",
  "medusa": "...",
  "rand_a": "0x...",
  "rand_b": "0x...",
  "rand_c": "0x...",
  "pid": 12345,
  "epoch_ms": 1792640054123,
  "src_a_hex": "...",
  "d71bc_key_hex": "...",
  "d71bc_out_hex": "...",
  "intermediate_hex": "...",
  "second_buf_hex": "...",
  "aes32_hex": "..."
}
```

要求：

- A：同一请求间隔 1 秒连发 5 次
- B：同一秒换 series_id 3 次
- C：同一 URL 改 `_rticket` 2 次
- D：杀进程重启后 2 次
- E：完全原样重复 3 次

**中间值比最终结果更有价值**——有了 `src_a_hex` 和 `d71bc_key_hex`，我可以逐段定位差异，
不用靠猜。

### 交付 5 · 纯 Python 参考实现（能跑出红果结果）

不要只给描述。给一个**能跑**的 Python 脚本：

```sh
python3 hongguo_medusa.py --query "..." --body-hex "..." --khronos 1792640054
# 输出：X-Helios: ...
#       X-Medusa: ...
```

并且用交付 4 的样本做自检，打印 `match=True/False`。

> 如果能拿到看雪附件 `medusa_pure_x_medusa.py`（4.64KB），直接改常量是最快的，
> 不用重新 lift。

---

## 四、方法指引（避免重走弯路）

文章作者踩过的坑，直接列出来：

1. **不要纯静态反编译**。VM 是 MIPS-like 但不是标准 MIPS，`r0` 不是硬编码零，
   R-type 的目标寄存器编码也有差异。
2. **先定 VM 执行边界**：`VM interpreter entry: lib+0x445b8`、`Medusa bytecode call: lib+0xd8978`、
   `VM bytecode entry: base+0x18bdd0`。红果的偏移会不同，但定位方法一样：从 header 插入点往前倒推。
3. **每个局部块都用「同一次 native run 的输入输出」做逐字节对照**，不要靠肉眼读伪代码。
4. **三个 rand 不会被 `--lock-time` 固定**，必须显式 hook 随机源。
5. **`f23.12.f40` 是当前毫秒**，即使锁了 URL 的 ts，它也会变。

---

## 五、验收标准

拿到交付物后，我这边会做四步自测，全部在 iPhone 上完成：

| 步骤 | 判据 |
|---|---|
| 1. 离线单测 | 用交付 4 的样本，TS 输出与 Python 输出逐字节一致 |
| 2. 重放验证 | 用 TS 算出的头请求红果，返回 `code:0` 且字节数 > 1000 |
| 3. 换剧验证 | 连续 10 部不同剧集，全部 `code:0` |
| 4. 时效验证 | 改 khronos ±5 分钟，仍成功（说明无时效校验） |

四步全过，才算算法落地。

---

## 六、明确不需要的东西

- 不需要整包 `.so`
- 不需要 WebAssembly / WebView / wasm 里的 ELF 加载器
- 不需要 X-Gorgon / X-Argus / X-Ladon / X-Khronos 的算法（lab5 已证明可删）
- 不需要任何代理、转发、局域网服务
- 不需要「设备侧签名服务」

唯一例外：如果某个字段的值**必须由真实硬件产生**（安全芯片、指纹传感器、Key Attestation），
请明确指出是哪个字段，我们再单独讨论怎么处理。
