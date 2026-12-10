// ============================================================
// RateRank — 谱面达成率排行
//
// 按「官方定数档」或「同级（12+ 等）」聚合，展示七档达成率
// （SS / SS+ / SSS / SSS+ / FC / AP / AP+）下的同档排名。
// 详情页可通过 ?highlight=songId-levelIndex 跳转并定位到具体谱面。
// ============================================================

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  loadStats,
  getRateRankList,
  getRateRankListByLevel,
  type RateMetric,
  type RankEntry,
} from '@/services/statsService'
import { useSongStore } from '@/store/songStore'
import { LEVEL_INDEX_MAP } from '@/data/constants'
import type { LevelIndex } from '@/types'

const METRICS: { key: RateMetric; label: string }[] = [
  { key: 'ss', label: 'SS' },
  { key: 'ssp', label: 'SS+' },
  { key: 'sss', label: 'SSS' },
  { key: 'sssp', label: 'SSS+' },
  { key: 'fc', label: 'FC' },
  { key: 'ap', label: 'AP' },
  { key: 'app', label: 'AP+' },
]

/** 官方定数档：1.0 – 15.0，步进 0.1 */
const OFFICIAL_LEVELS = Array.from({ length: 141 }, (_, i) => ((i + 10) / 10).toFixed(1))

/** 同级档：1 … 15 以及 1+ … 15+ */
const TIER_LEVELS = Array.from({ length: 15 }, (_, i) => i + 1)
  .flatMap((n) => [`${n}`, `${n}+`])

type Dim = 'official' | 'level'

function parseDim(raw: string | null): Dim {
  return raw === 'level' ? 'level' : 'official'
}

function parseMetric(raw: string | null): RateMetric {
  return METRICS.some((m) => m.key === raw) ? (raw as RateMetric) : 'sss'
}

