// ============================================================
// 定数「跳级」谱面名单生成脚本
//
// 输入：项目资料/song_data.csv（2020–2025 各年官标定数）
// 输出：src/data/level-jump-charts.ts（静态名单）
//
// 判定口径（用户 2026-12-11 确认）：
//   1. 档位标签：小数 ≥ .7 记作 `N+`，否则记 `N`（如 12.6 → 12，12.7 → 12+）
//   2. 2022 年及以后，相邻年度快照的档位标签不同即算「跳级」
//      （2021 年那次全库大调整不计）
//   3. 新曲首次出现不算跳级（没有"之前被当低一档打"的历史）
//
// 背景：定数跨档后，旧成绩仍按低一档的难度分布产生，拟合定数会虚高；
// 冷门曲数据更新慢、回归幅度小。这类谱面不适合作为核心推荐。
//
// 用法：
//   node scripts/gen-level-jumps.mjs --dry-run   # 只打印命中数量
//   node scripts/gen-level-jumps.mjs             # 写入 src/data/level-jump-charts.ts
// ============================================================

import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const INPUT = resolve(ROOT, argValue('--input', join('项目资料', 'song_data.csv')))
const OUTPUT = resolve(ROOT, argValue('--out', join('src', 'data', 'level-jump-charts.ts')))
const DRY_RUN = process.argv.includes('--dry-run')

/** 起算年份：2021 年那次全库大调整不计 */
const FIRST_YEAR = 2022

/**
 * 定数下限：只关心高端谱的跳级。
 * 低难度（4 → 6）在 2023 调整中同样跨档，但这些谱不会进推分推荐，
 * 且 2022→2023 是全库调整，不设下限会命中全库三分之一的谱面。
 */
const MIN_LEVEL = Number(argValue('--min-level', '13.0'))

const DIFF_INDEX = { basic: 0, advanced: 1, expert: 2, master: 3, 're:master': 4 }

/** 最小 CSV 解析：支持双引号包裹与 "" 转义（曲名里可能有逗号） */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch !== '\r') {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** 档位标签：小数 ≥ .7 属于下一档的「+」，如 12.6 → 12、12.7 → 12+ */
function tierOf(levelValue) {
  const base = Math.floor(levelValue + 1e-9)
  const frac = Math.round((levelValue - base) * 10) / 10
  return frac >= 0.7 ? `${base}+` : `${base}`
}

// ---- 读取与判定 ----

const text = readFileSync(INPUT, 'utf-8').replace(/^\uFEFF/, '')
const rows = parseCsv(text)
const header = rows[0]
const headerIndex = new Map(header.map((name, i) => [name, i]))
const yearColumns = header
  .map((name, i) => ({ name, i, year: Number((name.match(/^(\d{4})定数$/) ?? [])[1]) }))
  .filter((c) => Number.isFinite(c.year))

if (yearColumns.length === 0) {
  console.error('未找到形如「2020定数」的列，检查输入文件')
  process.exit(1)
}

const idCol = headerIndex.get('乐曲id')
const diffCol = headerIndex.get('难度')
if (idCol === undefined || diffCol === undefined) {
  console.error('缺少「乐曲id」或「难度」列')
  process.exit(1)
}

const hits = new Map() // key → { desc, direction }

for (const row of rows.slice(1)) {
  if (row.length <= diffCol) continue
  const songId = Number(row[idCol])
  const levelIndex = DIFF_INDEX[(row[diffCol] ?? '').trim().toLowerCase()]
  if (!Number.isFinite(songId) || songId <= 0 || levelIndex === undefined) continue

  // 只保留有定数的年份，按年份升序
  const points = yearColumns
    .map((c) => ({ year: c.year, value: Number(row[c.i]) }))
    .filter((p) => Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => a.year - b.year)

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]
    const cur = points[i]
    if (cur.year < FIRST_YEAR) continue
    if (Math.abs(cur.value - prev.value) < 1e-9) continue
    if (Math.max(prev.value, cur.value) < MIN_LEVEL) continue
    if (tierOf(prev.value) === tierOf(cur.value)) continue
    // 方向很重要：升档（13.9→14.0）才会让旧成绩按低一档产生、拟合虚高；
    // 降档（14.7→14.6）相反，旧成绩按高一档打，拟合理应偏低（水分）
    const direction = cur.value > prev.value ? 'up' : 'down'
    hits.set(`${songId}-${levelIndex}`, {
      desc: `${prev.year} ${prev.value} → ${cur.year} ${cur.value}`,
      direction,
    })
    break
  }
}

const allKeys = [...hits.keys()].sort()

if (DRY_RUN) {
  const up = allKeys.filter((k) => hits.get(k).direction === 'up').length
  console.log(`命中 ${allKeys.length} 条（${FIRST_YEAR} 年起算）：升档 ${up} 条 / 降档 ${allKeys.length - up} 条`)
  for (const key of allKeys.slice(0, 10)) {
    const h = hits.get(key)
    console.log(`  ${key}  [${h.direction}] ${h.desc}`)
  }
  process.exit(0)
}

// 只收升档：升档（13.9→14.0）会让旧成绩按低一档产生、拟合虚高；
// 降档（14.7→14.6）相反，旧成绩按高一档打，拟合理应偏低（属于水分，该优先推）。
const keys = allKeys.filter((k) => hits.get(k).direction === 'up')

// ---- 写出 ----

const banner = `// ============================================================
// 定数「跳级」谱面（自动生成，请勿手改）
//
// 生成：node scripts/gen-level-jumps.mjs
// 判定：档位标签 = 小数 ≥ .7 记作 N+，否则记 N；${FIRST_YEAR} 年起相邻年度
// 快照档位不同即算跳级（2021 年那次全库大调整不计）。
// **只收升档**：降档（14.7→14.6）的旧成绩按高一档打，拟合理应偏低，
// 属于水分谱而非虚高，不该按这里降权。
//
// 这些谱面在定数跨档前被大量玩家当低一档打，跨档后旧成绩让拟合定数偏高；
// 冷门曲数据回归更慢。算法里还会再要求「当前 fit_diff 确实偏高」才降权，
// 名单只负责筛出「曾经升过档」的谱面。
// ============================================================

/** key 格式：\`\${songId}-\${levelIndex}\` */
export const LEVEL_JUMP_CHARTS: ReadonlySet<string> = new Set([
${keys.map((k) => `  '${k}',`).join('\n')}
])

/** 该谱面是否在 ${FIRST_YEAR} 年后的定数调整中升过档 */
export function isLevelJumpChart(songId: number, levelIndex: number): boolean {
  return LEVEL_JUMP_CHARTS.has(\`\${songId}-\${levelIndex}\`)
}
`

writeFileSync(OUTPUT, banner, 'utf-8')
console.log(`✓ 写出 ${keys.length} 条（升档）→ ${OUTPUT}`)
