// ============================================================
// 搜索字段限定相关的纯函数
//
// 与 songStore.getFilteredSongs 的语义保持一致：
// 勾选「谱师」时，谱师条件绑定到具体谱面；其余字段是曲目级。
// ============================================================

import type { Song, LevelIndex } from '@/types'
import type { SearchField } from '@/store/songStore'

/** 谱师名是否有效（排除无谱师占位与旧缓存未归一化的 '-'） */
function isValidDesigner(name: string | null | undefined): name is string {
  return !!name && name !== '未知' && name !== '-'
}

/** 某个谱面的谱师是否包含 token（大小写不敏感） */
function designerMatches(token: string, designer: string | null | undefined): boolean {
  if (!isValidDesigner(designer)) return false
  return designer.toLowerCase().includes(token.toLowerCase())
}

/**
 * 返回该曲目里「满足谱师搜索条件（可选叠加难度筛选）」的难度索引。
 *
 * 仅在勾选了「谱师」字段时才返回结果 —— 其余字段是曲目级条件，
 * 没有「命中哪个难度」的概念，列表不需要标注。
 *
 * @param selectedLevelIndexes 难度筛选（0-4）；为空表示不限难度
 */
export function getMatchedLevels(
  song: Song,
  searchQuery: string,
  searchFields: SearchField[],
  selectedLevelIndexes?: number[],
): LevelIndex[] {
  if (!searchFields.includes('designer')) return []

  const tokens = searchQuery.trim().split(/\s+/).filter((t) => t.length > 0)
  if (tokens.length === 0) return []

  const all = [...song.difficulties.standard, ...song.difficulties.dx]
  return all
    .filter((d) => !selectedLevelIndexes?.length || selectedLevelIndexes.includes(d.levelIndex))
    .filter((d) => tokens.every((t) => designerMatches(t, d.noteDesigner)))
    .map((d) => d.levelIndex)
}
