// ============================================================
// 列出单个定数档的锚点候选谱面（与 list-anchor-bins.mjs 同口径）
//
// 条件（用户 2026-12-02 定，三条件，与批量脚本一致）：
//   修正后拟合定数 ∈ [目标 ± tol]（--by official 时改用官标定档）
//   1. 硬性排除 maimai / maimai PLUS / maimai GreeN 三个大版本
//   2. 总物量尽量接近档内中位数
//   3. 星星(slide)+touch 数量尽量接近档内中位数
// 排序只由两个物量指标的档内标准化距离决定；三项份额只作参考列输出。
//
// 用法: node scripts/list-anchors.mjs [--level 13.0] [--fit-tol 0.05] [--top 25] [--by fit|official] [--exclude-versions 100,110,200]
// 输出: 控制台表格 + 项目资料/锚点候选-<档位>.csv
// ============================================================

import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'

const MUSIC = '项目资料/df-music-data.json'
const STATS = '项目资料/df-chart-stats.json'
const INSTALL_YEAR = 'public/data/install-year.json.gz'

const argv = process.argv.slice(2)
const argOf = (n, d) => {
  const i = argv.indexOf(n)
  return i >= 0 && argv[i + 1] ? Number(argv[i + 1]) : d
}
const LEVEL = argOf('--level', 13.0)
const FIT_TOL = argOf('--fit-tol', 0.05)
const TOP = argOf('--top', 25)
/** 定档依据：'fit' = 修正后拟合定数（默认）；'official' = 官标定数 */
const iBy = argv.indexOf('--by')
const BY = iBy >= 0 && argv[iBy + 1] ? argv[iBy + 1] : 'fit'
/** 硬性排除的版本号（逗号分隔），默认 maimai / maimai PLUS / maimai GreeN 三个大版本 */
const iEx = argv.indexOf('--exclude-versions')
const EXCLUDE_VERSIONS = new Set(
  (iEx >= 0 && argv[iEx + 1] ? argv[iEx + 1] : '100,110,200').split(',').map(Number)
)

const CURRENT = { 2024: 0.11, 2025: 0.15, 2026: 0.26 }
const JP_TO_CN_YEAR = {
  800: 2020, 810: 2020, 820: 2021, 830: 2021, 840: 2022, 850: 2022,
  860: 2023, 870: 2023, 880: 2024, 890: 2024, 900: 2025, 910: 2026,
}
const VERSION_ORDER = {
  'maimai': 100, 'maimai PLUS': 110, 'maimai GreeN': 200, 'maimai GreeN PLUS': 210,
  'maimai ORANGE': 300, 'maimai ORANGE PLUS': 310, 'maimai PiNK': 400, 'maimai PiNK PLUS': 410,
  'maimai MURASAKi': 500, 'maimai MURASAKi PLUS': 510, 'maimai MiLK': 600, 'MiLK PLUS': 610,
  'maimai MiLK PLUS': 610, 'maimai FiNALE': 700,
  'maimai でらっくす': 800, 'maimai でらっくす PLUS': 810,
  'maimai でらっくす Splash': 820, 'maimai でらっくす Splash PLUS': 830,
  'maimai でらっくす UNiVERSE': 840, 'maimai でらっくす UNiVERSE PLUS': 850,
  'maimai でらっくす FESTiVAL': 860, 'maimai でらっくす FESTiVAL PLUS': 870,
  'maimai でらっくす BUDDiES': 880, 'maimai でらっくす BUDDiES PLUS': 890,
  'maimai でらっくす PRiSM': 900, 'maimai でらっくす PRiSM PLUS': 910,
}
const LEVEL_NAME = ['BASIC', 'ADVANCED', 'EXPERT', 'MASTER', 'Re:MASTER']

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN)
const median = (a) => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const std = (a) => {
  if (a.length < 2) return NaN
  const m = mean(a)
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1))
}

const musicRaw = JSON.parse(fs.readFileSync(MUSIC, 'utf8'))
const stats = JSON.parse(fs.readFileSync(STATS, 'utf8')).charts
const installYear = JSON.parse(gunzipSync(fs.readFileSync(INSTALL_YEAR)).toString())

