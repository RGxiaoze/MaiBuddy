import { describe, it, expect } from 'vitest'
import { computePushSuggestions, applyLevelQuota, type PushSuggestion } from '../pushSuggestions'
import { computeRating } from '../rating'
import type { B50Entry, B50Result } from '../b50'
import { LEVEL_JUMP_CHARTS, isLevelJumpChart } from '@/data/level-jump-charts'
import type { ChartStatSummary } from '@/services/statsService'
import type { Song } from '@/types'
import type { ScoreRecord } from '@/db/database'

function entry(songId: number, levelValue: number, achievements: number): B50Entry {
  return {
    songId,
    songTitle: `S${songId}`,
    levelIndex: 3,
    level: `${Math.floor(levelValue)}`,
    levelValue,
    songType: 'dx',
    achievements,
    rate: 'sss',
    fcType: null,
    fsType: null,
    isNew: false,
    dxRating: computeRating(levelValue, achievements),
    dxScore: 0,
  }
}

function song(id: number, levelValue: number): Song {
  return {
    id,
    title: `S${id}`,
    artist: 'a',
    bpm: 150,
    from: 'maimai でらっくす PRiSM',
    genre: '舞萌',
    imageUrl: '',
    isNew: false,
    difficulties: {
      standard: [],
      dx: [{
        type: 'dx' as const,
        levelIndex: 3 as const,
        level: `${Math.floor(levelValue)}`,
        levelValue,
        noteDesigner: '',
        notes: null,
      }],
    },
  } as unknown as Song
}

function score(songId: number, levelValue: number, achievements: number): ScoreRecord {
  return {
    songId,
    songTitle: `S${songId}`,
    levelIndex: 3,
    level: `${Math.floor(levelValue)}`,
    levelValue,
    songType: 'dx',
    achievements,
    rate: 'sss',
    fcType: null,
    fsType: null,
    dxScore: 0,
    dxRating: computeRating(levelValue, achievements),
    dxScoreDetail: null,
  } as ScoreRecord
}

/** 造一个 B35 全在 levelValue、达成率 100.0% 的满池，便于控制地板分 */
function makeB50(levelValue: number): B50Result {
  const best35 = Array.from({ length: 35 }, (_, i) => entry(1000 + i, levelValue, 100.0))
  const total = best35.reduce((s, e) => s + e.dxRating, 0)
  return { best35, best15: [], best35Total: total, best15Total: 0, totalRating: total }
}

/** 手工拼一个 B50Result（best15 需按 dxRating 降序，最后一位是地板） */
function b50Of(best35: B50Entry[], best15: B50Entry[]): B50Result {
  const t35 = best35.reduce((s, e) => s + e.dxRating, 0)
  const t15 = best15.reduce((s, e) => s + e.dxRating, 0)
  return { best35, best15, best35Total: t35, best15Total: t15, totalRating: t35 + t15 }
}

/** 只关心 fitDiff 的统计夹具 */
function statOf(fitDiff: number): ChartStatSummary {
  return {
    avg: 99, stdDev: 1, sssRate: 0.1, sssPlusRate: 0.05, cumSssRate: 0.15, apRate: 0.01,
    diffFromLevelAvg: 0, fitDiff, reliable: true,
  }
}

/** 造一条只关心定数与收益的推荐，供配额测试用 */
function sug(songId: number, levelValue: number, gain: number): PushSuggestion {
  const g = { targetAch: 100.5, targetRating: gain, ratingGain: gain }
  return {
    songId,
    songTitle: `S${songId}`,
    levelIndex: 3,
    level: `${Math.floor(levelValue)}`,
    levelValue,
    currentAchievements: 98.0,
    currentRating: 0,
    pool: 'b35',
    difficulty: 'medium',
    sssPlusRate: 0,
    apRate: 0,
    gains: [g, g, g],
    precision: 'estimated',
  } as PushSuggestion
}

