import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { normalizeDesigner, toInternalSongs } from '../adapter'
import type { DfMusic } from '@/types'

describe('normalizeDesigner', () => {
  it('保留正常谱师名', () => {
    expect(normalizeDesigner('ぴちネコ')).toBe('ぴちネコ')
    expect(normalizeDesigner('Luxizhel')).toBe('Luxizhel')
  })

  it('把 API 的占位符 "-" 归一为未知', () => {
    // BASIC / ADVANCED 游戏本身不标注谱师，API 用 "-" 占位
    expect(normalizeDesigner('-')).toBe('未知')
  })

  it('空值与纯空白归一为未知', () => {
    expect(normalizeDesigner(undefined)).toBe('未知')
    expect(normalizeDesigner('')).toBe('未知')
    expect(normalizeDesigner('   ')).toBe('未知')
  })

  it('已经是未知的保持未知', () => {
    expect(normalizeDesigner('未知')).toBe('未知')
  })

  it('去除首尾空白', () => {
    expect(normalizeDesigner('  Jack  ')).toBe('Jack')
  })
})

const makeSong = (id: string, over: Partial<DfMusic> = {}): DfMusic => ({
  id,
  title: `曲 ${id}`,
  type: 'SD',
  ds: [2, 5, 8, 11],
  level: ['2', '5', '8', '11'],
  cids: [1, 2, 3, 4],
  charts: [
    { notes: [10, 1, 1, 1], charter: '-' },
    { notes: [20, 2, 2, 2], charter: 'A' },
    { notes: [30, 3, 3, 3], charter: 'B' },
    { notes: [40, 4, 4, 4], charter: 'C' },
  ],
  basic_info: {
    title: `曲 ${id}`,
    artist: 'a',
    genre: 'g',
    bpm: 120,
    release_date: '',
    from: 'maimai',
    is_new: false,
  },
  ...over,
})

describe('toInternalSongs 逐首容错', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('正常曲目全部转换', () => {
    const { songs, failedIds } = toInternalSongs([makeSong('1'), makeSong('2')], () => 'img')
    expect(songs).toHaveLength(2)
    expect(failedIds).toEqual([])
  })

  it('charts 不是数组时只跳过该曲，其余保留', () => {
    // 水鱼某首曲子的 charts 字段返回 null 时会击穿整个曲库加载
    const bad = makeSong('99', { charts: null as unknown as DfMusic['charts'] })
    const { songs, failedIds } = toInternalSongs([makeSong('1'), bad, makeSong('3')], () => 'img')
    expect(songs.map((s) => s.id)).toEqual([1, 3])
    expect(failedIds).toEqual(['99'])
  })

  it('basic_info 缺失时只跳过该曲', () => {
    const bad = makeSong('99', { basic_info: undefined as unknown as DfMusic['basic_info'] })
    const { songs, failedIds } = toInternalSongs([makeSong('1'), bad], () => 'img')
    expect(songs).toHaveLength(1)
    expect(failedIds).toEqual(['99'])
  })

  it('level / ds 缺失时只跳过该曲', () => {
    const badA = makeSong('8', { level: null as unknown as string[] })
    const badB = makeSong('9', { ds: undefined as unknown as number[] })
    const { songs, failedIds } = toInternalSongs([badA, badB, makeSong('10')], () => 'img')
    expect(songs).toHaveLength(1)
    expect(failedIds).toEqual(['8', '9'])
  })

  it('全部畸形时返回空数组而不抛出', () => {
    const bads = [
      makeSong('8', { charts: null as unknown as DfMusic['charts'] }),
      makeSong('9', { basic_info: null as unknown as DfMusic['basic_info'] }),
    ]
    const { songs, failedIds } = toInternalSongs(bads, () => 'img')
    expect(songs).toEqual([])
    expect(failedIds).toEqual(['8', '9'])
  })
})
