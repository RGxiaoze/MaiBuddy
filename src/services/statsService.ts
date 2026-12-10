// ============================================================
// Chart stats service — cache + precompute + query
// ============================================================

import { fetchChartStats, type ChartStatsResponse } from './divingFishApi'
import { getCachedStats, setCachedStats } from '@/db/database'
import { isReliableCount } from '@/utils/sampleReliability'
import { getInstallYear, loadInstallYear } from './installYearService'
import { FIT_DIFF_YEAR_CORRECTION, SSS_FIT_YEAR_CORRECTION, UTAGE_ID_THRESHOLD } from '@/config/algorithms'
import { computeTierRates, type TierRates } from '@/utils/tierRates'
import type { FitDiffSource } from '@/types'

// ---- Precomputed data structures ----

export interface ChartStatSummary {
  /** 全服平均达成率 */
  avg: number
  /** 达成率标准差 */
  stdDev: number
  /** SSS 率（dist[12] / total — 纯 SSS 不含 SSS+） */
  sssRate: number
  /** SSS+ 率（dist[13] / total） */
  sssPlusRate: number
  /** 累计 SSS 及以上率（(dist[12] + dist[13]) / total）—— 达到 SSS 的宽松口径 */
  cumSssRate: number
  /** AP 率（(fc_dist[3] + fc_dist[4]) / total_fc） */
  apRate: number
  /** 全服平均达成率 - 同难度平均达成率（正 = 比同定数容易） */
  diffFromLevelAvg: number
  /** 拟合定数（已按实装年校正） */
  fitDiff: number
  /** 校正前的原始拟合定数，供详情页并列展示 */
  fitDiffRaw?: number
  /** SSS 口径拟合定数（已按实装年校正）；仅 ≥12 级且样本足够时提供 */
  sssFitDiff?: number
  /** 校正前的 SSS 口径拟合定数 */
  sssFitDiffRaw?: number
  /** 该谱面的国服实装年；未知时为空 */
  installYear?: number | null
  /** 该实装年是由版本号推断的（精确数据缺失时兜底），不是实测值 */
  installYearInferred?: boolean
  /** 各档累计率（七档：SS/SS+/SSS/SSS+/FC/AP/AP+），供分档拟合表格使用 */
  tiers?: TierRates
  /** 样本量（打过该谱的人数）；缺省表示数据源未提供 */
  sampleCount?: number
  /**
   * 样本是否可信。
   * 隐藏/联动区域的谱只有解锁玩家会打，样本偏斜 → fit_diff 系统性偏低，
   * 这类谱不应用来判定「简单」或参与排序加权。
   * `undefined` 表示未知（旧缓存/测试夹具），按可信处理。
   */
  reliable?: boolean
}

export interface LevelAvg {
  /** 该难度等级全服平均达成率 */
  achievements: number
  /** 该难度 SSS 率（人口加权） */
  sssRate: number
  /** 该难度 SSS+ 率（人口加权） */
  sssPlusRate: number
  /** 该难度 AP 率（人口加权） */
  apRate: number
  /** 各档累计率（人口加权），供分档拟合表格使用 */
  tiers?: TierRates
}

export interface FitDiffAvg {
  /** 该定数覆盖的谱面数 */
  chartCount: number
  /** SSS 率（人口加权） */
  sssRate: number
  /** SSS+ 率（人口加权） */
  sssPlusRate: number
  /** 累计 SSS 及以上率（人口加权） */
  cumSssRate: number
  /** AP 率（人口加权） */
  apRate: number
  /** 各档累计率（人口加权），供分档拟合表格使用 */
  tiers?: TierRates
}

/** std_dev 分级文案 — 阈值不再是全局绝对值，改由 getStdevLevel 按定数档查表。
 *  desc 写成直接结论，σ 数值在界面上只作为次要信息展示 */
export const STDEV_LEVELS = [
  { label: '正常', color: '#22c55e', desc: '成绩分布集中，个人差影响很小' },
  { label: '较高', color: '#eab308', desc: '可能存在一定个人差' },
  { label: '高',   color: '#f97316', desc: '存在明显的个人差/越级现象' },
  { label: '极高', color: '#ef4444', desc: '存在严重的个人差/越级现象' },
] as const

