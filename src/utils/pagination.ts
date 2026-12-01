// ============================================================
// pagination — 分页相关的纯逻辑
//
// 从 Pagination 组件里抽出来单独放：组件文件只能导出组件
// （react-refresh/only-export-components），纯函数也便于直接测。
// ============================================================

/**
 * 把「跳至 __ 页」输入解析成 0-based 页码。
 * 非法输入（空、非数字、小数、小于 1）返回 null —— 保持当前页不改。
 * 超出上限钳到末页：输入 999 就理解为「去最后一页」。
 */
export function parseJumpPage(text: string, totalPages: number): number | null {
  const n = Number(text.trim())
  if (!Number.isInteger(n) || n < 1) return null
  return Math.min(n, totalPages) - 1
}
