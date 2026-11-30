// ============================================================
// stats — 成绩统计页分组统计（我的记录式统计面板）
// 按 难度 / 歌曲等级 / 达成等级 / 曲包 四个维度筛选曲库与成绩，
// 输出曲目总数、已游玩、评级分布、平均达成率、AP 数、最高定数。
// 口径：曲目总数/已游玩按曲目（songId 去重），评级/达成率/AP 按全部成绩。
// ============================================================

import type { LevelIndex, Song } from '@/types'
import type { ScoreRecord } from '@/db/database'
import { LEVEL_INDEX_MAP } from '@/data/constants'
import { UTAGE_ID_THRESHOLD } from '@/config/algorithms'
import { formatVersionLabel } from '@/data/versions'
import { computeDxStar } from '@/utils/dxStar'

export type StatsDimension = 'difficulty' | 'level' | 'rate' | 'genre' | 'version'

/** 统计面板筛选条件 */
export interface StatsFilter {
  dimension: StatsDimension
  /** 'all' 或维度具体值（如 'MASTER' / '14+' / 'sssp' / '流行&动漫'） */
  value: string
  /** 难度二级筛选（仅 rate / genre 维度生效），'all' 表示全部难度 */
  difficulty: 'all' | LevelIndex
}

export interface RateDistEntry {
  key: 'clear' | 's' | 'sp' | 'ss' | 'ssp' | 'sss' | 'sssp'
  label: string
  /** 累计口径：达到该档及以上的成绩数（clear 为有成绩的全部） */
  count: number
}

/** FC / FS / 星数分布条目 */
export interface AchievementDistEntry {
  key: string
  label: string
  /** 累计口径（星数为互斥口径） */
  count: number
}

/** 分组统计结果 */
export interface GroupedStats {
  /** 符合筛选的曲目总数（songId 去重） */
  totalSongs: number
  /** 已游玩曲目数（有 ≥1 条符合条件成绩） */
  playedSongs: number
  /** 游玩率 0–100（1 位小数） */
  playRate: number
  /** SSS+/SSS/SS/S 评级分布（按全部成绩计数） */
  rateDist: RateDistEntry[]
  /** FC/FC+/AP/AP+ 累计分布 */
  fcDist: AchievementDistEntry[]
  /** FS/FS+/FDX/FDX+ 累计分布 */
  fsDist: AchievementDistEntry[]
  /** DX 星数分布（1–5 星，互斥） */
  starDist: AchievementDistEntry[]
  /** 分类下的谱面总数（分布条的分母） */
  totalCharts: number
  /** 平均达成率（2 位小数） */
  avgAchievement: number
  /** AP / AP+ 成绩数 */
  apCount: number
  /** AP+（app）成绩数 */
  apPlusCount: number
  /** 最高定数 */
  maxLevelValue: number
  /** 最高定数对应曲名 */
  maxLevelTitle: string
}

// ---- 标签常量 ----

export const ALL_TAB = { value: 'all', label: '全部' }

export const DIFFICULTY_TABS: { value: string; label: string }[] = [
  ALL_TAB,
  ...[0, 1, 2, 3, 4].map(i => ({ value: String(i), label: LEVEL_INDEX_MAP[i as LevelIndex].label })),
]

/** 达成等级 — 评级组 */
export const RATE_TABS: { value: string; label: string }[] = [
  ALL_TAB,
  { value: 'sssp', label: 'SSS+' },
  { value: 'sss', label: 'SSS' },
  { value: 'ss', label: 'SS' },
  { value: 's', label: 'S' },
  { value: 'below_s', label: 'S以下' },
]

/** 达成等级 — FC 组 */
export const FC_TABS: { value: string; label: string }[] = [
  { value: 'app', label: 'AP+' },
  { value: 'ap', label: 'AP' },
  { value: 'fcp', label: 'FC+' },
  { value: 'fc', label: 'FC' },
]

