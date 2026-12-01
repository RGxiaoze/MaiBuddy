// ============================================================
// 落雪曲库：实装日期补齐
//
// 水鱼 `music_data` 虽然带 release_date 字段，但**全库都是空字符串**，
// 无法用于「实装日期」排序。落雪的公共曲库接口提供真实日期，
// 无需鉴权、支持跨域，因此在这里补一层。
//
// 落雪的日期是**谱面级**的：同一首歌的标准谱面与 DX 谱面实装日期可以
// 相差数年（例如 2019 年实装、2023 年才追加 DX 谱面）。而本曲库把两种
// 谱面拆成两条独立记录，所以必须按记录自身的谱面类型取日期。
// ============================================================

import type { Song } from '@/types'

const API_BASE = 'https://maimai.lxns.net/api/v0'
const TIMEOUT_MS = 15_000

interface LxnsDifficultyLite {
  release_date?: string
}

interface LxnsSongLite {
  id: number
  difficulties?: {
    standard?: LxnsDifficultyLite[]
    dx?: LxnsDifficultyLite[]
  }
}

/** 一首歌在两种谱面类型下各自的实装日期（任一侧可能缺失） */
export interface LxnsReleaseDates {
  standard?: string
  dx?: string
}

/** 取某一类谱面里最早的一天 */
function pickTypeDate(charts?: LxnsDifficultyLite[]): string | undefined {
  const candidates = (charts ?? [])
    .map((d) => d.release_date)
    .filter((d): d is string => Boolean(d))
  if (candidates.length === 0) return undefined
  return candidates.reduce((a, b) => (a < b ? a : b))
}

/**
 * 拉取落雪曲库的实装日期。
 * 失败时抛错，由调用方决定是否降级（排序仍可用，只是没有日期）。
 */
export async function fetchLxnsReleaseDates(): Promise<Map<number, LxnsReleaseDates>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${API_BASE}/maimai/song/list?notes=false`, { signal: controller.signal })
    if (!res.ok) throw new Error(`曲库接口返回 HTTP ${res.status}`)
    const body = await res.json() as { songs?: LxnsSongLite[] }

    const dates = new Map<number, LxnsReleaseDates>()
    for (const song of body.songs ?? []) {
      if (typeof song?.id !== 'number') continue
      const entry: LxnsReleaseDates = {
        standard: pickTypeDate(song.difficulties?.standard),
        dx: pickTypeDate(song.difficulties?.dx),
      }
      if (entry.standard || entry.dx) dates.set(song.id, entry)
    }
    return dates
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 把实装日期合并进本地曲库（不修改入参）。
 *
 * 落雪用「基础 ID」，而本曲库中 DX 谱面是独立条目（ID = 基础 + 10000），
 * 因此先换算回基础 ID，再按条目自身的谱面类型取对应日期。已有日期的不覆盖。
 */
export function withLxnsReleaseDates(songs: Song[], dates: Map<number, LxnsReleaseDates>): Song[] {
  if (dates.size === 0) return songs
  const baseIdOf = (id: number) => (id >= 10000 && id < 100000 ? id - 10000 : id)

  return songs.map((song) => {
    if (song.releaseDate) return song
    const entry = dates.get(baseIdOf(song.id))
    if (!entry) return song
    // 条目里有 DX 谱面就是 DX 条目；两种都为空（如宴会场）按标准处理
    const date = song.difficulties.dx.length > 0 ? entry.dx : entry.standard
    return date ? { ...song, releaseDate: date } : song
  })
}