/**
 * 按官方定数分段的 σ 阈值。
 *
 * 依据 `scripts/analyze-stdev-by-level.mjs` 对全库 2843 个 Expert 以上谱面的分位数统计：
 * 12~14 档最集中（P50 2.07~2.12），两端反而更高，14 级以上最高（P50 2.55）。
 * 用一套全局阈值（旧的 3.6/4.2/4.8）会让几乎所有谱面都落进「正常」，失去区分度。
 */
const STDEV_THRESHOLDS = [
  { minLevel: 14, p75: 3.00, p85: 3.28, p95: 3.88 },
  { minLevel: 12, p75: 2.45, p85: 2.70, p95: 3.05 },
  { minLevel: 0,  p75: 2.65, p85: 2.88, p95: 3.35 },
] as const

/** 按定数档判定 σ 等级：低于 P75 为正常，P95 以上为极高 */
export function getStdevLevel(stdDev: number, levelValue: number) {
  const t = STDEV_THRESHOLDS.find((x) => levelValue >= x.minLevel) ?? STDEV_THRESHOLDS[STDEV_THRESHOLDS.length - 1]
  if (stdDev < t.p75) return STDEV_LEVELS[0]
  if (stdDev < t.p85) return STDEV_LEVELS[1]
  if (stdDev < t.p95) return STDEV_LEVELS[2]
  return STDEV_LEVELS[3]
}

// ---- SSS 口径拟合定数 ----

/**
 * SSS 口径拟合定数的斜率。
 *
 * 来源：2026-11-09 用全量 chart_stats（5561 个样本谱面）试算 —— 以「累计 SSS
 * 及以上率」(dist[12]+dist[13]) 相对同官方定数档的偏差，对社区 fit_diff 偏差
 * 做线性回归，斜率 -1.132（R² 0.376）。
 *
 * 局限：单指标解释力有限。分段验证中 12~13.9 区间方向一致率 78%；
 * 低于 12 的谱面 SSS 率接近饱和（部分谱面 60%~90% 玩家都能 SSS），
 * 该区间数值参考价值有限，由详情页表格的「可信度」列提示；15 级样本太少。
 */
export const SSS_FIT_SLOPE = -1.132

/**
 * 推算「SSS 口径拟合定数」。
 *
 * 社区 fit_diff 主要由 SSS+ 率驱动（相关 -0.81），几乎不反映 SSS 难度
 * （与本谱 SSS 率相关仅 -0.16）。这里改用「达到 SSS 及以上」的比例相对
 * 同官方定数档的偏差来估算。
 *
 * @returns SSS 口径定数；样本不足时返回 null
 */
/**
 * 「SSS 口径拟合定数」的**未校正**值。
 *
 * 社区 fit_diff 主要由 SSS+ 率驱动（相关 -0.81），几乎不反映 SSS 难度
 * （与本谱 SSS 率相关仅 -0.16）。这里改用「达到 SSS 及以上」的比例相对
 * 同官方定数档的偏差来估算。
 *
 * @returns SSS 口径定数；样本不足时返回 null
 */
export function computeSssFitDiffRaw(
  chartStat: ChartStatSummary | undefined,
  officialLevelAvg: FitDiffAvg | undefined,
  officialLevelValue: number,
): number | null {
  if (!chartStat || !officialLevelAvg) return null
  if (officialLevelAvg.chartCount < 3) return null
  const deviation = chartStat.cumSssRate - officialLevelAvg.cumSssRate
  return officialLevelValue + SSS_FIT_SLOPE * deviation
}

/**
 * 「SSS 口径拟合定数」，已按实装年校正。
 * 详情页需要并列展示原始值，请配合 `computeSssFitDiffRaw` 使用。
 */
export function computeSssFitDiff(
  chartStat: ChartStatSummary | undefined,
  officialLevelAvg: FitDiffAvg | undefined,
  officialLevelValue: number,
): number | null {
  const raw = computeSssFitDiffRaw(chartStat, officialLevelAvg, officialLevelValue)
  if (raw === null) return null
  const year = chartStat?.installYear ?? null
  const correction = year !== null ? (SSS_FIT_YEAR_CORRECTION[year] ?? 0) : 0
  return raw + correction
}

// ---- 同定数档内排名 ----

