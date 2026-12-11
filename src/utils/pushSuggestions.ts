// ============================================================
// Push suggestions v2 — scan song DB instead of player scores
// Three-target gain calculation per suggestion
// ============================================================

import type { ScoreRecord } from '@/db/database'
import type { Song } from '@/types'
import type { ChartStatSummary } from '@/services/statsService'
import { type B50Result, latestVersionOf, isCurrentVersionSong } from './b50'
import { computeRating, minAchievementForRating, nextRankTargets } from './rating'
import { classifyDifficulty, achievableTargetFor, typicalAchievement, TYPICAL_STRETCH, TYPICAL_STRETCH_B15, type LevelSample } from './difficultyTier'
import { isChartExcluded } from '@/data/excluded-charts'
import { isLevelJumpChart } from '@/data/level-jump-charts'
import { predictLevelToAch } from './regression'
import {
  MAX_ACHIEVEMENTS, UTAGE_ID_THRESHOLD, B35_FALLBACK_LEVEL, B35_MODE_MIN_COUNT,
  SKIP_LOW_LEVEL, SKIP_LOW_ACH,
  SUGGESTION_SORT_TOLERANCE,
  B15_SIZE, MAX_B15_SUGGESTIONS, MAX_B35_SUGGESTIONS, MAX_ESTIMATED_PER_POOL,
  RECOMMEND_CAP_ABOVE_MODE, RECOMMEND_CAP_SIMPLE_ABOVE_MODE, SIMPLE_FIT_DIFF_GAP, SIMPLE_TARGET_FLOOR,
  EARLY_VERSION_MAX, PREDICT_MIN_ACH,
  FILL_MIN_ACH, FILL_LEVEL_ABOVE_POOL, FILL_LEVEL_ABOVE_MODE, FILL_TARGET_TOLERANCE,
  LEVEL_JUMP_FIT_GAP,
} from '@/config/algorithms'

// ---- Types ----

/** A single target's gain info */
export interface PushGain {
  targetAch: number
  targetRating: number
  ratingGain: number
}

/** A push suggestion with three columns of gains + optional AP column */
export interface PushSuggestion {
  songId: number
  songTitle: string
  levelIndex: number
  level: string
  levelValue: number
  /** Actual achievement (precise) or predicted (estimated) */
  currentAchievements: number
  currentRating: number
  pool: 'b35' | 'b15'
  difficulty: 'easy' | 'medium' | 'hard'
  /**
   * 拟合定数 − 官标定数。
   * 负 = 实际比标称容易（水分），正 = 实际更难。
   * 描述谱面本身，对已 SSS 的谱仍有参考价值。
   */
  fitDelta?: number
  /**
   * 拉伸档位：1 = 核心推荐（默认拉伸）；2/3 = 核心不够时逐步放宽目标补出来的
   * 备选，由调用方在列表末尾单独展示，不与核心推荐混排。
   */
  tier?: 1 | 2 | 3
  /**
   * 填充段条目：核心推荐填不满名额时，按「挤进池子的成本」补位。
   * UI 单独分组（「更多困难/低收益谱面」），不与核心推荐混排。
   */
  fill?: true
  /** 填充段：挤进池子所需的最低达成率（t*，可能低于 97% 的目标下限） */
  fillThreshold?: number
  /**
   * 定数「跳级」谱面：2022 年后的调整让它跨过档位，旧成绩按低一档产生，
   * 拟合定数容易虚高。只出现在填充段末尾，卡片上会标注。
   */
  levelJump?: true
  sssPlusRate: number
  /** 全服 AP 率（来自 chart_stats.fc_dist），用于 AP 推分排序 */
  apRate: number
  /** Three gains: [SS+(99%), SSS(100%), SSS+(100.5%)] */
  gains: [PushGain, PushGain, PushGain]
  /** Optional AP gain — only present when SSS+ gain is already 0 */
  apGain?: PushGain
  /** Precision: 'precise' when player achievement is known; 'estimated' otherwise */
  precision: 'precise' | 'estimated'
  /** 全服样本是否可信；false 表示样本偏斜（隐藏区域等），排序时靠后 */
  reliable?: boolean
}

export interface PushSuggestionsResult {
  suggestions: PushSuggestion[]
  /** Non-empty for B50-only data (no full scores imported) */
  precisionNote?: string
}

// ---- Internal helpers ----

function computeLevelMode(levels: number[], precision: number = 0.1): number {
  if (levels.length === 0) return 0
  const freq = new Map<number, number>()
  for (const lv of levels) {
    const rounded = Math.round(lv / precision) * precision
    freq.set(rounded, (freq.get(rounded) || 0) + 1)
  }
  let mode = 0
  let maxFreq = 0
  for (const [lv, f] of freq) {
    if (f > maxFreq || (f === maxFreq && lv > mode)) {
      maxFreq = f
      mode = lv
    }
  }
  return mode
}

