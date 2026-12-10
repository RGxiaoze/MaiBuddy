import { describe, it, expect } from 'vitest'
import { computeSssFitDiff, computeRateRank, buildRateBuckets, stripUtage, SSS_FIT_SLOPE, hasSampleCount, getStdevLevel, STDEV_LEVELS } from '../statsService'
import type { ChartStatSummary, FitDiffAvg } from '../statsService'

function makeStat(overrides: Partial<ChartStatSummary> = {}): ChartStatSummary {
  return {
    avg: 98, stdDev: 3, sssRate: 0.1, sssPlusRate: 0.2, cumSssRate: 0.3,
    apRate: 0.01, diffFromLevelAvg: 0, fitDiff: 13,
    sampleCount: 500, reliable: true,
    ...overrides,
  }
}

function makeGroup(overrides: Partial<FitDiffAvg> = {}): FitDiffAvg {
  return { chartCount: 10, sssRate: 0.1, sssPlusRate: 0.2, cumSssRate: 0.3, apRate: 0.01, ...overrides }
}

describe('getStdevLevel — σ 按定数档分级', () => {
  it('同一 σ 在不同定数档得到不同等级', () => {
    // 2.6：13 级高于该档 P75(2.45) → 较高；14 级低于该档 P75(3.00) → 正常
    expect(getStdevLevel(2.6, 13)).toBe(STDEV_LEVELS[1])
    expect(getStdevLevel(2.6, 14)).toBe(STDEV_LEVELS[0])
  })

  it('超过该档 P95 判为极高', () => {
    expect(getStdevLevel(3.5, 13)).toBe(STDEV_LEVELS[3])
    expect(getStdevLevel(4.0, 14)).toBe(STDEV_LEVELS[3])
  })

  it('低定数档用更宽的阈值', () => {
    // 8 级档 P75 是 2.65，2.6 仍算正常
    expect(getStdevLevel(2.6, 8)).toBe(STDEV_LEVELS[0])
  })
})

describe('computeSssFitDiff', () => {
  it('定数低于 12 时照常推算——饱和风险交给可信度列提示', () => {
    // 11.9 < 12：旧版直接返回 null，现在不再设硬门槛
    expect(computeSssFitDiff(makeStat(), makeGroup(), 11.9)).toBeCloseTo(11.9, 5)
  })

  it('缺数据或样本不足时返回 null', () => {
    expect(computeSssFitDiff(undefined, makeGroup(), 13)).toBeNull()
    expect(computeSssFitDiff(makeStat(), undefined, 13)).toBeNull()
    expect(computeSssFitDiff(makeStat(), makeGroup({ chartCount: 2 }), 13)).toBeNull()
  })

  it('累计 SSS 率与同档持平时，等于官方定数', () => {
    expect(computeSssFitDiff(makeStat({ cumSssRate: 0.3 }), makeGroup({ cumSssRate: 0.3 }), 13)).toBeCloseTo(13, 5)
  })

  it('累计 SSS 率高于同档平均 → 更容易 → 定数下调', () => {
    // 高出 0.1 → 13 + (-1.132 × 0.1) = 12.8868
    const result = computeSssFitDiff(makeStat({ cumSssRate: 0.4 }), makeGroup({ cumSssRate: 0.3 }), 13)
    expect(result).not.toBeNull()
    expect(result!).toBeCloseTo(13 + SSS_FIT_SLOPE * 0.1, 5)
    expect(result!).toBeLessThan(13)
  })

  it('累计 SSS 率低于同档平均 → 更难 → 定数上调', () => {
    const result = computeSssFitDiff(makeStat({ cumSssRate: 0.2 }), makeGroup({ cumSssRate: 0.3 }), 13)
    expect(result).not.toBeNull()
    expect(result!).toBeGreaterThan(13)
  })

  it('偏差幅度约为 SSS+ 口径的一半（同一套数据下不会剧烈跳变）', () => {
    const result = computeSssFitDiff(makeStat({ cumSssRate: 0.4 }), makeGroup({ cumSssRate: 0.3 }), 13)!
    expect(Math.abs(result - 13)).toBeLessThanOrEqual(0.2)
  })
})

describe('computeRateRank', () => {
  // 榜单条目需要 songId / levelIndex 才能反查曲目，这里按索引伪造
  const entries = (rates: number[]) => rates.map((rate, i) => ({ songId: i, levelIndex: 0, rate }))
  // 降序排列的率数组（越高越容易）
  const rates = entries([0.9, 0.7, 0.5, 0.3, 0.1])

  it('最高的率排第 1 易', () => {
    expect(computeRateRank(rates, 0.9)).toEqual({ rank: 1, total: 5 })
  })

  it('最低的率排最后', () => {
    expect(computeRateRank(rates, 0.1)).toEqual({ rank: 5, total: 5 })
  })

  it('介于之间时，按「比它高的数量 + 1」定位', () => {
    expect(computeRateRank(rates, 0.5)).toEqual({ rank: 3, total: 5 })
    expect(computeRateRank(rates, 0.6)).toEqual({ rank: 3, total: 5 })
  })

  it('并列时取最高位次', () => {
    expect(computeRateRank(entries([0.9, 0.9, 0.5]), 0.9)).toEqual({ rank: 1, total: 3 })
  })

  it('样本不足 3 个时返回 null（避免「2 首中第 1」的误导）', () => {
    expect(computeRateRank(entries([0.9, 0.5]), 0.9)).toBeNull()
    expect(computeRateRank([], 0.9)).toBeNull()
  })
})

