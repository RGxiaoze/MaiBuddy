// ============================================================
// usePushSuggestions — reusable hook for push suggestion data
// Extracted from PushSuggestions.tsx for Recommend page reuse
// ============================================================

import { useMemo, useState, useEffect } from 'react'
import { usePlayerStore } from '@/store/playerStore'
import { useScoreStore } from '@/store/scoreStore'
import { useSongStore } from '@/store/songStore'
import { computePushSuggestions, type PushSuggestion } from '@/utils/pushSuggestions'
import { computeTheoreticalMaxBoth, buildB50FromOnline, type B50Result } from '@/utils/b50'
import { loadStats, getChartStats, isStatsLoaded } from '@/services/statsService'

/** 核心推荐少于这个条数时，依次放宽拉伸补足 */
const MIN_CORE_SUGGESTIONS = 8
/**
 * 三档拉伸倍率：默认（B35 0.5 / B15 0.3）→ 0.8 / 0.48 → 1.0 / 0.6。
 * B15 按同一倍率缩放，始终比 B35 保守 40%。
 */
const STRETCH_TIERS = [1, 1.6, 2] as const

export interface PushHookResult {  /** Effective B50 (DF data takes priority when player explicitly queried) */
  effectiveB50: B50Result | null
  /** Current total rating */
  b50Rating: number
  /** Push suggestions (null when no B50 data) */
  suggestions: PushSuggestion[] | null
  /** Precision note when using DF-only data (estimated achievements) */
  precisionNote?: string
  /** Theoretical SSS+ max */
  theoryMax: number
  /** Theoretical AP max */
  theoryMaxAP: number
}

export function usePushSuggestions(): PushHookResult {
  const { localB50, onlineBest35, onlineBest15, onlineRating } = usePlayerStore()
  const { scores } = useScoreStore()
  const { songs } = useSongStore()

  const [statsReady, setStatsReady] = useState(isStatsLoaded())

  useEffect(() => {
    if (!statsReady) {
      loadStats().then(() => setStatsReady(true)).catch(() => {})
    }
  }, [statsReady])

  const theoryMaxAll = useMemo(() => {
    if (songs.length === 0) return { sssPlusMax: 0, apMax: 0 }
    return computeTheoreticalMaxBoth(songs)
  }, [songs])

  const effectiveB50 = useMemo<B50Result | null>(() => {
    // 在线查分结果自带明细，优先使用；否则退回本地成绩算出的 B50。
    // 关键：不再依赖「有没有名字」这种间接信号 —— 有明细才算有数据。
    if (onlineBest35.length > 0 || onlineBest15.length > 0) {
      return buildB50FromOnline(onlineBest35, onlineBest15)
    }
    return localB50
  }, [localB50, onlineBest35, onlineBest15])

  const b50Rating = effectiveB50?.totalRating ?? onlineRating

  const result = useMemo(() => {
    if (!effectiveB50 || songs.length === 0) return null
    const songMap = new Map(songs.map(s => [s.id, s]))
    const opts = {
      allScores: scores.length > 0 ? scores : undefined,
      getStats: getChartStats,
    }

    // 分档补足：核心档（默认拉伸）不够时才逐级放宽目标。
    // 放宽后的条目 tier 更大，由 UI 单独放在列表末尾，不与核心推荐混排。
    const merged: PushSuggestion[] = []
    const seen = new Set<string>()
    let precisionNote: string | undefined

    for (let i = 0; i < STRETCH_TIERS.length; i++) {
      const tier = (i + 1) as 1 | 2 | 3
      const r = computePushSuggestions(effectiveB50, songMap, {
        ...opts,
        stretchScale: STRETCH_TIERS[i],
      })
      precisionNote ??= r.precisionNote

      for (const s of r.suggestions) {
        const key = `${s.songId}-${s.levelIndex}`
        if (seen.has(key)) continue
        seen.add(key)
        merged.push({ ...s, tier })
      }

      // 核心档已经够多，就不用再放宽
      if (tier === 1 && merged.length >= MIN_CORE_SUGGESTIONS) break
    }

    return { suggestions: merged, precisionNote }
    // 依赖只保留真正影响结果的输入：effectiveB50 已覆盖 localB50 / onlineBest35 / onlineBest15，
    // onlinePlayerName 在计算中并未使用。旧写法会因这些冗余依赖触发多余的全库重扫。
  }, [effectiveB50, scores, songs, statsReady])

  return {
    effectiveB50,
    b50Rating,
    suggestions: result?.suggestions ?? null,
    precisionNote: result?.precisionNote,
    theoryMax: theoryMaxAll.sssPlusMax,
    theoryMaxAP: theoryMaxAll.apMax,
  }
}
