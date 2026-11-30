// ============================================================
// ScoreList — 详情页「我的成绩」模块
//
// 从 SongDetail.tsx 原样搬出，行为不变。桌面表格行（ScoreRow）与移动卡片
// （ScoreMobileCard）一并带来；新增 / 编辑 / 删除由调用方通过回调传入，
// 本组件不持有任何状态。
// ============================================================

import { memo } from 'react'
import GradeBadge from '@/components/shared/GradeBadge'
import { FC_LABELS, FS_LABELS, LEVEL_INDEX_MAP, LEVEL_LABELS } from '@/data/constants'
import { computeDxStar, renderStars } from '@/utils/dxStar'
import type { ChartDifficulty, LevelIndex, RateType } from '@/types'
import type { ScoreRecord } from '@/db/database'

function ScoreHeader() {
  return (
    <div className="grid grid-cols-subgrid col-span-full items-center px-3 py-1.5 text-xs text-text-secondary font-medium">
      <span className="justify-self-center">难度</span>
      <span className="justify-self-end tabular-nums">达成率</span>
      <span className="justify-self-center">评级</span>
      <span>FC/FS</span>
      <span className="justify-self-end tabular-nums">DX 分数</span>
      <span className="justify-self-end tabular-nums">日期</span>
      <span className="justify-self-end">操作</span>
    </div>
  )
}

