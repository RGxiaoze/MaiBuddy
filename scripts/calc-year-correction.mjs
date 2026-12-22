#!/usr/bin/env node
// ============================================================
// 按年份统计「官标定数 − 水鱼拟合定数」的偏差
//
// 同时输出两种年份口径，便于对比：
//   A. 版本口径：曲库 from → JP_TO_CN_YEAR（用户指定的「完全按版本信息」）
//   B. 实装年口径：public/data/install-year.json.gz（当年 FIT_DIFF_YEAR_CORRECTION 的依据）
//
// 偏差 = 官标定数 − 拟合定数（正数表示水鱼认为这首比官标简单）
//
// 用法:
//   node scripts/calc-year-correction.mjs
//   node scripts/calc-year-correction.mjs --no-cache   忽略本地缓存重新拉取
// ============================================================

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE_DIR = resolve(ROOT, '项目资料')
const INSTALL_YEAR_PATH = resolve(ROOT, 'public/data/install-year.json.gz')
const MUSIC_URL = 'https://www.diving-fish.com/api/maimaidxprober/music_data'
const STATS_URL = 'https://www.diving-fish.com/api/maimaidxprober/chart_stats'
const NO_CACHE = process.argv.includes('--no-cache')

// 与 src/data/versions.ts 的 JP_VERSION_ORDER 保持一致（含旧框，旧框不参与年度校正）
const JP_VERSION_ORDER = {
  'maimai': 100,
  'maimai PLUS': 110,
  'maimai GreeN': 200,
  'maimai GreeN PLUS': 210,
  'maimai ORANGE': 300,
  'maimai ORANGE PLUS': 310,
  'maimai PiNK': 400,
  'maimai PiNK PLUS': 410,
  'maimai MURASAKi': 500,
  'maimai MURASAKi PLUS': 510,
  'maimai MiLK': 600,
  'MiLK PLUS': 610,
  'maimai MiLK PLUS': 610,
  'maimai FiNALE': 700,
  'maimai でらっくす': 800,
  'maimai でらっくす PLUS': 810,
  'maimai でらっくす Splash': 820,
  'maimai でらっくす Splash PLUS': 830,
  'maimai でらっくす UNiVERSE': 840,
  'maimai でらっくす UNiVERSE PLUS': 850,
  'maimai でらっくす FESTiVAL': 860,
  'maimai でらっくす FESTiVAL PLUS': 870,
  'maimai でらっくす BUDDiES': 880,
  'maimai でらっくす BUDDiES PLUS': 890,
  'maimai でらっくす PRiSM': 900,
  'maimai でらっくす PRiSM PLUS': 910,
  'maimai でらっくす CiRCLE': 920,
}

// 与 src/data/versions.ts 的 JP_TO_CN_YEAR 对照后的修正版。
// 现行映射整体滞后一年：交叉表显示 Splash 曲实装于 2021（190 条）、UNiVERSE 于 2022
// （254 条）、FESTiVAL 于 2023（296 条）、BUDDiES 于 2024（212 条）。
// PRiSM 在 install-year 里完全没有记录，按序列定为 2025。
const JP_TO_CN_YEAR = {
  800: 2020, 810: 2020,
  820: 2021, 830: 2021,
  840: 2022, 850: 2022,
  860: 2023, 870: 2023,
  880: 2024, 890: 2024,
  900: 2025, 910: 2026,
  920: 2027,
}

async function fetchJson(url, cacheName) {
  const cachePath = resolve(CACHE_DIR, cacheName)
  if (!NO_CACHE && existsSync(cachePath)) {
    process.stderr.write(`[cache] ${cacheName}\n`)
    return JSON.parse(readFileSync(cachePath, 'utf8'))
  }
  process.stderr.write(`[fetch] ${url}\n`)
  const res = await fetch(url, { headers: { 'User-Agent': 'MaiBuddy-correction-study/1.0' } })
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  const json = await res.json()
  mkdirSync(CACHE_DIR, { recursive: true })
  writeFileSync(cachePath, JSON.stringify(json))
  return json
}

function mean(xs) {
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

function stdev(xs) {
  if (xs.length < 2) return 0
  const m = mean(xs)
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1))
}

const [musicData, chartStats] = await Promise.all([
  fetchJson(MUSIC_URL, 'df-music-data.json'),
  fetchJson(STATS_URL, 'df-chart-stats.json'),
])

// songId(字符串) → { from, version, ds[] }
const songMeta = new Map()
const unknownVersions = new Map()
for (const song of musicData) {
  const from = song.basic_info?.from ?? ''
  const version = JP_VERSION_ORDER[from]
  if (from && version == null) unknownVersions.set(from, (unknownVersions.get(from) ?? 0) + 1)
  songMeta.set(String(song.id), { from, version: version ?? 0, ds: song.ds ?? [] })
}

const installYearMap = JSON.parse(gunzipSync(readFileSync(INSTALL_YEAR_PATH)).toString('utf8'))

