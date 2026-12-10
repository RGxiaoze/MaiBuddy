// ============================================================
// RateDistribution — 全服水平卡：偏差等级横幅 + 三率（SSS / SSS+ / AP）
//
// 从 SongDetail.tsx 原样搬出，行为不变。RateDiffCard 作为内部子组件一并带来；
// 率差着色工具（getDiffColor / diffSign / diffWord / LABEL_STYLES）已在
// utils/rateDisplay.ts 中。
// ============================================================

import { useState } from 'react'
import { getDiffColor, diffSign, diffWord, LABEL_STYLES } from '@/utils/rateDisplay'
import { UTAGE_ID_THRESHOLD } from '@/config/algorithms'
import {
  getRateRank,
  type ChartStatSummary,
  type RateMetric,
} from '@/services/statsService'
import type { ChartDifficulty } from '@/types'

interface RateDistributionProps {
  chartStats: ChartStatSummary | null
  /** 统计数据是否已加载完成（决定降级文案） */
  statsLoaded: boolean
  /** 当前曲目 ID，用于区分宴会场（无全服统计）与普通加载失败 */
  songId?: number
  currentDiff?: ChartDifficulty
  officialLevelAvg?: { chartCount: number; sssRate: number; sssPlusRate: number; apRate: number }
  levelAvg?: { sssRate: number; sssPlusRate: number; apRate: number }
  fitDiffAvg?: { chartCount: number; sssRate: number; sssPlusRate: number; apRate: number }
  stdDevLevel?: { desc: string; color: string } | null
  onRankClick: (payload: { metric: RateMetric; levelValue: number; rate: number }) => void
}

/**
 * 单列达成率卡片。
 * 主对比只显示最贴近实际难度的一档（优先「同实际难度」），
 * 其余参照收进「更多对比」折叠区，避免三行术语并列造成困惑。
 * 15 级谱面全服仅 3 首，同级 / 同官标对比无统计意义，直接隐藏。
 */