/**
 * 推荐定数上限：以 B35 众数（稳定水平）为锚点。
 *
 * 不用 B1 —— 一条侥幸打出的高分不该把整张推荐表拉到那个强度。
 * 实测有玩家 B1 在 14+ 而 B35 的 24/35 落在 13+，锚 B1 会满屏 14.5+。
 * 返回 null 表示没有 B50，调用方应退回旧规则。
 */
export function computeRecommendCaps(b50: B50Result): { capBase: number | null; capSimple: number | null } {
  const levels = b50.best35.length > 0
    ? b50.best35.map(e => e.levelValue)
    : b50.best15.map(e => e.levelValue)
  if (levels.length === 0) return { capBase: null, capSimple: null }

  // 样本偏少时众数不稳定（5 条里 2 条就能成众数），退回中位数
  const anchor = levels.length >= B35_MODE_MIN_COUNT
    ? computeLevelMode(levels)
    : median(levels)

  // 一位小数取整，避免 14.0 + 0.3 = 14.300000000000001 把 14.3 挡掉
  const round1 = (v: number) => Math.round(v * 10) / 10
  return {
    capBase: round1(anchor + RECOMMEND_CAP_ABOVE_MODE),
    capSimple: round1(anchor + RECOMMEND_CAP_SIMPLE_ABOVE_MODE),
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** 「特简单」：拟合定数比官标低至少 SIMPLE_FIT_DIFF_GAP，且拟合定数已知（>0） */
export function isSimpleChart(levelValue: number, fitDiff?: number): boolean {
  if (!fitDiff || fitDiff <= 0) return false
  return Math.round((levelValue - fitDiff) * 10) / 10 >= SIMPLE_FIT_DIFF_GAP
}

const DIFF_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 }

/** 单池内的推荐排序：非 AP 按 SSS+ 收益降序，AP 条目统一排在后 */
function compareSuggestion(a: PushSuggestion, b: PushSuggestion): number {
  const aHasAP = !!(a.apGain && a.apGain.ratingGain > 0)
  const bHasAP = !!(b.apGain && b.apGain.ratingGain > 0)

  if (aHasAP && bHasAP) {
    if (a.apRate !== b.apRate) return b.apRate - a.apRate
    if (a.levelValue !== b.levelValue) return a.levelValue - b.levelValue
    return DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]
  }
  if (aHasAP !== bHasAP) return aHasAP ? 1 : -1

  // 排序按「下一档收益」：S+ 玩家该看到「打到 SS 能拿多少」，
  // 而不是被 SSS+ 的虚高收益带着去追一个打不到的目标。
  const aScore = a.gains[0].ratingGain
  const bScore = b.gains[0].ratingGain
  if (Math.abs(bScore - aScore) < SUGGESTION_SORT_TOLERANCE) {
    // 同收益时：样本偏斜（隐藏区域等）的谱靠后，再按定数降序
    const aUnreliable = a.reliable === false ? 1 : 0
    const bUnreliable = b.reliable === false ? 1 : 0
    if (aUnreliable !== bUnreliable) return aUnreliable - bUnreliable
    return b.levelValue - a.levelValue
  }
  return bScore - aScore
}

/**
 * 按定数分档的加权配额。
 *
 * 纯收益排序会让高定数谱垄断列表（它们的 ratingGain 天然更大）。
 * 但只是「每档平均取」也不够 —— 推荐的主流应落在玩家舒适区附近：
 * B35 里 24/35 是 13+ 的人，该看到 13.3~13.4 的鸟与 13.0 以下的鸟加，
 * 而不是一堆贴着上限的 13.5。
 *
 * 权重以 B35 众数为原点，定数越高名额越少；低于舒适区的不受惩罚
 * （「低定数 + 更高达成率」同样是有效路线）。每档配额是硬上限，
 * 候选不够时宁可少给，也不拿上限档凑数。
 */
export function applyLevelQuota(pool: PushSuggestion[], max: number, mode: number): PushSuggestion[] {
  const byLevel = new Map<number, PushSuggestion[]>()
  for (const s of pool) {
    const key = Math.round(s.levelValue * 10) / 10
    const list = byLevel.get(key)
    if (list) list.push(s)
    else byLevel.set(key, [s])
  }
  for (const list of byLevel.values()) list.sort(compareSuggestion)

  const levels = [...byLevel.keys()].sort((a, b) => a - b)
  const weights = new Map<number, number>()
  let totalWeight = 0
  for (const lv of levels) {
    const w = quotaWeight(lv - mode)
    if (w <= 0) continue
    weights.set(lv, w)
    totalWeight += w
  }

  // 全部落在上限之外（候选通常已被 capBase 过滤，这里只是兜底）
  if (totalWeight === 0) {
    return pool.slice().sort(compareSuggestion).slice(0, max)
  }

  const out: PushSuggestion[] = []
  for (const lv of levels) {
    const w = weights.get(lv)
    if (w === undefined) continue
    // 至少给 1 条，避免整档被四舍五入抹掉
    const quota = Math.max(1, Math.round(max * w / totalWeight))
    out.push(...byLevel.get(lv)!.slice(0, quota))
  }

  // 定数升序：定数更高的自然靠后
  out.sort((a, b) => a.levelValue - b.levelValue || compareSuggestion(a, b))
  return out.slice(0, max)
}

