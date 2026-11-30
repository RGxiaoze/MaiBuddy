// ============================================================
// viewStateStore — 页面浏览位置
//
// 曲目列表与成绩统计页的「上次看到哪」都放这里。
// 进详情页再返回时路由组件会重新挂载，组件内 state 全部丢失：
// 筛选条件本来就在各自的 store 里，视图位置也需要同样一份持久化。
// 只活于当前会话（刷新即回到默认），不落盘。
// ============================================================

import { create } from 'zustand'
import type { LevelIndex } from '@/types'
import type { StatsDimension } from '@/utils/stats'

/** 统计页钻取条件（页内筛选，替代原来的跳转 URL 参数） */
export interface DrillState {
  /** 难度索引 */
  lv?: LevelIndex
  /** 官标等级标签（如 "14+"） */
  level?: string
  genre?: string
  /** 国服版本标签（如「舞萌DX 2025」） */
  version?: string
  /** 成绩维度条件（rate/fc/fs 的取值） */
  played?: string
}

/** 成绩统计页的顶部 tab */
export type StatsTab = 'overview' | 'b50' | 'online'

interface StatsView {
  tab: StatsTab
  dimension: StatsDimension
  value: string
  difficulty: 'all' | LevelIndex
  drill: DrillState
  /** 匹配曲目列表的页码（0-based） */
  page: number
}

interface ViewState {
  /** 检索结果列表的页码（0-based） */
  songListPage: number
  stats: StatsView
  setSongListPage: (page: number) => void
  setStatsTab: (tab: StatsTab) => void
  /** 换维度时重置该维度下的取值与钻取，与原来的组件内行为一致 */
  setStatsDimension: (dimension: StatsDimension) => void
  setStatsValue: (value: string) => void
  setStatsDifficulty: (difficulty: 'all' | LevelIndex) => void
  setStatsDrill: (drill: DrillState) => void
  setStatsPage: (page: number) => void
}

export const useViewStateStore = create<ViewState>((set) => ({
  songListPage: 0,
  stats: {
    tab: 'overview',
    dimension: 'difficulty',
    value: 'all',
    difficulty: 'all',
    drill: {},
    page: 0,
  },

  setSongListPage: (page) => set({ songListPage: page }),

  setStatsTab: (tab) => set((s) => ({ stats: { ...s.stats, tab } })),

  setStatsDimension: (dimension) =>
    set((s) => ({ stats: { ...s.stats, dimension, value: 'all', difficulty: 'all', drill: {} } })),

  setStatsValue: (value) => set((s) => ({ stats: { ...s.stats, value } })),

  setStatsDifficulty: (difficulty) => set((s) => ({ stats: { ...s.stats, difficulty } })),

  setStatsDrill: (drill) => set((s) => ({ stats: { ...s.stats, drill } })),

  setStatsPage: (page) => set((s) => ({ stats: { ...s.stats, page } })),
}))
