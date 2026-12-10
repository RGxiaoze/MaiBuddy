// ============================================================
// SongResultList — 曲目结果列表（含分页）
//
// 检索页与统计页共用。行内包含曲绘、难度徽章、标/DX 配对跳转。
// ============================================================

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Music } from 'lucide-react'
import Pagination from './Pagination'
import { useSongStore } from '@/store/songStore'
import { LEVEL_INDEX_MAP, LEVEL_BADGE_CLASS, getCoverUrl } from '@/data/constants'
import { getVersionDisplay } from '@/data/versions'
import type { LevelIndex, Song } from '@/types'

const DEFAULT_PAGE_SIZE = 30

interface SongResultListProps {
  songs: Song[]
  pageSize?: number
  /** 列表为空时的提示文案 */
  emptyText?: string
  /**
   * 是否在难度徽章旁显示实际定数。
   * 默认关闭：每首歌最多 5 个难度，常显定数会让行内信息过密；
   * 由调用方按「当前是否在用定数相关筛选」决定。
   */
  showLevelValue?: boolean
  /**
   * 命中难度高亮：songId → 命中的难度索引集合。
   * 仅当勾选「谱师」字段并与难度筛选联动时有值。
   */
  highlightLevels?: Map<number, Set<number>>
  /**
   * 提供后启用「离开再回来保持浏览位置」：
   * 页码由外部持有（组件重新挂载不会归零），滚动位置记在 sessionStorage。
   * 不提供时行为与以前完全一致 —— 统计页的钻取列表就不需要这个。
   * `onPageChange` 需传稳定引用（zustand action 天然稳定）。
   */
  resume?: {
    /** 当前页码（0-based） */
    page: number
    onPageChange: (page: number) => void
    /** sessionStorage 键，用于暂存滚动位置 */
    scrollKey: string
  }
}

/** 读取并清除暂存的滚动位置；不可用（隐私模式等）时返回 null */
function takeScrollY(key: string): number | null {
  try {
    const raw = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    if (raw == null) return null
    const y = Number(raw)
    return Number.isFinite(y) ? y : null
  } catch {
    return null
  }
}

