import { describe, it, expect } from 'vitest'
import { LEVEL_JUMP_CHARTS, isLevelJumpChart } from '../level-jump-charts'

describe('level-jump-charts', () => {
  it('名单非空', () => {
    expect(LEVEL_JUMP_CHARTS.size).toBeGreaterThan(0)
  })

  it('命中名单内的谱面', () => {
    const [key] = [...LEVEL_JUMP_CHARTS]
    const [songId, levelIndex] = key.split('-').map(Number)
    expect(isLevelJumpChart(songId, levelIndex)).toBe(true)
  })

  it('未收录的谱面返回 false', () => {
    expect(isLevelJumpChart(-1, 0)).toBe(false)
  })
})
