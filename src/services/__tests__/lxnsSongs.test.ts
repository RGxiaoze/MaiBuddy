import { describe, it, expect } from 'vitest'
import { withLxnsReleaseDates, type LxnsReleaseDates } from '../lxnsSongs'
import type { Song, ChartDifficulty } from '@/types'

function chart(type: 'standard' | 'dx'): ChartDifficulty {
  return {
    type, levelIndex: 3, level: '13', levelValue: 13.0, noteDesigner: 'x', notes: null,
  } as ChartDifficulty
}

/**
 * 本地曲库把标准谱面与 DX 谱面拆成两条独立记录（DX = 基础 + 10000），
 * 因此 fixture 必须能表达「这条记录属于哪种谱面类型」。
 */
function song(id: number, releaseDate?: string, type: 'standard' | 'dx' = 'standard'): Song {
  return {
    id, title: `S${id}`, artist: 'a', bpm: 150, from: 'maimai', genre: '舞萌',
    imageUrl: '', isNew: false, releaseDate,
    difficulties: type === 'dx'
      ? { standard: [], dx: [chart('dx')] }
      : { standard: [chart('standard')], dx: [] },
  } as unknown as Song
}

describe('withLxnsReleaseDates', () => {
  // 同一首歌的两种谱面类型实装日期不同：标准谱面 2019 DX 上线，
  // DX 谱面 2023 才追加。本地两条记录必须各取各的。
  const dates = new Map<number, LxnsReleaseDates>([
    [8, { standard: '2019-12-05', dx: '2023-01-18' }],
  ])

  it('标准条目取标准谱面的实装日期', () => {
    const out = withLxnsReleaseDates([song(8)], dates)
    expect(out[0].releaseDate).toBe('2019-12-05')
  })

  it('DX 条目（基础 + 10000）取 DX 谱面的实装日期，不被标准谱面拉早', () => {
    const out = withLxnsReleaseDates([song(10008, undefined, 'dx')], dates)
    expect(out[0].releaseDate).toBe('2023-01-18')
  })

  it('该谱面类型没有日期时不补，不拿另一种类型顶替', () => {
    const onlyStandard = new Map<number, LxnsReleaseDates>([[8, { standard: '2019-12-05' }]])
    const out = withLxnsReleaseDates([song(10008, undefined, 'dx')], onlyStandard)
    expect(out[0].releaseDate).toBeUndefined()
  })

  it('已有日期的曲目不被覆盖', () => {
    const out = withLxnsReleaseDates([song(8, '2000-01-01')], dates)
    expect(out[0].releaseDate).toBe('2000-01-01')
  })

  it('查不到日期的曲目保持原样', () => {
    const out = withLxnsReleaseDates([song(999)], dates)
    expect(out[0].releaseDate).toBeUndefined()
  })

  it('日期表为空时原样返回，不做无谓复制', () => {
    const input = [song(8)]
    expect(withLxnsReleaseDates(input, new Map())).toBe(input)
  })

  it('不修改入参数组', () => {
    const input = [song(8)]
    withLxnsReleaseDates(input, dates)
    expect(input[0].releaseDate).toBeUndefined()
  })
})