export type RateMetric = 'ss' | 'ssp' | 'sss' | 'sssp' | 'fc' | 'ap' | 'app'

/** 榜单条目：只保留定位所需的最小字段，曲名在 UI 层按 songId 查 */
export interface RankEntry {
  songId: number
  levelIndex: number
  rate: number
}

/** 单个档位下，七档指标的达成率榜（各自按 rate 降序） */
export interface LevelRateBucket {
  ss: RankEntry[]
  ssp: RankEntry[]
  sss: RankEntry[]
  sssp: RankEntry[]
  fc: RankEntry[]
  ap: RankEntry[]
  app: RankEntry[]
}

/** buildRateBuckets 的输入：一个谱面的定位信息 + 两条分布 */
export interface RateChartInput<K> {
  key: K
  songId: number
  levelIndex: number
  dist: readonly number[]
  fc_dist: readonly number[]
}

/**
 * 把谱面按 key 分到七档达成率榜里。
 *
 * 口径与 `buildChartStats` 的现有三项保持一致，便于详情页用同一个 rate 定位：
 * - ss / ssp / sss / sssp 取 dist 的单桶（99~99.5 / 99.5~100 / 100~100.5 / ≥100.5）
 * - fc / ap 取「及以上」累计（与 tierRates 一致），app 取 AP+ 单桶
 * 两条分布各自为空时对应的档位不写入条目，避免一堆 0 值占榜。
 */
export function buildRateBuckets<K>(charts: ReadonlyArray<RateChartInput<K>>): Map<K, LevelRateBucket> {
  const buckets = new Map<K, LevelRateBucket>()
  for (const c of charts) {
    const distTotal = c.dist.reduce((s, v) => s + (v || 0), 0)
    const fcTotal = c.fc_dist.reduce((s, v) => s + (v || 0), 0)
    if (distTotal <= 0 && fcTotal <= 0) continue

    let bucket = buckets.get(c.key)
    if (!bucket) {
      bucket = { ss: [], ssp: [], sss: [], sssp: [], fc: [], ap: [], app: [] }
      buckets.set(c.key, bucket)
    }

    const make = (rate: number): RankEntry => ({ songId: c.songId, levelIndex: c.levelIndex, rate })
    if (distTotal > 0) {
      const d = (i: number) => c.dist[i] || 0
      bucket.ss.push(make(d(10) / distTotal))
      bucket.ssp.push(make(d(11) / distTotal))
      bucket.sss.push(make(d(12) / distTotal))
      bucket.sssp.push(make(d(13) / distTotal))
    }
    if (fcTotal > 0) {
      const f = (i: number) => c.fc_dist[i] || 0
      bucket.fc.push(make((f(1) + f(2) + f(3) + f(4)) / fcTotal))
      bucket.ap.push(make((f(3) + f(4)) / fcTotal))
      bucket.app.push(make(f(4) / fcTotal))
    }
  }

  const METRICS: RateMetric[] = ['ss', 'ssp', 'sss', 'sssp', 'fc', 'ap', 'app']
  for (const bucket of buckets.values()) {
    for (const metric of METRICS) bucket[metric].sort((a, b) => b.rate - a.rate)
  }
  return buckets
}

let _officialLevelRates: Map<number, LevelRateBucket> | null = null
/** 同级（'12+' 等字符串）维度的达成率榜 */
let _levelRates: Map<string, LevelRateBucket> | null = null

/** 少于该样本数不显示排名，避免「2 首中第 1」的误导 */
const MIN_RANK_SAMPLES = 3

/**
 * 计算某个率在同档中的位次（1 = 最容易）。
 *
 * @param sortedDesc 该档所有谱面的率，**必须按降序排列**
 * @param value      本谱面的率
 * @returns 位次与样本数；样本不足时返回 null
 */
export function computeRateRank(
  sortedDesc: RankEntry[],
  value: number,
): { rank: number; total: number } | null {
  if (sortedDesc.length < MIN_RANK_SAMPLES) return null
  // 并列取最高位次：只数「严格高于」自己的数量
  let higher = 0
  for (const entry of sortedDesc) {
    if (entry.rate > value) higher++
    else break
  }
  return { rank: higher + 1, total: sortedDesc.length }
}

/**
 * 该谱面在「同官方定数档」中的排名（1 = 最容易拿到该评级）。
 */