/**
 * 分档权重：`offset` = 该档定数 − 舒适区众数。
 * 0.05 的容差用于吸收 13.3 − 13.2 这类浮点尾数。
 */
function quotaWeight(offset: number): number {
  if (offset <= 0.05) return 1.0
  if (offset <= 0.15) return 0.8
  if (offset <= 0.25) return 0.5
  if (offset <= 0.35) return 0.25
  return 0
}

function makeSuggestion(
  songId: number, songTitle: string,
  levelIndex: number, level: string, levelValue: number,
  currentAch: number, currentRating: number,
  pool: 'b35' | 'b15',
  difficulty: 'easy' | 'medium' | 'hard',
  sssPlusRate: number,
  apRate: number,
  precision: 'precise' | 'estimated',
  floorRating: number,
  targetLevels: readonly number[],
  targetCeiling?: number,
): PushSuggestion {
  // 目标不因「你该档平均只有 99%」而压缩。
  // 推分本就是突破：实测有玩家地板 308，13.8 推到 100.5% 是 310（能进池），
  // 但目标被压到 99% 后只有 284，收益归零，整档推荐消失。
  // 推不动的谱由收益计算（目标 rating − 基准）自然过滤，不需要在目标上做二次限制。
  // 唯一的硬上限是破顶保护给的 targetCeiling。
  const ceiling = Math.min(MAX_ACHIEVEMENTS, targetCeiling ?? MAX_ACHIEVEMENTS)
  // 基准取「池子地板」与「当前成绩」的较高者。
  // 只跟地板比会漏掉一种情况：本地成绩已经打上去了，但 B50 还是旧快照
  // （在线查分与本地成绩不同步），于是「推到 100.0%」仍被算成有收益，
  // 而玩家当前已经是 100.5%。
  // 未打过的谱（estimated）用池地板当基准：它们还没在池里算分，
  // 「打进池子」才是真实收益。用预测成绩扣减会让收益恒为 0（预测通常已接近水平）。
  const baseline = precision === 'estimated'
    ? floorRating
    : Math.max(floorRating, currentRating)
  const gains: PushGain[] = targetLevels.map((targetAch) => {
    const cappedTarget = Math.min(ceiling, targetAch)
    const targetRating = computeRating(levelValue, Math.min(cappedTarget, MAX_ACHIEVEMENTS))
    // targetAch 存「实际可达成的目标」（可能被现实目标截断），
    // 否则 UI 会显示「推到 SSS+」却按 SSS 的收益计算，文案与数字对不上
    return { targetAch: Math.min(cappedTarget, MAX_ACHIEVEMENTS), targetRating, ratingGain: Math.max(0, targetRating - baseline) }
  })

  // AP gain: only when SSS+ gain is already 0 (no more rating from achievement)
  let apGain: PushGain | undefined
  if (gains[2].ratingGain === 0) {
    const cappedTarget = Math.min(ceiling, MAX_ACHIEVEMENTS)
    const apRating = computeRating(levelValue, cappedTarget, 'ap')
    const apGainVal = Math.max(0, apRating - baseline)
    if (apGainVal > 0) {
      apGain = { targetAch: MAX_ACHIEVEMENTS, targetRating: apRating, ratingGain: apGainVal }
    }
  }

  return {
    songId, songTitle, levelIndex, level, levelValue,
    currentAchievements: currentAch,
    currentRating,
    pool,
    difficulty,
    sssPlusRate,
    apRate,
    gains: gains as [PushGain, PushGain, PushGain],
    apGain,
    precision,
  }
}

// ---- Main export ----

/**
 * Generate push suggestions.
 *
 * Scans the full song database for charts in the player's stretch zone
 * (mode+0.1 to mode+0.5), computes three-target gains, and marks precision.
 *
 * @param currentB50 - B50 data (from local compute or Diving-Fish query)
 * @param songMap - full song database Map<songId, Song>
 * @param options.allScores - optional: extends precise layer beyond B50
 * @param options.getStats - optional: chart stats for difficulty classification
 * @returns { suggestions, precisionNote }
 */
