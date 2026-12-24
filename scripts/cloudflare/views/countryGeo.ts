export interface CountryGeo {
  code: string
  name: string
  latitude: number
  longitude: number
}

const RAW_TABLE = `
CN 中国 35.9,104.2
HK 中国香港 22.3,114.2
TW 中国台湾 23.7,121.0
MO 中国澳门 22.2,113.5
US 美国 39.8,-98.6
CA 加拿大 56.1,-106.3
MX 墨西哥 23.6,-102.6
BR 巴西 -14.2,-51.9
AR 阿根廷 -38.4,-63.6
CL 智利 -35.7,-71.5
PE 秘鲁 -9.2,-75.0
CO 哥伦比亚 4.6,-74.3
VE 委内瑞拉 6.4,-66.6
EC 厄瓜多尔 -1.8,-78.2
BO 玻利维亚 -16.3,-63.6
PY 巴拉圭 -23.4,-58.4
UY 乌拉圭 -32.5,-55.8
GB 英国 55.4,-3.4
IE 爱尔兰 53.1,-8.2
FR 法国 46.6,2.2
DE 德国 51.2,10.4
NL 荷兰 52.1,5.3
BE 比利时 50.5,4.5
LU 卢森堡 49.8,6.1
CH 瑞士 46.8,8.2
AT 奥地利 47.5,14.6
IT 意大利 41.9,12.6
ES 西班牙 40.5,-3.7
PT 葡萄牙 39.4,-8.2
PL 波兰 51.9,19.1
CZ 捷克 49.8,15.5
SK 斯洛伐克 48.7,19.7
HU 匈牙利 47.2,19.5
RO 罗马尼亚 45.9,25.0
BG 保加利亚 42.7,25.5
GR 希腊 39.1,21.8
HR 克罗地亚 45.1,15.2
SI 斯洛文尼亚 46.2,15.0
RS 塞尔维亚 44.0,21.0
BA 波黑 43.9,17.7
ME 黑山 42.7,19.4
MK 北马其顿 41.6,21.7
AL 阿尔巴尼亚 41.2,20.2
SE 瑞典 60.1,18.6
NO 挪威 60.5,8.5
DK 丹麦 56.3,9.5
FI 芬兰 61.9,25.7
IS 冰岛 65.0,-18.6
EE 爱沙尼亚 58.6,25.0
LV 拉脱维亚 56.9,24.6
LT 立陶宛 55.2,23.9
BY 白俄罗斯 53.7,27.9
UA 乌克兰 48.4,31.2
MD 摩尔多瓦 47.4,28.4
RU 俄罗斯 61.5,60.0
GE 格鲁吉亚 42.3,43.4
AM 亚美尼亚 40.1,45.0
AZ 阿塞拜疆 40.1,47.6
TR 土耳其 38.9,35.2
IL 以色列 31.0,34.9
SA 沙特阿拉伯 23.9,45.1
AE 阿联酋 23.4,53.8
QA 卡塔尔 25.4,51.2
KW 科威特 29.3,47.5
BH 巴林 26.0,50.5
OM 阿曼 21.5,55.9
YE 也门 15.6,48.5
JO 约旦 30.6,36.2
LB 黎巴嫩 33.9,35.9
SY 叙利亚 34.8,39.0
IQ 伊拉克 33.2,43.7
IR 伊朗 32.4,53.7
AF 阿富汗 33.9,67.7
PK 巴基斯坦 30.4,69.3
IN 印度 20.6,79.0
BD 孟加拉国 23.7,90.4
LK 斯里兰卡 7.9,80.8
NP 尼泊尔 28.4,84.1
BT 不丹 27.5,90.4
MM 缅甸 21.9,95.9
TH 泰国 15.9,101.0
VN 越南 14.1,108.3
LA 老挝 19.9,102.5
KH 柬埔寨 12.6,104.9
MY 马来西亚 4.2,101.9
SG 新加坡 1.35,103.8
ID 印度尼西亚 -0.8,113.9
PH 菲律宾 12.9,121.8
BN 文莱 4.5,114.7
MN 蒙古 46.9,103.8
KR 韩国 35.9,127.8
JP 日本 36.2,138.3
AU 澳大利亚 -25.3,133.8
NZ 新西兰 -40.9,174.9
FJ 斐济 -17.7,178.1
PG 巴布亚新几内亚 -6.3,143.9
EG 埃及 26.8,30.8
MA 摩洛哥 31.8,-7.1
DZ 阿尔及利亚 28.0,1.7
TN 突尼斯 33.9,9.5
LY 利比亚 26.3,17.2
SD 苏丹 12.9,30.2
ET 埃塞俄比亚 9.1,40.5
KE 肯尼亚 0.2,37.9
TZ 坦桑尼亚 -6.4,34.9
UG 乌干达 1.4,32.3
RW 卢旺达 -1.9,29.9
NG 尼日利亚 9.1,8.7
GH 加纳 7.9,-1.0
CI 科特迪瓦 7.5,-5.5
SN 塞内加尔 14.5,-14.5
ML 马里 17.6,-4.0
BF 布基纳法索 12.2,-1.6
NE 尼日尔 17.6,8.1
TD 乍得 15.5,18.7
CM 喀麦隆 7.4,12.4
GA 加蓬 -0.8,11.6
CG 刚果(布) -0.2,15.8
CD 刚果(金) -4.0,21.8
AO 安哥拉 -11.2,17.9
ZA 南非 -30.6,22.9
ZM 赞比亚 -13.1,27.8
ZW 津巴布韦 -19.0,29.2
MZ 莫桑比克 -18.7,35.5
BW 博茨瓦纳 -22.3,24.7
NA 纳米比亚 -22.9,18.5
MG 马达加斯加 -18.8,46.9
MU 毛里求斯 -20.3,57.6
RE 留尼汪 -21.1,55.5
`;

export const COUNTRY_GEO_LIST: CountryGeo[] = RAW_TABLE.trim()
  .split("\n")
  .map(line => line.trim())
  .filter(Boolean)
  .map(line => {
    const [code, name, coords] = line.split(" ")
    const [lat, lon] = (coords ?? "").split(",")
    return {
      code: code!,
      name: name!,
      latitude: Number(lat),
      longitude: Number(lon),
    }
  })
  .filter(item => Number.isFinite(item.latitude) && Number.isFinite(item.longitude))

const GEO_BY_CODE = new Map<string, CountryGeo>(
  COUNTRY_GEO_LIST.map(item => [item.code, item]),
)

export function countryGeo(code: string): CountryGeo | null {
  return GEO_BY_CODE.get(String(code ?? "").toUpperCase()) ?? null
}

export function countryLabel(code: string): string {
  const upper = String(code ?? "").toUpperCase()
  const geo = GEO_BY_CODE.get(upper)
  if (geo) return geo.name
  if (!upper) return "未知地区"
  return upper
}