export function getRateRank(
  officialLevelValue: number,
  metric: RateMetric,
  value: number,
): { rank: number; total: number } | null {
  if (!_officialLevelRates) return null
  const bucket = _officialLevelRates.get(Math.round(officialLevelValue * 10) / 10)
  if (!bucket) return null
  return computeRateRank(bucket[metric], value)
}

/**
 * 取某个定数档的完整榜单（按该评级达成率降序），用于排名预览弹窗。
 * 样本不足 MIN_RANK_SAMPLES 时返回 null，与排名的显示条件一致。
 */
export function getRateRankList(officialLevelValue: number, metric: RateMetric): RankEntry[] | null {
  if (!_officialLevelRates) return null
  const bucket = _officialLevelRates.get(Math.round(officialLevelValue * 10) / 10)
  if (!bucket) return null
  const list = bucket[metric]
  return list.length >= MIN_RANK_SAMPLES ? list : null
}

/** 同级（'12+' 等）维度的单谱名次 */
export function getRateRankByLevel(level: string, metric: RateMetric, value: number): { rank: number; total: number } | null {
  if (!_levelRates) return null
  const bucket = _levelRates.get(level)
  if (!bucket) return null
  return computeRateRank(bucket[metric], value)
}

/** 同级维度的完整榜单 */
export function getRateRankListByLevel(level: string, metric: RateMetric): RankEntry[] | null {
  if (!_levelRates) return null
  const bucket = _levelRates.get(level)
  if (!bucket) return null
  const list = bucket[metric]
  return list.length >= MIN_RANK_SAMPLES ? list : null
}

// ---- Internal state ----

let _chartStats: Map<string, ChartStatSummary> | null = null  // key: "songId-level"
let _levelAvgs: Map<string, LevelAvg> | null = null            // key: level string (e.g. "14+")
let _fitDiffAvgs: Map<number, FitDiffAvg> | null = null        // key: fit_diff 一位小数 (e.g. 14.3)
let _officialLevelAvgs: Map<number, FitDiffAvg> | null = null  // key: 官方 levelValue 一位小数 (e.g. 14.7)
let _loaded = false
let _loadPromise: Promise<void> | null = null

/**
 * 兜底实装年映射：曲目 ID → 国服实装年（由曲库版本号推断）。
 *
 * `install-year.json.gz` 是一次性产物、仓库里没有生成脚本，新曲入池后必然缺条目，
 * 校正会静默失效（表现为拟合定数没有「详情」箭头）。这里用版本年份兜底。
 */
let _songYearMap: Map<number, number> | null = null
/** 当前内存里的统计是否在「有兜底映射」的前提下构建过 */
let _builtWithYearMap = false

export function setSongYearMap(map: Map<number, number>): void {
  _songYearMap = map
}

// ---- Public interface ----