const all = []
for (const m of (Array.isArray(musicRaw) ? musicRaw : musicRaw.songs)) {
  const id = parseInt(m.id, 10)
  if (id >= 100000) continue
  const charts = stats[String(id)]
  if (!charts) continue
  const version = VERSION_ORDER[m.basic_info?.from] ?? 0
  for (let i = 2; i < (m.charts?.length ?? 0); i++) {
    const st = charts[i]
    if (!st || typeof st.fit_diff !== 'number') continue
    const ds = m.ds?.[i]
    if (!ds || ds <= 0) continue
    const notes = m.charts[i]?.notes ?? []
    if (notes.length < 4) continue
    // 与 src/services/adapter.ts 的 notesArrayToObj 同口径
    const [tap, hold, slide, a4, a5] = notes
    const isDx = notes.length >= 5
    const brk = isDx ? a5 : a4
    const touch = isDx ? a4 : 0
    const total = tap + hold + slide + brk + touch
    if (total < 100) continue

    let year = installYear[`${id}|${i}`]
    if (!year) year = version > 700 ? JP_TO_CN_YEAR[version] : undefined
    const corr = year ? (CURRENT[year] ?? 0) : 0

    all.push({
      id, i, title: m.title, artist: m.basic_info?.artist ?? '',
      type: isDx ? 'DX' : 'SD', diffName: LEVEL_NAME[i] ?? String(i),
      ds, official: ds, fit: st.fit_diff, corr, corrected: st.fit_diff + corr,
      total, bpm: m.basic_info?.bpm ?? 0, touch,
      slideTouch: slide + touch,
      version, year: year ?? 0,
      tapShare: (tap + brk) / total, holdShare: hold / total, slideShare: (slide + touch) / total,
    })
  }
}

// ---- 定档：按拟合（默认）或按官标 ----
const poolAll = BY === 'official'
  ? all.filter((r) => Math.abs(r.ds - LEVEL) < 1e-9)
  : all.filter((r) => Math.abs(r.corrected - LEVEL) <= FIT_TOL)
const pool = poolAll.filter((r) => !EXCLUDE_VERSIONS.has(r.version))

const KEYS = ['tapShare', 'holdShare', 'slideShare']
// 份额只作参考列，不参与排序
const medShare = Object.fromEntries(KEYS.map((k) => [k, median(pool.map((r) => r[k]))]))

// 排序依据：两个物量指标各自的档内标准化偏离
const volBase = median(pool.map((r) => r.total))
const volSd = std(pool.map((r) => r.total)) || 1e-9
const stBase = median(pool.map((r) => r.slideTouch))
const stSd = std(pool.map((r) => r.slideTouch)) || 1e-9
const volZ = (r) => (r.total - volBase) / volSd
const stZ = (r) => (r.slideTouch - stBase) / stSd
const distTo = (r) => Math.sqrt(volZ(r) ** 2 + stZ(r) ** 2)
const ranked = [...pool].sort((a, b) => distTo(a) - distTo(b))

console.log(BY === 'official'
  ? `官标定数 = ${LEVEL.toFixed(1)} 的谱面：${pool.length} 条`
  : `拟合定数（修正后）∈ [${(LEVEL - FIT_TOL).toFixed(2)}, ${(LEVEL + FIT_TOL).toFixed(2)}] 的谱面：${pool.length} 条`)
if (poolAll.length !== pool.length) {
  console.log(`其中 ${poolAll.length - pool.length} 条因属于 maimai / PLUS / GreeN 被排除（${poolAll.length} → ${pool.length}）`)
}
console.log(`物量基准（这 ${pool.length} 条的中位数）：总物量 ${Math.round(volBase)}　星星+touch ${Math.round(stBase)}`)
console.log(`参考（份额中位数）：tap+break ${(medShare.tapShare * 100).toFixed(1)}%　` +
  `hold ${(medShare.holdShare * 100).toFixed(1)}%　slide+touch ${(medShare.slideShare * 100).toFixed(1)}%`)
