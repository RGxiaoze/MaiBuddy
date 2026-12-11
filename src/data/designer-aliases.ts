// ============================================================
// 谱师名归一化
//
// 数据里的同一谱师可能出现多种写法（如「緑風 犬三郎」与「はっぴー」、
// 「“H”ack」与「Jack」）。统计偏好时不归并会被稀释，
// 导致同一人分成好几个、谁都进不了 Top 3。
//
// 只收录「纯单人」的别名；合作署名（"A vs B"、"A & B"、"Aとはっぴー"）
// 保持原样，不拆分。
// ============================================================

/** 常见引号/括号字符，比对前统一剔除（数据里混用全角与半角） */
// " ' “ ” ‘ ’ 「 」 『 』
const NOISE_RE = /[\u0022\u0027\u201C\u201D\u2018\u2019\u300C\u300D\u300E\u300F]/g

/** 生成用于查表的规范键（去引号、压缩空白） */
function canonicalKey(name: string): string {
  return name.replace(NOISE_RE, '').replace(/\s+/g, ' ').trim()
}

/**
 * 规范键 → 常用名。
 * key 必须是 `canonicalKey()` 处理后的形式（不含引号）。
 */
export const DESIGNER_ALIASES: Record<string, string> = {
  '緑風 犬三郎': 'はっぴー',
  'Safata.GHz': 'サファ太',
  'safaTAmago': 'サファ太',
  // 翠楼屋 / 翡翠マナ 是サファ太的另外两个名义（视频《maimai谱师学》Ep.3 口径）
  '翠楼屋': 'サファ太',
  '翡翠マナ': 'サファ太',
  // 7.3 系列：主名取社区讨论常用的 7.3Hz，其余是变体
  'シチミヘルツ': '7.3Hz',
  '7.3GHz': '7.3Hz',
  'シチミッピー': '7.3Hz',
  // The ALiEN 是隅田川星人的高难谱马甲
  'The ALiEN': '隅田川星人',
  // Phoenix 属于小鳥遊さん（含 -ZONE- / red 的合作署名见组合表）
  'Phoenix': '小鳥遊さん',
  'maimai TEAM DX': 'maimai TEAM',
  // あまくちジンジャー：EL DiABLO / あまくちヘルツ 是同一人的不同名义
  // （あまくちヘルツ 见「電光石火」MASTER；EL DiABLO 见「Apollo」MASTER）
  'EL DiABLO': 'あまくちジンジャー',
  'あまくちヘルツ': 'あまくちジンジャー',
  // 「僕の檸檬本当上手」是 じゃこレモン 的整活署名
  '僕の檸檬本当上手': 'じゃこレモン',
  // 数据里写作 “H”ack（全角引号），实际就是 Jack
  'Hack': 'Jack',
  'Hack underground': 'Jack',
}

/**
 * 组合艺名 → 成员列表。
 *
 * 这类署名看起来像单个谱师，实际是多人合作，展示时展开成「成员 A + 成员 B」。
 * 注意：
 * - `Safata.Hz` / `-ZONE-Phoenix` / `jacK on Phoenix` 都是合作名义
 * - 数据里谱师为「合作だよ」的情况不存在——源数据库直接写出合作成员名单
 * - PANDORA BOXXX / PANDORA PARADOXXX / 七味星人 是玩梗署名，保持原样不归并
 */
export const COMBINED_DESIGNERS: Record<string, string[]> = {
  'Safata.Hz': ['サファ太', '7.3Hz'],
  '超七味星人': ['サファ太', '隅田川星人'],
  'はっぴー星人': ['はっぴー', '隅田川星人'],
  '隅田川華火大会': ['隅田川星人', '華火職人'],
  '7.3連発華火': ['7.3Hz', '華火職人'],
  '-ZONE-Phoenix': ['サファ太', '小鳥遊さん'],
  'jacK on Phoenix': ['Jack', '小鳥遊さん'],
  'red phoenix': ['redarrow', '小鳥遊さん'],
  // あまくちジンジャー 的合作署名（翠楼屋 是サファ太的马甲，组合表统一用常用名）
  '翠楼屋 vs あまくちジンジャー': ['サファ太', 'あまくちジンジャー'],
  'Jack vs あまくちジンジャー': ['Jack', 'あまくちジンジャー'],
  // チャン@DP皆伝 的合作署名（シチミヘルツ 归一为 7.3Hz，组合表统一用常用名）
  'チャン@DP皆伝 vs シチミヘルツ': ['チャン@DP皆伝', '7.3Hz'],
  'チャン@DP皆伝 vs Jack': ['チャン@DP皆伝', 'Jack'],
  // 「组合名（成员说明）」格式：チャン = チャン@DP皆伝
  '舞舞10年ズ（チャンとはっぴー）': ['チャン@DP皆伝', 'はっぴー'],
  'サファ太 vs じゃこレモン': ['サファ太', 'じゃこレモン'],
  '譜面-100号とはっぴー': ['譜面-100号', 'はっぴー'],
}

