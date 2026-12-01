#!/usr/bin/env node
// ============================================================
// 按官方定数分档统计 std_dev 分布
//
// 用途：为「σ 分级阈值」提供按档设定的依据。σ 与定数强相关——低定数谱大家都打
// SSS+，离散度天然小——用一套全局阈值（3.6/4.2/4.8）会把两端的谱面判错。
//
// 数据源：项目资料/ 下的 df-music-data.json 与 df-chart-stats.json
//   （由 scripts/calc-year-correction.mjs 拉取并缓存）
//
// 用法: node scripts/analyze-stdev-by-level.mjs
// ============================================================

import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = resolve(ROOT, '项目资料')

const stats = JSON.parse(readFileSync(resolve(CACHE, 'df-chart-stats.json'), 'utf8'))
const music = JSON.parse(readFileSync(resolve(CACHE, 'df-music-data.json'), 'utf8'))

// songId(字符串) → ds[]（各难度官方定数）
const dsOf = new Map()
for (const s of music) dsOf.set(String(s.id), s.ds ?? [])

const buckets = new Map() // 整数定数 → std_dev[]
for (const [id, entries] of Object.entries(stats.charts ?? {})) {
  const ds = dsOf.get(id)
  if (!ds) continue
  // 只统计 Expert 及以上（level_index >= 2），与年度校正的口径一致
  for (let i = 2; i < entries.length; i++) {
    const e = entries[i]
    if (typeof e?.std_dev !== 'number' || !(e.cnt > 0)) continue
    const lv = ds[i]
    if (!(lv > 0)) continue
    const key = Math.floor(lv)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(e.std_dev)
  }
}

const q = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(s.length * p)))]
}

const rows = [...buckets.entries()].sort((a, b) => a[0] - b[0])
  .filter(([, v]) => v.length >= 5)

const lines = [
  '| 定数档 | n | P50 | P75 | P85 | P95 |',
  '|---|---|---|---|---|---|',
]
for (const [lv, arr] of rows) {
  lines.push(`| ${lv}~${lv + 1} | ${arr.length} | ${q(arr, 0.5).toFixed(2)} | ${q(arr, 0.75).toFixed(2)} | ${q(arr, 0.85).toFixed(2)} | ${q(arr, 0.95).toFixed(2)} |`)
}
process.stdout.write(lines.join('\n') + '\n')
