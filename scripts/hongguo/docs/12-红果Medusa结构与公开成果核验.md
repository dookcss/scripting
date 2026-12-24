# 12 · 红果 Medusa 结构与公开逆向成果的核验

> 前置：`lab6/11-签名头算法边界.md`（结论是「纯算法做不到」）
> 本轮结论：**那个结论需要修正**。公开社区已有 X-Medusa 的完整纯算法还原，且红果的
> 报文结构与之一致。剩下的不是「逆向 4.5MB OLLVM」，而是「提取红果自己的常量」。

---

## 一、我在 iPhone 侧做的四项实测

全部在本机完成，不依赖任何 Android 设备。

### 实测 1 · 用 lab4 的签名在 iPhone 上重放 → 成功

```
curl -X POST https://reading.snssdk.com<lab4 原始 path>
     -H "X-Helios: <lab4 值>" -H "X-Medusa: <lab4 值>"
     --data-binary @<lab4 原始 gzip body>
→ HTTP 200，9134 字节，响应 code:0，data 里是完整的剧集详情
```

样本采集于 `12:54`，重放于 `13:18`，**间隔 24 分钟仍有效**。

**推论（三条，都很重要）：**

1. **签名不绑 TLS 指纹**。iPhone 的系统 curl 直接跑通，没有 GREASE、没有 ALPN 定制、
   没有自研栈。之前那套 TLS 1.3 + h2 自研栈对这个接口不是必需的。
2. **签名不绑设备**。Android 设备 A 产出的签名，在 iPhone 上用同一 URL 重放成功。
3. **服务端只校验 (URL, gzip_body) ↔ (Helios, Medusa) 的一致性**，其余一概不管。

### 实测 2 · 路径前缀绕过 → 全部失败

无签名前提下试了 12 种变体，想绕开 `/novel/player/` 前缀校验：

| 变体 | 结果 |
|---|---|
| 原路径（对照） | 200，**0 字节** |
| `/novel//player/…` | 200，0 字节 |
| `/novel/./player/…` | 200，0 字节 |
| `/novel/x/../player/…` | 200，0 字节 |
| `/Novel/Player/…` | 404，144 字节 |
| `/reading/bookapi/../novel/player/…` | 404，18 字节 |
| `/reading/bookapi/x/../../novel/player/…` | 404，18 字节 |
| `/novel/player;/x/…` | 404，18 字节 |
| `/novel%2fplayer/…` | 200，0 字节 |
| 尾加 `/` | 200，0 字节 |
| `/reading/bookapi/multi_video_detail/…` | 404，18 字节 |
| `/multi_video_detail/…` | 404，144 字节 |

网关对 `/novel/player/` 是**路径归一化之后**做前缀判定，绕过不可行。

### 实测 3 · Medusa 任意字节改动 → 全部失效

| 改动 | 结果 |
|---|---|
| 前 20 字节整体换成抖音的 fixed20 | 200，**0 字节** |
| 只改第 0 字节（0x33→0x34） | 200，0 字节 |
| 改 var2 两字节（[20..21]） | 200，0 字节 |
| 改 body 最后一字节 | 200，0 字节 |

**Medusa 是全字节参与校验的签名**，不是「头部元数据 + 尾部签名」的组合。

### 实测 4 · 红果 Medusa 解码后的结构

11 条同 URL 同 body 的样本，base64 解码后逐字节比对：

```
总长 915 / 916 / 924 / 925 字节（随加密主体长度浮动）
```

```
偏移     长度    11 条样本的变化情况
[0..19]  20B    15 个字节完全固定，5 个字节各有 3 种取值
[20..21] 2B     11 条全不同（随机）
[22..23] 2B     恒为 00 01
[24]     1B     11 条全不同
[25..]   890B   加密主体
```

`[0..19]` 的细节（位置 → 取值集合）：

```
0  → {0x32, 0x33, 0x3d}
1  → 0x84   2 → 0xd9   3 → 0x6a
4  → {0x15, 0x1a, 0x1b}
5  → 0xcf   6 → 0x96   7 → 0xa0
8  → {0x71, 0x7e, 0x7f}
9  → 0xf1  10 → 0xd4  11 → 0x29
12 → {0x07, 0x08, 0x09}
13 → 0x31  14 → 0x77  15 → 0x46
16 → {0x14, 0x15, 0x1a}
17 → 0xe9  18 → 0x15  19 → 0x3c
```

注意 `[1..3] = 84 d9 6a`，小端读 = `0x6AD984`，正是 X-Khronos `1792640054`（`0x6AD984F6`）
的低 3 字节。也就是说 **20 字节是按 5 组 `[1 字节][3 字节]` 组织的**，第 0 组的 3 字节就是时间戳。

---

## 二、公开社区已有的成果

