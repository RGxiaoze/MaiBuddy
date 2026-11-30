// ============================================================
// Song detail page — info, chart, DX Rating, scores
// ============================================================

import { useState, useEffect, useMemo, memo, lazy, Suspense } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Search, ChevronDown, ChevronUp } from 'lucide-react'
import { useSongStore } from '@/store/songStore'
import { useScoreStore } from '@/store/scoreStore'
import { FC_LABELS, FS_LABELS, LEVEL_INDEX_MAP, LEVEL_LABELS, RATE_COLORS, getCoverUrl } from '@/data/constants'
import GradeBadge from '@/components/shared/GradeBadge'
import type { ChartDifficulty, LevelIndex, Score } from '@/types'
import type { ScoreRecord } from '@/db/database'
import { computeRating } from '@/utils/rating'
import { sortScoresByLevel } from '@/utils/scoreSort'
import { EARLY_VERSION_MAX } from '@/config/algorithms'
import { computeDxStar, renderStars } from '@/utils/dxStar'
import { getAliasesForSong, loadAliasData } from '@/data/aliases'
import { formatDesignerName } from '@/data/designer-aliases'
import { useBackgroundStore } from '@/store/backgroundStore'
import { formatVersionLabel } from '@/data/versions'
import ScoreForm from '@/components/shared/ScoreForm'
import RankPreviewDialog from '@/components/shared/RankPreviewDialog'
import { loadStats, getChartStats, getLevelAvg, getFitDiffAvg, getOfficialLevelAvg, STDEV_LEVELS, computeSssFitDiff, computeSssFitDiffRaw, getRateRank, type RateMetric } from '@/services/statsService'
import { summarizeChanges, buildChartSeries, type LevelPoint } from '@/utils/levelHistory'
import { buildTierRows, CONFIDENCE_LABELS } from '@/utils/tierFit'
import { loadLevelHistory, getLevelPoints, getLevelHistoryYears } from '@/services/levelHistoryService'

// 折线图按需加载：静态引入会把整个 ECharts 拖进详情页 chunk（实测 +1.1 MB）
const LevelHistoryChart = lazy(() => import('@/components/charts/LevelHistoryChart'))

/** 各档拟合定数的达成梯度文字色：评级沿用 RATE_COLORS，FC/AP 沿用成绩徽章配色。
 *  SSS / SSS+ 走彩虹着色（与 GradeBadge 一致），银色白底对比度仅 1.9:1 不可读。 */
const TIER_TEXT_COLORS: Record<string, string> = {
  ss: RATE_COLORS.ss,
  ssp: RATE_COLORS.ssp,
  fc: '#4CAF50',
  ap: '#FF9800',
  app: '#F57C00',
}

/** SSS / SSS+ 的逐字颜色（与 GradeBadge 的 SSS_CHAR_COLORS 保持一致） */
const TIER_RAINBOW = ['#FFD700', '#3B82F6', '#EF4444']
const TIER_PLUS_COLOR = '#FFD700'

/**
 * 拟合定数相对官标的偏离着色。
 * 阈值 0.2：开发日志 2026-11-11 记「体感上 0.2 就是天差地别」，低于它视为同一难度。
 * 方向与率差相反 —— 定数越低越容易，所以偏低是绿、偏高是红。
 */
function fitDeviationColor(fit: number, official: number): string | undefined {
  const delta = fit - official
  if (delta <= -0.2) return '#22c55e'
  if (delta >= 0.2) return '#ef4444'
  return undefined
}