export async function loadStats(officialLevelMap?: Map<string, number>): Promise<void> {
  // 实装年数据用于校正拟合定数，必须先行加载（失败时内部降级为空表，校正量为 0）
  await loadInstallYear()

  // If loaded but the data is empty (previous load failed silently), retry
  if (_loaded && _chartStats && _chartStats.size === 0) {
    _loaded = false
    _loadPromise = null
  }

  // If already loaded but official avgs missing (e.g. first call from DimensionAnalysis without songs),
  // and now we have the map — build official avgs from cached data and return
  if (_loaded) {
    if (officialLevelMap && officialLevelMap.size > 0 && !_officialLevelAvgs) {
      const data = await getCachedStats()
      if (data) _officialLevelAvgs = buildOfficialLevelAvgs(stripUtage(data), officialLevelMap)
    }
    // 兜底实装年映射晚于首次构建才注入时，重建一次，
    // 否则新曲仍然拿不到校正（箭头照旧不出现）
    if (!_builtWithYearMap && _songYearMap) {
      const data = await getCachedStats()
      if (data) {
        _chartStats = buildChartStats(stripUtage(data))
        _builtWithYearMap = true
      }
    }
    return
  }

  // If a load is already in progress, wait for it
  if (_loadPromise) {
    await _loadPromise
    // After the existing load completes, check if official avgs need building
    if (_loaded && officialLevelMap && officialLevelMap.size > 0 && !_officialLevelAvgs) {
      const data = await getCachedStats()
      if (data) _officialLevelAvgs = buildOfficialLevelAvgs(stripUtage(data), officialLevelMap)
    }
    return
  }

  // Start a new load
  _loadPromise = (async () => {
    try {
      // Cache-first
      let data = await getCachedStats()

      if (data) {
        // Validate cache: data.charts must be a non-empty object
        const chartCount = Object.keys(data.charts || {}).length
        if (chartCount === 0) {
          console.warn('statsService: 缓存数据为空，尝试从 API 重新获取')
          data = null as unknown as ChartStatsResponse // invalidate cache
        } else if (!hasSampleCount(data)) {
          // 旧缓存没有 cnt（样本量）：无法做可信度判定，视为过期，重新拉取
          console.warn('statsService: 缓存缺少样本量，重新获取')
          data = null as unknown as ChartStatsResponse
        }
      }

      if (!data) {
        data = await fetchChartStats()
        // Background write (don't block)
        setCachedStats(data).catch(() => {})
      } else {
        // Background refresh
        fetchChartStats().then(d => setCachedStats(d)).catch(() => {})
      }

      const clean = stripUtage(data)
      _chartStats = buildChartStats(clean)
      _levelAvgs = buildLevelAvgs(clean)
      _fitDiffAvgs = buildFitDiffAvgs(clean)
      _levelRates = buildLevelRates(clean)
      _builtWithYearMap = _songYearMap !== null
      if (officialLevelMap && officialLevelMap.size > 0) {
        _officialLevelAvgs = buildOfficialLevelAvgs(clean, officialLevelMap)
      }
      _loaded = true
    } catch (err) {
      console.warn('statsService: 加载 chart_stats 失败', err)
      if (!_chartStats) _chartStats = new Map()
      if (!_levelAvgs) _levelAvgs = new Map()
      if (!_fitDiffAvgs) _fitDiffAvgs = new Map()
      if (!_officialLevelAvgs) _officialLevelAvgs = new Map()
      _loaded = true
    } finally {
      _loadPromise = null
    }
  })()

  return _loadPromise
}

export function getChartStats(songId: number, level: string): ChartStatSummary | undefined {
  return _chartStats?.get(`${songId}-${level}`)
}

/**
 * 取某谱面在指定口径下的拟合定数。
 *
 * - `sssPlus`：水鱼 fit_diff，buildChartStats 时已算入实装年校正
 * - `sss`：项目自算的 SSS 口径。**不预存在 ChartStatSummary 里**，
 *   要按官标定数与同档均值实时算 —— 它依赖 officialLevelAvgs，
 *   而后者只有在 loadStats 收到 officialLevelMap 时才会构建。
 *
 * 无统计数据、或该口径不适用（<12 级、同档样本不足）时返回 null。
 */
export function getFitDiffValue(
  songId: number,
  level: string,
  levelValue: number,
  source: FitDiffSource,
): number | null {
  const stat = getChartStats(songId, level)
  if (!stat) return null
  if (source === 'sssPlus') return stat.fitDiff
  return computeSssFitDiff(stat, getOfficialLevelAvg(levelValue), levelValue)
}

export function getLevelAvg(level: string): LevelAvg | undefined {
  return _levelAvgs?.get(level)
}

export function getFitDiffAvg(fitDiff: number): FitDiffAvg | undefined {
  const key = Math.round(fitDiff * 10) / 10
  return _fitDiffAvgs?.get(key)
}

/**
 * 当前全库最大拟合定数（一位小数）。
 *
 * `_fitDiffAvgs` 的键就是「拟合定数一位小数」，取最大键即得上限，无需写死数字 ——
 * 新版本谱面入池后自动跟着变（原先筛选面板把上限硬编码成 15，拟合定数超 15 就选不到）。
 * 统计未加载时返回 null，调用方应退回官方定数上限。
 */
export function getMaxFitDiffValue(): number | null {
  if (!_fitDiffAvgs || _fitDiffAvgs.size === 0) return null
  let max = -Infinity
  for (const key of _fitDiffAvgs.keys()) {
    if (key > max) max = key
  }
  return Number.isFinite(max) ? max : null
}