/** 归一化为常用名；未收录的原样返回（组合艺名也原样返回，不参与单人偏好统计） */
export function normalizeDesignerName(name: string): string {
  const trimmed = (name ?? '').trim()
  return DESIGNER_ALIASES[canonicalKey(trimmed)] ?? trimmed
}

/** 展示用：组合艺名展开成员；有单人别名时显示「常用名（原名）」；否则原样 */
export function formatDesignerName(name: string): string {
  const trimmed = (name ?? '').trim()
  const key = canonicalKey(trimmed)
  const members = COMBINED_DESIGNERS[key]
  if (members) return `${trimmed}（${members.join(' + ')}）`
  const primary = DESIGNER_ALIASES[key]
  return primary ? `${primary}（${trimmed}）` : trimmed
}

/**
 * 玩家外号 → 常用名。
 * 外号一义（同一外号只指向一个常用名）；先录入已确认的几条，后续按清单补充。
 */
export const DESIGNER_NICKNAMES: Record<string, string> = {
  '沙发太': 'サファ太',
  '7.3': '7.3Hz',
  '川哥': '隅田川星人',
  // 高频谱师的中文外号（用户提供）
  '哈皮': 'はっぴー',
  'happy': 'はっぴー',
  '甜口姜': 'あまくちジンジャー',
  'dp皆传': 'チャン@DP皆伝',
  '阿玛莉莉丝': 'アマリリス',
  '柠檬': 'じゃこレモン',
  '味噌炸猪排侍': 'みそかつ侍',
  '侍': 'みそかつ侍',
  '鱼板君': 'カマボコ君',
  '奉行': 'すきやき奉行',
  '黑白键': 'ものくろっく',
  '杰克': 'Jack',
  '泸溪河': 'Luxizhel',
  'maistar': 'mai-Star',
  '小鸟游': '小鳥遊さん',
  '鸠': '鳩ホルダー',
  '九鸟': '鳩ホルダー',
  '谱面100号': '譜面-100号',
  '企鹅': 'ロシェ@ペンギン',
  '二爷': 'ニャイン',
  '二大爷': 'ニャイン',
  '桃子猫': 'ぴちネコ',
  '华火职人': '華火職人',
  '大国奏音': '華火職人',
}

/**
 * 搜索词索引：外号 + 别名 key（马甲）→ 常用名。
 * key 统一小写，实现大小写不敏感匹配。
 *
 * 别名表也要进索引：搜「EL DiABLO」应能命中 あまくちジンジャー 的全部谱面，
 * 否则「同一人的不同名义」在搜索里不生效。外号优先，同名时别名不覆盖外号。
 */
const TERM_INDEX = new Map<string, string>()
for (const [name, primary] of Object.entries(DESIGNER_NICKNAMES)) {
  TERM_INDEX.set(canonicalKey(name).toLowerCase(), primary)
}
for (const [name, primary] of Object.entries(DESIGNER_ALIASES)) {
  const key = canonicalKey(name).toLowerCase()
  if (!TERM_INDEX.has(key)) TERM_INDEX.set(key, primary)
}

/** 按外号/马甲查常用名（大小写不敏感），未收录返回 null */
function lookupNickname(token: string): string | null {
  const key = canonicalKey((token ?? '').trim())
  if (!key) return null
  return TERM_INDEX.get(key.toLowerCase()) ?? null
}

/**
 * 谱师名是否命中搜索词：原始署名 / 常用名 / 外号 任一层包含即可。
 * 无效署名（空、`-`、`未知`）直接返回 false。
 */
export function designerMatchesToken(designer: string, token: string): boolean {
  const raw = (designer ?? '').trim()
  if (!raw || raw === '-' || raw === '未知') return false
  const t = token.trim().toLowerCase()
  if (!t) return false
  // 1. 原始署名
  if (raw.toLowerCase().includes(t)) return true
  // 2. 常用名（归一化后）
  const primary = normalizeDesignerName(raw)
  if (primary.toLowerCase().includes(t)) return true
  // 3. 外号精确命中，且该外号指向这个谱师的常用名
  const nickTarget = lookupNickname(token)
  if (nickTarget && primary === nickTarget) return true
  return false
}

/** 搜索提示用：token 命中玩家外号时返回对应常用名，否则 null */
export function matchDesignerNickname(token: string): string | null {
  return lookupNickname(token)
}

/** 搜索提示用：token 是否是已收录的常用名（别名表的 value） */
export function isDesignerPrimaryName(token: string): boolean {
  const key = canonicalKey((token ?? '').trim())
  if (!key) return false
  for (const value of Object.values(DESIGNER_ALIASES)) {
    if (canonicalKey(value) === key) return true
  }
  return false
}
