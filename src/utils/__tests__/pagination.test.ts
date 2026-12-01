import { describe, it, expect } from 'vitest'
import { parseJumpPage } from '../pagination'

describe('parseJumpPage', () => {
  it('正常页码转成 0-based', () => {
    expect(parseJumpPage('3', 28)).toBe(2)
  })

  it('超出上限钳到末页', () => {
    expect(parseJumpPage('999', 28)).toBe(27)
  })

  it('小于 1 与非数字返回 null，保持当前页', () => {
    expect(parseJumpPage('0', 28)).toBeNull()
    expect(parseJumpPage('-2', 28)).toBeNull()
    expect(parseJumpPage('', 28)).toBeNull()
    expect(parseJumpPage('abc', 28)).toBeNull()
  })

  it('小数不算合法页码', () => {
    expect(parseJumpPage('2.5', 28)).toBeNull()
  })

  it('首尾页都落在合法区间内', () => {
    expect(parseJumpPage('1', 28)).toBe(0)
    expect(parseJumpPage('28', 28)).toBe(27)
  })
})