/** 按给定的年份解析函数分桶 */
function tally(resolveYear) {
  const buckets = new Map()
  const skipped = { noYear: 0, noFit: 0, noDs: 0, noMeta: 0 }
  for (const [idStr, entries] of Object.entries(chartStats.charts ?? {})) {
    const meta = songMeta.get(idStr)
    if (!meta) { skipped.noMeta++; continue }
    // 与开发日志 2026-11-11「检验 A/B」一致：只统计 Expert 及以上（level_index >= 2），
    // Basic / Advanced 的拟合偏差另有一套成因，混进来会把年度偏移冲淡。
    for (let levelIndex = 2; levelIndex < entries.length; levelIndex++) {
      const entry = entries[levelIndex]
      const year = resolveYear(idStr, levelIndex, meta)
      if (year == null) { skipped.noYear++; continue }
      if (!entry || typeof entry.fit_diff !== 'number') { skipped.noFit++; continue }
      const ds = meta.ds[levelIndex]
      if (!(ds > 0)) { skipped.noDs++; continue }
      if (!buckets.has(year)) buckets.set(year, [])
      buckets.get(year).push(ds - entry.fit_diff)
    }
  }
  return { buckets, skipped }
}

function render(title, { buckets, skipped }) {
  const years = [...buckets.keys()].sort((a, b) => a - b)
  const lines = [`### ${title}`, '', '| 年份 | n | 官标−拟合 | 标准差 | t |', '|---|---|---|---|---|']
  let total = 0
  for (const year of years) {
    const xs = buckets.get(year)
    const m = mean(xs)
    const sd = stdev(xs)
    const t = xs.length > 1 ? m / (sd / Math.sqrt(xs.length)) : 0
    total += xs.length
    lines.push(`| ${year} | ${xs.length} | ${m >= 0 ? '+' : ''}${m.toFixed(3)} | ${sd.toFixed(3)} | ${t.toFixed(1)} |`)
  }
  lines.push('')
  lines.push(`合计 ${total} 条。跳过：无年份 ${skipped.noYear}／无 fit_diff ${skipped.noFit}／无官标定数 ${skipped.noDs}／曲库无此 id ${skipped.noMeta}`)
  return lines.join('\n')
}

const byVersion = tally((idStr, levelIndex, meta) => JP_TO_CN_YEAR[meta.version] ?? null)
const byInstallYear = tally((idStr, levelIndex) => installYearMap[`${idStr}|${levelIndex}`] ?? null)

const out = [
  '# 定数偏移按年份统计',
  '',
  render('A. 版本口径（曲库 from → 国服年份）', byVersion),
  '',
  render('B. 实装年口径（install-year.json.gz）', byInstallYear),
  '',
]

if (unknownVersions.size > 0) {
  out.push('### 未识别的版本名')
  for (const [from, count] of [...unknownVersions.entries()].sort((a, b) => b[1] - a[1])) {
    out.push(`- \`${from}\` × ${count}`)
  }
  out.push('')
}

// 版本名 × 实装年 交叉表：检验 JP_TO_CN_YEAR 的映射是否与真实实装年一致
const cross = new Map()
for (const [idStr, entries] of Object.entries(chartStats.charts ?? {})) {
  const meta = songMeta.get(idStr)
  if (!meta) continue
  for (let levelIndex = 2; levelIndex < entries.length; levelIndex++) {
    const year = installYearMap[`${idStr}|${levelIndex}`]
    if (year == null) continue
    if (!cross.has(meta.from)) cross.set(meta.from, new Map())
    const bucket = cross.get(meta.from)
    bucket.set(year, (bucket.get(year) ?? 0) + 1)
  }
}

out.push('### C. 版本名 × 实装年 交叉表')
out.push('')
out.push('| 曲库 from | 映射年 | 实装年分布（install-year） |')
out.push('|---|---|---|')
for (const [from, bucket] of cross) {
  const mapped = JP_TO_CN_YEAR[JP_VERSION_ORDER[from]] ?? '—'
  const dist = [...bucket.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, count]) => `${year}:${count}`)
    .join('  ')
  out.push(`| ${from} | ${mapped} | ${dist} |`)
}
out.push('')

// 曲库 release_date 的覆盖率与年份分布（候选的「国服实装年」来源）
const releaseYears = new Map()
let noReleaseDate = 0
for (const song of musicData) {
  const d = song.basic_info?.release_date
  if (typeof d === 'string' && d.length >= 4) {
    const y = Number(d.slice(0, 4))
    if (y > 2000) { releaseYears.set(y, (releaseYears.get(y) ?? 0) + 1); continue }
  }
  noReleaseDate++
}
out.push('### D. 曲库 release_date 覆盖率')
out.push('')
out.push(`有日期 ${musicData.length - noReleaseDate} / ${musicData.length}，无日期 ${noReleaseDate}`)
out.push('')
out.push('| 年份 | 条数 |')
out.push('|---|---|')
for (const [year, count] of [...releaseYears.entries()].sort((a, b) => a[0] - b[0])) {
  out.push(`| ${year} | ${count} |`)
}
out.push('')

process.stdout.write(out.join('\n'))