describe('加权分档配额', () => {
  it('名额向舒适区集中，上限档只保留少量', () => {
    // 众数 13.2，三档各有 5 条候选
    const pool = [
      ...Array.from({ length: 5 }, (_, i) => sug(1 + i, 13.0, 10 - i)),
      ...Array.from({ length: 5 }, (_, i) => sug(10 + i, 13.3, 10 - i)),
      ...Array.from({ length: 5 }, (_, i) => sug(20 + i, 13.5, 10 - i)),
    ]
    const out = applyLevelQuota(pool, 10, 13.2)
    const count = (lv: number) => out.filter(s => s.levelValue === lv).length

    expect(count(13.5)).toBe(1)   // mode+0.3：只给 1 条
    expect(count(13.3)).toBe(4)   // mode+0.1：4 条
    expect(count(13.0)).toBe(5)   // 舒适区及以下：5 条全给
    expect(out.length).toBe(10)
  })

  it('上限档不会独自占满名额', () => {
    // 舒适区只有 1 条候选，上限档有 10 条
    const pool = [
      sug(1, 13.0, 10),
      ...Array.from({ length: 10 }, (_, i) => sug(10 + i, 13.5, 10 - i)),
    ]
    const out = applyLevelQuota(pool, 10, 13.2)
    expect(out.filter(s => s.levelValue === 13.0)).toHaveLength(1)
    // 权重 1.0 : 0.25 → 配额 8 : 2，上限档只能拿 2 条
    expect(out.filter(s => s.levelValue === 13.5)).toHaveLength(2)
  })

  it('输出按定数升序，更高的排在后面', () => {
    const pool = [
      ...Array.from({ length: 3 }, (_, i) => sug(1 + i, 13.5, 10 - i)),
      ...Array.from({ length: 3 }, (_, i) => sug(10 + i, 13.1, 10 - i)),
    ]
    const out = applyLevelQuota(pool, 10, 13.2)
    const levels = out.map(s => s.levelValue)
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
  })
})

describe('水分谱不该被漏掉', () => {
  const stats = (fitDiff: number) => () => ({
    avg: 99, stdDev: 1, sssRate: 0.2, sssPlusRate: 0.3, cumSssRate: 0.5,
    apRate: 0.05, diffFromLevelAvg: 0.5, fitDiff,
    sampleCount: 500, reliable: true,
  })

  it('官标 13.9、拟合 13.5：按实际定数算目标，能拿到鸟加', () => {
    const b50 = makeB50(13.5) // 众数 13.5 → 上限 13.8
    const songs = new Map([[7000, song(7000, 13.9)]])
    // 玩家在 13.5 档普遍 100%，在 13.9 档从没打过
    const scores = Array.from({ length: 8 }, (_, i) => score(8000 + i, 13.5, 100.0))

    const { suggestions } = computePushSuggestions(b50, songs, {
      allScores: scores,
      getStats: stats(13.5),
    })
    const hit = suggestions.find((s) => s.songId === 7000)

    expect(hit).toBeDefined()
    // 目标按 13.5 的能力算 = 100.5，且没有因为官标 13.9 超上限而被封顶在鸟
    expect(Math.max(...hit!.gains.map((g) => g.targetAch))).toBe(100.5)
    expect(hit!.fitDelta).toBe(-0.4) // 拟合 13.5 − 官标 13.9
  })

  it('官标超上限但拟合也超上限时，仍按破顶处理（封顶在鸟）', () => {
    const b50 = makeB50(13.5) // 上限 13.8
    const songs = new Map([[7001, song(7001, 14.3)]])
    const scores = Array.from({ length: 8 }, (_, i) => score(8100 + i, 13.5, 100.0))

    const { suggestions } = computePushSuggestions(b50, songs, {
      allScores: scores,
      getStats: stats(13.9), // 拟合 13.9 仍高于上限 13.8
    })
    const hit = suggestions.find((s) => s.songId === 7001)

    if (hit) {
      expect(Math.max(...hit.gains.map((g) => g.targetAch))).toBeLessThanOrEqual(100.0)
    }
  })
})

describe('空池不产生虚高收益', () => {
  it('B15 为空时，低定数新曲不该因为「地板是 0」被推荐', () => {
    // B35 全是 14.0@100% → 地板 rating 约 302；B15 空
    const b50 = makeB50(14.0)
    expect(b50.best15).toHaveLength(0)

    // 12.8 的新曲推到顶也只有约 286，超不过 B35 地板
    const lowNew = song(7010, 12.8)
    ;(lowNew as unknown as { isNew: boolean }).isNew = true
    const songs = new Map([[7010, lowNew]])

    const { suggestions } = computePushSuggestions(b50, songs)

    // 修复前 floor15 = 0，这条收益 = 目标 rating − 0，会把整张列表占满
    expect(suggestions.some((s) => s.songId === 7010)).toBe(false)
  })
})

