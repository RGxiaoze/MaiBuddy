// ============================================================
// Song detail page — info, chart, DX Rating, scores
// ============================================================

import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Search } from 'lucide-react'
import { useSongStore } from '@/store/songStore'
import { useScoreStore } from '@/store/scoreStore'
import { getCoverUrl } from '@/data/constants'
import type { ChartDifficulty, LevelIndex, Score } from '@/types'
import type { ScoreRecord } from '@/db/database'
import { computeRating } from '@/utils/rating'
import { sortScoresByLevel } from '@/utils/scoreSort'
import { getAliasesForSong, loadAliasData } from '@/data/aliases'
import { useBackgroundStore } from '@/store/backgroundStore'
import ScoreForm from '@/components/shared/ScoreForm'
import RankPreviewDialog from '@/components/shared/RankPreviewDialog'
import SongHeader from '@/components/song-detail/SongHeader'
import ChartInfoCard from '@/components/song-detail/ChartInfoCard'
import ChartDimsCard from '@/components/song-detail/ChartDimsCard'
import { loadFeatures, getChartFeaturesLevels, isFeaturesLoaded } from '@/services/featureService'
import RateDistribution from '@/components/song-detail/RateDistribution'
import ScoreList from '@/components/song-detail/ScoreList'
import { loadStats, getChartStats, getLevelAvg, getFitDiffAvg, getOfficialLevelAvg, getStdevLevel, computeSssFitDiff, computeSssFitDiffRaw, type RateMetric } from '@/services/statsService'
import type { LevelPoint } from '@/utils/levelHistory'
import { buildTierRows } from '@/utils/tierFit'
import { loadLevelHistory, getLevelPoints, getLevelHistoryYears } from '@/services/levelHistoryService'
import { getInstallYear } from '@/services/installYearService'
import { useScrollToTop } from '@/hooks/useScrollToTop'

