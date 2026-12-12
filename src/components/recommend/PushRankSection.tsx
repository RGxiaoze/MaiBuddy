// ============================================================
// PushRankSection — 推荐页的「推分」tab：池筛选、分组卡片、展开/折叠
//
// 从 Recommend.tsx 原样搬出，行为不变。原文件里的 PushTab / PushGroup /
// bestTargetProgress / WATER_TAG_MIN / POOL_FILTERS 一并迁来。
// ============================================================

import { useState } from 'react'
import RecommendCard from '@/components/shared/RecommendCard'
import type { PushSuggestion } from '@/utils/pushSuggestions'

/** 拟合差值达到这个幅度才算「值得优先打」，低于它的折叠。
 *  注意方向：fitDelta 负值代表水分，所以比较用 ≤ −WATER_TAG_MIN。 */
const WATER_TAG_MIN = 0.2

const POOL_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'b35', label: '只看 B35' },
  { value: 'b15', label: '只看 B15' },
] as const

/**
 * 取「下一档」的当前值与目标达成率。
 *
 * 三档目标是动态的（当前档 +1 / +2 / +3），下一档就是 gains[0]。
 * 已 SSS+ 的谱下一档收益为 0，此时改走 AP 通道。
 */
function bestTargetProgress(s: PushSuggestion): { current: number; target: number } {
  const apGain = s.apGain?.ratingGain ?? 0
  if (apGain > 0 && s.gains[0].ratingGain === 0) {
    return { current: s.currentAchievements, target: s.apGain!.targetAch }
  }
  return { current: s.currentAchievements, target: s.gains[0].targetAch }
}