describe('水分标签', () => {
  it('拟合定数低于官标时给出水量', () => {
    const b50 = makeB50(13.5)
    const songs = new Map([[5004, song(5004, 13.7)]])
    const getStats = () => ({
      avg: 99, stdDev: 1, sssRate: 0.2, sssPlusRate: 0.3, cumSssRate: 0.5,
      apRate: 0.05, diffFromLevelAvg: 0.5, fitDiff: 13.2,
      sampleCount: 500, reliable: true,
    })

    const { suggestions } = computePushSuggestions(b50, songs, { getStats })
    const hit = suggestions.find((s) => s.songId === 5004)

    expect(hit).toBeDefined()
    expect(hit!.fitDelta).toBe(-0.5) // 拟合 13.2 − 官标 13.7
  })

  it('拟合定数高于官标（更难）时给正值，供 UI 标红', () => {
    const b50 = makeB50(13.5)
    const songs = new Map([[5005, song(5005, 13.7)]])
    const getStats = () => ({
      avg: 98, stdDev: 1, sssRate: 0.1, sssPlusRate: 0.05, cumSssRate: 0.15,
      apRate: 0.01, diffFromLevelAvg: -0.5, fitDiff: 14.0,
      sampleCount: 500, reliable: true,
    })

    const { suggestions } = computePushSuggestions(b50, songs, { getStats })
    const hit = suggestions.find((s) => s.songId === 5005)

    // 拟合 14.0 − 官标 13.7 = +0.3，实际比标称难
    expect(hit?.fitDelta).toBe(0.3)
  })
})

describe('推荐不越过舒适区上限', () => {
  it('B15 池为空时，下限也不放开到低定数', () => {
    // B35 全 13.5、B15 一条没有；7 级新曲不该因为「池子空」就被推荐
    const b50 = makeB50(13.5)
    const lowSong = song(6000, 7.0)
    ;(lowSong as unknown as { isNew: boolean }).isNew = true
    const songs = new Map([[6000, lowSong]])

    const { suggestions } = computePushSuggestions(b50, songs)
    expect(suggestions.some((s) => s.songId === 6000)).toBe(false)
  })

  it('B35 全在 13.5 时，不推荐 14.0 的谱', () => {
    const b50 = makeB50(13.5) // 众数 13.5 → 上限 13.8
    // 池内谱必须进 songMap，否则 B35 名额缺口会让填充段兜底（那是另一个用例）
    const songs = new Map<number, Song>()
    for (const e of b50.best35) songs.set(e.songId, song(e.songId, 13.5))
    songs.set(5003, song(5003, 14.0)) // 越过上限
    songs.set(5004, song(5004, 13.7)) // 落在上限内

    const { suggestions } = computePushSuggestions(b50, songs)

    // 14.0 越过舒适区上限（13.8）：不得进入核心推荐，只能在填充段兜底时出现
    const over = suggestions.filter((s) => s.songId === 5003)
    expect(over.every((s) => s.fill)).toBe(true)
    expect(suggestions.some((s) => s.songId === 5004 && !s.fill)).toBe(true)
  })
})