function RateDiffCard({ label, rate, levelAvg, officialLevelAvgRate, officialLevelCount, levelValue, levelLabel, fitDiffAvgRate, fitDiffCount, fitDiffValue, rank, onRankClick }: {
  label: string
  rate: number
  levelAvg?: number
  officialLevelAvgRate?: number
  officialLevelCount?: number
  levelValue?: number
  levelLabel?: string
  fitDiffAvgRate?: number
  fitDiffCount?: number
  fitDiffValue?: number
  /** 同官方定数档内的位次（1 = 最容易） */
  rank?: { rank: number; total: number } | null
  /** 点击位次打开同档榜单 */
  onRankClick?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const pct = (rate * 100).toFixed(1)
  const isTopTier = (levelValue ?? 0) >= 15

  const comparisons: { key: string; name: string; ref: string; diff: number }[] = []
  if (fitDiffAvgRate != null && (fitDiffCount ?? 0) >= 3) {
    comparisons.push({
      key: 'fit', name: '同实际难度', ref: fitDiffValue?.toFixed(1) ?? '',
      diff: rate - fitDiffAvgRate,
    })
  }
  if (!isTopTier && officialLevelAvgRate != null && (officialLevelCount ?? 0) >= 3) {
    comparisons.push({
      key: 'official', name: '同官标定数', ref: levelValue?.toFixed(1) ?? '',
      diff: rate - officialLevelAvgRate,
    })
  }
  if (!isTopTier && levelAvg != null) {
    comparisons.push({
      key: 'level', name: '同级', ref: levelLabel ?? '',
      diff: rate - levelAvg,
    })
  }

  const primary = comparisons[0]
  const rest = comparisons.slice(1)

  return (
    <div className="bg-bg-gray rounded-md px-3 py-4">
      <div className="text-xs mb-1" style={LABEL_STYLES[label] || {}}>{label}</div>
      <div className="text-lg font-bold text-text tabular-nums">{pct}%</div>

      {rank ? (
        <button
          onClick={onRankClick}
          className="text-xs font-semibold text-text-secondary tabular-nums mt-1 hover:text-primary hover:underline cursor-pointer border-none bg-transparent p-0 text-left"
        >
          同档第 {rank.rank} / {rank.total}
        </button>
      ) : primary ? (
        <>
          <div className="text-[11px] mt-1 text-text-tertiary truncate">
            {primary.name} {primary.ref}
          </div>
          <div className="text-xs font-medium tabular-nums mt-0.5" style={{ color: getDiffColor(primary.diff, label) }}>
            {diffWord(primary.diff)}（{diffSign(primary.diff)}%）
          </div>
        </>
      ) : (
        <div className="text-[11px] mt-1 text-text-tertiary">
          {isTopTier ? '15 级仅 3 首，无同级对比' : '样本不足'}
        </div>
      )}

      {rest.length > 0 && (
        <>
          <button
            onClick={() => setExpanded(v => !v)}
            className="text-xs text-text-tertiary mt-1.5 cursor-pointer border-none bg-transparent p-0 hover:text-primary"
          >
            {expanded ? '▾ 收起对比' : '▸ 更多对比'}
          </button>
          {expanded && rest.map(c => (
            <div key={c.key} className="text-xs mt-0.5 tabular-nums" style={{ color: getDiffColor(c.diff, label) }}>
              {c.name} {c.ref}：{diffWord(c.diff)}（{diffSign(c.diff)}%）
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export default function RateDistribution({
  chartStats,
  statsLoaded,
  songId,
  currentDiff,
  officialLevelAvg,
  levelAvg,
  fitDiffAvg,
  stdDevLevel,
  onRankClick,
}: RateDistributionProps) {
  if (!chartStats) {
    const isUtage = (songId ?? 0) >= UTAGE_ID_THRESHOLD
    return statsLoaded ? (
      <div className="bg-surface border border-border rounded-lg p-4 sm:p-5 mb-4">
        <h3 className="text-sm font-semibold text-text mb-2">全服达成分布</h3>
        <p className="text-xs text-text-tertiary">
          {isUtage ? '宴会场谱面不提供全服统计' : '统计数据暂不可用，请稍后重试'}
        </p>
      </div>
    ) : null
  }

  return (
    <div className="bg-surface border border-border rounded-lg p-4 sm:p-5 mb-4">
      <h3 className="text-sm font-semibold text-text mb-3">
        全服水平
        {currentDiff && officialLevelAvg && (
          <span className="ml-2 text-[11px] font-normal text-text-tertiary tabular-nums">
            {currentDiff.levelValue.toFixed(1)} 档共 {officialLevelAvg.chartCount} 首
          </span>
        )}
      </h3>

      {/* StdDev classification banner — always shown */}
      {stdDevLevel && (
        <div
          className="mb-3 px-3 py-2 rounded-md text-xs"
          style={{ backgroundColor: `${stdDevLevel.color}10`, border: `1px solid ${stdDevLevel.color}30`, color: stdDevLevel.color }}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium">{stdDevLevel.desc}</span>
            <span className="tabular-nums opacity-50 shrink-0">σ {chartStats.stdDev.toFixed(1)}</span>
          </div>
        </div>
      )}

      {/* Three-column rate display */}
      <div className="grid grid-cols-3 gap-3 text-center">
        {/* SSS Rate */}
        <RateDiffCard
          label="SSS 率"
          rate={chartStats.sssRate}
          levelAvg={levelAvg?.sssRate}
          officialLevelAvgRate={officialLevelAvg?.sssRate}
          officialLevelCount={officialLevelAvg?.chartCount}
          levelValue={currentDiff?.levelValue}
          levelLabel={currentDiff?.level}
          fitDiffAvgRate={fitDiffAvg?.sssRate}
          fitDiffCount={fitDiffAvg?.chartCount}
          fitDiffValue={chartStats.fitDiff}
          rank={currentDiff ? getRateRank(currentDiff.levelValue, 'sss', chartStats.sssRate) : null}
          onRankClick={currentDiff ? () => onRankClick({ metric: 'sss', levelValue: currentDiff.levelValue, rate: chartStats.sssRate }) : undefined}
        />

        {/* SSS+ Rate */}
        <RateDiffCard
          label="SSS+ 率"
          rate={chartStats.sssPlusRate}
          levelAvg={levelAvg?.sssPlusRate}
          officialLevelAvgRate={officialLevelAvg?.sssPlusRate}
          officialLevelCount={officialLevelAvg?.chartCount}
          levelValue={currentDiff?.levelValue}
          levelLabel={currentDiff?.level}
          fitDiffAvgRate={fitDiffAvg?.sssPlusRate}
          fitDiffCount={fitDiffAvg?.chartCount}
          fitDiffValue={chartStats.fitDiff}
          rank={currentDiff ? getRateRank(currentDiff.levelValue, 'sssp', chartStats.sssPlusRate) : null}
          onRankClick={currentDiff ? () => onRankClick({ metric: 'sssp', levelValue: currentDiff.levelValue, rate: chartStats.sssPlusRate }) : undefined}
        />

        {/* AP Rate */}
        <RateDiffCard
          label="AP 率"
          rate={chartStats.apRate}
          levelAvg={levelAvg?.apRate}
          officialLevelAvgRate={officialLevelAvg?.apRate}
          officialLevelCount={officialLevelAvg?.chartCount}
          levelValue={currentDiff?.levelValue}
          levelLabel={currentDiff?.level}
          fitDiffAvgRate={fitDiffAvg?.apRate}
          fitDiffCount={fitDiffAvg?.chartCount}
          fitDiffValue={chartStats.fitDiff}
          rank={currentDiff ? getRateRank(currentDiff.levelValue, 'ap', chartStats.apRate) : null}
          onRankClick={currentDiff ? () => onRankClick({ metric: 'ap', levelValue: currentDiff.levelValue, rate: chartStats.apRate }) : undefined}
        />
      </div>
    </div>
  )
}
