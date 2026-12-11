import { describe, it, expect } from 'vitest'
import { getMatchedLevels, getDesignerSearchHints } from '../searchQuery'
import type { Song, LevelIndex } from '@/types'

function diff(levelIndex: LevelIndex, noteDesigner: string) {
  return {
    type: 'standard' as const,
    levelIndex,
    level: '13',
    levelValue: 13.0,
    noteDesigner,
    notes: null,
  }
}

function song(id: number, diffs: ReturnType<typeof diff>[]): Song {
  return {
    id, title: `S${id}`, artist: 'a', bpm: 150, from: 'maimai', genre: '舞萌',
    imageUrl: '', isNew: false,
    difficulties: { standard: diffs, dx: [] },
  } as unknown as Song
}

describe('getMatchedLevels — 命中难度', () => {
  it('未勾选谱师字段时返回空（其余字段是曲目级，没有命中难度概念）', () => {
    const s = song(1, [diff(2, 'jack'), diff(3, 'jack')])
    expect(getMatchedLevels(s, 'jack', ['title'])).toEqual([])
    expect(getMatchedLevels(s, 'jack', [])).toEqual([])
  })

  it('勾选谱师、无难度筛选时返回所有匹配难度', () => {
    const s = song(1, [diff(2, 'jack'), diff(3, 'other'), diff(4, 'jack')])
    expect(getMatchedLevels(s, 'jack', ['designer'])).toEqual([2, 4])
  })

  it('叠加难度筛选后只返回该难度', () => {
    const s = song(1, [diff(2, 'jack'), diff(3, 'jack')])
    expect(getMatchedLevels(s, 'jack', ['designer'], [3])).toEqual([3])
  })

  it('外号 / 马甲命中的难度也要标记（与过滤同口径）', () => {
    const s = song(1, [diff(2, 'はっぴー'), diff(3, 'Jack')])
    // 哈皮、happy 都指向 はっぴー；高亮不能只认原始署名
    expect(getMatchedLevels(s, '哈皮', ['designer'])).toEqual([2])
    expect(getMatchedLevels(s, 'happy', ['designer'])).toEqual([2])
  })

  it('谱师占位符（"-" / "未知" / 空）不参与匹配', () => {
    const s = song(1, [diff(2, '-'), diff(3, '未知'), diff(4, '')])
    expect(getMatchedLevels(s, 'jack', ['designer'])).toEqual([])
  })

  it('多个 token 需要同一谱面同时满足', () => {
    const s = song(1, [diff(2, 'jack'), diff(3, 'jack vs Luxizhel')])
    expect(getMatchedLevels(s, 'jack Luxizhel', ['designer'])).toEqual([3])
  })

  it('大小写不敏感', () => {
    const s = song(1, [diff(3, 'Jack')])
    expect(getMatchedLevels(s, 'jack', ['designer'])).toEqual([3])
  })
})

describe('getDesignerSearchHints — 命中提示', () => {
  it('外号命中给出对应关系', () => {
    expect(getDesignerSearchHints('沙发太')).toEqual(['沙发太 → サファ太'])
    expect(getDesignerSearchHints('7.3')).toEqual(['7.3 → 7.3Hz'])
    expect(getDesignerSearchHints('哈皮')).toEqual(['哈皮 → はっぴー'])
    expect(getDesignerSearchHints('泸溪河')).toEqual(['泸溪河 → Luxizhel'])
  })

  it('常用名命中给出标注', () => {
    expect(getDesignerSearchHints('サファ太')).toEqual(['サファ太（谱师常用名）'])
  })

  it('普通词不提示', () => {
    expect(getDesignerSearchHints('初音')).toEqual([])
    expect(getDesignerSearchHints('')).toEqual([])
  })

  it('多 token 时只提示命中的', () => {
    expect(getDesignerSearchHints('初音 沙发太')).toEqual(['沙发太 → サファ太'])
  })
})