describe('收益计算：目标不高于当前成绩时不得计分', () => {
  it('本地成绩已达 SSS+、但 B50 还是旧快照（不含该谱）→ 不产生推荐', () => {
    // 地板 13.0@100.0%，候选 13.2 本地已打到 100.5%（rating 高于地板）
    const b50 = makeB50(13.0)
    const songs = new Map([[5000, song(5000, 13.2)]])
    const scores = [score(5000, 13.2, 100.5)]

    const { suggestions } = computePushSuggestions(b50, songs, { allScores: scores })

    // 三档都没有提升空间，AP 加成又未实装 → 整条不该出现在推荐里。
    // 修复前这里会算出「目标 100.5% − 地板」的正收益，但玩家早就打到了。
    expect(suggestions.some((s) => s.songId === 5000)).toBe(false)
  })

  it('已越过的档位不计分：当前 100.0% 时动态三档只剩 SSS+', () => {
    // 候选 13.2 当前 100.0%：SS(98%) / SS+(99%) / SSS(100%) 都已被越过，
    // 「下一档」直接从 SSS+(100.5%) 起算，不会退回已完成的档位要收益
    const b50 = makeB50(13.0)
    const songs = new Map([[5001, song(5001, 13.2)]])
    const scores = [score(5001, 13.2, 100.0)]

    const { suggestions } = computePushSuggestions(b50, songs, { allScores: scores })
    const hit = suggestions.find((s) => s.songId === 5001)

    expect(hit).toBeDefined()
    expect(hit!.gains[0].targetAch).toBe(100.5)
    expect(hit!.gains[1].targetAch).toBe(100.5)
    expect(hit!.gains[0].ratingGain).toBeGreaterThan(0)
  })

  it('当前成绩低于地板时，仍按地板为基准计算收益', () => {
    // 候选 13.2 当前 98.0%（rating 低于地板），推到 SSS+ 才能进池
    const b50 = makeB50(13.0)
    const songs = new Map([[5002, song(5002, 13.2)]])
    const scores = [score(5002, 13.2, 98.0)]

    const { suggestions } = computePushSuggestions(b50, songs, { allScores: scores })
    const hit = suggestions.find((s) => s.songId === 5002)

    expect(hit).toBeDefined()
    expect(hit!.gains[2].ratingGain).toBeGreaterThan(0)
  })

  it('未打过的谱（估计成绩）按池地板计算收益，不被预测成绩吃掉', () => {
    // 34 条 13.0@100.5% + 地板 13.0@95%：预测值会接近 100.5%
    const best35 = [
      ...Array.from({ length: 34 }, (_, i) => entry(2000 + i, 13.0, 100.5)),
      entry(2100, 13.0, 95.0),
    ]
    const songs = new Map([[5005, song(5005, 13.2)]])

    const { suggestions } = computePushSuggestions(b50Of(best35, []), songs)
    const hit = suggestions.find((s) => s.songId === 5005)

    expect(hit).toBeDefined()
    expect(hit!.precision).toBe('estimated')
    // 若用预测成绩（100.5%）当基准，这里会是 0
    expect(hit!.gains[2].ratingGain).toBeGreaterThan(0)
  })

  it('未打过的谱每池最多 5 条，不挤占已有成绩的名额', () => {
    const b50 = makeB50(13.0)
    const songs = new Map<number, Song>()
    for (let i = 0; i < 8; i++) {
      const id = 8000 + i
      songs.set(id, song(id, 13.1 + i * 0.01))
    }

    const { suggestions } = computePushSuggestions(b50, songs)
    const estimated = suggestions.filter((s) => s.pool === 'b35' && s.precision === 'estimated')

    expect(estimated.length).toBeLessThanOrEqual(5)
  })
})

// ---- 填充段：池子不满时补位 ----