export default function RateRank() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { songs, loading: songsLoading, fetchSongs } = useSongStore()
  const [statsReady, setStatsReady] = useState(false)

  const dim = parseDim(searchParams.get('dim'))
  const metric = parseMetric(searchParams.get('metric'))
  const highlight = searchParams.get('highlight') ?? ''
  const levelParam = searchParams.get('lv') ?? (dim === 'official' ? '12.0' : '12')

  // 曲库未加载时先拉取（官方定数榜单需要 officialLevelMap 交叉关联）
  useEffect(() => {
    if (songs.length === 0 && !songsLoading) fetchSongs()
  }, [songs.length, songsLoading, fetchSongs])

  useEffect(() => {
    if (songs.length === 0) return
    let cancelled = false
    const officialLevelMap = new Map<string, number>()
    for (const s of songs) {
      for (const diff of [...s.difficulties.standard, ...s.difficulties.dx]) {
        if (diff.levelValue > 0) officialLevelMap.set(`${s.id}-${diff.levelIndex}`, diff.levelValue)
      }
    }
    loadStats(officialLevelMap)
      .then(() => { if (!cancelled) setStatsReady(true) })
      .catch(() => { if (!cancelled) setStatsReady(true) })
    return () => { cancelled = true }
  }, [songs])

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs])

  const list: RankEntry[] | null = useMemo(() => {
    if (!statsReady) return null
    if (dim === 'official') {
      const lv = Number(levelParam)
      if (!Number.isFinite(lv)) return null
      return getRateRankList(lv, metric)
    }
    return getRateRankListByLevel(levelParam, metric)
  }, [dim, levelParam, metric, statsReady])

  const highlightRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (highlightRef.current) {
      highlightRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [highlight, list])

  const update = (patch: { dim?: Dim; lv?: string; metric?: RateMetric }) => {
    const next = new URLSearchParams(searchParams)
    if (patch.dim) next.set('dim', patch.dim)
    if (patch.lv) next.set('lv', patch.lv)
    if (patch.metric) next.set('metric', patch.metric)
    next.delete('highlight')
    setSearchParams(next, { replace: true })
  }

  const metricLabel = METRICS.find((m) => m.key === metric)?.label ?? metric
  const levels = dim === 'official' ? OFFICIAL_LEVELS : TIER_LEVELS

  return (
    <div className="pb-8">
      <h1 className="text-lg font-semibold text-text mb-1">达成率排行</h1>
      <p className="text-xs text-text-secondary mb-4">
        同一档位下，各谱面在全服玩家中的达成率排名。排名高 = 该谱更容易被推上这一档。
      </p>

      {/* 筛选器 */}
      <div className="bg-surface border border-border rounded-lg p-3 sm:p-4 mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-secondary shrink-0">维度</span>
          <button
            onClick={() => update({ dim: 'official', lv: '12.0' })}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              dim === 'official'
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border bg-bg-gray text-text-secondary hover:border-accent/50'
            }`}
          >
            官方定数
          </button>
          <button
            onClick={() => update({ dim: 'level', lv: '12' })}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              dim === 'level'
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border bg-bg-gray text-text-secondary hover:border-accent/50'
            }`}
          >
            同级
          </button>

          <span className="text-xs text-text-secondary shrink-0 ml-2">档位</span>
          <select
            value={levelParam}
            onChange={(e) => update({ lv: e.target.value })}
            className="px-2 py-1.5 rounded-md text-xs border border-border bg-bg-gray text-text"
          >
            {levels.map((lv) => (
              <option key={lv} value={lv}>{lv}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-secondary shrink-0">达成率</span>
          {METRICS.map((m) => (
            <button
              key={m.key}
              onClick={() => update({ metric: m.key })}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors tabular-nums ${
                metric === m.key
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-border bg-bg-gray text-text-secondary hover:border-accent/50'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* 榜单 */}
      <div className="bg-surface border border-border rounded-lg overflow-hidden">
        <div className="px-3 sm:px-4 py-2.5 border-b border-border flex items-center justify-between">
          <span className="text-xs font-medium text-text">
            {levelParam} · {metricLabel} 率排行
          </span>
          <span className="text-xs text-text-secondary">
            {list ? `${list.length} 首` : '—'}
          </span>
        </div>

        {!statsReady && (
          <div className="px-4 py-10 text-center text-xs text-text-secondary">统计加载中…</div>
        )}

        {statsReady && !list && (
          <div className="px-4 py-10 text-center text-xs text-text-secondary">
            该档位样本不足（少于 3 首），暂不提供排行
          </div>
        )}

        {statsReady && list && (
          <div className="divide-y divide-border/50">
            {list.map((entry, idx) => {
              const song = songMap.get(entry.songId)
              const diff = LEVEL_INDEX_MAP[entry.levelIndex as LevelIndex]
              const isHit = `${entry.songId}-${entry.levelIndex}` === highlight
              const isDx = song?.difficulties.dx.some((d) => d.levelIndex === entry.levelIndex) ?? false
              return (
                <div
                  key={`${entry.songId}-${entry.levelIndex}`}
                  ref={isHit ? highlightRef : null}
                  onClick={() => navigate(`/songs/${entry.songId}?diff=${entry.levelIndex}`)}
                  className={`px-3 sm:px-4 py-2 flex items-center gap-3 cursor-pointer transition-colors hover:bg-bg-gray ${
                    isHit ? 'bg-accent/10 ring-1 ring-inset ring-accent/40' : ''
                  }`}
                >
                  <span className="w-8 shrink-0 text-right text-xs tabular-nums text-text-secondary">{idx + 1}</span>
                  <span className="flex-1 min-w-0 truncate text-sm text-text">{song?.title ?? `曲目 ${entry.songId}`}</span>
                  <span className="shrink-0 text-[10px] font-medium text-text-tertiary">{isDx ? 'DX' : 'SD'}</span>
                  <span
                    className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                    style={{ background: diff.badgeBg, color: diff.badgeFg }}
                  >
                    {diff.label}
                  </span>
                  <span className="w-14 shrink-0 text-right text-xs tabular-nums font-medium text-text">
                    {(entry.rate * 100).toFixed(1)}%
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