/** 达成等级 — FS 组 */
export const FS_TABS: { value: string; label: string }[] = [
  { value: 'fsdp', label: 'FDX+' },
  { value: 'fsd', label: 'FDX' },
  { value: 'fsp', label: 'FS+' },
  { value: 'fs', label: 'FS' },
]

/** 达成等级 — 星数（互斥口径，需要曲库物量才能换算） */
export const STAR_TABS: { value: string; label: string }[] = [5, 4, 3, 2, 1].map((n) => ({
  value: `star${n}`,
  label: `${n}★`,
}))

// ---- 标签生成器 ----

/** 动态提取曲库中的歌曲等级标签，按定数升序 */
export function getLevelTabs(songs: Song[]): { value: string; label: string }[] {
  const order = new Map<string, number>()
  for (const song of songs) {
    for (const d of [...song.difficulties.standard, ...song.difficulties.dx]) {
      if (d.levelValue <= 0) continue
      const cur = order.get(d.level)
      if (cur == null || d.levelValue < cur) order.set(d.level, d.levelValue)
    }
  }
  const levels = [...order.entries()].sort((a, b) => a[1] - b[1]).map(([level]) => level)
  return [ALL_TAB, ...levels.map(level => ({ value: level, label: level }))]
}

/** 动态提取曲库中的曲包（genre）标签，去重并按中文排序 */
export function getGenreTabs(songs: Song[]): { value: string; label: string }[] {
  const genres = [...new Set(songs.map(s => s.genre).filter(Boolean))]
  genres.sort((a, b) => a.localeCompare(b, 'zh'))
  return [ALL_TAB, ...genres.map(g => ({ value: g, label: g }))]
}

/** 动态提取曲库中的国服版本标签，按年份升序 */
export function getVersionTabs(songs: Song[]): { value: string; label: string }[] {
  const labels = new Set<string>()
  for (const song of songs) {
    if (song.id >= UTAGE_ID_THRESHOLD) continue
    labels.add(formatVersionLabel(song.from, song.version))
  }
  // 「舞萌DX 20XX」按年份排；旧框曲沿用日服版本名、没有年份，排在前面
  const yearOf = (label: string) => Number(label.match(/(\d{4})/)?.[1] ?? 0)
  const sorted = [...labels].sort((a, b) => yearOf(a) - yearOf(b) || a.localeCompare(b, 'zh'))
  return [ALL_TAB, ...sorted.map(l => ({ value: l, label: l }))]
}

// ---- 统计实现 ----

function chartKey(songId: number, levelIndex: number, songType: string): string {
  return `${songId}-${levelIndex}-${songType}`
}

/** 收集符合筛选的谱面集合（含 SD/DX 双版本）与曲目集合 */
function collectCharts(songs: Song[], filter: StatsFilter): { charts: Set<string>; songIds: Set<number> } {
  const charts = new Set<string>()
  const songIds = new Set<number>()
  for (const song of songs) {
    // 宴会场（ID ≥ 100000）没有定数与难度数据，不参与统计口径
    if (song.id >= UTAGE_ID_THRESHOLD) continue
    const versionLabel = filter.dimension === 'version' ? formatVersionLabel(song.from, song.version) : ''
    const diffs = [
      ...song.difficulties.standard.map(d => ({ ...d, type: 'standard' as const })),
      ...song.difficulties.dx.map(d => ({ ...d, type: 'dx' as const })),
    ]
    let matched = false
    for (const d of diffs) {
      if (filter.dimension === 'difficulty' && filter.value !== 'all' && String(d.levelIndex) !== filter.value) continue
      if (filter.dimension === 'level' && filter.value !== 'all' && d.level !== filter.value) continue
      if (filter.dimension === 'genre' && filter.value !== 'all' && song.genre !== filter.value) continue
      if (filter.dimension === 'version' && filter.value !== 'all' && versionLabel !== filter.value) continue
      if (filter.difficulty !== 'all' && d.levelIndex !== filter.difficulty) continue
      charts.add(chartKey(song.id, d.levelIndex, d.type))
      matched = true
    }
    if (matched) songIds.add(song.id)
  }
  return { charts, songIds }
}