function PushGroup({ title, items, tagColor, defaultVisible, fills = [] }: {
  title: string
  items: Array<{ s: PushSuggestion; maxGain: number }>
  tagColor: string
  /** 默认展开的条数，其余折叠在「展开全部」里 */
  defaultVisible: number
  /** 该池的「更多困难/低收益谱面」（名额不满时补位），默认折叠在组内 */
  fills?: Array<{ s: PushSuggestion; maxGain: number }>
}) {
  const [showChallenging, setShowChallenging] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [showFills, setShowFills] = useState(false)

  if (items.length === 0 && fills.length === 0) return null

  // 水分大的排前面（fitDelta 越小 = 越容易），同水分按收益降序
  const sorted = [...items].sort((a, b) => {
    const byWater = (a.s.fitDelta ?? 0) - (b.s.fitDelta ?? 0)
    return byWater !== 0 ? byWater : b.maxGain - a.maxGain
  })

  // 有明显水分的直接展示，没水分的折叠——玩家一眼看到的是「好啃的」
  const strong = sorted.filter(i => (i.s.fitDelta ?? 0) <= -WATER_TAG_MIN)
  const weak = sorted.filter(i => (i.s.fitDelta ?? 0) > -WATER_TAG_MIN)
  const mainList = strong.length > 0 ? strong : weak
  const foldedList = strong.length > 0 ? weak : []

  const renderCard = ({ s, maxGain }: { s: PushSuggestion; maxGain: number }) => {
    const notes: string[] = []
    if (s.fill) notes.push(`打到 ${s.gains[0].targetAch}% 可挤进池子`)
    if (s.levelJump) notes.push('定数调整，拟合可能偏高')
    return (
      <RecommendCard
        key={`${s.songId}-${s.levelIndex}`}
        songId={s.songId}
        title={s.songTitle}
        levelIndex={s.levelIndex}
        levelValue={s.levelValue}
        gain={maxGain}
        progress={s.fill ? undefined : bestTargetProgress(s)}
        reason={notes.length > 0 ? notes.join(' · ') : undefined}
        tag={s.pool === 'b35' ? 'B35 池' : 'B15 池'}
        tagColor={tagColor}
        fitDelta={s.fitDelta}
        sssPlusRate={s.sssPlusRate}
      />
    )
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sm font-semibold text-text">{title}</span>
        <span className="text-xs text-text-tertiary tabular-nums">{items.length} 条</span>
      </div>

      <div className="space-y-2">
        {(showAll ? mainList : mainList.slice(0, defaultVisible)).map(renderCard)}
      </div>

      {mainList.length > defaultVisible && (
        <button
          onClick={() => setShowAll(v => !v)}
          className="w-full mt-2 flex items-center justify-center gap-1 py-2 rounded-md text-[11px] font-medium text-text-secondary bg-surface border border-border hover:border-primary hover:text-primary transition-colors cursor-pointer"
        >
          {showAll ? '收起' : `展开全部 ${mainList.length} 条`}
          <span>{showAll ? '▾' : '▸'}</span>
        </button>
      )}

      {foldedList.length > 0 && (
        <>
          <button
            onClick={() => setShowChallenging(v => !v)}
            className="w-full mt-2 flex items-center justify-center gap-1 py-2 rounded-md text-[11px] font-medium text-text-secondary bg-surface border border-border hover:border-primary hover:text-primary transition-colors cursor-pointer"
          >
            {showChallenging ? '收起' : `展开 ${foldedList.length} 条水分更少的推荐`}
            <span>{showChallenging ? '▾' : '▸'}</span>
          </button>
          {showChallenging && (
            <div className="space-y-2 mt-2">
              {foldedList.map(renderCard)}
            </div>
          )}
        </>
      )}

      {fills.length > 0 && (
        <>
          <button
            onClick={() => setShowFills(v => !v)}
            className="w-full mt-2 flex items-center justify-center gap-1 py-2 rounded-md text-[11px] font-medium text-text-secondary bg-surface border border-border hover:border-primary hover:text-primary transition-colors cursor-pointer"
          >
            {showFills ? '收起' : `展开 ${fills.length} 条更多困难/低收益谱面`}
            <span>{showFills ? '▾' : '▸'}</span>
          </button>
          {showFills && (
            <div className="space-y-2 mt-2">
              {fills.map(renderCard)}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function PushTab({ items, newVersion }: {
  items: Array<{ s: PushSuggestion; maxGain: number }>
  newVersion: { version: string; count: number } | null
}) {
  // 有人只想推旧曲池，不想看新曲；也有人反过来。默认仍两组都给
  const [poolFilter, setPoolFilter] = useState<'all' | 'b35' | 'b15'>('all')

  if (items.length === 0) {
    return (
      <div className="bg-surface border border-border rounded-lg p-5">
        <p className="text-xs text-text-secondary m-0">暂无推分建议——B50 地板分已接近理论 SSS+ 天花板，继续保持！</p>
      </div>
    )
  }

  // 核心档与备选档分开：备选是「目标更激进」的那批，单独放在末尾。
  // 填充段（名额不满时补的低收益谱）挂在各自池分组内部折叠，不单独成组。
  const core = items.filter(i => (i.s.tier ?? 1) === 1 && !i.s.fill)
  const extended = items.filter(i => (i.s.tier ?? 1) > 1 && !i.s.fill)
  const fills = items.filter(i => i.s.fill)
  const b15 = core.filter(i => i.s.pool !== 'b35')
  const b35 = core.filter(i => i.s.pool === 'b35')
  const b15Fills = fills.filter(i => i.s.pool !== 'b35')
  const b35Fills = fills.filter(i => i.s.pool === 'b35')

  return (
    <div className="space-y-5">
      <p className="text-xs text-text-secondary">
        同池内按难度从易到难排列，较难吃分的折叠在组内。
        {newVersion && (
          <span className="text-text-tertiary">
            {' '}新曲池：{newVersion.version.replace('maimai でらっくす ', '')} · {newVersion.count} 首
          </span>
        )}
      </p>

      <div className="flex items-center gap-2">
        {POOL_FILTERS.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => setPoolFilter(value)}
            className={`px-3 py-1 rounded-full text-xs border transition-colors cursor-pointer
              ${poolFilter === value
                ? 'bg-primary/15 text-primary border-primary/30'
                : 'bg-surface text-text-secondary border-border hover:border-primary hover:text-primary'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {poolFilter !== 'b35' && <PushGroup title="B15 池（新版本）" items={b15} fills={b15Fills} tagColor="#B8A0E8" defaultVisible={5} />}
      {poolFilter !== 'b15' && <PushGroup title="B35 池（旧版本）" items={b35} fills={b35Fills} tagColor="#5BA4CF" defaultVisible={10} />}
      {extended.length > 0 && (
        <PushGroup
          title="更多备选（目标更激进）"
          items={extended}
          tagColor="#94A3B8"
          defaultVisible={5}
        />
      )}
    </div>
  )
}