/** Mobile score card — compact single-row info + actions */
function ScoreMobileCard({ score, allDiffs, onEdit, onDelete }: { score: ScoreRecord; allDiffs: ChartDifficulty[]; onEdit: () => void; onDelete: () => void }) {
  const levelColors = LEVEL_INDEX_MAP[score.levelIndex as LevelIndex]
  const currentDiff = allDiffs.find((d) => d.levelIndex === score.levelIndex)
  const totalNotes = currentDiff?.notes?.total
  const dxStar = totalNotes && totalNotes > 0 ? computeDxStar(score.dxScore, totalNotes) : null

  return (
    <div className="bg-bg-gray rounded-lg p-3 space-y-1.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded text-xs font-medium" style={{ backgroundColor: levelColors.badgeBg, color: levelColors.badgeFg }}>
            {LEVEL_LABELS[score.levelIndex as LevelIndex]}
          </span>
          <span className="tabular-nums font-semibold text-sm">{score.achievements.toFixed(4)}%</span>
          <GradeBadge rate={score.rate as RateType} />
        </div>
        <div className="flex gap-1.5">
          <button onClick={onEdit} className="text-xs text-primary hover:underline cursor-pointer bg-transparent border-none">编辑</button>
          <button onClick={onDelete} className="text-xs text-error hover:underline cursor-pointer bg-transparent border-none">删除</button>
        </div>
      </div>
      <div className="flex items-center gap-3 text-xs text-text-secondary">
        {score.fcType && <span className="text-success font-medium">{FC_LABELS[score.fcType]}</span>}
        {score.fsType && <span className="text-success font-medium">{FS_LABELS[score.fsType]}</span>}
        {dxStar && (
          <span className="tabular-nums">
            {renderStars(dxStar.stars) || '☆'} {dxStar.ratio.toFixed(2)}%
          </span>
        )}
        <span className="tabular-nums ml-auto">
          {new Date(score.playDate).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
        </span>
      </div>
    </div>
  )
}

/** Single score row display — React.memo avoids re-rendering unchanged rows */
const ScoreRow = memo(function ScoreRow({ score, allDiffs, onEdit, onDelete }: { score: ScoreRecord; allDiffs: ChartDifficulty[]; onEdit: () => void; onDelete: () => void }) {
  const levelColors = LEVEL_INDEX_MAP[score.levelIndex as LevelIndex]

  // Compute DX star rating from dxScore and chart note count
  const currentDiff = allDiffs.find((d) => d.levelIndex === score.levelIndex)
  const totalNotes = currentDiff?.notes?.total
  const dxStar = totalNotes && totalNotes > 0 ? computeDxStar(score.dxScore, totalNotes) : null

  return (
    <div className="grid grid-cols-subgrid col-span-full items-center p-3 rounded bg-bg-gray text-sm">
      {/* Difficulty badge */}
      <span
        className="px-1.5 py-0.5 rounded text-[11px] font-medium justify-self-center"
        style={{ backgroundColor: levelColors.badgeBg, color: levelColors.badgeFg }}
      >
        {LEVEL_LABELS[score.levelIndex as LevelIndex]}
      </span>

      {/* Achievements */}
      <span className="tabular-nums font-medium justify-self-end">{score.achievements.toFixed(4)}%</span>

      {/* Grade */}
      <span className="justify-self-center">
        <GradeBadge rate={score.rate as RateType} />
      </span>

      {/* FC/FS — always render placeholder for column alignment */}
      <span className="text-xs">
        {score.fcType && <span className="text-success font-medium">{FC_LABELS[score.fcType]}</span>}
        {score.fsType && <span className="text-success font-medium ml-1">{FS_LABELS[score.fsType]}</span>}
      </span>

      {/* DX Score + 星数 — unified outer span for column width consistency */}
      <span className="text-xs justify-self-end tabular-nums"
            title={dxStar ? `DX ${score.dxScore}/${dxStar.maxDxScore} (${dxStar.ratio.toFixed(2)}%)` : undefined}>
        {dxStar ? (
          <span className="inline-flex items-center gap-1 justify-end">
            <span className="tabular-nums">{renderStars(dxStar.stars) || '☆'}</span>
            <span className="tabular-nums text-text-secondary">
              DX {score.dxScore}/{dxStar.maxDxScore}
            </span>
            <span className="tabular-nums text-text-tertiary">
              ({dxStar.ratio.toFixed(2)}%)
            </span>
          </span>
        ) : (
          <span className="text-text-secondary">DX {score.dxScore}</span>
        )}
      </span>

      {/* Date */}
      <span className="text-xs text-text-secondary justify-self-end">
        {new Date(score.playDate).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
      </span>

      {/* Actions */}
      <span className="flex gap-1 justify-self-end">
        <button onClick={onEdit} className="text-xs text-primary hover:underline cursor-pointer">
          编辑
        </button>
        <button onClick={onDelete} className="text-xs text-error hover:underline cursor-pointer">
          删除
        </button>
      </span>
    </div>
  )
})

interface ScoreListProps {
  songScores: ScoreRecord[]
  allDiffs: ChartDifficulty[]
  onEdit: (score: ScoreRecord) => void
  onDelete: (id: number) => void
  onAdd: () => void
}

export default function ScoreList({ songScores, allDiffs, onEdit, onDelete, onAdd }: ScoreListProps) {
  return (
    <div className="bg-surface border border-border rounded-lg p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-text m-0">我的成绩</h3>
        <button
          onClick={onAdd}
          className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md bg-primary text-white text-xs sm:text-sm hover:bg-primary-dark transition-colors cursor-pointer"
        >
          + 录入成绩
        </button>
      </div>

      {songScores.length === 0 ? (
        <p className="text-sm text-text-secondary py-4 text-center">
          暂无成绩记录
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:grid gap-y-2" style={{ gridTemplateColumns: '4.5rem 5rem 3rem 3.5rem 1fr 3.5rem 4.5rem' }}>
            <ScoreHeader />
            {songScores.map((score) => (
              <ScoreRow key={score.id} score={score} allDiffs={allDiffs} onEdit={() => onEdit(score)} onDelete={() => score.id && onDelete(score.id)} />
            ))}
          </div>

          {/* Mobile cards */}
          <div className="sm:hidden space-y-2">
            {songScores.map((score) => (
              <ScoreMobileCard key={score.id} score={score} allDiffs={allDiffs} onEdit={() => onEdit(score)} onDelete={() => score.id && onDelete(score.id)} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
