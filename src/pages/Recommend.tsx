// ============================================================
// Recommend — 个性化推荐页（冲分榜 / 越级榜）
// 社区用语文案：冲分、水分曲、越级、吃分
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { TrendingUp, Compass, Sparkles } from 'lucide-react'
import { useSongStore } from '@/store/songStore'
import { useScoreStore } from '@/store/scoreStore'
import { usePlayerStore } from '@/store/playerStore'
import { usePushSuggestions } from '@/hooks/usePushSuggestions'
import { loadVoteStats, getAllVoteStats, isVoteStatsLoaded, isVoteStatsFailed } from '@/services/voteService'
import { getChartStats } from '@/services/statsService'
import {
  buildPoolByPurpose, buildPreferenceProfile, DEFAULT_MIN_VOTES, DEFAULT_LIMIT,
  type ExplorePurpose,
} from '@/utils/explore'

/** 探索梯度：先只看社区投票前 50%，挑不出足够的未玩谱面时放宽到 70% */
const EXPLORE_TOP_PERCENT = 50
const EXPLORE_TOP_PERCENT_WIDE = 70
/** 冲分榜最多展示多少条 */
const PUSH_LIST_LIMIT = 20

import { getBlockedSongIds, blockSong, clearBlockedSongs } from '@/db/database'
import { getCoverUrl } from '@/data/constants'
import { useBackgroundStore } from '@/store/backgroundStore'
import { useScrollToTop } from '@/hooks/useScrollToTop'
import PushTab from '@/components/recommend/PushRankSection'
import ExploreTab, { PurposePicker } from '@/components/recommend/ExploreSection'

type TabKey = 'push' | 'explore'

