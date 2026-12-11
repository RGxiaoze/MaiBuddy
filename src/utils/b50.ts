// ============================================================
// B50 composition — compute best-50 rating from local scores
// ============================================================

import type { ScoreRecord } from '@/db/database'
import type { Song } from '@/types'
import type { DfScore } from '@/services/adapter'
import { computeRating } from './rating'
import { inferInstallYearFromVersion } from '@/data/versions'
import { MAX_ACHIEVEMENTS, UTAGE_ID_THRESHOLD, B35_SIZE, B15_SIZE } from '@/config/algorithms'

/** B50 result entry — best score for a single chart */
export interface B50Entry {
  songId: number
  songTitle: string
  levelIndex: number
  level: string
  levelValue: number
  songType: string
  achievements: number
  rate: string
  dxRating: number
  dxScore: number
  fcType: string | null
  fsType: string | null
  isNew: boolean
}

/** Full B50 result */
export interface B50Result {
  best35: B50Entry[]
  best15: B50Entry[]
  best35Total: number
  best15Total: number
  totalRating: number
}

/**
 * 由「在线查分」结果构造 B50。
 *
 * 在线查分拿到的是逐条 DfScore，本地拿到的是 IndexedDB 里的成绩；两者归约成
 * 同一个 `B50Result`，推荐、路线图与统计面板才能共用同一套消费代码。
 *
 * 这里**不做排序或截断** —— 接口返回的就是该玩家的 B35 / B15，顺序与条数以它为定。
 */
export function buildB50FromOnline(best35: DfScore[], best15: DfScore[]): B50Result {
  const toEntry = (s: DfScore, isNew: boolean): B50Entry => ({
    songId: s.songId,
    songTitle: s.title,
    levelIndex: s.levelIndex,
    level: s.level,
    levelValue: s.levelValue,
    songType: s.songType,
    achievements: s.achievements,
    rate: s.rate,
    dxRating: s.dxRating,
    dxScore: s.dxScore,
    fcType: s.fcType,
    fsType: s.fsType,
    isNew,
  })

  const entries35 = best35.map((s) => toEntry(s, false))
  const entries15 = best15.map((s) => toEntry(s, true))
  const best35Total = entries35.reduce((sum, e) => sum + e.dxRating, 0)
  const best15Total = entries15.reduce((sum, e) => sum + e.dxRating, 0)

  return {
    best35: entries35,
    best15: entries15,
    best35Total,
    best15Total,
    totalRating: best35Total + best15Total,
  }
}

/** Theoretical maximum rating result — both SSS+ ceiling and AP ceiling */
export interface TheoreticalMaxResult {
  /** 纯 SSS+ 理论天花板（所有 B50 谱面达成率 100.5%，无 AP 加成） */
  sssPlusMax: number
  /** AP 理论天花板（在 SSS+ 基础上每条 +1 AP 加成） */
  apMax: number
}

/**
 * Sort B50 entries: rating desc → levelValue desc → achievements desc.
 */
export function sortByRating(a: B50Entry, b: B50Entry): number {
  if (a.dxRating !== b.dxRating) return b.dxRating - a.dxRating
  if (a.levelValue !== b.levelValue) return b.levelValue - a.levelValue
  return b.achievements - a.achievements
}

/**
 * Build B50 candidate pools from song list.
 * Each song contributes its highest-difficulty chart (non-utage).
 * @returns { oldPool, newPool } sorted by levelValue descending
 */
function buildTheoreticalPools(songs: Song[]): {
  oldPool: { levelValue: number }[]
  newPool: { levelValue: number }[]
} {
  const oldPool: { levelValue: number }[] = []
  const newPool: { levelValue: number }[] = []
  const latestYear = latestCnYearOf(songs)

  for (const song of songs) {
    if (song.id >= UTAGE_ID_THRESHOLD) continue
    let bestLevelValue = 0
    for (const diff of [...song.difficulties.standard, ...song.difficulties.dx]) {
      if (diff.levelValue > bestLevelValue) {
        bestLevelValue = diff.levelValue
      }
    }
    if (bestLevelValue <= 0) continue
    if (isCurrentVersionSong(song, latestYear)) {
      newPool.push({ levelValue: bestLevelValue })
    } else {
      oldPool.push({ levelValue: bestLevelValue })
    }
  }

  oldPool.sort((a, b) => b.levelValue - a.levelValue)
  newPool.sort((a, b) => b.levelValue - a.levelValue)
  return { oldPool, newPool }
}

/**
 * Compute the theoretical maximum DX Rating achievable with the current song library
 * at SSS+ achievement (100.5%, no AP bonus).
 *
 * @param songs - 全曲库列表
 * @returns 纯 SSS+ 理论最高 DX Rating
 */
export function computeTheoreticalMaxRating(songs: Song[]): number {
  const { oldPool, newPool } = buildTheoreticalPools(songs)
  const bestOld = oldPool.slice(0, B35_SIZE)
  const bestNew = newPool.slice(0, B15_SIZE)

  let total = 0
  for (const e of bestOld) total += computeRating(e.levelValue, MAX_ACHIEVEMENTS)
  for (const e of bestNew) total += computeRating(e.levelValue, MAX_ACHIEVEMENTS)

  return total
}

/**
 * 理论最高 DX Rating（含 AP 加成）。
 * 在 SSS+ 天花板基础上，每首 B50 谱面再 +1（AP 判定）。
 */
export function computeTheoreticalMaxRatingAP(songs: Song[]): number {
  const { oldPool, newPool } = buildTheoreticalPools(songs)
  const bestOld = oldPool.slice(0, B35_SIZE)
  const bestNew = newPool.slice(0, B15_SIZE)
  const entryCount = bestOld.length + bestNew.length

  let total = 0
  for (const e of bestOld) total += computeRating(e.levelValue, MAX_ACHIEVEMENTS)
  for (const e of bestNew) total += computeRating(e.levelValue, MAX_ACHIEVEMENTS)

  return total + entryCount
}

