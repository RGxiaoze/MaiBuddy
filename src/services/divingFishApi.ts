// ============================================================
// Diving-Fish API service (primary data source)
// ============================================================

import type { DfChartInfo, DfMusic, Song } from '@/types'
import { getCoverUrl } from '@/data/constants'
import { toInternalSongs, toInternalDfScore } from './adapter'
import type { DfScore } from './adapter'

const API_BASE = import.meta.env.DEV
  ? '/api/maimaidxprober'
  : 'https://www.diving-fish.com/api/maimaidxprober'
const TIMEOUT_MS = 10_000

/**
 * 把水鱼返回的 HTTP 状态码翻译成玩家看得懂的话。
 *
 * 多数错误水鱼用「200 + 业务字段」表示，但玩家不存在、关闭查询、限流等
 * 仍会走真实状态码。直接抛「请求失败：HTTP 400」对用户没有任何信息量。
 */
export function describeDfHttpError(status: number): string {
  if (status === 400) return '查不到这个玩家，请检查用户名或好友代码是否正确'
  if (status === 401) return '登录凭据无效或已过期，请重新登录后再试'
  if (status === 403) return '该玩家关闭了成绩查询，无法查询'
  if (status === 404) return '玩家不存在，请检查用户名或好友代码'
  if (status === 429) return '查询过于频繁，请稍后再试'
  if (status >= 500) return '水鱼服务器暂时不可用，请稍后重试'
  return `Diving-Fish 返回了意外状态码 ${status}，请稍后重试`
}

// ---- Internal helpers ----

interface FetchOptions {
  /**
   * 非 2xx 时是否直接抛错，默认 true。
   * 需要按状态码给出不同文案的调用方传 false，自行翻译。
   */
  throwOnHttpError?: boolean
}

async function fetchWithTimeout(
  url: string,
  options?: RequestInit,
  opts?: FetchOptions,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const res = await fetch(url, { signal: controller.signal, ...options })
    if (!res.ok && (opts?.throwOnHttpError ?? true)) {
      throw new Error(`Diving-Fish API 请求失败：HTTP ${res.status}`)
    }
    return res
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('请求超时：Diving-Fish API 无响应，请检查网络连接')
    }
    if (err instanceof TypeError) {
      throw new Error('网络错误：无法连接到 Diving-Fish API，请检查网络')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// ---- Public API ----

/**
 * Fetch all song metadata.
 * Returns internal Song[] format.
 *
 * 逐首容错：单首曲子的数据畸形只跳过该曲，不会让整个曲库加载失败。
 */
export async function fetchMusicData(): Promise<Song[]> {
  const res = await fetchWithTimeout(`${API_BASE}/music_data`)
  const data: DfMusic[] = await res.json()
  if (!Array.isArray(data)) {
    throw new Error('曲库数据格式异常：期望数组')
  }

  const { songs, failedIds } = toInternalSongs(data, getCoverUrl)
  if (failedIds.length > 0) {
    console.warn(`[fetchMusicData] ${failedIds.length} 首曲目解析失败已跳过：${failedIds.join(', ')}`)
  }
  return songs
}

/**
 * Fetch player B50 scores by username or friend code.
 * Returns parsed B50 result with pre-computed ratings.
 */
export async function fetchPlayerScores(username: string): Promise<{ best35: DfScore[]; best15: DfScore[]; rating: number }> {
  const res = await fetchWithTimeout(`${API_BASE}/query/player`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, b50: true }),
  }, { throwOnHttpError: false })

  if (!res.ok) throw new Error(describeDfHttpError(res.status))

  const data = await res.json()

  // Diving-Fish returns HTTP 200 even for errors, with {"message": "..."}
  if (!data.charts) {
    throw new Error(data.message || '玩家不存在或无 B50 数据')
  }

  return {
    best35: data.charts.sd.map(toInternalDfScore),
    best15: data.charts.dx.map(toInternalDfScore),
    rating: data.rating,
  }
}

// ---- Full score import ----

/**
 * Login to Diving-Fish with username/password.
 * Browser automatically stores the JWT cookie via Vite proxy cookieDomainRewrite.
 * After login, call generateImportToken() to get the Import-Token.
 */