/** 按官方定数（一位小数）查询同定数全服平均率 */
export function getOfficialLevelAvg(levelValue: number): FitDiffAvg | undefined {
  const key = Math.round(levelValue * 10) / 10
  return _officialLevelAvgs?.get(key)
}

export function isStatsLoaded(): boolean {
  return _loaded
}

// ---- Internal precomputation ----

/**
 * 缓存数据里是否带样本量（`cnt`）。
 * 早期缓存没有这个字段 —— 缺它就无法判定样本可信度，需要重新拉取。
 */
export function hasSampleCount(data: ChartStatsResponse): boolean {
  for (const entries of Object.values(data.charts ?? {})) {
    for (const entry of entries) {
      if (typeof (entry as { cnt?: number }).cnt === 'number') return true
    }
  }
  return false
}

/**
 * 剔除宴会场谱面（ID ≥ UTAGE_ID_THRESHOLD）。
 *
 * 宴会场谱面的全服统计数据不可靠（样本少、`diff` 带问号后缀），且它们没有
 * 常规定数体系。任何跨谱面的聚合与榜单都不应纳入，否则会把正常档位的
 * 平均值和排名拉偏。单谱面统计也一并剔除——宴谱详情页直接显示无数据。
 *
 * `diff_data` 等聚合字段原样保留：它们按档位整体统计，UI 层已按档位过滤。
 */
export function stripUtage(data: ChartStatsResponse): ChartStatsResponse {
  const kept: ChartStatsResponse['charts'] = {}
  for (const [id, entries] of Object.entries(data.charts)) {
    if (Number(id) >= UTAGE_ID_THRESHOLD) continue
    kept[id] = entries
  }
  return { ...data, charts: kept }
}

function buildChartStats(data: ChartStatsResponse): Map<string, ChartStatSummary> {
  const map = new Map<string, ChartStatSummary>()

  // 先按官标档位收集样本量，算出各档中位数，用于判定「样本偏斜」
  const countsByLevel = new Map<string, number[]>()
  for (const entries of Object.values(data.charts)) {
    for (const entry of entries) {
      if (entry.diff == null) continue
      const count = entry.cnt ?? entry.dist.reduce((s, v) => s + v, 0)
      const bucket = countsByLevel.get(entry.diff)
      if (bucket) bucket.push(count)
      else countsByLevel.set(entry.diff, [count])
    }
  }

  const medianByLevel = new Map<string, number>()
  for (const [level, counts] of countsByLevel) {
    counts.sort((a, b) => a - b)
    const mid = Math.floor(counts.length / 2)
    medianByLevel.set(level, counts.length % 2 === 1 ? counts[mid] : (counts[mid - 1] + counts[mid]) / 2)
  }


  for (const [songIdStr, entries] of Object.entries(data.charts)) {
    const songId = Number(songIdStr)
    for (let levelIndex = 0; levelIndex < entries.length; levelIndex++) {
      const entry = entries[levelIndex]
      // Skip padding entries (diff is null for non-existent charts like missing Re:MASTER)
      if (entry.diff == null) continue
      const key = `${songId}-${entry.diff}`
      const levelData = data.diff_data[entry.diff]

      // SSS+ rate: dist[13] / total
      const totalDist = entry.dist.reduce((s, v) => s + v, 0) || 1
      const sssRate = (entry.dist[12] || 0) / totalDist
      const sssPlusRate = (entry.dist[13] || 0) / totalDist
      // 累计 SSS 及以上：SSS 与 SSS+ 是互斥区间（100.0~100.4999 / ≥100.5），相加才是「达到 SSS」
      const cumSssRate = ((entry.dist[12] || 0) + (entry.dist[13] || 0)) / totalDist

      // AP rate: (AP + AP+) from fc_dist
      const totalFcDist = entry.fc_dist.reduce((s, v) => s + v, 0) || 1
      const apRate = ((entry.fc_dist[3] || 0) + (entry.fc_dist[4] || 0)) / totalFcDist

      // Diff from same-level average
      const levelAvg = levelData?.achievements ?? entry.avg
      const diffFromLevelAvg = entry.avg - levelAvg

      // 按实装年校正拟合定数（新曲世代水鱼系统性偏低）
      // 精确数据缺失时用「版本年份」兜底，并标记为推断值
      const exactYear = getInstallYear(songId, levelIndex)
      const fallbackYear = exactYear == null ? (_songYearMap?.get(songId) ?? null) : null
      const installYear = exactYear ?? fallbackYear
      const installYearInferred = exactYear == null && fallbackYear != null
      const correction = installYear !== null ? (FIT_DIFF_YEAR_CORRECTION[installYear] ?? 0) : 0
      const fitDiffRaw = entry.fit_diff
      const fitDiff = fitDiffRaw + correction

      map.set(key, {
        avg: entry.avg,
        stdDev: entry.std_dev,
        sssRate,
        sssPlusRate,
        cumSssRate,
        apRate,
        tiers: computeTierRates(entry.dist, entry.fc_dist),
        diffFromLevelAvg,
        fitDiff,
        fitDiffRaw,
        installYear,
        installYearInferred,
        sampleCount: entry.cnt ?? totalDist,
        reliable: isReliableCount(entry.cnt ?? totalDist, medianByLevel.get(entry.diff) ?? 0),
      })
    }
  }

  return map
}

