// ============================================================
// ChartInfoCard — 谱面信息卡：定数、拟合定数、各档拟合定数表、物量
//
// 从 SongDetail.tsx 原样搬出，行为不变。levelColors / changeSummary / historySeries
// 原本就是纯派生值，随区块一并移入；showHistory 是纯展示状态，也留在组件内部。
// ============================================================

import { Suspense, lazy, useState } from 'react'
import { LEVEL_INDEX_MAP, LEVEL_LABELS } from '@/data/constants'
import { formatDesignerName } from '@/data/designer-aliases'
import { summarizeChanges, buildChartSeries, type LevelPoint } from '@/utils/levelHistory'
import { CONFIDENCE_LABELS, type TierRow } from '@/utils/tierFit'
import { fitDeviationClass, TIER_RAINBOW, TIER_PLUS_COLOR, TIER_TEXT_COLORS } from '@/utils/rateDisplay'
import { EARLY_VERSION_MAX } from '@/config/algorithms'
import { isLevelJumpChart } from '@/data/level-jump-charts'
import type { ChartStatSummary } from '@/services/statsService'
import type { ChartDifficulty, LevelIndex } from '@/types'

// 折线图按需加载：静态引入会把整个 ECharts 拖进详情页 chunk（实测 +1.1 MB）
const LevelHistoryChart = lazy(() => import('@/components/charts/LevelHistoryChart'))

interface ChartInfoCardProps {
  songId: number
  currentDiff: ChartDifficulty
  selectedLevel: LevelIndex
  chartStats: ChartStatSummary | null
  /** SSS 口径拟合定数（已含年度校正） */
  sssFit: number | null
  /** SSS 口径的未校正值 */
  sssFitRaw: number | null
  levelPoints: LevelPoint[] | null
  historyYears: number[]
  tierRows: TierRow[]
  /** 曲目 version（判定是否为早期谱面） */
  songVersion: number
}