export async function loginToProber(username: string, password: string): Promise<void> {
  await fetchWithTimeout(`${API_BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  // JWT cookie is automatically stored by browser (proxy rewrites domain → localhost)
}

/**
 * Generate/retrieve Import-Token (requires prior login so JWT cookie is sent).
 * Returns the Import-Token string for use in fetchPlayerRecords.
 */
export async function generateImportToken(): Promise<string> {
  const res = await fetchWithTimeout(`${API_BASE}/player/import_token`, {
    method: 'PUT',
  })
  const data = await res.json()

  if (!data.token) {
    throw new Error(data.message || '获取 Import-Token 失败')
  }

  return data.token
}

/**
 * Fetch ALL player scores (every song × every difficulty).
 * Requires Import-Token header — user generates this on Diving-Fish profile page.
 */
export async function fetchPlayerRecords(importToken: string): Promise<{
  records: DfScore[]
  rating: number
  additionalRating: number
  nickname: string
  username: string
}> {
  const res = await fetchWithTimeout(`${API_BASE}/player/records`, {
    method: 'GET',
    headers: { 'Import-Token': importToken },
  }, { throwOnHttpError: false })

  if (res.status === 401 || res.status === 403) {
    throw new Error('Import-Token 无效或已过期，请到水鱼个人页面重新获取')
  }
  if (!res.ok) throw new Error(describeDfHttpError(res.status))

  const data = await res.json()

  // Token invalid or expired (server may return 200 with error for some edge cases)
  if (!data.records || !Array.isArray(data.records)) {
    throw new Error(data.message || 'Import-Token 无效或已过期')
  }

  return {
    records: (data.records as DfChartInfo[]).map(toInternalDfScore),
    rating: data.rating ?? 0,
    additionalRating: data.additional_rating ?? 0,
    nickname: data.nickname || data.username || '',
    username: data.username || '',
  }
}

/**
 * 读取当前授权用户的完整成绩（OAuth 版）。
 *
 * 与 Import-Token 版打同一个端点，区别只在凭据：
 * OAuth 用 `Authorization: Bearer`，查询对象由令牌本身决定，不再传 username。
 */
export async function fetchPlayerRecordsOAuth(accessToken: string): Promise<{
  records: DfScore[]
  rating: number
  additionalRating: number
  nickname: string
  username: string
}> {
  const res = await fetchWithTimeout(`${API_BASE}/player/records`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  }, { throwOnHttpError: false })

  if (res.status === 401 || res.status === 403) {
    throw new Error('授权已失效或未获得成绩读取权限，请重新授权')
  }
  if (!res.ok) throw new Error(describeDfHttpError(res.status))

  const data = await res.json()
  if (!data.records || !Array.isArray(data.records)) {
    throw new Error(data.message || '读取成绩失败')
  }

  return {
    records: (data.records as DfChartInfo[]).map(toInternalDfScore),
    rating: data.rating ?? 0,
    additionalRating: data.additional_rating ?? 0,
    nickname: data.nickname || data.username || '',
    username: data.username || '',
  }
}

// ---- Chart stats types ----

export interface ChartStatEntry {
  cnt: number
  diff: string  // 官标难度字符串，如 "14+"、"12"
  fit_diff: number
  avg: number
  avg_dx: number
  std_dev: number
  dist: number[]
  fc_dist: number[]
}

export interface DiffDataEntry {
  achievements: number
  dist: number[]
  fc_dist: number[]
}

export interface ChartStatsResponse {
  charts: Record<string, ChartStatEntry[]>
  diff_data: Record<string, DiffDataEntry>
}

// ---- Chart stats API ----

/** Fetch global chart statistics from Diving-Fish. No auth required. */
export async function fetchChartStats(): Promise<ChartStatsResponse> {
  const res = await fetchWithTimeout(`${API_BASE}/chart_stats`)
  const data = await res.json()

  if (!data.charts) {
    throw new Error('chart_stats 响应缺少 charts 字段')
  }

  return data as ChartStatsResponse
}