function buildLevelAvgs(data: ChartStatsResponse): Map<string, LevelAvg> {
  const map = new Map<string, LevelAvg>()
  for (const [level, entry] of Object.entries(data.diff_data)) {
    const totalDist = entry.dist.reduce((s, v) => s + v, 0) || 1
    const totalFcDist = entry.fc_dist.reduce((s, v) => s + v, 0) || 1

    map.set(level, {
      achievements: entry.achievements,
      sssRate: (entry.dist[12] || 0) / totalDist,
      sssPlusRate: (entry.dist[13] || 0) / totalDist,
      apRate: ((entry.fc_dist[3] || 0) + (entry.fc_dist[4] || 0)) / totalFcDist,
      tiers: computeTierRates(entry.dist, entry.fc_dist),
    })
  }
  return map
}

function buildFitDiffAvgs(data: ChartStatsResponse): Map<number, FitDiffAvg> {
  const groups = new Map<number, { dist: number[]; fc_dist: number[]; count: number }>()

  for (const entries of Object.values(data.charts)) {
    for (const entry of entries) {
      if (entry.diff == null) continue
      const key = Math.round(entry.fit_diff * 10) / 10
      let group = groups.get(key)
      if (!group) {
        group = { dist: new Array(14).fill(0), fc_dist: new Array(5).fill(0), count: 0 }
        groups.set(key, group)
      }
      // Accumulate per-chart dist/fc_dist (population-weighted by cnt)
      for (let i = 0; i < 14; i++) group.dist[i] += (entry.dist[i] || 0)
      for (let i = 0; i < 5; i++) group.fc_dist[i] += (entry.fc_dist[i] || 0)
      group.count++
    }
  }

  const map = new Map<number, FitDiffAvg>()
  for (const [key, group] of groups) {
    const totalDist = group.dist.reduce((s, v) => s + v, 0) || 1
    const totalFcDist = group.fc_dist.reduce((s, v) => s + v, 0) || 1
    map.set(key, {
      chartCount: group.count,
      sssRate: (group.dist[12] || 0) / totalDist,
      sssPlusRate: (group.dist[13] || 0) / totalDist,
      cumSssRate: ((group.dist[12] || 0) + (group.dist[13] || 0)) / totalDist,
      apRate: ((group.fc_dist[3] || 0) + (group.fc_dist[4] || 0)) / totalFcDist,
      tiers: computeTierRates(group.dist, group.fc_dist),
    })
  }
  return map
}

/**
 * Build official level-value averages (grouped by official levelValue rounded to 1 decimal).
 * Cross-references chart_stats entries with music_data via `officialLevelMap`.
 * @param data - chart_stats API response
 * @param officialLevelMap - `${songId}-${levelIndex}` → official levelValue
 */
