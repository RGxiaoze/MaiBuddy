// ============================================================
// rateDisplay — 详情页里与「拟合定数偏离」相关的着色工具
//
// 从 SongDetail.tsx 搬出。率差着色（getDiffColor / diffSign / diffWord）
// 暂时留在 SongDetail，等 RateDiffCard 拆出时一并移入本文件。
// ============================================================

import type { CSSProperties } from 'react'
import { RATE_COLORS } from '@/data/constants'

/**
 * 拟合定数相对官标的偏离着色 —— 上方「拟合定数」一行与下方分档表格共用同一套规则。
 * 阈值 0.2：开发日志 2026-11-11 记「体感上 0.2 就是天差地别」，低于它视为同一难度。
 * 方向与率差相反 —— 定数越低越容易，所以偏低是绿、偏高是红。
 */
export function fitDeviationClass(fit: number, official: number): string {
  const delta = fit - official
  if (delta <= -0.2) return 'text-success'
  if (delta >= 0.2) return 'text-error'
  return 'text-text'
}

/**
 * 各档拟合定数的达成梯度文字色：评级沿用 RATE_COLORS，FC/AP 沿用成绩徽章配色。
 * SSS / SSS+ 走彩虹着色（与 GradeBadge 一致），银色白底对比度仅 1.9:1 不可读。
 */
export const TIER_TEXT_COLORS: Record<string, string> = {
  ss: RATE_COLORS.ss,
  ssp: RATE_COLORS.ssp,
  fc: '#4CAF50',
  ap: '#FF9800',
  app: '#F57C00',
}

/** SSS / SSS+ 的逐字颜色（与 GradeBadge 的 SSS_CHAR_COLORS 保持一致） */
export const TIER_RAINBOW = ['#FFD700', '#3B82F6', '#EF4444']
export const TIER_PLUS_COLOR = '#FFD700'

// ---- 达成率卡的率差着色（从 SongDetail 搬出） ----

/** 灰化边界（百分点）—— 基于 chart_stats 5,286 首谱面真实分布统计 */
export const GRAY_ZONES: Record<string, number> = {
  'SSS 率': 2.0,
  'SSS+ 率': 2.0,
  'AP 率': 0.3,
}

/** 标签着色（用户确认的配色体系） */
export const LABEL_STYLES: Record<string, CSSProperties> = {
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

export function getDiffColor(diff: number, label: string): string {
  const grayZone = (GRAY_ZONES[label] ?? 2.0) / 100
  if (Math.abs(diff) < grayZone) return '#9CA3AF'
  return diff >= 0 ? '#22c55e' : '#ef4444'
}

export function diffSign(d: number): string {
  return d >= 0 ? `+${(d * 100).toFixed(1)}` : (d * 100).toFixed(1)
}

/** 差值 → 定性描述，避免让用户自己解读正负号 */
export function diffWord(d: number): string {
  const abs = Math.abs(d) * 100
  if (abs < 1) return '基本持平'
  const dir = d >= 0 ? '容易' : '偏难'
  if (abs < 3) return `略${dir}`
  if (abs < 6) return `明显${dir}`
  return `显著${dir}`
}
