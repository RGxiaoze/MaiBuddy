// ============================================================
// ExploreSection — 推荐页的「探索」tab：目的选择与结果列表
//
// 从 Recommend.tsx 原样搬出，行为不变。PURPOSES / PurposePicker /
// PURPOSE_LABEL / ExploreTab 一并迁来。
// ============================================================

import { TrendingUp, Music, Flame, Shuffle, ArrowLeft } from 'lucide-react'
import ExploreCard from '@/components/shared/ExploreCard'
import type { ExploreItem, ExplorePurpose } from '@/utils/explore'

const PURPOSES: { value: ExplorePurpose; label: string; Icon: typeof Flame }[] = [
  { value: 'warmup', label: '热身', Icon: Flame },
  { value: 'listen', label: '听歌', Icon: Music },
  { value: 'challenge', label: '挑战', Icon: TrendingUp },
  { value: 'random', label: '随机', Icon: Shuffle },
]

/** 探索目的选择：只给词，不写说明 —— 玩家看词就懂 */
export function PurposePicker({ onSelect }: { onSelect: (p: ExplorePurpose) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {PURPOSES.map(({ value, label, Icon }) => (
        <button
          key={value}
          onClick={() => onSelect(value)}
          className="flex flex-col items-center justify-center gap-2 py-7 rounded-lg bg-surface border border-border
                     text-text-secondary hover:border-primary hover:text-primary transition-colors cursor-pointer"
        >
          <Icon size={22} />
          <span className="text-sm font-medium">{label}</span>
        </button>
      ))}
    </div>
  )
}

const PURPOSE_LABEL: Record<ExplorePurpose, string> = {
  warmup: '热身',
  listen: '听歌',
  challenge: '挑战',
  random: '随机',
}

export default function ExploreTab({ items, state, playerLevel, wide, range, purpose, onChangePurpose, onWiden, onRefresh, onBlock, blockedCount, onRestore }: {
  items: ExploreItem[]
  state: 'idle' | 'ready' | 'failed'
  playerLevel: number | null
  wide: boolean
  /** 当前生效的定数范围，用于如实描述筛选依据 */
  range: { minLevel?: number; maxLevel?: number }
  purpose: ExplorePurpose
  onChangePurpose: () => void
  onWiden: () => void
  onRefresh: () => void
  onBlock: (songId: number) => void
  blockedCount: number
  onRestore: () => void
}) {
  if (state === 'failed') {
    return (
      <div className="bg-surface border border-border rounded-lg p-5">
        <p className="text-xs text-text-secondary m-0">
          社区偏好数据暂不可用，探索功能稍后再试。
        </p>
      </div>
    )
  }

  if (state === 'idle') {
    return (
      <div className="bg-surface border border-border rounded-lg p-5">
        <p className="text-xs text-text-secondary m-0">正在获取社区偏好数据…</p>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={onChangePurpose}
            className="flex items-center gap-1 text-xs text-text-secondary hover:text-primary transition-colors cursor-pointer"
          >
            <ArrowLeft size={12} /> {PURPOSE_LABEL[purpose]}
          </button>
        </div>
        <div className="bg-surface border border-border rounded-lg p-5">
          <p className="text-xs text-text-secondary m-0">这条路线暂时没有合适的谱。</p>
          <button
            onClick={onChangePurpose}
            className="mt-2 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-white border-none cursor-pointer hover:bg-primary-dark transition-colors"
          >
            换一个目的
          </button>
          {purpose === 'random' && playerLevel != null && !wide && (
            <button
              onClick={onWiden}
              className="mt-2 ml-2 px-3 py-1.5 rounded-md text-xs font-medium border border-border text-text-secondary bg-surface hover:border-primary hover:text-primary transition-colors cursor-pointer"
            >
              显示全部难度
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={onChangePurpose}
          className="flex items-center gap-1 text-xs text-text-secondary hover:text-primary transition-colors cursor-pointer"
        >
          <ArrowLeft size={12} /> {PURPOSE_LABEL[purpose]}
        </button>
        <button
          onClick={onRefresh}
          className="shrink-0 px-2.5 py-1 rounded-md text-[11px] font-medium border border-border text-text-secondary bg-surface hover:border-primary hover:text-primary transition-colors cursor-pointer"
        >
          换一批
        </button>
      </div>
      <p className="text-xs text-text-secondary leading-snug">
        {purpose === 'warmup' && '你打过、定数在舒适区内的谱，成绩越高越靠前。'}
        {purpose === 'listen' && '按社区口碑挑选，不限是否打过。'}
        {purpose === 'challenge' && '定数高于你舒适区的谱，按实际难度排序。'}
        {purpose === 'random' && (wide
          ? '覆盖全部难度'
          : range.minLevel != null && range.maxLevel != null
            ? `定数 ${range.minLevel.toFixed(1)}~${range.maxLevel.toFixed(1)}，围绕你的舒适区`
            : '难度适合当前水平')}
        {purpose === 'random' && '，根据你的成绩记录与社区投票喜好生成。'}
      </p>
      {items.map(it => (
        <ExploreCard
          key={`${it.songId}-${it.levelIndex}`}
          item={it}
          onBlock={() => onBlock(it.songId)}
        />
      ))}

      {blockedCount > 0 && (
        <div className="pt-2 text-center">
          <button
            onClick={onRestore}
            className="text-[11px] text-text-tertiary hover:text-primary cursor-pointer border-none bg-transparent p-0 transition-colors"
          >
            已隐藏 {blockedCount} 首 · 恢复
          </button>
        </div>
      )}
    </div>
  )
}