describe('填充段', () => {
  /** 造 isNew 谱面（B15 池） */
  function newSong(id: number, lv: number): Song {
    return { ...song(id, lv), isNew: true } as Song
  }

  it('B15 只剩高定数时，按收益从低到高补 14.6 → 15.0，目标不低于 97%', () => {
    const best35 = Array.from({ length: 35 }, (_, i) => entry(2000 + i, 13.0, 100.0))
    const best15 = [
      entry(100, 14.9, 100.0), entry(101, 14.8, 100.0), entry(102, 14.7, 98.0),
      entry(103, 14.2, 96.0), entry(104, 14.0, 95.0),
    ]
    const songs = new Map<number, Song>()
    const scores: ScoreRecord[] = []
    // 高定数样本：让「15.0 的可达目标」有数据支撑（否则会退回回归/分段目标）
    for (let i = 0; i < 6; i++) {
      const id = 700 + i
      songs.set(id, newSong(id, 14.8))
      scores.push(score(id, 14.8, 99.0))
    }
    songs.set(500, newSong(500, 14.6))
    songs.set(501, newSong(501, 15.0))

    const res = computePushSuggestions(b50Of(best35, best15), songs, { allScores: scores })
    const fill = res.suggestions.filter((s) => s.fill)
    const i46 = fill.findIndex((s) => s.levelValue === 14.6)
    const i15 = fill.findIndex((s) => s.levelValue === 15.0)

    expect(i46).toBeGreaterThanOrEqual(0)
    expect(i15).toBeGreaterThan(i46)
    expect(fill.every((s) => s.gains[0].targetAch >= 97)).toBe(true)
    // 已在 B50 池内的谱面不进填充段
    expect(fill.some((s) => s.songId >= 100 && s.songId <= 104)).toBe(false)
  })

  it('池子窄的新手：超过 max(池内最高+0.3, 众数+0.9) 的谱不补', () => {
    const best35 = Array.from({ length: 35 }, (_, i) => entry(2000 + i, 12.4, 100.0))
    const best15 = [entry(100, 12.4, 100.0), entry(101, 12.4, 98.0)]
    const songs = new Map<number, Song>()
    songs.set(501, newSong(501, 15.0))

    const res = computePushSuggestions(b50Of(best35, best15), songs)
    expect(res.suggestions.filter((s) => s.fill)).toHaveLength(0)
  })

  it('B15 地板很高时，要打到 99% 以上才进池的谱仍可补位', () => {
    // B15 只有 2 条 14.8（100.4% / 100.2%），地板分极高：
    // 15.0 打 97% 进不去，必须打到约 99.5% 才挤得进 —— 这类谱不该被剪掉
    const best35 = Array.from({ length: 35 }, (_, i) => entry(2000 + i, 14.5, 100.0))
    const best15 = [entry(100, 14.8, 100.4), entry(101, 14.8, 100.2)]
    const songs = new Map<number, Song>()
    songs.set(600, newSong(600, 15.0))

    const res = computePushSuggestions(b50Of(best35, best15), songs)
    const hit = res.suggestions.find((s) => s.songId === 600)

    expect(hit).toBeDefined()
    expect(hit!.fill).toBe(true)
    expect(hit!.gains[0].targetAch).toBeGreaterThan(97)
  })

  it('已有真实成绩超过目标时，填充段不再给虚高收益', () => {
    // 13.8 落在核心区间外（> 众数 13.0 + 0.5 = 13.5），本地已 99.5%：
    // 旧口径按池地板算会显示「+1 分」，实际打了不会涨
    const best35 = Array.from({ length: 35 }, (_, i) => entry(2000 + i, 13.0, 100.0))
    const songs = new Map<number, Song>()
    songs.set(700, song(700, 13.8))
    const scores = [score(700, 13.8, 99.5)]

    const res = computePushSuggestions(b50Of(best35, []), songs, { allScores: scores })
    expect(res.suggestions.some((s) => s.songId === 700 && s.fill)).toBe(false)
  })

  it('已有成绩高于预测可达时，不被「可达」闸门卡死', () => {
    // B15 地板 14.8@100.5% = 333：14.9 要打到约 99.8% 才进池。
    // 玩家这首已打 99.46%，但 10 条 15.0@95% 把模型的「可达目标」拉到 95.5%
    const best35 = Array.from({ length: 35 }, (_, i) => entry(2000 + i, 14.5, 100.0))
    const best15 = Array.from({ length: 15 }, (_, i) => entry(3000 + i, 14.8, 100.5))
    const songs = new Map<number, Song>()
    songs.set(11820, song(11820, 14.9))
    const scores = [
      score(11820, 14.9, 99.46),
      ...Array.from({ length: 10 }, (_, i) => score(9100 + i, 15.0, 95.0)),
    ]

    const res = computePushSuggestions(b50Of(best35, best15), songs, {
      allScores: scores,
      getStats: () => statOf(15.142),
    })
    const hit = res.suggestions.find((s) => s.songId === 11820)

    expect(hit).toBeDefined()
    expect(hit!.fill).toBe(true)
  })
})

// ---- 跳级谱面降权 ----

describe('跳级谱面降权', () => {
  /** B35 众数 13.0、地板 13.0@97%：13.5 落在核心区间边缘（≤ 众数+0.5） */
  function jumpScenario() {
    const jumpKey = [...LEVEL_JUMP_CHARTS].find((k) => k.endsWith('-3'))
    expect(jumpKey).toBeDefined()
    const jumpId = Number(jumpKey!.split('-')[0])
    const best35 = [
      ...Array.from({ length: 34 }, (_, i) => entry(2000 + i, 13.0, 100.0)),
      entry(2100, 13.0, 97.0),
    ]
    const songs = new Map([[jumpId, song(jumpId, 13.5)]])
    return { jumpId, songs, b50: b50Of(best35, []) }
  }

  it('名单内且当前拟合确实偏高 → 只出现在填充段并标记 levelJump', () => {
    const { jumpId, songs, b50 } = jumpScenario()
    expect(isLevelJumpChart(jumpId, 3)).toBe(true)

    const res = computePushSuggestions(b50, songs, { getStats: () => statOf(13.8) })
    const hit = res.suggestions.find((s) => s.songId === jumpId)

    expect(hit).toBeDefined()
    expect(hit!.fill).toBe(true)
    expect(hit!.levelJump).toBe(true)
  })

  it('名单内但拟合已回归（水分）→ 按普通候选处理，不降权', () => {
    const { jumpId, songs, b50 } = jumpScenario()
    expect(isLevelJumpChart(jumpId, 3)).toBe(true)

    // 拟合 13.1（比官标 13.5 低 0.4）：旧数据已回归，属于水分谱
    const res = computePushSuggestions(b50, songs, { getStats: () => statOf(13.1) })
    const hit = res.suggestions.find((s) => s.songId === jumpId)

    expect(hit).toBeDefined()
    expect(hit!.fill).toBeFalsy()
    expect(hit!.levelJump).toBeFalsy()
  })
})