/**
 * 计算理论最高 Rating 两档值。
 * @returns { sssPlusMax, apMax } — SSS+ 纯天花板 与 AP 天花板
 */
export function computeTheoreticalMaxBoth(songs: Song[]): TheoreticalMaxResult {
  const { oldPool, newPool } = buildTheoreticalPools(songs)
  const bestOld = oldPool.slice(0, B35_SIZE)
  const bestNew = newPool.slice(0, B15_SIZE)
  const entryCount = bestOld.length + bestNew.length

  let base = 0
  for (const e of bestOld) base += computeRating(e.levelValue, MAX_ACHIEVEMENTS)
  for (const e of bestNew) base += computeRating(e.levelValue, MAX_ACHIEVEMENTS)

  return { sssPlusMax: base, apMax: base + entryCount }
}

/**
 * Compute B50 from local scores + song metadata.
 *
 * 算法步骤：
 * 1. 对每个 (songId + levelIndex) 组合保留最高达成率的成绩
 * 2. 跳过宴会场曲目（ID ≥ 100000）
 * 3. 为每条成绩计算 DX Rating（优先用已有的 dxRating，否则公式计算）
 * 4. 按 Rating 降序 → 定数降序 → 达成率降序排列
 * 5. 按 isNew 分成旧曲池（取前 B35 首）和新曲池（取前 B15 首）
 * 6. 分别累加两池的 Rating 总和
 *
 * @param scores - IndexedDB 中所有成绩记录
 * @param songMap - Map<songId, Song> 用于查 isNew 和曲目元数据
 * @returns B50 结果（两池条目 + 各池总和 + 总 Rating）
 */
export function computeB50(scores: ScoreRecord[], songMap: Map<number, Song>): B50Result {
  // Step 1: for each (songId + levelIndex), keep only the best achievement
  const bestByChart = new Map<string, ScoreRecord>()
  for (const s of scores) {
    const key = `${s.songId}-${s.levelIndex}`
    const existing = bestByChart.get(key)
    if (!existing || s.achievements > existing.achievements) {
      bestByChart.set(key, s)
    }
  }

  // Step 2: build B50 entries, computing per-chart rating
  const latestYear = latestCnYearOf(songMap.values())
  const entries: B50Entry[] = []
  for (const s of bestByChart.values()) {
    const song = songMap.get(s.songId)

    // Skip utage (song_id >= UTAGE_ID_THRESHOLD)
    if (s.songId >= UTAGE_ID_THRESHOLD) continue

    // For scores that already have a pre-computed dxRating, use it
    // Otherwise compute from levelValue + achievements
    // 取整是必须的：落雪等来源给的是浮点评分，而舞萌总 Rating 是整数相加
    const levelValue = s.levelValue
    const dxRating = s.dxRating > 0 ? Math.floor(s.dxRating) : computeRating(levelValue, s.achievements, s.fcType)

    if (dxRating <= 0) continue

    entries.push({
      songId: s.songId,
      songTitle: s.songTitle,
      levelIndex: s.levelIndex,
      level: s.level,
      levelValue,
      songType: s.songType,
      achievements: s.achievements,
      rate: s.rate,
      dxRating,
      dxScore: s.dxScore,
      fcType: s.fcType,
      fsType: s.fsType,
      isNew: song ? isCurrentVersionSong(song, latestYear) : false,
    })
  }

  // Step 3: sort by rating desc
  entries.sort(sortByRating)

  // Step 4: split into old (best35) and new (best15)
  const oldPool: B50Entry[] = []
  const newPool: B50Entry[] = []
  for (const e of entries) {
    if (e.isNew) {
      newPool.push(e)
    } else {
      oldPool.push(e)
    }
  }

  // Step 5: take top N
  const best35 = oldPool.slice(0, B35_SIZE)
  const best15 = newPool.slice(0, B15_SIZE)

  const best35Total = best35.reduce((sum, e) => sum + e.dxRating, 0)
  const best15Total = best15.reduce((sum, e) => sum + e.dxRating, 0)

  return {
    best35,
    best15,
    best35Total,
    best15Total,
    totalRating: best35Total + best15Total,
  }
}

/**
 * 曲目的国服版本年度；无法判定时返回 0。
 *
 * B15（新曲池）按**国服年度**划分，不看日服版本号：水鱼的 `from` 是日服版本名，
 * 国服实装顺序与之不同，玩家关心的是国服版本。
 */
export function cnVersionYearOf(song: Song): number {
  return inferInstallYearFromVersion(song.version) ?? 0
}

/** 曲库中最新的国服版本年度，0 表示无法判定 */
export function latestCnYearOf(songs: Iterable<Song>): number {
  let latest = 0
  for (const s of songs) {
    const y = cnVersionYearOf(s)
    if (y > latest) latest = y
  }
  return latest
}

/**
 * 是否属于新曲池（B15）。
 *
 * - **当前年度**的曲：全部纳入
 * - **上一年度**的曲：仅当数据源仍把它标为新曲（`is_new`）时纳入
 *   —— 这是版本切换的过渡期：新版本刚上线时，上一代的曲还在 B15 里；
 *   平稳期 `is_new` 被置 false，B15 回落到单版本。
 *
 * 也因此，某个谱不会「到了下个版本还一直留在 B15」：年度落后两代即退出。
 */
export function isCurrentVersionSong(song: Song, latestYear: number): boolean {
  const year = cnVersionYearOf(song)
  if (!year || !latestYear) return song.isNew
  if (year === latestYear) return true
  if (year === latestYear - 1) return song.isNew
  return false
}
