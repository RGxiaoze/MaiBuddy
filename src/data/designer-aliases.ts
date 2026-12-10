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
  // 7.3 系列：主署名是 シチミヘルツ（曲库里 69 个谱面），其余是变体
  '7.3Hz': 'シチミヘルツ',
  '7.3GHz': 'シチミヘルツ',
  'シチミッピー': 'シチミヘルツ',
  // The ALiEN 是隅田川星人的高难谱马甲
  'The ALiEN': '隅田川星人',
  'maimai TEAM DX': 'maimai TEAM',
  // 数据里写作 “H”ack（全角引号），实际就是 Jack
  'Hack': 'Jack',
  'Hack underground': 'Jack',
}

/**
 * 组合艺名 → 成员列表。
 *
 * 这类署名看起来像单个谱师，实际是多人合作，展示时展开成「成员 A + 成员 B」。
 * 注意：
 * - `Safata.Hz` 是合作名义，**不是**サファ太的单人别名
 * - 数据里谱师为「合作だよ」的情况不存在——源数据库直接写出合作成员名单，
 *   因此不需要该条映射
 */
export const COMBINED_DESIGNERS: Record<string, string[]> = {
  'Safata.Hz': ['サファ太', 'シチミヘルツ'],
  '超七味星人': ['サファ太', '隅田川星人'],
  '隅田川華火大会': ['隅田川星人', '華火職人'],
  '7.3連発華火': ['シチミヘルツ', '華火職人'],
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