/**
 * 构建「成绩 → DX 星数」解析器。
 * 星数要用曲库物量（dxScore ÷ 物量×3）才换算得出来，光凭 ScoreRecord 不够，
 * 所以单独成函数，供统计与筛选两处共用。
 */
export function buildStarResolver(songs: Song[]): (s: ScoreRecord) => number {
  const notesMap = new Map<string, number>()
  for (const song of songs) {
    for (const d of song.difficulties.standard) {
      if (d.notes?.total) notesMap.set(chartKey(song.id, d.levelIndex, 'standard'), d.notes.total)
    }
    for (const d of song.difficulties.dx) {
      if (d.notes?.total) notesMap.set(chartKey(song.id, d.levelIndex, 'dx'), d.notes.total)
    }
  }
  return (s: ScoreRecord): number => {
    const total = notesMap.get(chartKey(s.songId, s.levelIndex, s.songType))
    if (!total || !(s.dxScore > 0)) return 0
    return computeDxStar(s.dxScore, total).stars
  }
}

/**
 * rate / fc / fs / star 值匹配（达成等级维度）。
 * 支持聚合值：'ss'（ssp+ss）、's'（sp+s）、'below_s'（aaa 及以下）。
 * 星数需要物量，须传入 buildStarResolver 的结果，否则星级一律不匹配。
 */
export function matchRateValue(
  s: ScoreRecord,
  value: string,
  starOf?: (s: ScoreRecord) => number,
): boolean {
  switch (value) {
    case 'all':
      return true
    case 'clear':
      // 分布条的「通关」= 有该谱成绩，钻取时不需要再过滤
      return true
    case 'sssp':
      return s.rate === 'sssp'
    case 'sss':
      return s.rate === 'sss'
    case 'ss':
      return s.rate === 'ssp' || s.rate === 'ss'
    case 's':
      return s.rate === 'sp' || s.rate === 's'
    case 'below_s':
      return !['sssp', 'sss', 'ssp', 'ss', 'sp', 's'].includes(s.rate)
    case 'app':
    case 'ap':
    case 'fcp':
    case 'fc':
      return s.fcType === value
    case 'fsdp':
    case 'fsd':
    case 'fsp':
    case 'fs':
      return s.fsType === value
    default:
      if (value.startsWith('star')) {
        return starOf ? starOf(s) === Number(value.slice(4)) : false
      }
      return false
  }
}

/** 评级从低到高，用于累计口径比较 */
const RATE_ASC = ['d', 'c', 'b', 'bb', 'bbb', 'a', 'aa', 'aaa', 's', 'sp', 'ss', 'ssp', 'sss', 'sssp']
const FC_ASC = ['fc', 'fcp', 'ap', 'app']
const FS_ASC = ['fs', 'fsp', 'fsd', 'fsdp']

/** 分布条定义。评级与 FC/FS 为累计口径（≥ 该档），星数为互斥口径。 */
const RATE_DIST_DEFS: { key: RateDistEntry['key']; label: string; min?: string }[] = [
  { key: 'clear', label: '通关' },
  { key: 's', label: 'S', min: 's' },
  { key: 'sp', label: 'S+', min: 'sp' },
  { key: 'ss', label: 'SS', min: 'ss' },
  { key: 'ssp', label: 'SS+', min: 'ssp' },
  { key: 'sss', label: 'SSS', min: 'sss' },
  { key: 'sssp', label: 'SSS+', min: 'sssp' },
]