describe('hasSampleCount', () => {
  const makeData = (entries: unknown[]) =>
    ({ charts: { '1': entries }, diff_data: {} }) as unknown as Parameters<typeof hasSampleCount>[0]

  it('任一条目带 cnt 即视为可判定可信度', () => {
    expect(hasSampleCount(makeData([{ diff: '13', dist: [1, 2] }]))).toBe(false)
    expect(hasSampleCount(makeData([{ diff: '13', cnt: 500, dist: [1, 2] }]))).toBe(true)
  })

  it('空 charts 返回 false（无法判定）', () => {
    expect(hasSampleCount({ charts: {}, diff_data: {} } as unknown as Parameters<typeof hasSampleCount>[0])).toBe(false)
  })
})

describe('buildRateBuckets — 七档榜单分桶', () => {
  // dist 共 14 桶：[10]=≥99(SS) [11]=≥99.5(SS+) [12]=≥100(SSS) [13]=≥100.5(SSS+)
  // fc_dist 共 5 桶：[0]未FC [1]FC [2]FC+ [3]AP [4]AP+
  const chart = (songId: number, key: number, dist: number[], fcDist: number[]) =>
    ({ songId, levelIndex: 3, key, dist, fc_dist: fcDist })

  it('按 key 分桶，不同 key 互不影响', () => {
    const buckets = buildRateBuckets([
      chart(1, 12, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0, 50, 0], [0, 10, 0, 10, 0]),
      chart(2, 13, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0, 50, 0], [0, 10, 0, 10, 0]),
    ])
    expect(buckets.get(12)?.sss).toHaveLength(1)
    expect(buckets.get(13)?.sss).toHaveLength(1)
  })

  it('dist 与 fc_dist 都有值时，七档齐全', () => {
    const buckets = buildRateBuckets([
      chart(1, 12, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 50, 30], [0, 10, 10, 50, 30]),
    ])
    const b = buckets.get(12)!
    for (const metric of ['ss', 'ssp', 'sss', 'sssp', 'fc', 'ap', 'app'] as const) {
      expect(b[metric]).toHaveLength(1)
    }
  })

  it('每档按 rate 降序排列', () => {
    // 两条都要以 100 为分母：songId 1 的 SSS 率为 1.0，songId 2 为 0.1
    const buckets = buildRateBuckets([
      chart(1, 12, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 90, 10], [0, 0, 0, 0, 0]),
      chart(2, 12, [90, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0], [0, 0, 0, 0, 0]),
    ])
    const sss = buckets.get(12)!.sss
    expect(sss[0].songId).toBe(1)
    expect(sss[0].rate).toBeGreaterThan(sss[1].rate)
  })

  it('dist 全 0 时不写入达成率相关档位', () => {
    const buckets = buildRateBuckets([
      chart(1, 12, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 10, 0, 10, 0]),
    ])
    const b = buckets.get(12)!
    expect(b.sss).toHaveLength(0)
    expect(b.ap).toHaveLength(1)
  })

  it('dist 与 fc_dist 全 0 的谱面被跳过', () => {
    const buckets = buildRateBuckets([
      chart(1, 12, [], []),
    ])
    expect(buckets.get(12)).toBeUndefined()
  })
})

describe('stripUtage — 剔除宴会场谱面', () => {
  const makeChartEntry = (diff: string) => ({
    diff,
    fit_diff: 12,
    avg: 98,
    std_dev: 2,
    dist: new Array(14).fill(1),
    fc_dist: new Array(5).fill(1),
    cnt: 100,
  })

  const makeData = (ids: string[]) =>
    ({
      charts: Object.fromEntries(ids.map((id) => [id, [makeChartEntry('12'), makeChartEntry('13')]])),
      diff_data: { '12': { achievements: 98, dist: [], fc_dist: [] } },
    }) as unknown as Parameters<typeof stripUtage>[0]

  it('id >= 100000 的宴会场曲目被移除', () => {
    const out = stripUtage(makeData(['1', '2', '100018', '100022']))
    expect(Object.keys(out.charts)).toEqual(['1', '2'])
  })

  it('diff_data 等其他字段原样保留', () => {
    const out = stripUtage(makeData(['100018']))
    expect(out.diff_data).toBeDefined()
    expect(Object.keys(out.diff_data)).toEqual(['12'])
  })

  it('没有宴谱时原样返回', () => {
    const out = stripUtage(makeData(['1', '2', '3']))
    expect(Object.keys(out.charts)).toHaveLength(3)
  })
})
