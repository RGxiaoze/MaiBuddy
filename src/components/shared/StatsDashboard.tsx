// ============================================================
// StatsDashboard — 成绩统计面板（我的记录式）
// 结构：常驻 Rating 进度卡（AP 加成已禁用）
//      + 维度 Tab（难度/歌曲等级/达成等级/曲包）
//      + 值标签行（横向滚动，达成等级含评级/FC/FS 分组）
//      + 难度二级筛选行（仅达成等级/曲包维度）
//      + 统计卡（曲目总数/平均达成率/AP/最高定数，可点击钻取）
//      + 评级分布（SSS+/SSS/SS/S 条状图，颜色取游戏评级色系相近色）
//      + 匹配曲目列表（筛选 + 排序与检索页共用）
// ============================================================

import { useMemo, type ReactNode } from 'react'
import { useScoreStore } from '@/store/scoreStore'
import { useSongStore } from '@/store/songStore'
import { useViewStateStore, type DrillState } from '@/store/viewStateStore'
import SongSortBar from './SongSortBar'
import SongResultList from './SongResultList'
import SelectMenu, { type SelectOption } from './SelectMenu'
import GradeBadge from './GradeBadge'
import AchievementBadge from './AchievementBadge'
import { buildScoreStats, sortSongs } from '@/utils/songSort'
import { matchRateValue } from '@/utils/stats'
import { formatVersionLabel } from '@/data/versions'
import { UTAGE_ID_THRESHOLD } from '@/config/algorithms'
import {
  computeStats, getLevelTabs, getGenreTabs, getVersionTabs, buildStarResolver,
  DIFFICULTY_TABS, RATE_TABS, FC_TABS, FS_TABS, STAR_TABS,
  type StatsDimension, type GroupedStats,
} from '@/utils/stats'
import type { LevelIndex, RateType } from '@/types'

/** 统计页列表的滚动位置暂存键：进详情页再返回时用来还原 */
const STATS_SCROLL_KEY = 'statslist-scroll'

const DIMENSION_TABS: { value: StatsDimension; label: string }[] = [
  { value: 'difficulty', label: '难度' },
  { value: 'level', label: '歌曲等级' },
  { value: 'rate', label: '达成等级' },
  { value: 'genre', label: '乐曲分类' },
  { value: 'version', label: '版本' },
]

/** 达成等级标签分组（组间分隔线） */
const RATE_GROUPS: { title: string; tabs: { value: string; label: string }[] }[] = [
  { title: '评级', tabs: RATE_TABS },
  { title: 'FC', tabs: FC_TABS },
  { title: 'FS', tabs: FS_TABS },
  { title: '星数', tabs: STAR_TABS },
]

/** 统计区的一行：标题 + 若干「图标 / 达成数」项 */
function StatRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-border/40 first:border-t-0 py-2">
      <p className="text-xs text-text-secondary mb-1.5 font-medium">{title}</p>
      <div className="flex items-start justify-around gap-1 overflow-x-auto">{children}</div>
    </div>
  )
}