export default function SongDetail() {
  const { songId } = useParams<{ songId: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  /**
   * 返回上一页而不是新开一页（navigate('/songs') 是 push）。
   *
   * 详情页可以从检索页、统计页钻取、推荐页、B50、五维分析等多处进入，
   * 用 push 会把「从哪来」丢掉，全都被送回检索页，历史栈也会变脏
   * （返回后按浏览器后退又回到详情页）。
   * 直接打开详情链接时 history.idx 为 0，没有可回退的上一页，此时兜底到检索页。
   */
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx
    if (typeof idx === 'number' && idx > 0) navigate(-1)
    else navigate('/songs')
  }

  /**
   * 从长列表滚着点进来时，路由本身不会重置滚动位置：详情页若继承了列表的
   * scrollY，一进来就停在中段甚至底部。按 songId 触发，标 / DX 配对跳转也回到顶部。
   * 返回列表时的位置还原由 SongResultList 自己负责。
   */
  useScrollToTop(songId)

  const { songs, loading, error, fetchSongs } = useSongStore()
  const { scores, fetchAllScores, loaded: scoresLoaded, deleteScore: deleteScoreAction } = useScoreStore()

  // 支持 ?diff=0..4 直接打开指定难度（排行/列表徽章跳转用），非法值或缺失时退回 MASTER。
  // 注意：参数缺失时 Number(null) 等于 0，会把默认难度误判成 BASIC，必须先判 null。
  const [selectedLevel, setSelectedLevel] = useState<LevelIndex>(() => {
    const raw = searchParams.get('diff')
    const num = raw == null ? NaN : Number(raw)
    return Number.isInteger(num) && num >= 0 && num <= 4 ? (num as LevelIndex) : 3
  })
  const [showScoreForm, setShowScoreForm] = useState(false)
  const [editingScore, setEditingScore] = useState<Score | undefined>(undefined)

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
  /** 排名预览弹窗：点三率卡的「同档第 N」打开 */
  const [rankPreview, setRankPreview] = useState<{ metric: RateMetric; levelValue: number; rate: number } | null>(null)

  // 定数变迁历史：数据文件很小（只存变化点），进页面就加载；
  // 折线图本身仍是按需渲染（展开才挂载 ECharts）。
  const [levelPoints, setLevelPoints] = useState<LevelPoint[] | null>(null)
  const [historyYears, setHistoryYears] = useState<number[]>([])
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

  // 五维特征（10 档）：特征数据按需加载
  const [featuresReady, setFeaturesReady] = useState(isFeaturesLoaded())
  useEffect(() => {
    if (!isFeaturesLoaded()) loadFeatures().then(() => setFeaturesReady(true)).catch(() => {})
  }, [])
  const dimLevels = useMemo(() => {
    if (!featuresReady || !song || !currentDiff) return null
    const isDx = !!(song.difficulties as any).dx
    return getChartFeaturesLevels(song.title, currentDiff.levelIndex, song.id, isDx)
  }, [featuresReady, song, currentDiff])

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

  /**
   * 曲目最早实装年 —— 全部难度里最早的一年。
   * 与当前难度的实装年对比，就能判断这个难度是不是后来追加的
   * （如 2019 实装、2025 补 Re:MASTER）。旧框曲没有数据，返回 null 不标注。
   */
  const earliestInstallYear = useMemo(() => {
    if (!statsLoaded || !song) return null
    const years = allDiffs
      .map((d) => getInstallYear(song.id, d.levelIndex))
      .filter((y): y is number => y != null)
    return years.length > 0 ? Math.min(...years) : null
    // allDiffs 每次渲染都是新数组，依赖落在曲目 id 与统计加载状态上
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsLoaded, song?.id])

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
      installYear: chartStats.installYear ?? null,
    })
  }, [chartStats, currentDiff, sssFit, officialLevelAvg])

  // 同上，但取校正前的原始值，供并列展示
  const sssFitRaw = useMemo(
    () => (chartStats && currentDiff
      ? computeSssFitDiffRaw(chartStats, officialLevelAvg, currentDiff.levelValue)
      : null),
    [chartStats, officialLevelAvg, currentDiff?.levelValue],
  )

  const stdDevLevel = chartStats && currentDiff
    ? getStdevLevel(chartStats.stdDev, currentDiff.levelValue)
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
          <button onClick={goBack} className="text-sm text-primary hover:underline cursor-pointer">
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
        onClick={goBack}
        className="text-sm text-text-secondary hover:text-primary mb-4 flex items-center gap-1 cursor-pointer"
      >
        ← 返回曲目列表
      </button>

      {/* Basic info + 难度切换（已拆到 SongHeader） */}
      <SongHeader
        song={song}
        installYear={chartStats?.installYear ?? null}
        earliestInstallYear={earliestInstallYear}
        aliases={aliases}
        allDiffs={allDiffs}
        selectedLevel={selectedLevel}
        onSelectLevel={setSelectedLevel}
        pairedSong={pairedSong ?? null}
      />

      {/* Chart info（已拆到 ChartInfoCard） */}
      {currentDiff && (
        <ChartInfoCard
          songId={song?.id ?? 0}
          currentDiff={currentDiff}
          selectedLevel={selectedLevel}
          chartStats={chartStats ?? null}
          sssFit={sssFit}
          sssFitRaw={sssFitRaw}
          levelPoints={levelPoints}
          historyYears={historyYears}
          tierRows={tierRows}
          songVersion={song?.version ?? 0}
        />
      )}

      {/* 五维特征（10 档数值） */}
      {dimLevels && <ChartDimsCard levels={dimLevels} />}

      {/* 全服水平（已拆到 RateDistribution） */}
      <RateDistribution
        chartStats={chartStats ?? null}
        statsLoaded={statsLoaded}
        songId={song?.id}
        currentDiff={currentDiff}
        officialLevelAvg={officialLevelAvg}
        levelAvg={levelAvg}
        fitDiffAvg={fitDiffAvg}
        stdDevLevel={stdDevLevel}
        onRankClick={setRankPreview}
      />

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

      {/* Scores module（已拆到 ScoreList） */}
      <ScoreList
        songScores={songScores}
        allDiffs={allDiffs}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onAdd={() => { setEditingScore(undefined); setShowScoreForm(true) }}
      />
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