export function computePushSuggestions(
  currentB50: B50Result,
  songMap: Map<number, Song>,
  options?: {
    allScores?: ScoreRecord[]
    getStats?: (songId: number, level: string) => ChartStatSummary | undefined
    /**
     * 拉伸倍率：1 = 默认（B35 0.5 / B15 0.3）。
     * 核心推荐不够时，调用方会依次用 1.6、2.0 再算一轮补足，
     * 结果标记为 tier 2 / 3 放在列表末尾。
     */
    stretchScale?: number
  },
): PushSuggestionsResult {
  const allScores = options?.allScores
  const getStats = options?.getStats
  const stretchScale = options?.stretchScale ?? 1

  if (currentB50.best35.length === 0 && currentB50.best15.length === 0) {
    return { suggestions: [] }
  }

  // 1. B50 floors
  const floor35 = currentB50.best35.length > 0
    ? currentB50.best35[currentB50.best35.length - 1].dxRating : 0
  // 空池不能把地板当 0：那样任何新曲的收益都等于「目标 rating − 0」，
  // 于是 12.8 的低定数新曲收益虚高，把整张列表占满、B35 一条都出不来。
  // 实测有位测试玩家的 B15 是空池，13 条推荐里 12 条是 12.8~13.4 的新曲，
  // 而他真正该推的 B35 只剩 1 条。空池时借用另一池地板作基准。
  const floor15 = currentB50.best15.length > 0
    ? currentB50.best15[currentB50.best15.length - 1].dxRating
    : floor35

  // 2. Build inB50 + floorKeys
  const inB50 = new Set<string>()
  const floorKeys = new Set<string>()
  if (currentB50.best35.length > 0) {
    floorKeys.add(`${currentB50.best35[currentB50.best35.length - 1].songId}-${currentB50.best35[currentB50.best35.length - 1].levelIndex}`)
  }
  if (currentB50.best15.length > 0) {
    floorKeys.add(`${currentB50.best15[currentB50.best15.length - 1].songId}-${currentB50.best15[currentB50.best15.length - 1].levelIndex}`)
  }
  for (const e of currentB50.best35) inB50.add(`${e.songId}-${e.levelIndex}`)
  for (const e of currentB50.best15) inB50.add(`${e.songId}-${e.levelIndex}`)

  // 3. Regression: predict achievement from B50 level values
  const b50Scores = [
    ...currentB50.best35.map(e => ({ levelValue: e.levelValue, achievements: e.achievements })),
    ...currentB50.best15.map(e => ({ levelValue: e.levelValue, achievements: e.achievements })),
  ]
  // 方案 C：用玩家自己在该定数段的典型成绩定目标（带谱面键，便于排除自身）
  const b50Samples: LevelSample[] = [
    ...currentB50.best35.map(e => ({ levelValue: e.levelValue, achievements: e.achievements, key: `${e.songId}-${e.levelIndex}` })),
    ...currentB50.best15.map(e => ({ levelValue: e.levelValue, achievements: e.achievements, key: `${e.songId}-${e.levelIndex}` })),
  ]
  const predictFn = predictLevelToAch(b50Scores)

  // 全量成绩样本（含没进 B50 的），用于「同定数中位数」预测。
  // 线性回归只用 50 个高分点，对偏科玩家会系统性高估。
  // 低于 PREDICT_MIN_ACH 的记录是初见/试玩，不代表能力，不能拉低预测。
  const allSamples: LevelSample[] = allScores
    ? allScores
        .filter(s => s.achievements >= PREDICT_MIN_ACH)
        .map(s => ({ levelValue: s.levelValue, achievements: s.achievements, key: `${s.songId}-${s.levelIndex}` }))
    : []

  /**
   * 预测玩家在某定数能打到的达成率。
   *
   * 回退顺序：全量成绩的同定数中位数 → B50 的同定数中位数 → 线性回归。
   * 前两级要求同一定数 ±0.3 内至少 5 条成绩，样本不够时宁可退回回归，
   * 也不拿一两条成绩当结论。
   */
  const predictAch = (lv: number, excludeKey?: string): number => {
    const fromAll = typicalAchievement(lv, allSamples, excludeKey)
    if (fromAll !== null) return fromAll
    const fromB50 = typicalAchievement(lv, b50Samples, excludeKey)
    if (fromB50 !== null) return fromB50
    return predictFn(lv)
  }

  // 4. Build precise layer: B50 entries + all available scores
  const preciseScores = new Map<string, number>() // key → achievements
  for (const e of currentB50.best35) {
    preciseScores.set(`${e.songId}-${e.levelIndex}`, e.achievements)
  }
  for (const e of currentB50.best15) {
    preciseScores.set(`${e.songId}-${e.levelIndex}`, e.achievements)
  }
  if (allScores) {
    for (const s of allScores) {
      const key = `${s.songId}-${s.levelIndex}`
      if (inB50.has(key)) continue
      const existing = preciseScores.get(key)
      if (existing === undefined || s.achievements > existing) {
        preciseScores.set(key, s.achievements)
      }
    }
  }

  // 5. Compute mode and stretch zone
  const b35Levels = currentB50.best35.map(e => e.levelValue)
  const mode = b35Levels.length >= B35_MODE_MIN_COUNT
    ? computeLevelMode(b35Levels)
    : (b35Levels.length > 0 ? b35Levels.reduce((s, l) => s + l, 0) / b35Levels.length : B35_FALLBACK_LEVEL)
  // Upper bound: 以 B35 众数（稳定水平）为锚点，见 computeRecommendCaps。
  const { capBase, capSimple } = computeRecommendCaps(currentB50)

  // 无 B50 时退回旧规则，保证新用户仍有建议
  const STRETCH_UPPER_B35 = capBase ?? (mode > 14 ? mode + 0.3 : (mode > 0 ? mode + 0.5 : B35_FALLBACK_LEVEL))
  const STRETCH_UPPER_B15 = capBase ?? (mode > 0 ? mode + 1.0 : B35_FALLBACK_LEVEL)
  // Unified lower bound: mode - 1.0 (covers both B35 optimization and B15 floor replacement)
  const STRETCH_LOWER = mode > 0 ? Math.max(0, mode - 1.0) : 0
  // Progressive widening: when a pool has few entries, widen its lower bound to capture more candidates.
  // 但**最多只放宽到 mode − 1.0**：池子是空的，不等于该从 1 级开始找。
  // 此前空池会把下限设成 0，导致 B15 一条都没有的玩家被推 7 级新曲。
  const b15NotFull = currentB50.best15.length < B15_SIZE
  const b35NotFull = currentB50.best35.length < 35
  let B15_STRETCH_LOWER = STRETCH_LOWER
  let B35_STRETCH_LOWER = STRETCH_LOWER
  if (b15NotFull && currentB50.best15.length >= 5) {
    B15_STRETCH_LOWER = Math.max(0, mode - 0.5)
  }
  if (b35NotFull && currentB50.best35.length >= 5) {
    B35_STRETCH_LOWER = Math.max(0, mode - 0.5)
  }

  // 5b. 填充段：定数上限与候选收集
  const round1 = (v: number) => Math.round(v * 10) / 10
  const b15MaxLv = currentB50.best15.reduce((m, e) => Math.max(m, e.levelValue), 0)
  const b35MaxLv = currentB50.best35.reduce((m, e) => Math.max(m, e.levelValue), 0)
  const fillCapB15 = round1(Math.max(b15MaxLv + FILL_LEVEL_ABOVE_POOL, mode + FILL_LEVEL_ABOVE_MODE))
  const fillCapB35 = round1(Math.max(b35MaxLv + FILL_LEVEL_ABOVE_POOL, mode + FILL_LEVEL_ABOVE_MODE))

  /** 填充段候选：核心区间外，但 SSS+ 时能挤进池子的谱 */
  const fillCandidates: PushSuggestion[] = []

  /**
   * 尝试把一首核心区间外的谱面做成填充候选。
   *
   * 四道闸门：定数上限 → SSS+ 仍进不了池（t\* 不存在）→ 目标超出个人可达 → 真实成绩已达标。
   * 通过后目标取 `max(t*, 97%)`，收益按**池地板**计 —— 这些谱没有可信的个人成绩，
   * 拿地板当基准才回答得了「打这首能不能挤进 B15/B35」。
   */
  const tryFill = (
    song: Song,
    diff: { levelIndex: number; level: string; levelValue: number },
    lv: number,
    key: string,
    isNew: boolean,
    isEarlyChart: boolean,
  ): PushSuggestion | null => {
    if (isChartExcluded(song.id, diff.levelIndex)) return null
    const pool = isNew ? 'b15' as const : 'b35' as const
    const floorRating = pool === 'b15' ? floor15 : floor35
    const cap = pool === 'b15' ? fillCapB15 : fillCapB35
    if (lv > cap) return null

    const need = floorRating + 1
    // 满达成率都挤不进池子的直接跳过（廉价剪枝，避免为全库候选反解门槛）。
    // 不能用 97% 剪枝：B15 只剩高分条目时地板极高，要打到 99%+ 才挤得进去，
    // 这类「门槛高但仍能吃分」的谱正是填充段该补的。
    if (computeRating(lv, MAX_ACHIEVEMENTS) < need) return null
    const tStar = minAchievementForRating(lv, need)
    if (tStar === null) return null
    const target = Math.min(MAX_ACHIEVEMENTS, Math.max(tStar, FILL_MIN_ACH))

    const stats = getStats?.(song.id, diff.level)
    // 「实际定数」：有拟合用拟合，与核心路径同口径
    const effectiveLevel = stats?.fitDiff && stats.fitDiff > 0 ? stats.fitDiff : lv
    // 个人在该定数能打到的目标；门槛明显超出它就不推（新手不该被推 15 级打八十几）
    const achievable = achievableTargetFor(effectiveLevel, mode, allSamples, b50Samples, key, TYPICAL_STRETCH)
    // 玩家在这首谱打出的成绩是硬证据：预测可达若更低，以「成绩 + 0.5 拉伸」为准。
    // 否则会出现「已经打了 99.46%，却被判定打不到 100%」这种自相矛盾的拒绝。
    const preciseAch = preciseScores.get(key)
    const reachable = Math.max(achievable, preciseAch !== undefined ? preciseAch + 0.5 : 0)
    if (target > reachable + FILL_TARGET_TOLERANCE) return null
    const targetRating = computeRating(lv, target)
    // 基准：池地板与「真实成绩」取高者。只用精确成绩 —— 估计值不是「已经打出的分」，
    // 拿它扣减会让没打过的谱全部变 0 分，而它们正是填充段要补的位置。
    const preciseRating = preciseAch !== undefined ? computeRating(lv, preciseAch) : 0
    // 真实成绩已达目标 → 不再推荐
    if (preciseRating >= targetRating) return null

    const gain = targetRating - Math.max(floorRating, preciseRating)
    if (gain <= 0) return null

    const currentAch = preciseAch ?? predictAch(lv, key)
    const gainObj: PushGain = { targetAch: target, targetRating, ratingGain: gain }
    return {
      songId: song.id,
      songTitle: song.title,
      levelIndex: diff.levelIndex,
      level: diff.level,
      levelValue: lv,
      currentAchievements: currentAch,
      currentRating: computeRating(lv, currentAch),
      pool,
      difficulty: classifyDifficulty({ levelValue: lv, achievements: currentAch } as ScoreRecord, stats, target),
      fitDelta: stats?.fitDiff && stats.fitDiff > 0 ? Math.round((stats.fitDiff - lv) * 10) / 10 : undefined,
      sssPlusRate: stats?.sssPlusRate ?? 0,
      apRate: stats?.apRate ?? 0,
      gains: [gainObj, gainObj, gainObj],
      precision: preciseAch !== undefined ? 'precise' : 'estimated',
      reliable: stats?.reliable !== false && !isEarlyChart,
      fill: true,
      fillThreshold: tStar,
    }
  }

  // 6. Scan song DB for candidates
  // 新曲池（B15）按版本号判定：曲库最高版本即当前版本，见 isCurrentVersionSong
  const latestVersion = latestVersionOf(songMap.values())
  const suggestions: PushSuggestion[] = []
  const seenChart = new Set<string>()

  for (const song of songMap.values()) {
    // Scan both DX and standard charts to cover old-version (B35) and new-version (B15) pools
    const allDiffs = [...song.difficulties.dx, ...song.difficulties.standard]
    for (const diff of allDiffs) {
      const key = `${song.id}-${diff.levelIndex}`
      // Skip utage
      if (song.id >= UTAGE_ID_THRESHOLD) continue
      if (seenChart.has(key)) continue
      seenChart.add(key)

      const lv = diff.levelValue
      if (lv <= 0) continue
      const isNew = isCurrentVersionSong(song, latestVersion)
      /**
       * 早期曲（GreeN PLUS 及以前）的拟合异常率 10.4%，是后期 3.2% 的 3.3 倍。
       * 原因是早期制谱思路不规范、配置少见不规律，不是定数调整。
       * `version === 0` 表示版本未知，按正常处理。
       */
      const isEarlyChart = song.version > 0 && song.version <= EARLY_VERSION_MAX
      // B15（新版本）池子小、样本偏斜，目标拉伸更保守。
      // 乘以 stretchScale 得到分档：1 = 默认（B35 0.5 / B15 0.3），
      // 调用方在核心推荐不够时会用 1.6、2.0 再各算一轮补足。
      const stretch = (isNew ? TYPICAL_STRETCH_B15 : TYPICAL_STRETCH) * stretchScale

      // 「跳级」谱面（升过档）**且当前拟合确实偏高**时，才不参与核心推荐：
      // 名单只记录历史，数据可能已经回归；拟合不高的谱按普通候选处理。
      if (!inB50.has(key) && isLevelJumpChart(song.id, diff.levelIndex)) {
        const jumpStats = getStats?.(song.id, diff.level)
        const jumpDelta = jumpStats?.fitDiff && jumpStats.fitDiff > 0 ? jumpStats.fitDiff - lv : 0
        if (jumpDelta >= LEVEL_JUMP_FIT_GAP) {
          const fill = tryFill(song, diff, lv, key, isNew, isEarlyChart)
          if (fill) {
            fill.levelJump = true
            fillCandidates.push(fill)
          }
          continue
        }
      }

      // Filter: in stretch zone OR already in B50
      // 破顶候选（B1+0.2 ~ B1+0.4）先放行，稍后按拟合定数判定是否「特简单」
      if (inB50.has(key)) {
      } else {
        const minZ = isNew ? B15_STRETCH_LOWER : B35_STRETCH_LOWER
        const maxZ = isNew ? STRETCH_UPPER_B15 : STRETCH_UPPER_B35
        if (lv < minZ || lv > (capSimple ?? maxZ)) {
          // 核心区间外：按填充段口径再试一次（池子填不满时用得上）
          const fill = tryFill(song, diff, lv, key, isNew, isEarlyChart)
          if (fill) fillCandidates.push(fill)
          continue
        }
      }

      // Determine precision + current achievements
      let currentAch: number
      let precision: 'precise' | 'estimated'
      const preciseAch = preciseScores.get(key)

      if (preciseAch !== undefined) {
        // B50 entries: filter low-ach noise for non-floor non-B50 entries
        if (!inB50.has(key) && lv < SKIP_LOW_LEVEL && preciseAch < SKIP_LOW_ACH) continue
        currentAch = preciseAch
        precision = 'precise'
      } else {
        currentAch = predictAch(lv, key)
        precision = 'estimated'
      }

      const currentRating = computeRating(lv, currentAch)
      if (currentRating <= 0) continue

      // 数据源异常、暂不推荐的谱面（见 excluded-charts）
      if (isChartExcluded(song.id, diff.levelIndex)) continue

      const stats = getStats?.(song.id, diff.level)

      // 「该谱实际定数」：有拟合用拟合，否则用官标。
      // 破顶判定、目标计算、标签都必须基于它 —— 否则「官标 13.9、拟合只有 13.5」
      // 的水分谱会被当成 13.9 处理：既算出「你 13.9 打不动」的低目标，
      // 又被封顶在鸟，拿不到本该到手的鸟加。
      const effectiveLevel = stats?.fitDiff && stats.fitDiff > 0 ? stats.fitDiff : lv

      // 破顶判定：**官标**超过上限（众数 + 0.3）的候选，只允许「特简单」的谱
      // （拟合定数比官标低 ≥0.3）。这道保护按官标判断 —— 玩家看到的是官标，
      // 官标都超限的谱必须先证明自己确实简单。
      let targetCeiling: number | undefined
      if (!inB50.has(key) && capBase !== null && lv > capBase) {
        // 破顶依赖 fit_diff 判断「是否特简单」。样本不可信时 fit_diff 本身偏斜，
        // 不能据此越级 —— 这类谱仍可进普通候选（由上面的 capSimple 筛选），
        // 只是不参与破顶。此前对不可信样本无条件放行，导致 14.38 的谱被推到鸟。
        if (!isSimpleChart(lv, stats?.fitDiff)) {
          // 破顶被拒不等于不推：交给填充段评估（100.5% 能挤进池子就该补位，
          // 挤不进由 tryFill 自己过滤）。否则「B15 只剩高分条目、14.9~15.0
          // 的新曲全被破顶保护挡掉」会表现为列表只有一两条。
          const fill = tryFill(song, diff, lv, key, isNew, isEarlyChart)
          if (fill) fillCandidates.push(fill)
          continue
        }
        // 封顶与否看**实际定数**：拟合后已落回上限内的（如官标 13.9、拟合 13.5），
        // 对玩家来说就是一首 13.5 的歌，不该被压到鸟、拿不到本该到手的鸟加。
        if (effectiveLevel > capBase) targetCeiling = SIMPLE_TARGET_FLOOR
      }

      // 目标达成率：优先按玩家全量成绩的同档中位数，见 achievableTargetFor
      const achievable = achievableTargetFor(effectiveLevel, mode, allSamples, b50Samples, key, stretch)

      if (!inB50.has(key)) {
        // Chart NOT in B50 — suggest for its version's pool
        const pool = isNew ? 'b15' as const : 'b35' as const
        const floorRating = pool === 'b15' ? floor15 : floor35

        const cand = makeSuggestion(
          song.id, song.title, diff.levelIndex, diff.level, lv,
          currentAch, currentRating, pool,
          classifyDifficulty(
            { levelValue: lv, achievements: currentAch } as ScoreRecord,
            stats,
            achievable,
          ),
          stats?.sssPlusRate ?? 0,
          stats?.apRate ?? 0,
          precision,
          floorRating,
          nextRankTargets(currentAch),
          targetCeiling,
        )
        cand.reliable = stats?.reliable !== false && !isEarlyChart
        // 拟合差值：负 = 水分，正 = 比标称难。两个方向都保留，UI 按正负上色
        if (stats?.fitDiff && stats.fitDiff > 0) {
          cand.fitDelta = Math.round((stats.fitDiff - lv) * 10) / 10
        }
        // Only add if at least one gain > 0 (or AP gain exists)
        if (cand.gains.some(g => g.ratingGain > 0) || (cand.apGain && cand.apGain.ratingGain > 0)) {
          suggestions.push(cand)
        }
      } else if (inB50.has(key)) {
        // 已在 B50 池内（地板或非地板都算）：把当前成绩往上推，总分直接增加。
        // 此前只处理地板，导致「池内但非地板」的条目（如 B15 第 5 位还差一点 SSS+）
        // 既不进新候选分支、也不进地板分支，被完全跳过。
        const pool = currentB50.best35.some(e => `${e.songId}-${e.levelIndex}` === key) ? 'b35' as const : 'b15' as const

        // Calculate gains against current rating (improving this score)
        const realistic = achievable
        // 已有成绩已超过「现实目标」时，说明模型低估了玩家在此定数的水平，
        // 不再把目标向下截断——否则「100.24% 打到 100.0 目标」会被判为无提升空间。
        const capFor = (targetAch: number) =>
          currentAch >= realistic ? targetAch : Math.min(realistic, targetAch)
        const lifts: PushGain[] = nextRankTargets(currentAch).map((targetAch) => {
          const cappedTarget = capFor(targetAch)
          const targetRating = computeRating(lv, Math.min(cappedTarget, MAX_ACHIEVEMENTS))
          const ratingGain = Math.max(0, targetRating - currentRating)
          // 同上：存实际可达成的目标，保证文案与收益一致
          return { targetAch: Math.min(cappedTarget, MAX_ACHIEVEMENTS), targetRating, ratingGain }
        })

        // AP gain for floor entry — compute before filter check
        let floorApGain: PushGain | undefined
        if (lifts[2].ratingGain === 0) {
          const cappedTarget = Math.min(achievable, MAX_ACHIEVEMENTS)
          const apRatingFloor = computeRating(lv, cappedTarget, 'ap')
          const apGainFloor = Math.max(0, apRatingFloor - currentRating)
          if (apGainFloor > 0) {
            floorApGain = { targetAch: MAX_ACHIEVEMENTS, targetRating: apRatingFloor, ratingGain: apGainFloor }
          }
        }

        // 难度按「收益最大的那一档」衡量玩家还差多远，
        // 否则卡片写着 +19 分、标签却是「轻松」
        const bestLift = lifts.reduce((a, b) => (b.ratingGain > a.ratingGain ? b : a))
        const chosenTarget = floorApGain && floorApGain.ratingGain > bestLift.ratingGain
          ? floorApGain.targetAch
          : bestLift.targetAch

        // Include if any gain > 0 or AP gain exists (SSS+ already achievable)
        if (lifts.some(g => g.ratingGain > 0) || (floorApGain && floorApGain.ratingGain > 0)) {
          suggestions.push({
            songId: song.id, songTitle: song.title,
            levelIndex: diff.levelIndex, level: diff.level, levelValue: lv,
            currentAchievements: currentAch,
            currentRating,
            pool,
            difficulty: classifyDifficulty({ levelValue: lv, achievements: currentAch } as ScoreRecord, stats, chosenTarget),
            fitDelta: stats?.fitDiff && stats.fitDiff > 0
              ? Math.round((stats.fitDiff - lv) * 10) / 10
              : undefined,
            // 池内条目必然已有成绩，不挂「该档平均」（见候选分支的说明）
            sssPlusRate: stats?.sssPlusRate ?? 0,
            apRate: stats?.apRate ?? 0,
            gains: lifts as [PushGain, PushGain, PushGain],
            apGain: floorApGain,
            precision,
            reliable: stats?.reliable !== false && !isEarlyChart,
          })
        }
      }
    }
  }

  // 7. 按定数分档配额：低定数（靠近地板）优先，避免高收益的高定数谱垄断列表
  // 未打过（estimated）的谱另设每池上限：收益从地板起算、数字偏大，不限流会挤掉
  // 已有成绩的提升空间。
  const limitEstimated = (list: PushSuggestion[]): PushSuggestion[] => {
    let n = 0
    return list.filter((s) => s.precision !== 'estimated' || ++n <= MAX_ESTIMATED_PER_POOL)
  }
  const b35Pool = limitEstimated(applyLevelQuota(suggestions.filter((s) => s.pool === 'b35'), MAX_B35_SUGGESTIONS, mode))
  const b15Pool = limitEstimated(applyLevelQuota(suggestions.filter((s) => s.pool === 'b15'), MAX_B15_SUGGESTIONS, mode))
  suggestions.length = 0
  suggestions.push(...b35Pool, ...b15Pool)

  // 7b. 填充段：名额没填满时补位。
  // 排序 = 收益从低到高（「正好 +1 分挤进池子」的最先），再按拟合定数、官标升序；
  // 样本不可信（隐藏区域 / 早期曲）一律排到填充段末尾。
  const fillCompare = (a: PushSuggestion, b: PushSuggestion): number => {
    const aUnreliable = a.reliable === false ? 1 : 0
    const bUnreliable = b.reliable === false ? 1 : 0
    if (aUnreliable !== bUnreliable) return aUnreliable - bUnreliable
    // 跳级谱的拟合定数本身可疑，排在同档其它谱之后
    const aJump = a.levelJump ? 1 : 0
    const bJump = b.levelJump ? 1 : 0
    if (aJump !== bJump) return aJump - bJump

    const ag = a.gains[0].ratingGain
    const bg = b.gains[0].ratingGain
    if (ag !== bg) return ag - bg

    const ae = Math.round((a.levelValue + (a.fitDelta ?? 0)) * 10) / 10
    const be = Math.round((b.levelValue + (b.fitDelta ?? 0)) * 10) / 10
    if (ae !== be) return ae - be

    return a.levelValue - b.levelValue
  }
  const b15Need = MAX_B15_SUGGESTIONS - b15Pool.length
  const b35Need = MAX_B35_SUGGESTIONS - b35Pool.length
  if (b15Need > 0 || b35Need > 0) {
    const fillB15 = fillCandidates.filter((s) => s.pool === 'b15').sort(fillCompare)
    const fillB35 = fillCandidates.filter((s) => s.pool === 'b35').sort(fillCompare)
    suggestions.push(
      ...fillB35.slice(0, Math.max(0, b35Need)),
      ...fillB15.slice(0, Math.max(0, b15Need)),
    )
  }

  // 8. Precision note
  const hasEstimated = suggestions.some(s => s.precision === 'estimated')
  const precisionNote = !allScores && hasEstimated
    ? '推分建议基于 B50 数据 + 社区统计生成（未导入完整成绩）。导入完整成绩可获得更精准的个人化推荐。'
    : undefined

  return { suggestions, precisionNote }
}
