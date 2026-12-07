// ============================================================
// 批量锚点选取：按「修正后拟合定数」每 0.1 分组
//
// 区间规则（用户 2026-12-01 定）：中心 c 的档位取 (c−0.05, c+0.05]，包后不包前，
// 避免正好落在边界上的谱面被重复计入。
//
// 每档五个指标全部要求接近档内中位数（用户 2026-12-02 定）：
//   tap+break / hold / slide+touch 三项份额，总物量，星星(slide)+touch 数量
//   1. 硬性排除 maimai / maimai PLUS / maimai GreeN 三个大版本（--exclude-versions）
//   2. 五个指标各自的 |z| 均不超过 --z-max（默认 1.5），任一超限即不进候选
//   3. 候选按五项 z 的欧氏距离排序，距离小者在前
// 注：按版本整体排除（≥でらっくす）不可行 —— 后期新曲只有 DX，会把 SD 谱全部杀掉。
//
// 用法: node scripts/list-anchor-bins.mjs [--from 11.0] [--to 14.9] [--top 3] [--min-n 10] [--z-max 1.5] [--exclude-versions 100,110,200] [--out 路径.csv]
// 输出: 控制台汇总表 + 项目资料/锚点候选-批量.csv（逐档逐条）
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
const FROM = argOf('--from', 11.0)
const TO = argOf('--to', 14.9)
const TOP = argOf('--top', 3)
const MIN_N = argOf('--min-n', 8)
/** 五项指标的硬阈值：任一指标的 |z| 超过它就进不了候选 */
const Z_MAX = argOf('--z-max', 2.0)
/** 硬性排除的版本号（逗号分隔），默认 maimai / maimai PLUS / maimai GreeN 三个大版本 */
const iEx = argv.indexOf('--exclude-versions')
const EXCLUDE_VERSIONS = new Set(
  (iEx >= 0 && argv[iEx + 1] ? argv[iEx + 1] : '100,110,200').split(',').map(Number)
)
const iOut = argv.indexOf('--out')
const OUT = iOut >= 0 && argv[iOut + 1]
  ? argv[iOut + 1]
  : `项目资料/锚点候选-批量-${FROM.toFixed(1)}到${TO.toFixed(1)}.csv`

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
      ds, fit: st.fit_diff, corr, corrected: st.fit_diff + corr,
      total, bpm: m.basic_info?.bpm ?? 0, touch,
      slideTouch: slide + touch,
      version, year: year ?? 0,
      tapShare: (tap + brk) / total, holdShare: hold / total, slideShare: (slide + touch) / total,
    })
  }
}

const KEYS = ['tapShare', 'holdShare', 'slideShare', 'total', 'slideTouch']
const outRows = []
const summary = []

for (let c = Math.round(FROM * 10); c <= Math.round(TO * 10); c++) {
  const center = c / 10
  // (center−0.05, center+0.05]
  const binAll = all.filter((r) => !EXCLUDE_VERSIONS.has(r.version)
    && r.corrected > center - 0.05 - 1e-9 && r.corrected <= center + 0.05 + 1e-9)
  if (binAll.length === 0) { summary.push({ center, n: 0 }); continue }

  // 五项指标的档内中位数与标准差，均用整档计算
  const statsOf = Object.fromEntries(KEYS.map((k) => {
    const v = binAll.map((r) => r[k])
    return [k, { med: median(v), sd: std(v) || 1e-9 }]
  }))
  const zOf = (r, k) => (r[k] - statsOf[k].med) / statsOf[k].sd
  const bin = binAll.filter((r) => KEYS.every((k) => Math.abs(zOf(r, k)) <= Z_MAX))
  const dropped = binAll.length - bin.length
  if (bin.length === 0) { summary.push({ center, n: 0, dropped }); continue }

  const dist = (r) => Math.sqrt(KEYS.reduce((s, k) => s + zOf(r, k) ** 2, 0))
  const ranked = [...bin].sort((a, b) => dist(a) - dist(b))

  summary.push({
    center, n: bin.length, dropped,
    sd: bin.filter((r) => r.type === 'SD').length,
    med: Object.fromEntries(KEYS.map((k) => [k, statsOf[k].med])),
    top: ranked.slice(0, TOP),
  })

  if (bin.length >= MIN_N) {
    ranked.forEach((r, idx) => {
      outRows.push({ center, rank: idx + 1, dist: dist(r), volZ: zOf(r, 'total'), stZ: zOf(r, 'slideTouch'), ...r })
    })
  }
}

// ---- 汇总表 ----
console.log(`按修正后拟合定数分组，区间 (c−0.05, c+0.05]，范围 ${FROM.toFixed(1)}–${TO.toFixed(1)}\n`)
console.log('  档位    n  剔  SD/DX  前3旧框  物量/星星基准  中位 tap+brk / hold / sl+tch    前 ' + TOP + ' 名')
for (const s of summary) {
  if (s.n < MIN_N) {
    console.log(`  ${s.center.toFixed(1)}  ${String(s.n).padStart(3)}  ${String(s.dropped ?? 0).padStart(2)}  ${s.n ? '（样本不足，跳过）' : '（空档）'}`)
    continue
  }
  const medStr = `${(s.med.tapShare * 100).toFixed(0)}% / ${(s.med.holdShare * 100).toFixed(0)}% / ${(s.med.slideShare * 100).toFixed(0)}%`
  const volStr = `${Math.round(s.med.total)}/${Math.round(s.med.slideTouch)}`.padStart(9)
  const oldStr = `${s.top.filter((r) => r.version < 800).length}/${s.top.length}`.padStart(6)
  const topStr = s.top.map((r) => `${r.title.slice(0, 14)}(${r.corrected.toFixed(2)})`).join('　')
  console.log(`  ${s.center.toFixed(1)}  ${String(s.n).padStart(3)}  ${String(s.dropped).padStart(2)}  ${String(s.sd).padStart(2)}/${String(s.n - s.sd).padEnd(2)}  ${oldStr}  ${volStr}   ${medStr.padEnd(30, '　')} ${topStr}`)
}

// ---- CSV ----
const esc = (v) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const header = ['档位', '档内名次', '五项距离', '谱面ID', '难度索引', '曲名', '曲师', '类型', '难度', '官标', '修正后拟合', '水鱼原始', '年度校正', 'tap+break%', 'hold%', 'slide+touch%', 'touch数', '总物量', '物量z', '星星+touch数', '星星touchz', 'BPM', '版本', '年份']
const lines = [header.join(',')]
for (const r of outRows) {
  lines.push([
    r.center.toFixed(1), r.rank, r.dist.toFixed(3), r.id, r.i, r.title, r.artist, r.type, r.diffName,
    r.ds.toFixed(1), r.corrected.toFixed(3), r.fit.toFixed(3), `+${r.corr.toFixed(2)}`,
    (r.tapShare * 100).toFixed(1), (r.holdShare * 100).toFixed(1), (r.slideShare * 100).toFixed(1),
    r.touch, r.total, r.volZ.toFixed(2), r.slideTouch, r.stZ.toFixed(2), r.bpm, r.version, r.year || '',
  ].map(esc).join(','))
}
const outPath = OUT
fs.writeFileSync(outPath, '\uFEFF' + lines.join('\r\n'), 'utf8')

const usable = summary.filter((s) => s.n >= MIN_N).length
const total = summary.length
console.log(`\n可用档位 ${usable} / ${total}（n ≥ ${MIN_N}），共 ${outRows.length} 条 → ${outPath}`)
