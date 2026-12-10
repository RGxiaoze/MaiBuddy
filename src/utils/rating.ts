// ============================================================
// DX Rating core formula — single-chart rating calculation
// ============================================================

import { COEFFICIENT_TABLE } from '@/data/constants'
import { MAX_ACHIEVEMENTS } from '@/config/algorithms'
import type { RateType } from '@/types'

/**
 * 达成率 → 评级。
 *
 * 注意这里**不能**复用 COEFFICIENT_TABLE 的 `rate` 字段：那张表按 rating 系数
 * 分段（如 99.0~99.4999 单独一段），不等于评级分段（99.0 起就是 SS+）。
 */
const RANK_THRESHOLDS: ReadonlyArray<{ min: number; rank: RateType }> = [
  { min: 100.5, rank: 'sssp' },
  { min: 100.0, rank: 'sss' },
  { min: 99.0, rank: 'ssp' },
  { min: 98.0, rank: 'ss' },
  { min: 97.0, rank: 'sp' },
  { min: 95.0, rank: 's' },
  { min: 90.0, rank: 'aaa' },
  { min: 80.0, rank: 'aa' },
  { min: 75.0, rank: 'a' },
  { min: 70.0, rank: 'bbb' },
  { min: 60.0, rank: 'bb' },
  { min: 0, rank: 'b' },
]

/** 达成率 → 评级，用于「预计能打到哪一档」的展示 */
export function rankOfAchievement(achievements: number): RateType {
  const cap = Math.min(achievements, MAX_ACHIEVEMENTS)
  for (const row of RANK_THRESHOLDS) {
    if (cap >= row.min) return row.rank
  }
  return 'b'
}

/**
 * 评级阈值（升序），用于「当前档 → 下一档」的目标链。
 * 与 `RANK_THRESHOLDS` 同源，但单独列出：推分只需要阈值，不需要 rate 标签。
 */
const RANK_STEPS: readonly number[] = [70, 75, 80, 90, 95, 97, 98, 99, 100, 100.5]

/**
 * 从当前达成率出发的「下一档 / 再下一档 / 再再下一档」目标达成率。
 *
 * 玩家在 S+ 时应被推「打到 SS」，而不是被推「打到 SSS+」——
 * 后者收益数字更大，但不可执行。已经到顶（SSS+）时三档都返回 100.5，
 * 收益自然为 0，由 AP 通道接手。
 */
export function nextRankTargets(achievements: number): [number, number, number] {
  const cap = Math.min(achievements, MAX_ACHIEVEMENTS)
  const idx = RANK_STEPS.findIndex((min) => min > cap + 1e-9)
  const from = idx === -1 ? RANK_STEPS.length - 1 : idx
  const pick = (i: number) => RANK_STEPS[Math.min(i, RANK_STEPS.length - 1)]
  return [pick(from), pick(from + 1), pick(from + 2)]
}

// Validate coefficient table ordering at module load (dev-only guard)
if (import.meta.env.DEV) {
  for (let i = 1; i < COEFFICIENT_TABLE.length; i++) {
    if (COEFFICIENT_TABLE[i].min >= COEFFICIENT_TABLE[i - 1].min) {
      console.error(`COEFFICIENT_TABLE 未按降序排列，索引 ${i}: ${COEFFICIENT_TABLE[i].min} >= ${COEFFICIENT_TABLE[i - 1].min}`)
    }
  }
}

/**
 * AP Rating 加成开关：`fcType === 'ap'/'app'` 时每条额外 +1。
 * 日服已实装；**国服未实装，暂时禁用**。国服实装后改为 `true`。
 */
export const AP_RATING_BONUS_ENABLED = false

/**
 * 根据达成率计算单首谱面的 DX Rating。
 *
 * 公式：`floor(coefficient × levelValue × min(achievements, 100.5) / 100)`
 * AP 加成：`fcType === 'ap' || 'app'` 时额外 +1（受 AP_RATING_BONUS_ENABLED 控制）
 *
 * 算法步骤：
 * 1. 将达成率截断至 100.5%（超出部分无效）
 * 2. 遍历 24 段 COEFFICIENT_TABLE 查找达成率对应的系数
 * 3. 计算 `floor(系数 × 定数 × 达成率 / 100)` 并返回整数
 * 4. 达成率 ≤ 0 或定数 ≤ 0 时返回 0
 * 5. AP 判定时额外 +1（开关开启时）
 *
 * @param levelValue - 谱面定数（如 14.3）
 * @param achievements - 达成率百分比（如 98.5）
 * @param fcType - FC 类型，'ap'/'app' 时额外 +1（受开关控制）
 * @returns DX Rating 整数值
 */
export function computeRating(levelValue: number, achievements: number, fcType?: string | null): number {
  if (achievements <= 0 || levelValue <= 0) return 0
  const cap = Math.min(achievements, MAX_ACHIEVEMENTS)

  let rating = 0
  for (const row of COEFFICIENT_TABLE) {
    if (cap >= row.min) {
      rating = Math.floor(row.coeff * levelValue * cap / 100)
      break
    }
  }

  // AP bonus: +1 rating for All Perfect（国服未实装，见 AP_RATING_BONUS_ENABLED）
  if (AP_RATING_BONUS_ENABLED && (fcType === 'ap' || fcType === 'app')) {
    rating += 1
  }

  return rating
}

/**
 * 反解「达到目标 rating 所需的最低达成率」。
 *
 * 用于推分填充段：判断一首谱要打到多少才能挤进池子（替换地板）。
 * rating 对达成率单调不减（系数按档位提高、达成率线性放大），
 * 因此在 [0, 100.5] 上二分，结果向上取整到 0.01，再回退到真正的最小值。
 *
 * @param levelValue - 谱面定数
 * @param targetRating - 目标 rating（通常取「池地板 + 1」，即严格挤进池子）
 * @returns 达成率（0.01 精度）；100.5% 仍达不到目标时返回 null
 */
export function minAchievementForRating(levelValue: number, targetRating: number): number | null {
  if (levelValue <= 0 || targetRating <= 0) return null
  if (computeRating(levelValue, MAX_ACHIEVEMENTS) < targetRating) return null

  let lo = 0
  let hi = MAX_ACHIEVEMENTS
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (computeRating(levelValue, mid) >= targetRating) hi = mid
    else lo = mid
  }

  // 向上取整到 0.01（达成率只有两位小数），再回退到真正满足目标的最小值
  let ach = Math.ceil(hi * 100) / 100
  if (computeRating(levelValue, ach) < targetRating) ach = Math.round((ach + 0.01) * 100) / 100
  while (ach > 0.01 && computeRating(levelValue, Math.round((ach - 0.01) * 100) / 100) >= targetRating) {
    ach = Math.round((ach - 0.01) * 100) / 100
  }
  return ach
}