export default function SongResultList({
  songs,
  pageSize = DEFAULT_PAGE_SIZE,
  emptyText = '未找到匹配曲目',
  showLevelValue = false,
  highlightLevels,
  resume,
}: SongResultListProps) {
  const navigate = useNavigate()
  const allSongs = useSongStore((s) => s.songs)
  const [innerPage, setInnerPage] = useState(0)

  // 拆成基本值再使用：resume 对象字面量每次渲染都是新引用，不能作为依赖
  const resumePage = resume?.page
  const resumePageChange = resume?.onPageChange
  const resumeScrollKey = resume?.scrollKey
  const page = resumePage ?? innerPage

  // 筛选/排序结果变化后回到第一页。
  // 用「结果数组是否换过」判断，而不是用挂载标记 —— StrictMode 在开发环境
  // 会把 effect 重放一次，挂载标记那次重放会把刚恢复的页码打回第 1 页。
  const initialSongsRef = useRef(songs)
  useEffect(() => {
    if (songs === initialSongsRef.current) return
    setInnerPage(0)
    resumePageChange?.(0)
  }, [songs, resumePageChange])

  // 回到本页时恢复滚动位置。StrictMode 会重放 effect，
  // 所以只读取一次（读取即清除），后面重放复用 ref 里的值。
  const restoredScrollRef = useRef<number | null | undefined>(undefined)
  useEffect(() => {
    if (!resumeScrollKey) return
    if (restoredScrollRef.current === undefined) {
      restoredScrollRef.current = takeScrollY(resumeScrollKey)
    }
    const y = restoredScrollRef.current
    if (y == null || y <= 0) return
    // 等这一帧把对应页的行渲染出来再滚，否则目标高度还不存在
    const id = requestAnimationFrame(() => window.scrollTo(0, y))
    return () => cancelAnimationFrame(id)
  }, [resumeScrollKey])

  const totalPages = Math.max(1, Math.ceil(songs.length / pageSize))
  const pagedSongs = useMemo(
    () => songs.slice(page * pageSize, (page + 1) * pageSize),
    [songs, page, pageSize],
  )

  // 标 / DX 是同一首曲的两个独立条目（DX 条目 ID = 基础 + 10000）
  const pairMap = useMemo(() => {
    const map = new Map<string, { standard?: Song; dx?: Song }>()
    for (const s of allSongs) {
      const key = `${s.title}|${s.artist}|${s.bpm}`
      const entry = map.get(key) || {}
      if (s.difficulties.standard.length > 0) entry.standard = s
      if (s.difficulties.dx.length > 0) entry.dx = s
      map.set(key, entry)
    }
    return map
  }, [allSongs])

  const rows = useMemo(() => {
    return pagedSongs.map((song) => {
      const key = `${song.title}|${song.artist}|${song.bpm}`
      const pair = pairMap.get(key)
      const hasPair = pair && pair.standard && pair.dx

      const levelLabels: { idx: LevelIndex; label: string; levelValue: number; badgeBg: string; badgeFg: string }[] = []
      for (const d of [...song.difficulties.standard, ...song.difficulties.dx]) {
        if (d.level && d.level !== '0') {
          const colors = LEVEL_INDEX_MAP[d.levelIndex]
          if (colors) levelLabels.push({ idx: d.levelIndex, label: d.level, levelValue: d.levelValue, badgeBg: colors.badgeBg, badgeFg: colors.badgeFg })
        }
      }
      levelLabels.sort((a, b) => a.idx - b.idx)

      return { song, levelLabels, hasPair: !!hasPair, pair }
    })
  }, [pagedSongs, pairMap])

  const handlePageChange = (p: number) => {
    if (resume) resume.onPageChange(p)
    else setInnerPage(p)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  /** 进详情页前记住当前滚动位置，返回时由上面的 effect 恢复 */
  const openSong = (id: number, diff?: number) => {
    if (resumeScrollKey) {
      try {
        sessionStorage.setItem(resumeScrollKey, String(window.scrollY))
      } catch {
        // 隐私模式 / 存储被禁用时放弃记忆，不影响跳转
      }
    }
    navigate(`/songs/${id}${diff != null ? `?diff=${diff}` : ''}`)
  }

  return (
    <>
      {/* 列表上方也放一份翻页：一页 30 首时滑到底再翻页太费劲 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p className="text-xs text-text-secondary">
          共 {songs.length} 首曲目
          {songs.length > pageSize && ` · 第 ${page + 1}/${totalPages} 页`}
        </p>
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={handlePageChange}
          className="mt-0"
        />
      </div>

      {songs.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-text-secondary">
          <Music size={28} className="text-text-tertiary" />
          <p className="text-sm">{emptyText}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            {rows.map(({ song, levelLabels, hasPair, pair }) => (
              <button
                key={song.id}
                onClick={() => openSong(song.id)}
                className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-3 rounded-lg bg-surface border border-border/50
                           shadow-sm hover:border-primary hover:shadow-md transition-all text-left cursor-pointer w-full"
              >
                <div className="flex items-center gap-3 sm:gap-4">
                  <img
                    src={getCoverUrl(song.id, 'thumb')}
                    alt={song.title}
                    className="w-12 h-12 rounded object-cover shrink-0 bg-bg-gray"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      // 缩略图缺失（宴会场等无曲绘的曲目）先回退原图，再失败才用占位符
                      const img = e.target as HTMLImageElement
                      if (img.dataset.fallback !== '1') {
                        img.dataset.fallback = '1'
                        img.src = getCoverUrl(song.id, 'full')
                        return
                      }
                      img.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect fill="%23EBEEF3" width="48" height="48"/><text x="24" y="28" text-anchor="middle" fill="%23999" font-size="14">♪</text></svg>'
                    }}
                  />
                  <div className="sm:hidden flex-1 min-w-0">
                    <div className="font-medium text-sm text-text truncate">{song.title}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {levelLabels.map(({ idx, label, levelValue, badgeBg, badgeFg }) => {
                        const hit = highlightLevels?.get(song.id)?.has(idx) ?? false
                        return (
                          <span key={idx} className="inline-flex items-center gap-0.5">
                            <span
                              onClick={(e) => { e.stopPropagation(); openSong(song.id, idx) }}
                              title={`查看 ${label} 难度详情`}
                              className={`${LEVEL_BADGE_CLASS} py-0.5 rounded text-xs font-medium leading-tight cursor-pointer hover:brightness-110 ${hit ? 'ring-2 ring-accent ring-offset-1' : ''}`}
                              style={{ backgroundColor: badgeBg, color: badgeFg }}
                            >
                              {label}
                            </span>
                            {showLevelValue && levelValue > 0 && (
                              <span className="text-xs text-text-tertiary tabular-nums">{levelValue.toFixed(1)}</span>
                            )}
                          </span>
                        )
                      })}
                      {song.difficulties.standard.length > 0 && (
                        <span
                          className={`px-1 py-0.5 rounded text-xs leading-tight border border-border/50 shrink-0
                            ${hasPair ? 'cursor-pointer hover:border-primary' : 'text-text-tertiary bg-surface-light'}`}
                          onClick={(e) => { if (hasPair && pair?.standard) { e.stopPropagation(); openSong(pair.standard.id) } }}
                        >标</span>
                      )}
                      {song.difficulties.dx.length > 0 && (
                        <span
                          className={`px-1 py-0.5 rounded text-xs leading-tight shrink-0
                            ${hasPair ? 'cursor-pointer hover:bg-primary/20' : 'text-primary bg-primary/10'}`}
                          onClick={(e) => { if (hasPair && pair?.dx) { e.stopPropagation(); openSong(pair.dx.id) } }}
                        >DX</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="hidden sm:block flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-sm text-text truncate">{song.title}</span>
                    {song.difficulties.standard.length > 0 && (
                      <span
                        className={`px-1 py-0.5 rounded text-xs leading-tight border border-border/50 shrink-0
                          ${hasPair ? 'cursor-pointer hover:border-primary' : 'text-text-tertiary bg-surface-light'}`}
                        onClick={(e) => { if (hasPair && pair?.standard) { e.stopPropagation(); navigate('/songs/' + pair.standard.id) } }}
                      >标</span>
                    )}
                    {song.difficulties.dx.length > 0 && (
                      <span
                        className={`px-1 py-0.5 rounded text-xs leading-tight shrink-0
                          ${hasPair ? 'cursor-pointer hover:bg-primary/20' : 'text-primary bg-primary/10'}`}
                        onClick={(e) => { if (hasPair && pair?.dx) { e.stopPropagation(); navigate('/songs/' + pair.dx.id) } }}
                      >DX</span>
                    )}
                  </div>
                  <div className="text-xs text-text-secondary truncate">{song.artist}</div>
                </div>

                <div className="sm:hidden flex items-center gap-2 text-xs text-text-secondary pt-0.5">
                  <span className="truncate">{song.artist}</span>
                  <span className="text-text-tertiary">|</span>
                  <span className="tabular-nums shrink-0">BPM {song.bpm}</span>
                  <span className="text-text-tertiary">|</span>
                  <span className="truncate shrink-0">{getVersionDisplay(song.from)}</span>
                </div>

                <div className="hidden sm:flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  <div className="flex gap-1">
                    {levelLabels.map(({ idx, label, levelValue, badgeBg, badgeFg }) => {
                      const hit = highlightLevels?.get(song.id)?.has(idx) ?? false
                      return (
                        <span key={idx} className="inline-flex items-center gap-0.5">
                          <span
                            onClick={(e) => { e.stopPropagation(); openSong(song.id, idx) }}
                            title={`查看 ${label} 难度详情`}
                            className={`${LEVEL_BADGE_CLASS} py-0.5 rounded text-[11px] font-medium leading-tight cursor-pointer hover:brightness-110 ${hit ? 'ring-2 ring-accent ring-offset-1' : ''}`}
                            style={{ backgroundColor: badgeBg, color: badgeFg }}
                          >
                            {label}
                          </span>
                          {showLevelValue && levelValue > 0 && (
                            <span className="text-xs text-text-tertiary tabular-nums">{levelValue.toFixed(1)}</span>
                          )}
                        </span>
                      )
                    })}
                  </div>
                  <span className="text-xs text-text-secondary tabular-nums w-14 text-right">{song.bpm}</span>
                  <span className="text-xs text-text-tertiary w-16 text-right">{song.from}</span>
                </div>
              </button>
            ))}
          </div>

          <Pagination currentPage={page} totalPages={totalPages} onPageChange={handlePageChange} />
        </>
      )}
    </>
  )
}