const FC_DIST_DEFS: { key: string; label: string; min: string }[] = [
  { key: 'fc', label: 'FC', min: 'fc' },
  { key: 'fcp', label: 'FC+', min: 'fcp' },
  { key: 'ap', label: 'AP', min: 'ap' },
  { key: 'app', label: 'AP+', min: 'app' },
]

const FS_DIST_DEFS: { key: string; label: string; min: string }[] = [
  { key: 'fs', label: 'FS', min: 'fs' },
  { key: 'fsp', label: 'FS+', min: 'fsp' },
  { key: 'fsd', label: 'FDX', min: 'fsd' },
  { key: 'fsdp', label: 'FDX+', min: 'fsdp' },
]

const STAR_DIST_DEFS = [5, 4, 3, 2, 1].map(n => ({ key: String(n), label: `${n}★` }))

/**
 * 按筛选条件计算分组统计。
 * @param scores — 全部本地成绩
 * @param songs — 曲库
 * @param filter — 筛选条件
 */
export function computeStats(scores: ScoreRecord[], songs: Song[], filter: StatsFilter): GroupedStats {
  const { charts, songIds } = collectCharts(songs, filter)
  const starOf = buildStarResolver(songs)

  const scorable = scores.filter(s =>
    charts.has(chartKey(s.songId, s.levelIndex, s.songType)) &&
    (filter.dimension !== 'rate' || matchRateValue(s, filter.value, starOf)),
  )

  // 曲目总数 / 已游玩
  const playedSongIds = new Set(scorable.map(s => s.songId))
  const totalSongs = songIds.size
  const playedSongs = playedSongIds.size

  // 平均达成率
  const avgAchievement = scorable.length > 0
    ? Math.round(scorable.reduce((sum, s) => sum + s.achievements, 0) / scorable.length * 100) / 100
    : 0

  // AP 数
  const apCount = scorable.filter(s => s.fcType === 'ap' || s.fcType === 'app').length
  const apPlusCount = scorable.filter(s => s.fcType === 'app').length

  // 最高定数
  let maxLevelValue = 0
  let maxLevelTitle = ''
  for (const s of scorable) {
    if (s.levelValue > maxLevelValue) {
      maxLevelValue = s.levelValue
      maxLevelTitle = s.songTitle
    }
  }

  // 评级分布（累计口径：clear 为全部有成绩者，其余为 ≥ 该档）
  const rateDist: RateDistEntry[] = RATE_DIST_DEFS.map(def => ({
    key: def.key,
    label: def.label,
    count: def.min == null
      ? scorable.length
      : scorable.filter(s => RATE_ASC.indexOf(s.rate) >= RATE_ASC.indexOf(def.min!)).length,
  }))

  // FC / FS 分布（累计口径）
  const fcDist: AchievementDistEntry[] = FC_DIST_DEFS.map(def => ({
    key: def.key,
    label: def.label,
    count: scorable.filter(s => s.fcType != null && FC_ASC.indexOf(s.fcType) >= FC_ASC.indexOf(def.min)).length,
  }))
  const fsDist: AchievementDistEntry[] = FS_DIST_DEFS.map(def => ({
    key: def.key,
    label: def.label,
    count: scorable.filter(s => s.fsType != null && FS_ASC.indexOf(s.fsType) >= FS_ASC.indexOf(def.min)).length,
  }))

  // 星数分布（互斥口径），复用上面构建的解析器
  const starDist: AchievementDistEntry[] = STAR_DIST_DEFS.map(def => ({
    key: def.key,
    label: def.label,
    count: scorable.filter(s => starOf(s) === Number(def.key)).length,
  }))

  return {
    totalSongs,
    playedSongs,
    playRate: totalSongs > 0 ? Math.round(playedSongs / totalSongs * 1000) / 10 : 0,
    rateDist,
    fcDist,
    fsDist,
    starDist,
    totalCharts: charts.size,
    avgAchievement,
    apCount,
    apPlusCount,
    maxLevelValue,
    maxLevelTitle,
  }
}
