import { describe, it, expect, beforeEach } from 'vitest'
import {
  getInstallYear,
  isInstallYearLoaded,
  resetInstallYear,
} from '../installYearService'
import {
  FIT_DIFF_YEAR_CORRECTION,
  SSS_FIT_YEAR_CORRECTION,
  TIER_FIT_YEAR_CORRECTION,
  EARLY_VERSION_MAX,
} from '@/config/algorithms'

describe('installYearService', () => {
  beforeEach(() => resetInstallYear())

  it('未加载时查询返回 null，不抛错', () => {
    expect(isInstallYearLoaded()).toBe(false)
    expect(getInstallYear(8, 3)).toBeNull()
  })

  it('reset 后回到未加载状态', () => {
    resetInstallYear()
    expect(isInstallYearLoaded()).toBe(false)
  })
})

describe('拟合定数的版本校正常量', () => {
  it('只对偏差显著的年份校正（2024 / 2025 / 2026）', () => {
    expect(FIT_DIFF_YEAR_CORRECTION[2024]).toBe(0.11)
    expect(FIT_DIFF_YEAR_CORRECTION[2025]).toBe(0.15)
    expect(FIT_DIFF_YEAR_CORRECTION[2026]).toBe(0.26)
    expect(FIT_DIFF_YEAR_CORRECTION[2027]).toBe(0.25)
  })

  it('偏差 <0.06 的年份不校正', () => {
    expect(FIT_DIFF_YEAR_CORRECTION[2020]).toBeUndefined()
    expect(FIT_DIFF_YEAR_CORRECTION[2021]).toBeUndefined()
    expect(FIT_DIFF_YEAR_CORRECTION[2022]).toBeUndefined()
    expect(FIT_DIFF_YEAR_CORRECTION[2023]).toBeUndefined()
  })

  it('SSS 口径的校正幅度小于 fit_diff（斜率更平）', () => {
    expect(SSS_FIT_YEAR_CORRECTION[2025]).toBe(0.09)
    expect(SSS_FIT_YEAR_CORRECTION[2026]).toBe(0.15)
    expect(SSS_FIT_YEAR_CORRECTION[2026]!).toBeLessThan(FIT_DIFF_YEAR_CORRECTION[2026]!)
    expect(SSS_FIT_YEAR_CORRECTION[2027]).toBe(0.14)
    expect(SSS_FIT_YEAR_CORRECTION[2027]!).toBeLessThan(FIT_DIFF_YEAR_CORRECTION[2027]!)
  })

  it('分档完成率各档也按年度补齐校正', () => {
    expect(TIER_FIT_YEAR_CORRECTION.ss![2026]).toBe(0.14)
    expect(TIER_FIT_YEAR_CORRECTION.ssp![2026]).toBe(0.15)
    expect(TIER_FIT_YEAR_CORRECTION.fc![2026]).toBe(0.05)
    expect(TIER_FIT_YEAR_CORRECTION.ap![2026]).toBe(0.07)
    expect(TIER_FIT_YEAR_CORRECTION.app![2026]).toBe(0.04)
    expect(TIER_FIT_YEAR_CORRECTION.ss![2027]).toBe(0.12)
    expect(TIER_FIT_YEAR_CORRECTION.ssp![2027]).toBe(0.14)
    expect(TIER_FIT_YEAR_CORRECTION.ap![2027]).toBe(0.10)
    expect(TIER_FIT_YEAR_CORRECTION.app![2027]).toBe(0.05)
  })

  it('2020 不校正：该年 Expert+ 的 1295 条里 1116 条是旧框移植老谱', () => {
    // installYear 取「首次出现定数的年份」，旧框曲移植到国服 DX 后统一落在 2020，
    // 使 2020 桶被老谱占满（DP 无法区分 DX 首发与移植）。
    // 老谱制谱思路与 DX 世代不同，不该套用 DX 世代的年度校正。
    expect(SSS_FIT_YEAR_CORRECTION[2020]).toBeUndefined()
  })

  it('早期曲阈值是 GreeN PLUS（210）', () => {
    expect(EARLY_VERSION_MAX).toBe(210)
  })
})