const offHist = new Map()
for (const r of pool) offHist.set(r.ds, (offHist.get(r.ds) ?? 0) + 1)
if (BY === 'official') {
  const nearOfficial = pool.filter((r) => Math.abs(r.corrected - LEVEL) <= FIT_TOL).length
  const medFit = median(pool.map((r) => r.corrected))
  console.log(`该档修正后拟合值中位 ${medFit.toFixed(2)}，其中落在官标 ±${FIT_TOL} 内的仅 ${nearOfficial} 条\n`)
} else {
  console.log('这批谱面的官方定数分布：' + [...offHist.entries()].sort((a, b) => a[0] - b[0])
    .map(([k, v]) => `${k.toFixed(1)}:${v}`).join('　') + '\n')
}

console.log(`按「两物量距中位」排序的前 ${Math.min(TOP, ranked.length)} 条：`)
// 校验：混合 SD/DX 后，某一类会不会被系统性挤出前列
{
  const sdAll = pool.filter((r) => r.type === 'SD').length
  const topN = Math.min(15, ranked.length)
  const sdTop = ranked.slice(0, topN).filter((r) => r.type === 'SD').length
  console.log(`  （前 ${topN} 名里 SD ${sdTop} 条 / DX ${topN - sdTop} 条；全池 SD ${sdAll} 条 / DX ${pool.length - sdAll} 条）`)
}
console.log('  #  曲名                          类型 难度      拟合(原始) 官标  tap+brk  hold  sl+tch  物量  星星  物量z  星星z  距离  BPM 版本')
for (let idx = 0; idx < Math.min(TOP, ranked.length); idx++) {
  const r = ranked[idx]
  console.log(
    `  ${String(idx + 1).padStart(2)} ${r.title.slice(0, 26).padEnd(28, '　')} ${r.type}  ${r.diffName.padEnd(9, '　')} ` +
    `${r.corrected.toFixed(2).padStart(5)}(${r.fit.toFixed(2)}) ${r.ds.toFixed(1).padStart(4)}  ` +
    `${(r.tapShare * 100).toFixed(0).padStart(4)}%  ${(r.holdShare * 100).toFixed(0).padStart(3)}%  ${(r.slideShare * 100).toFixed(0).padStart(3)}%  ` +
    `${String(r.total).padStart(4)}  ${String(r.slideTouch).padStart(4)}  ` +
    `${volZ(r).toFixed(2).padStart(5)}  ${stZ(r).toFixed(2).padStart(5)}  ${distTo(r).toFixed(2).padStart(5)}  ` +
    `${String(r.bpm).padStart(3)}  ${String(r.version).padStart(3)}`
  )
}

const esc = (v) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const header = ['名次', '物量距离', '谱面ID', '难度索引', '曲名', '曲师', '类型', '难度', '官标', '修正后拟合', '水鱼原始', '年度校正', 'tap+break%', 'hold%', 'slide+touch%', 'touch数', '总物量', '物量z', '星星+touch数', '星星touchz', 'BPM', '版本', '年份']
const lines = [header.join(',')]
ranked.forEach((r, idx) => {
  lines.push([
    idx + 1, distTo(r).toFixed(3),
    r.id, r.i, r.title, r.artist, r.type, r.diffName, r.ds.toFixed(1),
    r.corrected.toFixed(3), r.fit.toFixed(3), `+${r.corr.toFixed(2)}`,
    (r.tapShare * 100).toFixed(1), (r.holdShare * 100).toFixed(1), (r.slideShare * 100).toFixed(1),
    r.touch, r.total, volZ(r).toFixed(2), r.slideTouch, stZ(r).toFixed(2), r.bpm, r.version, r.year || '',
  ].map(esc).join(','))
})
const outPath = `项目资料/锚点候选-${LEVEL.toFixed(1)}-${BY === 'official' ? '官标定档' : '拟合定档'}.csv`
fs.writeFileSync(outPath, '\uFEFF' + lines.join('\r\n'), 'utf8')
console.log(`\n全部 ${ranked.length} 条已写入 ${outPath}`)