### 2.1 看雪《AI 逆向某视频签名算法 X-Medusa 全过程》（2026-05）

链接：https://bbs.kanxue.com/thread-291105.htm

作者把 **X-Medusa 的主路径完整还原成了纯 Python**，验证标准是「同一次 native 运行下，
Python 输出与 native 输出逐字节一致」（`src_a_match=True x_medusa_match=True`）。

帖子附件（需登录）：

| 文件 | 大小 | 价值 |
|---|---|---|
| `medusa_pure_x_medusa.py` | 4.64KB | **纯算法命令行实现** |
| `medusa_lift_blocks.py` | 63.96KB | 各局部块的 lift |
| `medusa_reverse_walkthrough.md` | 20KB | 逐步还原过程 |
| `medusa_re_notes.md` | 35KB | 逆向笔记 |
| `libmetasec_ml.fully_deobf.so` | 2.32MB | 脱壳样本 |
| `中间生成文件.zip` | 133.92KB | 中间态样本 |

### 2.2 关键结构（与我实测的红果报文完全对应）

```
packet = fixed20 || var2 || 00 || 01 || body_first || body
X-Medusa = base64(packet)
```

| 字段 | 抖音 | 红果（我实测） | 对应 |
|---|---|---|---|
| fixed20 | `c312f41237faabe817c5282916383c6297dd950a` | `3284d96a1acf96a07ef1d4290831774615e9153c` 等 3 组 | ✓ 同为 20 字节 |
| var2 | 2 字节 | 2 字节，11 条全不同 | ✓ |
| flags | `00 01` | `00 01` | ✓ 完全相同 |
| body_first | 1 字节 | 1 字节 | ✓ |
| body | 变长 | 890 字节 | ✓ |

**这是本轮最有价值的一条证据**：两边的报文结构逐字段对齐，说明红果和抖音用的是
**同一代 metasec SDK**，算法骨架可以直接复用。

### 2.3 算法骨架（文章已公开的部分）

```
1. src_a  = protobuf 明文（URL query 的 SM3 前 6 字节、设备信息、时间、pid 等）
2. d71bc_key = SM3(sign_key || uint32_le(rand_b) || sign_key)
3. d71bc_out = block_d71bc_encode(src_a, d71bc_key)      // 自定义字节状态机
4. reverse_src = 8 个零字节 || d71bc_out
5. first_intermediate = reverse_xor(reverse_src, key4)   // dst[i] = src[n-1-i] ^ key4[i&3]
6. second_buffer = 0xa6 || seed8 || first_intermediate || tail2
7. aes32 = medusa_aes_like_transform32(extract31(second_buffer), material16)
8. packet = fixed20 || tail2 || 00 01 || aes32[31] || patch(second_buffer)
```

已知常量（**抖音的，红果未必相同**）：

```
sign_key_b64 = rBrarpWnr5SlEUqzs6l92ABQqgo5MUxAUoyuyVJWwow=
material16   = d31e3718288a1027baab59f146a09a9c
iv16         = ea180a0336ed352fcd24e4d50018ae54
```

已知动态输入（纯算法实现里可以自己生成，服务端不校验具体值）：

```
rand@0x18c788  → top.f3 = zigzag32(rand)
rand@0x18e408  → d71bc_key 的种子 + tail2 + reverse_key4
rand@0x18ec30  → seed8 = uint32_le(rand) || 013a0b00
pid、X-Khronos 秒、当前毫秒
f24 的设备 UUID（xorshift128+ 派生，可固定）
```

### 2.4 尚未覆盖的部分

**文章只讲了 X-Medusa，没讲 X-Helios。**

红果的 Helios 是 36 字节（48 字符 base64），lab5 确认它是硬性必需的两个头之一。
它的算法目前没有任何公开还原。

---

## 三、结论

| 判断 | 依据 |
|---|---|
| lab6 的「纯算法做不到」**过于悲观** | 公开社区已把 Medusa 主路径还原成纯 Python |
| 红果与抖音**同代 SDK、同报文结构** | 我实测的 5 个字段逐一对齐 |
| 剩下的工作**不是逆向 4.5MB OLLVM** | 而是「提取红果的常量 + 补 Helios」 |
| 自研 TLS/h2 栈**对这个接口不是必需的** | iPhone 系统 curl 直接重放成功 |
| 路径绕过**不可行** | 12 种变体全部失败 |

**下一步的最短路径**：

1. 拿到 `medusa_pure_x_medusa.py`（看雪附件，需登录）
2. 把它的常量换成红果的（从红果 `libmetasec_ml.so` 里提取）
3. 用红果真实样本做逐字节对照
4. 补 X-Helios
5. 移植成纯 TS

其中第 2 步和第 4 步需要 Android 侧的 so 与设备，是第七轮需求的主体。