export default function StatsDashboard() {
  const { scores } = useScoreStore()
  const { songs } = useSongStore()
  const sortBy = useSongStore((s) => s.sortBy)
  const sortOrder = useSongStore((s) => s.sortOrder)
  const statsEpoch = useSongStore((s) => s.statsEpoch)

  // ---- 筛选状态：放 store 里，进详情页再返回时不被重置 ----
  const dimension = useViewStateStore((s) => s.stats.dimension)
  const value = useViewStateStore((s) => s.stats.value)
  const difficulty = useViewStateStore((s) => s.stats.difficulty)
  const drill = useViewStateStore((s) => s.stats.drill)
  const page = useViewStateStore((s) => s.stats.page)
  const setDimensions = useViewStateStore((s) => s.setStatsDimension)
  const setValue = useViewStateStore((s) => s.setStatsValue)
  const setDifficulty = useViewStateStore((s) => s.setStatsDifficulty)
  const setPage = useViewStateStore((s) => s.setStatsPage)

  const handleDimensionChange = (d: StatsDimension) => {
    if (d === dimension) return
    // 换维度时取值与钻取一起归零，由 store 保证原子性
    setDimensions(d)
  }

  const valueTabs = useMemo(() => {
    switch (dimension) {
      case 'difficulty': return DIFFICULTY_TABS
      case 'level': return getLevelTabs(songs)
      case 'genre': return getGenreTabs(songs)
      case 'version': return getVersionTabs(songs)
      case 'rate': return RATE_GROUPS
    }
  }, [dimension, songs])

  // 下拉选项：达成等级维度带分组标题（评级 / FC / FS）
  const valueOptions: SelectOption[] = useMemo(() => {
    if (dimension === 'rate') {
      return (valueTabs as typeof RATE_GROUPS).flatMap((g) =>
        g.tabs.map((t) => ({ value: t.value, label: t.label, group: g.title })),
      )
    }
    return (valueTabs as { value: string; label: string }[]).map((t) => ({ value: t.value, label: t.label }))
  }, [dimension, valueTabs])

  const difficultyOptions: SelectOption[] = useMemo(
    () => DIFFICULTY_TABS.map((t) => ({ value: t.value, label: t.label })),
    [],
  )

  const stats: GroupedStats | null = useMemo(
    () => songs.length > 0 ? computeStats(scores, songs, { dimension, value, difficulty }) : null,
    [scores, songs, dimension, value, difficulty],
  )

  // 难度二级筛选：达成等级 / 曲包 / 版本 三个维度下都提供
  const showDifficultyRow = dimension === 'rate' || dimension === 'genre' || dimension === 'version'

  // ---- 钻取：本页内筛选，不再跳转到检索页 ----
  const setDrill = useViewStateStore((s) => s.setStatsDrill)

  const baseDrill = (): DrillState => {
    const next: DrillState = {}
    if (dimension === 'difficulty' && value !== 'all') next.lv = Number(value) as LevelIndex
    if (dimension === 'level' && value !== 'all') next.level = value
    if (dimension === 'genre' && value !== 'all') next.genre = value
    if (dimension === 'version' && value !== 'all') next.version = value
    if (dimension === 'rate' && value !== 'all') next.played = value
    if (difficulty !== 'all') next.lv = difficulty
    return next
  }
  const applyDrill = (next: DrillState) => setDrill(next)

  // 匹配曲目：全局筛选（检索页同一份）+ 本次钻取 + 成绩排序
  const scoreStats = useMemo(() => buildScoreStats(songs, scores), [songs, scores])
  // 列表跟随上方维度：baseDrill 打底，点统计卡设置的 drill 覆盖其同名字段
  const effectiveDrill = { ...baseDrill(), ...drill }
  const drilledSongs = useMemo(() => {
    // 刻意不走 getFilteredSongs：那条路径会带上检索页的搜索词与筛选条件，
    // 两页的筛选应互不影响，这里只按本页维度（effectiveDrill）过滤
    let list = songs.filter((s) => s.id < UTAGE_ID_THRESHOLD)
    const diffsOf = (s: typeof list[number]) => [...s.difficulties.standard, ...s.difficulties.dx]

    if (effectiveDrill.level) list = list.filter((s) => diffsOf(s).some((d) => d.level === effectiveDrill.level))
    if (effectiveDrill.lv != null) list = list.filter((s) => diffsOf(s).some((d) => d.levelIndex === effectiveDrill.lv))
    if (effectiveDrill.genre) list = list.filter((s) => s.genre === effectiveDrill.genre)
    if (effectiveDrill.version) {
      const target = effectiveDrill.version
      list = list.filter((s) => formatVersionLabel(s.from, s.version) === target)
    }
    if (effectiveDrill.played) {
      const played = effectiveDrill.played
      const starOf = buildStarResolver(songs)
      list = list.filter((s) => scores.some((sc) => sc.songId === s.id && matchRateValue(sc, played, starOf)))
    }
    return sortSongs(list, { sortBy, sortOrder, scoreStats })
    // sortBy / sortOrder / statsEpoch 变化时重新计算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songs, scores, scoreStats, drill, dimension, value, difficulty, sortBy, sortOrder, statsEpoch])

  if (!stats) {
    return (
      <div className="bg-surface border border-border rounded-lg p-4 text-center text-sm text-text-secondary mb-4">
        曲库加载中…
      </div>
    )
  }

  return (
    <div className="space-y-3 mb-4">
      {/* 维度 Tab */}
      <div className="flex gap-1.5 flex-wrap">
        {DIMENSION_TABS.map(t => (
          <button
            key={t.value}
            onClick={() => handleDimensionChange(t.value)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer border-none transition-colors ${
              dimension === t.value ? 'bg-primary text-white' : 'bg-bg-gray text-text-secondary hover:bg-primary/10'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 维度取值：下拉选择（原先是横向滚动标签，手机上要左右拖才能看全） */}
      <div className="flex items-center gap-2 flex-wrap">
        <SelectMenu
          options={valueOptions}
          value={value}
          onChange={setValue}
          placeholder="全部"
        />
        {showDifficultyRow && (
          <SelectMenu
            label="难度"
            options={difficultyOptions}
            value={String(difficulty)}
            onChange={(v) => setDifficulty(v === 'all' ? 'all' : Number(v) as LevelIndex)}
          />
        )}
      </div>

      {/* 统计卡（点击钻取曲目列表） */}
      <div className="grid grid-cols-2 gap-3">
        {/* 曲目总数 */}
        <button
          onClick={() => applyDrill(baseDrill())}
          className="bg-surface border border-border rounded-lg p-4 text-left cursor-pointer hover:border-primary hover:shadow-sm transition-all"
        >
          <p className="text-xs text-text-secondary mb-1.5 font-medium">曲目总数</p>
          <p className="text-2xl font-bold text-text tabular-nums">{stats.totalSongs}</p>
          <div className="w-full bg-bg-gray rounded-full h-1.5 mt-2">
            <div className="h-1.5 rounded-full bg-accent transition-all" style={{ width: `${stats.playRate}%` }} />
          </div>
          <p className="text-xs text-text-secondary mt-1 tabular-nums">已游玩 {stats.playedSongs} 首（{stats.playRate}%）</p>
        </button>

        {/* 平均达成率 */}
        <button
          onClick={() => applyDrill(baseDrill())}
          className="bg-surface border border-border rounded-lg p-4 text-left cursor-pointer hover:border-primary hover:shadow-sm transition-all"
        >
          <p className="text-xs text-text-secondary mb-1.5 font-medium">平均达成率</p>
          <p className="text-2xl font-bold text-text tabular-nums">{stats.avgAchievement.toFixed(2)}<span className="text-sm text-text-secondary font-medium">%</span></p>
        </button>
      </div>

      {/* 达成统计：评级 / FC / FS / 星数，口径为「达成数 / 分类下总谱面数」 */}
      <div className="bg-surface border border-border rounded-lg p-3 sm:p-4">
        <StatRow title="评级">
          {stats.rateDist.map(r => (
            <button
              key={r.key}
              onClick={() => applyDrill({ played: r.key })}
              className="flex flex-col items-center gap-1 px-1 py-1 rounded hover:bg-bg-gray cursor-pointer border-none bg-transparent shrink-0"
            >
              {r.key === 'clear'
                ? <span className="text-xs font-bold text-text-secondary">通关</span>
                : <GradeBadge rate={r.key as RateType} />}
              <span className="text-xs tabular-nums text-text-tertiary whitespace-nowrap">{r.count}/{stats.totalCharts}</span>
            </button>
          ))}
        </StatRow>

        <StatRow title="FC">
          {stats.fcDist.map(r => (
            <div key={r.key} className="flex flex-col items-center gap-1 px-1 py-1 shrink-0">
              <AchievementBadge type={r.key} />
              <span className="text-xs tabular-nums text-text-tertiary whitespace-nowrap">{r.count}/{stats.totalCharts}</span>
            </div>
          ))}
        </StatRow>

        <StatRow title="FS">
          {stats.fsDist.map(r => (
            <div key={r.key} className="flex flex-col items-center gap-1 px-1 py-1 shrink-0">
              <AchievementBadge type={r.key} />
              <span className="text-xs tabular-nums text-text-tertiary whitespace-nowrap">{r.count}/{stats.totalCharts}</span>
            </div>
          ))}
        </StatRow>

        <StatRow title="DX 星数">
          {stats.starDist.map(r => (
            <div key={r.key} className="flex flex-col items-center gap-1 px-1 py-1 shrink-0">
              <span className="text-sm font-bold text-warning">{r.label}</span>
              <span className="text-xs tabular-nums text-text-tertiary whitespace-nowrap">{r.count}/{stats.totalCharts}</span>
            </div>
          ))}
        </StatRow>
      </div>

      {/* 匹配曲目：筛选 + 排序与检索页共用，点击统计卡在此就地筛选 */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-text">匹配曲目</p>
            {Object.keys(drill).length > 0 && (
              <button
                onClick={() => setDrill({})}
                className="text-[11px] text-primary hover:underline cursor-pointer border-none bg-transparent p-0"
              >
                清除钻取条件
              </button>
            )}
          </div>
          <SongSortBar compact />
        </div>

        <SongResultList
          songs={drilledSongs}
          pageSize={20}
          showLevelValue={false}
          resume={{ page, onPageChange: setPage, scrollKey: STATS_SCROLL_KEY }}
        />
      </div>
    </div>
  )
}