export default function SongDetail() {
  const { songId } = useParams<{ songId: string }>()
  const navigate = useNavigate()

  const { songs, loading, error, fetchSongs } = useSongStore()
  const { scores, fetchAllScores, loaded: scoresLoaded, deleteScore: deleteScoreAction } = useScoreStore()

  const [selectedLevel, setSelectedLevel] = useState<LevelIndex>(3) // default MASTER
  const [showScoreForm, setShowScoreForm] = useState(false)
  const [editingScore, setEditingScore] = useState<Score | undefined>(undefined)
  const [showAllAliases, setShowAllAliases] = useState(false)

  // Fetch data if not loaded
  useEffect(() => {
    if (songs.length === 0 && !loading && !error) fetchSongs()
    if (!scoresLoaded) fetchAllScores()
  }, [songs.length, loading, error, scoresLoaded, fetchSongs, fetchAllScores])

  const song = songs.find((s) => s.id === Number(songId))

  // 注册本页背景：本曲曲绘
  const setBgCover = useBackgroundStore((s) => s.setCover)
  const songBgId = song?.id
  useEffect(() => {
    if (songBgId != null) setBgCover(getCoverUrl(songBgId, 'thumb'))
  }, [songBgId, setBgCover])

  // Aliases (loaded asynchronously, non-blocking)
  const [aliases, setAliases] = useState<string[]>([])
  useEffect(() => {
    loadAliasData().then(() => {
      if (song) setAliases(getAliasesForSong(song.id))
    })
  }, [song?.id])

  // Chart stats (non-blocking background load, pass officialLevelMap when songs available)
  const [statsLoaded, setStatsLoaded] = useState(false)
  // 主图渐进加载：先用 192px 缩略图占位，full 原图 onLoad 后淡入覆盖
  const [coverLoaded, setCoverLoaded] = useState(false)
  /** 排名预览弹窗：点三率卡的「同档第 N」打开 */
  const [rankPreview, setRankPreview] = useState<{ metric: RateMetric; levelValue: number; rate: number } | null>(null)
  useEffect(() => { setCoverLoaded(false) }, [song?.id])

  // 定数变迁历史：数据文件很小（只存变化点），进页面就加载；
  // 折线图本身仍是按需渲染（展开才挂载 ECharts）。
  const [levelPoints, setLevelPoints] = useState<LevelPoint[] | null>(null)
  const [historyYears, setHistoryYears] = useState<number[]>([])
  const [showHistory, setShowHistory] = useState(false)
  useEffect(() => {
    const songId = song?.id
    if (songId == null) return
    let cancelled = false
    loadLevelHistory().then(() => {
      if (cancelled) return
      setLevelPoints(getLevelPoints(songId, selectedLevel))
      setHistoryYears(getLevelHistoryYears())
    })
    return () => { cancelled = true }
  }, [song?.id, selectedLevel])

  useEffect(() => {
    if (songs.length === 0) return
    let cancelled = false
    const officialLevelMap = new Map<string, number>()
    for (const s of songs) {
      for (const diff of [...s.difficulties.standard, ...s.difficulties.dx]) {
        if (diff.levelValue > 0) {
          officialLevelMap.set(`${s.id}-${diff.levelIndex}`, diff.levelValue)
        }
      }
    }
    loadStats(officialLevelMap).then(() => {
      if (!cancelled) setStatsLoaded(true)
    }).catch(() => {
      if (!cancelled) setStatsLoaded(true)
    })
    return () => { cancelled = true }
  }, [songs.length])

  // Pre-compute derived values
  const allDiffs: ChartDifficulty[] = song
    ? [...song.difficulties.standard, ...song.difficulties.dx]
    : []
  const currentDiff = allDiffs.find((d) => d.levelIndex === selectedLevel) as ChartDifficulty | undefined
  const levelColors = LEVEL_INDEX_MAP[selectedLevel]

  // 定数变更摘要与折线序列（无变更时 summary 为 null，不显示徽章）
  const changeSummary = levelPoints ? summarizeChanges(levelPoints) : null
  const historySeries = levelPoints && currentDiff
    ? buildChartSeries(levelPoints, currentDiff.levelValue, historyYears)
    : null

  // Detect paired song (same title+artist+bpm, different type)
  const pairedSong = useMemo(() => {
    if (!song) return undefined
    const targetType = song.difficulties.standard.length > 0 ? 'dx' : 'standard'
    return songs.find(s =>
      s.id !== song.id &&
      s.title === song.title &&
      s.artist === song.artist &&
      s.bpm === song.bpm &&
      s.difficulties[targetType].length > 0
    )
  }, [song, songs])

  // Scores for this song — memoized to avoid O(n) scan + new array ref on every render
  const songScores = useMemo(
    () => (song ? sortScoresByLevel(scores.filter((s) => s.songId === song.id)) : []),
    [scores, song?.id]
  )

  const ratingRefs = [100.5, 100, 99.5, 99, 98, 97, 94, 90, 80, 75, 70, 60, 50]
  const ratingTable = useMemo(() => {
    if (!currentDiff || currentDiff.levelValue <= 0) return null
    const ratings = ratingRefs.map((r) => computeRating(currentDiff.levelValue, r))
    // Prepend AP rating
    const apRating = computeRating(currentDiff.levelValue, 100.5, 'ap')
    return { apRating, ratings }
  }, [currentDiff?.levelValue])

  // Precompute chart stats for distribution display
  const chartStats = useMemo(() => {
    if (!statsLoaded || !song || !currentDiff) return undefined
    return getChartStats(song.id, currentDiff.level)
  }, [statsLoaded, song?.id, currentDiff?.level])

  const levelAvg = useMemo(() => {
    if (!statsLoaded || !currentDiff) return undefined
    return getLevelAvg(currentDiff.level)
  }, [statsLoaded, currentDiff?.level])

  const fitDiffAvg = useMemo(() => {
    if (!statsLoaded || !chartStats) return undefined
    return getFitDiffAvg(chartStats.fitDiff)
  }, [statsLoaded, chartStats?.fitDiff])

  const officialLevelAvg = useMemo(() => {
    if (!statsLoaded || !currentDiff) return undefined
    return getOfficialLevelAvg(currentDiff.levelValue)
  }, [statsLoaded, currentDiff?.levelValue])

  // SSS 口径拟合定数：提到谱面信息区展示，比全服三率更能代表「这首有多难」
  const sssFit = useMemo(
    () => (chartStats && currentDiff
      ? computeSssFitDiff(chartStats, officialLevelAvg, currentDiff.levelValue)
      : null),
    [chartStats, officialLevelAvg, currentDiff?.levelValue],
  )

  // 分档拟合表格：SSS/SSS+ 沿用上面那一行的口径，其余档按各自斜率换算
  const tierRows = useMemo(() => {
    if (!chartStats || !currentDiff) return []
    return buildTierRows({
      chartTiers: chartStats.tiers,
      levelTiers: officialLevelAvg?.tiers,
      officialLevelValue: currentDiff.levelValue,
      sssFit,
      sssPlusFit: chartStats.fitDiff,
      sampleCount: chartStats.sampleCount,
      levelChartCount: officialLevelAvg?.chartCount,
    })
  }, [chartStats, currentDiff, sssFit, officialLevelAvg])

  // 同上，但取校正前的原始值，供并列展示
  const sssFitRaw = useMemo(
    () => (chartStats && currentDiff
      ? computeSssFitDiffRaw(chartStats, officialLevelAvg, currentDiff.levelValue)
      : null),
    [chartStats, officialLevelAvg, currentDiff?.levelValue],
  )

  const stdDevLevel = chartStats
    ? STDEV_LEVELS.find(l => chartStats.stdDev < l.max) ?? STDEV_LEVELS[STDEV_LEVELS.length - 1]
    : undefined

  // ---- Loading / initial state ----
  // songs.length === 0 && !error means data hasn't arrived yet (first render or page refresh)
  if (loading || (songs.length === 0 && !error)) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex flex-col items-center gap-3 text-text-secondary">
          <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
          <span>加载曲目数据中...</span>
        </div>
      </div>
    )
  }

  // ---- Not found (data loaded, song ID doesn't match) ----
  if (!song) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex flex-col items-center gap-3 text-text-secondary">
          <Search size={36} className="mx-auto text-text-tertiary" />
          <span>曲目未找到 (ID: {songId})</span>
          <button onClick={() => navigate('/songs')} className="text-sm text-primary hover:underline cursor-pointer">
            返回曲目列表
          </button>
        </div>
      </div>
    )
  }

  const handleDelete = async (id: number) => {
    if (!window.confirm('确定删除这条成绩？')) return
    await deleteScoreAction(id)
  }

  const handleEdit = (score: ScoreRecord) => {
    const mapped: Score = {
      songId: score.songId,
      songTitle: score.songTitle,
      levelIndex: score.levelIndex as LevelIndex,
      level: score.level,
      levelValue: score.levelValue,
      songType: score.songType as Score['songType'],
      achievements: score.achievements,
      rate: score.rate as Score['rate'],
      fcType: score.fcType as Score['fcType'],
      fsType: score.fsType as Score['fsType'],
      dxScore: score.dxScore,
      dxRating: score.dxRating,
      dxScoreDetail: score.dxScoreDetail ?? undefined,
      playDate: score.playDate,
    }
    setEditingScore(mapped)
    setShowScoreForm(true)
  }

  // ---- Render ----
  return (
    <div className="max-w-3xl">
      <RankPreviewDialog
        open={rankPreview !== null}
        onClose={() => setRankPreview(null)}
        levelValue={rankPreview?.levelValue ?? 0}
        metric={rankPreview?.metric ?? 'sss'}
        currentRate={rankPreview?.rate ?? 0}
      />
      {/* Back link */}
      <button
        onClick={() => navigate('/songs')}
        className="text-sm text-text-secondary hover:text-primary mb-4 flex items-center gap-1 cursor-pointer"
      >
        ← 返回曲目列表
      </button>

      {/* Basic info */}
      <div className="bg-surface border border-border rounded-lg p-4 sm:p-4 sm:p-5 mb-4">
        <div className="flex gap-3 sm:gap-5">
          {/* Cover：缩略图占位 + 原图淡入，加载期间不留空白，且主图仍是原图 */}
          <div className="relative w-20 h-20 sm:w-32 sm:h-32 rounded-lg overflow-hidden shrink-0 bg-bg-gray">
            <img
              src={getCoverUrl(song.id, 'thumb')}
              alt=""
              aria-hidden
              className="absolute inset-0 w-full h-full object-cover blur-[1px] scale-105"
            />
            <img
              src={song.imageUrl}
              alt={song.title}
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${coverLoaded ? 'opacity-100' : 'opacity-0'}`}
              onLoad={() => setCoverLoaded(true)}
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none'
              }}
            />
          </div>

          <div className="flex flex-col gap-1 min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-semibold text-text m-0">{song.title}</h2>
            <p className="text-xs sm:text-sm text-text-secondary truncate">{song.artist}</p>
            <div className="flex gap-2 sm:gap-3 mt-0.5 text-xs text-text-secondary flex-wrap">
              <span>BPM: <strong className="text-text">{song.bpm}</strong></span>
              <span>版本: <strong className="text-text">{formatVersionLabel(song.from, song.version, chartStats?.installYear)}</strong></span>
              <span className="hidden sm:inline">分类: <strong className="text-text">{song.genre}</strong></span>
            </div>
            {aliases.length > 0 && (
              <div className="mt-1.5 pt-1.5 border-t border-border/30">
                <div className="flex flex-wrap gap-1">
                  <span className="text-xs text-text-secondary shrink-0 leading-5">别名：</span>
                  {(showAllAliases ? aliases : aliases.slice(0, 6)).map((a, i) => (
                    <span key={i} className="px-1.5 py-0.5 rounded text-xs bg-primary/5 text-text-secondary whitespace-nowrap">
                      {a}
                    </span>
                  ))}
                  {aliases.length > 6 && (
                    <button
                      onClick={() => setShowAllAliases(!showAllAliases)}
                      className="inline-flex items-center gap-0.5 text-xs text-primary hover:underline cursor-pointer bg-transparent border-none"
                    >
                      {showAllAliases ? <><ChevronUp size={12} />收起</> : <><ChevronDown size={12} />等{aliases.length}个</>}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Difficulty tabs + paired song toggle */}
        <div className="flex items-center gap-2 mt-4">
          <div className="flex gap-1 flex-wrap flex-1">
            {allDiffs.map((diff) => {
              const idx = diff.levelIndex as LevelIndex
              const colors = LEVEL_INDEX_MAP[idx]
              const isSelected = selectedLevel === idx
              return (
                <button
                  key={idx}
                  onClick={() => setSelectedLevel(idx)}
                  className="px-2 sm:px-3 py-1 sm:py-1.5 rounded text-[11px] sm:text-xs font-medium transition-colors cursor-pointer border-none"
                  style={{
                    backgroundColor: isSelected ? colors.badgeBg : 'transparent',
                    color: isSelected ? colors.badgeFg : colors.color,
                    border: isSelected ? '1px solid transparent' : `1px solid ${colors.color}40`,
                  }}
                >
                  {LEVEL_LABELS[idx]} {diff.level}
                </button>
              )
            })}
          </div>
          {pairedSong && (
            <button
              onClick={() => navigate(`/songs/${pairedSong.id}`)}
              className="px-2 py-1 rounded-md text-xs font-medium cursor-pointer border border-border
                         bg-surface text-text-secondary hover:border-primary hover:text-primary transition-colors shrink-0"
            >
              {pairedSong.difficulties.standard.length > 0 ? '标' : 'DX'} 版
            </button>
          )}
        </div>
      </div>

      {/* Chart info */}
      {currentDiff && (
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
                {historySeries.currentDiffers && levelPoints && currentDiff && (
                  <p className="text-[11px] text-text-tertiary">
                    {levelPoints[levelPoints.length - 1][0]} 快照 {levelPoints[levelPoints.length - 1][1]}，当前 {currentDiff.levelValue}（快照可能滞后）
                  </p>
                )}
              </div>
            )}

            {chartStats?.fitDiff != null && (
              <div className="sm:col-span-2">
                {(() => {
                  const official = currentDiff.levelValue
                  const color = (v: number) => {
                    const d = official - v
                    if (d >= 0.3) return 'text-success'
                    if (d <= -0.3) return 'text-error'
                    return 'text-primary'
                  }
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
                        <strong className={`text-base tabular-nums ${color(chartStats.fitDiff)}`}>
                          {chartStats.fitDiff.toFixed(2)}
                        </strong>
                        <span className="text-[11px] text-text-tertiary">SSS+</span>
                        {sssFit != null && (
                          <>
                            <strong className={`text-base tabular-nums ml-1 ${color(sssFit)}`}>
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
                              （{chartStats.installYear} {chartStats.installYearInferred ? '推断实装年校正' : '实装校正'}）
                            </div>
                          )}
                          {sssCorr && (
                            <div>
                              SSS：自算 {sssFitRaw!.toFixed(2)}
                              {sssFit! >= sssFitRaw! ? ' + ' : ' − '}
                              {Math.abs(sssFit! - sssFitRaw!).toFixed(2)}
                              （{chartStats.installYear} {chartStats.installYearInferred ? '推断实装年校正' : '实装校正'}）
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
                  {(song?.version ?? 0) > 0 && (song?.version ?? 0) <= EARLY_VERSION_MAX && (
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
                              className="py-1 px-2 text-right tabular-nums font-medium text-text"
                              style={r.fit != null && currentDiff
                                ? { color: fitDeviationColor(r.fit, currentDiff.levelValue) }
                                : undefined}
                            >
                              {r.fit == null
                                ? <span className="text-text-tertiary">—</span>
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
      )}

      {/* 全服水平（原全服达成分布）*/}
      {chartStats ? (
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
              onRankClick={currentDiff ? () => setRankPreview({ metric: 'sss', levelValue: currentDiff.levelValue, rate: chartStats.sssRate }) : undefined}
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
              rank={currentDiff ? getRateRank(currentDiff.levelValue, 'sssPlus', chartStats.sssPlusRate) : null}
              onRankClick={currentDiff ? () => setRankPreview({ metric: 'sssPlus', levelValue: currentDiff.levelValue, rate: chartStats.sssPlusRate }) : undefined}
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
              onRankClick={currentDiff ? () => setRankPreview({ metric: 'ap', levelValue: currentDiff.levelValue, rate: chartStats.apRate }) : undefined}
            />
          </div>

        </div>
      ) : statsLoaded ? (
        <div className="bg-surface border border-border rounded-lg p-4 sm:p-5 mb-4">
          <h3 className="text-sm font-semibold text-text mb-2">全服达成分布</h3>
          <p className="text-xs text-text-tertiary">统计数据暂不可用，请稍后重试</p>
        </div>
      ) : null}

      {/* DX Rating reference */}
      {ratingTable && (
        <div className="bg-surface border border-border rounded-lg p-4 sm:p-5 mb-4">
          <h3 className="text-sm font-semibold text-text mb-3">DX Rating 对照</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-text-secondary">
                  <th className="text-left py-1 pr-3 font-medium">达成率</th>
                  <th className="text-right px-2 font-medium text-success">AP</th>
                  {ratingRefs.map((r) => (
                    <th key={r} className="text-right px-2 font-medium">{r}%</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-1 text-text-secondary">Rating</td>
                  <td className="text-right px-2 tabular-nums font-medium text-success">{ratingTable.apRating}</td>
                  {ratingTable.ratings.map((v, i) => (
                    <td key={i} className="text-right px-2 tabular-nums font-medium">
                      {v}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Scores module */}
      <div className="bg-surface border border-border rounded-lg p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-text m-0">我的成绩</h3>
          <button
            onClick={() => { setEditingScore(undefined); setShowScoreForm(true) }}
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
              {songScores.map((score: ScoreRecord) => (
                <ScoreRow key={score.id} score={score} allDiffs={allDiffs} onEdit={() => handleEdit(score)} onDelete={() => score.id && handleDelete(score.id)} />
              ))}
            </div>

            {/* Mobile cards */}
            <div className="sm:hidden space-y-2">
              {songScores.map((score: ScoreRecord) => (
                <ScoreMobileCard key={score.id} score={score} allDiffs={allDiffs} onEdit={() => handleEdit(score)} onDelete={() => score.id && handleDelete(score.id)} />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Score form modal */}
      {showScoreForm && (
        <ScoreForm
          song={song}
          defaultLevelIndex={selectedLevel}
          existingScore={editingScore}
          onClose={() => setShowScoreForm(false)}
        />
      )}
    </div>
  )
}

/** Column header row — matches ScoreRow column widths for alignment */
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
          <GradeBadge rate={score.rate as import('@/types').RateType} />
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
        <GradeBadge rate={score.rate as import('@/types').RateType} />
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

// ---- 全服达成分布子组件 ----

/** 灰化边界（百分点）—— 基于 chart_stats 5,286 首谱面真实分布统计 */
const GRAY_ZONES: Record<string, number> = {
  'SSS 率': 2.0,
  'SSS+ 率': 2.0,
  'AP 率': 0.3,
}
/** 标签着色（用户确认的配色体系） */
const LABEL_STYLES: Record<string, React.CSSProperties> = {
  'SSS 率': {
    background: 'linear-gradient(90deg, #FFD700, #FF6B6B, #FF69B4, #FFD700)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    fontWeight: 600,
  },
  'SSS+ 率': {
    background: 'linear-gradient(90deg, #FFD700, #FF6B6B, #FF69B4, #FFD700)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    fontWeight: 600,
  },
  'AP 率': {
    color: '#F97316',
    fontWeight: 600,
  },
}

function getDiffColor(diff: number, label: string): string {
  const grayZone = (GRAY_ZONES[label] ?? 2.0) / 100
  if (Math.abs(diff) < grayZone) return '#9CA3AF'
  return diff >= 0 ? '#22c55e' : '#ef4444'
}

function diffSign(d: number): string {
  return d >= 0 ? `+${(d * 100).toFixed(1)}` : (d * 100).toFixed(1)
}

/** 差值 → 定性描述，避免让用户自己解读正负号 */
function diffWord(d: number): string {
  const abs = Math.abs(d) * 100
  if (abs < 1) return '基本持平'
  const dir = d >= 0 ? '容易' : '偏难'
  if (abs < 3) return `略${dir}`
  if (abs < 6) return `明显${dir}`
  return `显著${dir}`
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
