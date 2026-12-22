// ============================================================
// SongHeader — 曲目详情页头部：封面、曲名、基本信息、别名、难度切换
//
// 从 SongDetail.tsx 原样搬出，行为不变。封面淡入（coverLoaded）与别名展开
// （showAllAliases）是纯展示状态，只服务于本组件，随之一并移入。
// ============================================================

import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { getCoverUrl, LEVEL_INDEX_MAP, LEVEL_LABELS } from '@/data/constants'
import { formatVersionLabel } from '@/data/versions'
import type { ChartDifficulty, LevelIndex, Song } from '@/types'

interface SongHeaderProps {
  song: Song
  /** 实装年；用于版本标签的精确显示，缺失时退回日服版本名 */
  installYear: number | null
  /** 曲目最早实装年（全部难度里的最小值）；用于判断当前难度是否后来追加 */
  earliestInstallYear: number | null
  aliases: string[]
  /** 该曲全部可玩难度（标准 + DX） */
  allDiffs: ChartDifficulty[]
  selectedLevel: LevelIndex
  onSelectLevel: (idx: LevelIndex) => void
  /** 同曲的另一版本（标准 ↔ DX），用于跳转 */
  pairedSong: Song | null
}

export default function SongHeader({
  song,
  installYear,
  earliestInstallYear,
  aliases,
  allDiffs,
  selectedLevel,
  onSelectLevel,
  pairedSong,
}: SongHeaderProps) {
  const navigate = useNavigate()
  // 记录已加载完成的曲目 id：切换曲目自然回到未加载；不能用 effect 重置，
  // 否则缓存命中的图片会在 onLoad 之后被重置回 false，永远停在 opacity-0。
  const [loadedCoverSongId, setLoadedCoverSongId] = useState<number | null>(null)
  const [showAllAliases, setShowAllAliases] = useState(false)

  // 当前难度是后来追加的：例如 2019 实装的曲目，2025 才补上 Re:MASTER。
  // 实装年只有「年」精度，同年不标注，避免误报。
  const addedLaterYear =
    installYear != null && earliestInstallYear != null && installYear > earliestInstallYear
      ? installYear
      : null

  return (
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
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${loadedCoverSongId === song.id ? 'opacity-100' : 'opacity-0'}`}
            onLoad={() => setLoadedCoverSongId(song.id)}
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
            <span>版本: <strong className="text-text">{formatVersionLabel(song.from, song.version, installYear)}</strong></span>
            {song.releaseDate && (
              <span>
                实装: <strong className="text-text">{song.releaseDate}</strong>
                {addedLaterYear != null && (
                  <span className="text-text-tertiary">{`（该难度 ${addedLaterYear} 年追加）`}</span>
                )}
              </span>
            )}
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
                onClick={() => onSelectLevel(idx)}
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
  )
}