export default function Recommend() {
  // 进入本页时从顶部开始：从滚动过的页面切过来会继承 scrollY
  useScrollToTop()
  const [tab, setTab] = useState<TabKey>('push')
  const { songs } = useSongStore()
  const { scores } = useScoreStore()
  const { onlineBest35, onlineBest15 } = usePlayerStore()
  const { suggestions, effectiveB50 } = usePushSuggestions()

  // ---- 冲分榜：核心档优先，备选档（放宽目标后补出来的）只在后面占位 ----
  // 填充段（fill）不参与 maxGain 排序与 20 条截断：它们的收益天然最小，
  // 混在一起会被永远挤出列表。顺序保持算法给出的「进池成本」升序。
  const pushList = useMemo(() => {
    if (!suggestions) return []
    const scored = suggestions.map(s => ({
      s,
      maxGain: Math.max(...s.gains.map(g => g.ratingGain), s.apGain?.ratingGain ?? 0),
    }))
    scored.sort((a, b) => b.maxGain - a.maxGain)

    const core = scored.filter(i => (i.s.tier ?? 1) === 1 && !i.s.fill)
    const extended = scored.filter(i => (i.s.tier ?? 1) > 1 && !i.s.fill)
    const fills = suggestions.filter(s => s.fill).map(s => ({
      s,
      maxGain: Math.max(...s.gains.map(g => g.ratingGain), s.apGain?.ratingGain ?? 0),
    }))

    const head = core.slice(0, PUSH_LIST_LIMIT)
    const rest = head.length >= PUSH_LIST_LIMIT ? [] : extended.slice(0, PUSH_LIST_LIMIT - head.length)
    return [...head, ...rest, ...fills]
  }, [suggestions])

  // ---- 玩家当前水平（B35 定数众数）----
  const playerLevel = useMemo(() => {
    const entries = effectiveB50?.best35 ?? []
    if (entries.length === 0) return null
    const counts = new Map<number, number>()
    for (const e of entries) counts.set(e.levelValue, (counts.get(e.levelValue) ?? 0) + 1)
    let best = entries[0].levelValue, bestCount = 0
    for (const [lv, c] of counts) if (c > bestCount) { best = lv; bestCount = c }
    return best
  }, [effectiveB50])

  // 当前数据源认定的「新曲」版本 —— 版本一旦滞后，玩家能一眼看出
  const newVersionInfo = useMemo(() => {
    const newSongs = songs.filter(s => s.isNew)
    if (newSongs.length === 0) return null
    return { version: newSongs[0].from, count: newSongs.length }
  }, [songs])

  // ---- 探索：社区偏好（投票箱）+ 未游玩 + 难度适配 ----
  const [voteState, setVoteState] = useState<'idle' | 'ready' | 'failed'>('idle')
  useEffect(() => {
    let alive = true
    loadVoteStats().then(() => {
      if (!alive) return
      setVoteState(isVoteStatsLoaded() ? 'ready' : isVoteStatsFailed() ? 'failed' : 'idle')
    })
    return () => { alive = false }
  }, [])

  // 已游玩谱面：本地成绩 + 在线查分（有则合并）
  const playedKeys = useMemo(() => {
    const set = new Set<string>()
    for (const s of scores) set.add(`${s.songId}-${s.levelIndex}`)
    for (const s of onlineBest35) set.add(`${s.songId}-${s.levelIndex}`)
    for (const s of onlineBest15) set.add(`${s.songId}-${s.levelIndex}`)
    return set
  }, [scores, onlineBest35, onlineBest15])

  const [exploreWide, setExploreWide] = useState(false)
  // 每次进入都重新问目的，不记忆上次选择
  const [purpose, setPurpose] = useState<ExplorePurpose | null>(null)
  const [seenKeys, setSeenKeys] = useState<Set<string>>(new Set())
  const [blockedIds, setBlockedIds] = useState<Set<number>>(new Set())

  useEffect(() => {
    getBlockedSongIds().then(setBlockedIds)
  }, [])

  const handleBlock = (songId: number) => {
    blockSong(songId)
    setBlockedIds(prev => new Set(prev).add(songId))
  }

  const handleRestoreBlocked = () => {
    clearBlockedSongs()
    setBlockedIds(new Set())
    setSeenKeys(new Set())
  }

  // 难度范围：上限锚在 B35 众数（舒适区），下限 = B35 中位数 − 1.0。
  // 此前上限取 B15 最高定数 + 0.5 —— 一条侥幸打出的高分就会把整片探索池
  // 拉到那个强度，测试玩家反馈「匹配的曲目和自身水平不符」正是这个原因。
  const levelRange = useMemo(() => {
    const b35 = effectiveB50?.best35 ?? []
    if (b35.length === 0 && playerLevel == null) return {}
    const maxLevel = playerLevel != null ? playerLevel + 0.5 : undefined
    let minLevel: number | undefined
    if (b35.length > 0) {
      const sorted = b35.map(e => e.levelValue).sort((a, b) => a - b)
      minLevel = sorted[Math.floor(sorted.length / 2)] - 1.0
    }
    return { minLevel, maxLevel }
  }, [effectiveB50, playerLevel])

  const preference = useMemo(
    () => buildPreferenceProfile(songs, playedKeys),
    [songs, playedKeys],
  )

  // 按目的走不同路线；random 保持原有「前 50% → 70%」的两段式
  const exploreList = useMemo(() => {
    if (!purpose || voteState !== 'ready' || songs.length === 0) return []
    const votes = getAllVoteStats()
    const shared = {
      minVotes: DEFAULT_MIN_VOTES,
      limit: DEFAULT_LIMIT,
      seenKeys,
      blockedSongIds: blockedIds,
      preference,
      // 热身/挑战需要难度基准；没有 B50 的玩家这两条路线本就没有意义
      mode: playerLevel ?? 13.0,
      scores: scores.map(s => ({
        songId: s.songId,
        levelIndex: s.levelIndex,
        achievements: s.achievements,
        fcType: s.fcType,
      })),
      getFitDiff: (songId: number, level: string) => getChartStats(songId, level)?.fitDiff,
    }

    if (purpose === 'random') {
      const base = { ...shared, ...(exploreWide ? {} : levelRange) }
      // 先只看社区投票前 50%；连这一档都挑不出足够的未玩谱面时才放宽到 70%
      const primary = buildPoolByPurpose('random', songs, playedKeys, votes, {
        ...base,
        topPercent: EXPLORE_TOP_PERCENT,
      })
      if (primary.length >= DEFAULT_LIMIT) return primary

      const wide = buildPoolByPurpose('random', songs, playedKeys, votes, {
        ...base,
        topPercent: EXPLORE_TOP_PERCENT_WIDE,
      })
      if (wide.length > 0) return wide

      // 全都打过了 —— 忽略「已玩」这个条件，否则池子永远空。
      // 用 allowPlayed 而不是传空集，这样「禁止降级」仍然生效。
      return buildPoolByPurpose('random', songs, playedKeys, votes, {
        ...base,
        topPercent: EXPLORE_TOP_PERCENT,
        allowPlayed: true,
      })
    }

    return buildPoolByPurpose(purpose, songs, playedKeys, votes, shared)
  }, [
    purpose, voteState, songs, playedKeys, exploreWide, levelRange, seenKeys,
    blockedIds, preference, playerLevel, scores,
  ])

  const refreshExplore = () => {
    setSeenKeys(prev => {
      const next = new Set(prev)
      for (const it of exploreList) next.add(`${it.songId}-${it.levelIndex}`)
      return next
    })
  }

  // 注册本页背景：当前 Tab 第一张卡片的曲绘
  const setBgCover = useBackgroundStore((s) => s.setCover)
  const firstCoverSongId = tab === 'push' ? pushList[0]?.s.songId : exploreList[0]?.songId
  useEffect(() => {
    if (firstCoverSongId != null) setBgCover(getCoverUrl(firstCoverSongId, 'thumb'))
  }, [firstCoverSongId, setBgCover])

  const hasB50 = !!effectiveB50

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={18} className="text-primary" />
        <h2 className="text-base font-semibold text-text m-0">推荐</h2>
      </div>
      <p className="text-xs text-text-secondary mb-4">
        基于你的成绩与能力画像，推荐值得冲分的谱面，或探索还没打过的作品。
      </p>

      {/* Tab 切换 */}
      <div className="flex gap-2 mb-4">
        <TabButton active={tab === 'push'} onClick={() => setTab('push')} icon={<TrendingUp size={14} />} label="推分" />
        <TabButton active={tab === 'explore'} onClick={() => setTab('explore')} icon={<Compass size={14} />} label="探索" />
      </div>

      {tab === 'push' && !hasB50 ? (
        <div className="bg-surface border border-border rounded-lg p-5">
          <h3 className="text-sm font-semibold text-text m-0">推荐需要 B50 明细</h3>
          <p className="text-xs text-text-secondary mt-1">
            推荐要用的是每条谱面的 B50 明细，只有一个总分是不够的。
            请前往<Link to="/songs" className="text-primary hover:underline font-medium">曲目检索页</Link>导入成绩，
            或在<Link to="/player" className="text-primary hover:underline font-medium">成绩统计 → 在线查分</Link>查一次自己的 B50。
          </p>
        </div>
      ) : tab === 'push' ? (
        <PushTab items={pushList} newVersion={newVersionInfo} />
      ) : purpose == null ? (
        <PurposePicker onSelect={setPurpose} />
      ) : (
        <ExploreTab
          items={exploreList}
          state={voteState}
          playerLevel={playerLevel}
          wide={exploreWide}
          range={levelRange}
          purpose={purpose}
          onChangePurpose={() => setPurpose(null)}
          onWiden={() => setExploreWide(true)}
          onRefresh={refreshExplore}
          onBlock={handleBlock}
          blockedCount={blockedIds.size}
          onRestore={handleRestoreBlocked}
        />
      )}
    </div>
  )
}

function TabButton({ active, onClick, icon, label }: {
  active: boolean; onClick: () => void; icon: React.ReactNode; label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium cursor-pointer border transition-colors
        ${active
          ? 'bg-primary/15 text-primary border-primary/30'
          : 'bg-surface border-border text-text-secondary hover:bg-surface-light'
        }`}
    >
      {icon}
      {label}
    </button>
  )
}

// ---- 推分（已拆到 components/recommend/PushRankSection）----
// ---- 探索（已拆到 components/recommend/ExploreSection）----