function buildOfficialLevelAvgs(
  data: ChartStatsResponse,
  officialLevelMap: Map<string, number>,
): Map<number, FitDiffAvg> {
  const groups = new Map<number, { dist: number[]; fc_dist: number[]; count: number }>()
  // 同时收集每个谱面的分布，供「同档排名」使用
  const rateInputs: RateChartInput<number>[] = []

  for (const [songIdStr, entries] of Object.entries(data.charts)) {
    for (let levelIndex = 0; levelIndex < entries.length; levelIndex++) {
      const entry = entries[levelIndex]
      if (entry.diff == null) continue
      const levelKey = `${songIdStr}-${levelIndex}`
      const officialLv = officialLevelMap.get(levelKey)
      if (officialLv == null) continue
      const key = Math.round(officialLv * 10) / 10
      let group = groups.get(key)
      if (!group) {
        group = { dist: new Array(14).fill(0), fc_dist: new Array(5).fill(0), count: 0 }
        groups.set(key, group)
      }
      for (let i = 0; i < 14; i++) group.dist[i] += (entry.dist[i] || 0)
      for (let i = 0; i < 5; i++) group.fc_dist[i] += (entry.fc_dist[i] || 0)
      group.count++

      const chartTotal = (entry.dist || []).reduce((s, v) => s + v, 0)
      const fcTotal = (entry.fc_dist || []).reduce((s, v) => s + v, 0)
      if (chartTotal > 0 || fcTotal > 0) {
        rateInputs.push({
          key,
          songId: Number(songIdStr),
          levelIndex,
          dist: entry.dist || [],
          fc_dist: entry.fc_dist || [],
        })
      }
    }
  }

  // 存为降序数组，供 getRateRank 二分定位
  _officialLevelRates = buildRateBuckets(rateInputs)

  const map = new Map<number, FitDiffAvg>()
  for (const [key, group] of groups) {
    const totalDist = group.dist.reduce((s, v) => s + v, 0) || 1
    const totalFcDist = group.fc_dist.reduce((s, v) => s + v, 0) || 1
    map.set(key, {
      chartCount: group.count,
      sssRate: (group.dist[12] || 0) / totalDist,
      sssPlusRate: (group.dist[13] || 0) / totalDist,
      cumSssRate: ((group.dist[12] || 0) + (group.dist[13] || 0)) / totalDist,
      apRate: ((group.fc_dist[3] || 0) + (group.fc_dist[4] || 0)) / totalFcDist,
      tiers: computeTierRates(group.dist, group.fc_dist),
    })
  }
  return map
}

/**
 * 构建同级（'12+' 等）维度的七档达成率榜。
 * `buildLevelAvgs` 只有聚合值，拿不到单谱定位信息，所以这里直接遍历逐谱面数据。
 */
function buildLevelRates(data: ChartStatsResponse): Map<string, LevelRateBucket> {
  const inputs: RateChartInput<string>[] = []
  for (const [songIdStr, entries] of Object.entries(data.charts)) {
    for (let levelIndex = 0; levelIndex < entries.length; levelIndex++) {
      const entry = entries[levelIndex]
      if (entry.diff == null) continue
      inputs.push({
        key: entry.diff,
        songId: Number(songIdStr),
        levelIndex,
        dist: entry.dist || [],
        fc_dist: entry.fc_dist || [],
      })
    }
  }
  return buildRateBuckets(inputs)
}

/** Reset cache (for manual refresh) */
export function resetStats(): void {
  _chartStats = null
  _levelAvgs = null
  _fitDiffAvgs = null
  _officialLevelAvgs = null
  _officialLevelRates = null
  _levelRates = null
  _loaded = false
  _loadPromise = null
}

/**
 * Force-refresh chart stats — fetch from API, update IndexedDB cache,
 * and rebuild in-memory state atomically. Unlike resetStats(), this
 * keeps _loaded=true so existing components don't lose their data.
 * Used when song library version changes (new songs added).
 */
export async function forceRefreshStats(): Promise<void> {
  try {
    const data = await fetchChartStats()
    await setCachedStats(data)
    // Rebuild in-memory from fresh data (atomic replacement)
    const clean = stripUtage(data)
    _chartStats = buildChartStats(clean)
    _levelAvgs = buildLevelAvgs(clean)
    _fitDiffAvgs = buildFitDiffAvgs(clean)
    _levelRates = buildLevelRates(clean)
    _builtWithYearMap = _songYearMap !== null
    // _officialLevelAvgs / _officialLevelRates 依赖外部 officialLevelMap —
    // 清空，等下次 loadStats() 带 map 时一起重建
    _officialLevelAvgs = null
    _officialLevelRates = null
    _loaded = true
    _loadPromise = null
  } catch {
    // Best-effort: keep existing stats if refresh fails
  }
}
