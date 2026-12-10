// ============================================================
// RankPreviewDialog — 同定数档排名预览
// 从详情页的三率卡进入，展示该档完整榜单并定位当前谱
// ============================================================

import { useEffect, useMemo, useRef } from 'react'
import { X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useSongStore } from '@/store/songStore'
import { getRateRankList, type RateMetric } from '@/services/statsService'
import { LEVEL_INDEX_MAP } from '@/data/constants'
import type { LevelIndex } from '@/types'

const METRIC_LABEL: Record<RateMetric, string> = {
  ss: 'SS',
  ssp: 'SS+',
  sss: 'SSS',
  sssp: 'SSS+',
  fc: 'FC',
  ap: 'AP',
  app: 'AP+',
}

interface RankPreviewDialogProps {
  open: boolean
  onClose: () => void
  levelValue: number
  metric: RateMetric
  /** 当前谱在该指标下的达成率，用于定位与高亮 */
  currentRate: number
}

export default function RankPreviewDialog({ open, onClose, levelValue, metric, currentRate }: RankPreviewDialogProps) {
  const songs = useSongStore((s) => s.songs)
  const navigate = useNavigate()
  const listRef = useRef<HTMLDivElement>(null)

  const entries = useMemo(
    () => (open ? getRateRankList(levelValue, metric) ?? [] : []),
    [open, levelValue, metric],
  )
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs])

  const currentIndex = useMemo(
    () => entries.findIndex((e) => e.rate === currentRate),
    [entries, currentRate],
  )

  // 打开时把当前谱滚到可见位置
  useEffect(() => {
    if (!open || currentIndex < 0) return
    const el = listRef.current?.querySelector(`[data-idx="${currentIndex}"]`)
    el?.scrollIntoView({ block: 'center' })
  }, [open, currentIndex])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 animate-fade-in" onClick={onClose}>
      <div
        className="w-full sm:max-w-lg max-h-[80vh] flex flex-col rounded-t-xl sm:rounded-xl bg-surface border border-border animate-dialog-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/60 shrink-0">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text">定数 {levelValue.toFixed(1)} · {METRIC_LABEL[metric]} 排名</p>
            <p className="text-xs text-text-tertiary mt-0.5">共 {entries.length} 首，按达成率降序</p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-bg-gray cursor-pointer border-none bg-transparent shrink-0"
            aria-label="关闭"
          >
            <X size={16} className="text-text-secondary" />
          </button>
        </div>

        <div ref={listRef} className="overflow-y-auto px-2 py-2">
          {entries.map((e, i) => {
            const song = songMap.get(e.songId)
            const isCurrent = i === currentIndex
            return (
              <button
                key={`${e.songId}-${e.levelIndex}`}
                data-idx={i}
                onClick={() => { navigate(`/songs/${e.songId}`); onClose() }}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left cursor-pointer border-none
                  ${isCurrent ? 'bg-primary/10' : 'bg-transparent hover:bg-bg-gray'}`}
              >
                <span className={`w-8 text-xs tabular-nums shrink-0 ${isCurrent ? 'text-primary font-semibold' : 'text-text-tertiary'}`}>
                  {i + 1}
                </span>
                <span className={`flex-1 min-w-0 truncate text-xs ${isCurrent ? 'text-primary font-medium' : 'text-text'}`}>
                  {song?.title ?? `#${e.songId}`}
                </span>
                <span className="text-xs text-text-tertiary shrink-0">
                  {LEVEL_INDEX_MAP[e.levelIndex as LevelIndex]?.label ?? ''}
                </span>
                <span className={`w-14 text-right text-xs tabular-nums shrink-0 ${isCurrent ? 'text-primary font-semibold' : 'text-text-secondary'}`}>
                  {(e.rate * 100).toFixed(1)}%
                </span>
              </button>
            )
          })}
        </div>

        <div className="px-4 py-2.5 border-t border-border/60 shrink-0">
          <button
            onClick={() => {
              if (currentIndex < 0) return
              const cur = entries[currentIndex]
              navigate(`/rank?dim=official&lv=${levelValue}&metric=${metric}&highlight=${cur.songId}-${cur.levelIndex}`)
              onClose()
            }}
            disabled={currentIndex < 0}
            className="w-full py-2 rounded-md text-xs font-medium border border-accent/40 bg-accent/5 text-accent
                       hover:bg-accent/15 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            查看完整排行
          </button>
        </div>
      </div>
    </div>
  )
}
