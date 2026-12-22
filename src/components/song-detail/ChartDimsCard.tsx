// ChartDimsCard — 详情页「五维特征」10 档数值卡
import type { DimensionScores } from '@/utils/dimensions'

const ROWS: { key: keyof DimensionScores; name: string; color: string }[] = [
  { key: 'processing', name: '底力', color: '#DC2626' },
  { key: 'stamina', name: '体力', color: '#D97706' },
  { key: 'burst', name: '爆发', color: '#A855F7' },
  { key: 'positioning', name: '定位', color: '#22C55E' },
  { key: 'technique', name: '技巧', color: '#3B82F6' },
]

export default function ChartDimsCard({ levels }: { levels: DimensionScores }) {
  return (
    <div className="bg-surface border border-border rounded-lg p-4 sm:p-5 mb-4">
      <h3 className="text-sm font-semibold text-text mb-3 flex items-center gap-2">
        五维特征
        <span className="text-xs font-normal text-text-secondary">谱面要求 · 10 档</span>
      </h3>
      <div className="space-y-2">
        {ROWS.map((r) => {
          const v = levels[r.key]
          return (
            <div key={r.key} className="flex items-center gap-3">
              <span className="w-10 text-xs text-text-secondary shrink-0">{r.name}</span>
              <div className="flex-1 h-1.5 rounded-full bg-border overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${v * 10}%`, backgroundColor: r.color }}
                />
              </div>
              <span className="w-8 text-right text-xs tabular-nums font-medium text-text">{v}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