export default function ChartInfoCard({
  songId,
  currentDiff,
  selectedLevel,
  chartStats,
  sssFit,
  sssFitRaw,
  levelPoints,
  historyYears,
  tierRows,
  songVersion,
}: ChartInfoCardProps) {
  const levelColors = LEVEL_INDEX_MAP[selectedLevel]
  // 定数变更摘要与折线序列（无变更时 summary 为 null，不显示徽章）
  const changeSummary = levelPoints ? summarizeChanges(levelPoints) : null
  const historySeries = levelPoints ? buildChartSeries(levelPoints, currentDiff.levelValue, historyYears) : null
  const [showHistory, setShowHistory] = useState(false)
  // 2022 年后的定数调整中跨过档位：旧成绩让拟合定数偏高，提示玩家别全信
  const levelJump = isLevelJumpChart(songId, selectedLevel)

  return (
    <div className="bg-surface border border-border rounded-lg p-4 sm:p-5 mb-4">
      <h3 className="text-sm font-semibold text-text mb-3">谱面信息 — {LEVEL_LABELS[selectedLevel]} <span style={{ color: levelColors.color }}>{currentDiff.level}</span></h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div>
          <span className="text-text-secondary">定数：</span>
          <strong>{currentDiff.levelValue}</strong>
          {changeSummary && (
            <button
              onClick={() => setShowHistory((v) => !v)}
              className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold tabular-nums cursor-pointer
                         border border-accent/40 bg-accent/5 text-accent hover:bg-accent/15 transition-colors"
              title={`定数曾被调整 ${changeSummary.count} 次，最近一次在 ${changeSummary.latestYear} 年`}
            >
              {changeSummary.earliest} → {changeSummary.latest}
              {changeSummary.count > 1 ? `（${changeSummary.count} 次）` : `（${changeSummary.latestYear}）`}
              <span className="text-[10px] opacity-70">{showHistory ? '▲' : '▾'}</span>
            </button>
          )}
          {levelJump && (
            <p className="text-[11px] text-text-tertiary mt-1">
              定数调整跨过档位，社区拟合定数可能偏高
            </p>
          )}
        </div>
        <div>
          <span className="text-text-secondary">谱师：</span>
          <strong>{formatDesignerName(currentDiff.noteDesigner)}</strong>
        </div>

        {showHistory && historySeries && (
          <div className="sm:col-span-2">
            <p className="text-xs text-text-secondary mb-1">定数变化（年度快照）</p>
            <Suspense fallback={<div style={{ height: '200px' }} />}>
              <LevelHistoryChart series={historySeries} />
            </Suspense>
            {historySeries.currentDiffers && levelPoints && (
              <p className="text-[11px] text-text-tertiary">
                {levelPoints[levelPoints.length - 1][0]} 快照 {levelPoints[levelPoints.length - 1][1]}，当前 {currentDiff.levelValue}（快照可能滞后）
              </p>
            )}
          </div>
        )}

        {chartStats?.fitDiff != null && (
          <div className="sm:col-span-2">
            {(() => {
              const fitCorr = chartStats.fitDiffRaw != null
                && chartStats.installYear != null
                && Math.abs(chartStats.fitDiff - chartStats.fitDiffRaw) > 0.005
              const sssCorr = sssFit != null && sssFitRaw != null
                && chartStats.installYear != null
                && Math.abs(sssFit - sssFitRaw) > 0.005
              return (
                <details className="group">
                  <summary className="list-none cursor-pointer flex items-center gap-1.5 flex-wrap">
                    <span className="text-text-secondary">拟合定数</span>
                    <strong className={`text-base tabular-nums ${fitDeviationClass(chartStats.fitDiff, currentDiff.levelValue)}`}>
                      {chartStats.fitDiff.toFixed(2)}
                    </strong>
                    <span className="text-[11px] text-text-tertiary">SSS+</span>
                    {sssFit != null && (
                      <>
                        <strong className={`text-base tabular-nums ml-1 ${fitDeviationClass(sssFit, currentDiff.levelValue)}`}>
                          {sssFit.toFixed(2)}
                        </strong>
                        <span className="text-[11px] text-text-tertiary">SSS</span>
                      </>
                    )}
                    {chartStats.installYear == null && (
                      <span className="text-[11px] text-text-tertiary">实装年未知，未校正</span>
                    )}
                    {(fitCorr || sssCorr) && (
                      <span className="text-[11px] text-text-tertiary group-open:hidden">详情 ▾</span>
                    )}
                  </summary>
                  {(fitCorr || sssCorr) && (
                    <div className="mt-1.5 space-y-0.5 text-[11px] text-text-tertiary">
                      {fitCorr && (
                        <div>
                          SSS+：水鱼 {chartStats.fitDiffRaw!.toFixed(2)}
                          {chartStats.fitDiff >= chartStats.fitDiffRaw! ? ' + ' : ' − '}
                          {Math.abs(chartStats.fitDiff - chartStats.fitDiffRaw!).toFixed(2)}
                          （{chartStats.installYearInferred ? '约 ' : ''}{chartStats.installYear} 实装年校正）
                        </div>
                      )}
                      {sssCorr && (
                        <div>
                          SSS：自算 {sssFitRaw!.toFixed(2)}
                          {sssFit! >= sssFitRaw! ? ' + ' : ' − '}
                          {Math.abs(sssFit! - sssFitRaw!).toFixed(2)}
                          （{chartStats.installYearInferred ? '约 ' : ''}{chartStats.installYear} 实装年校正）
                        </div>
                      )}
                    </div>
                  )}
                </details>
              )
            })()}
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              {chartStats.sampleCount != null && (
                chartStats.reliable === false ? (
                  <span className="text-[11px] text-warning" title="该谱只在特定区域/联动中可玩，样本多为已解锁的熟练玩家，拟合定数会偏低">
                    样本 {Math.round(chartStats.sampleCount)} · 参考价值有限
                  </span>
                ) : (
                  <span className="text-[11px] text-text-tertiary">样本 {Math.round(chartStats.sampleCount)}</span>
                )
              )}
              {songVersion > 0 && songVersion <= EARLY_VERSION_MAX && (
                <span
                  className="text-[11px] text-warning"
                  title="GreeN PLUS 及以前实装的早期谱面，制谱思路尚未规范化、配置少见不规律，水鱼拟合的异常率是后期的 3 倍"
                >
                  早期谱面 · 拟合参考价值有限
                </span>
              )}
            </div>
          </div>
        )}

        {tierRows.length > 0 && (
          <div className="sm:col-span-2">
            <details className="group">
              <summary className="list-none cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium
                border border-border bg-surface text-text-secondary hover:border-accent hover:text-accent transition-colors">
                <span>各档拟合定数</span>
                <span className="text-[11px] text-text-tertiary group-open:hidden">展开 ▾</span>
                <span className="text-[11px] text-text-tertiary hidden group-open:inline">收起 ▲</span>
              </summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-text-tertiary">
                      <th className="text-left font-medium py-1 pr-2 whitespace-nowrap">达成梯度</th>
                      <th className="text-right font-medium py-1 px-2 whitespace-nowrap">拟合定数</th>
                      <th className="text-right font-medium py-1 pl-2 whitespace-nowrap">可信度</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tierRows.map((r) => (
                      <tr key={r.tier} className="border-t border-border/30">
                        <td className="py-1 pr-2 whitespace-nowrap font-medium">
                          {r.tier === 'sss' || r.tier === 'sssp' ? (
                            <>
                              <span className="text-text-secondary">{r.label.split('（')[0]}（</span>
                              {TIER_RAINBOW.map((color, i) => <span key={i} style={{ color }}>S</span>)}
                              {r.tier === 'sssp' && <span style={{ color: TIER_PLUS_COLOR }}>+</span>}
                              <span className="text-text-secondary">）</span>
                            </>
                          ) : (
                            <span style={TIER_TEXT_COLORS[r.tier] ? { color: TIER_TEXT_COLORS[r.tier] } : undefined}>
                              {r.label}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-1 px-2 text-right tabular-nums font-medium ${r.fit != null ? fitDeviationClass(r.fit, currentDiff.levelValue) : 'text-text'}`}
                        >
                          {r.fit == null
                            ? (
                              <span
                                className="text-text-tertiary"
                                title={r.tier === 'sss' && currentDiff.levelValue < 12
                                  ? '定数低于 12 的谱面 SSS 率接近饱和，无区分度，因此不提供该档拟合'
                                  : '该档无可用数据'}
                              >—</span>
                            )
                            : r.fit.toFixed(2)}
                        </td>
                        <td className="py-1 pl-2 text-right whitespace-nowrap">
                          {r.confidence == null ? (
                            <span className="text-text-tertiary">—</span>
                          ) : (
                            <span
                              className={
                                r.confidence === 'high' ? 'text-success font-medium'
                                  : r.confidence === 'medium' ? 'text-text-secondary'
                                    : 'text-warning font-medium'
                              }
                              title={r.weakRegression
                                ? '该档回归相关性很弱（R² < 0.15），数值仅供参考'
                                : '该档回归相关性尚可'}
                            >
                              {CONFIDENCE_LABELS[r.confidence]}
                            </span>
                          )}
                          {r.lowSample && (
                            <span className="ml-0.5 text-warning" title="样本偏少，仅供参考">⚠</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-[11px] text-text-tertiary leading-snug">
                拟合定数由该档全服率与同档均值的偏差折算；可信度取决于该档回归的 R²。
                AP / AP+ 相关性弱，仅供横向参考，不宜当绝对定数使用。
              </p>
            </details>
          </div>
        )}

        {currentDiff.notes && (
          <>
            <div>总物量：<strong>{currentDiff.notes.total}</strong></div>
            <div>TAP：<strong>{currentDiff.notes.tap}</strong></div>
            <div>HOLD：<strong>{currentDiff.notes.hold}</strong></div>
            <div>SLIDE：<strong>{currentDiff.notes.slide}</strong></div>
            {currentDiff.notes.touch > 0 && (
              <div>TOUCH：<strong>{currentDiff.notes.touch}</strong></div>
            )}
            <div>BREAK：<strong>{currentDiff.notes.break}</strong></div>
          </>
        )}
      </div>
    </div>
  )
}
