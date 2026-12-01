// ============================================================
// useScrollToTop — 进入页面时把窗口滚动拉回顶部
//
// 路由切换不会重置 scrollY：从一个滚动过的页面跳到另一个页面，
// 新页面会继承那个位置，于是直接停在中段甚至底部（页面比那个位置矮时被压到底）。
//
// 放在 useLayoutEffect 而不是 useEffect：要在首帧绘制之前就位，
// 否则会先画出旧位置再跳上去，看起来仍是闪一下。
//
// 只给「进入时应当从顶部开始」的页面用。检索页不能加 ——
// 它靠 SongResultList 的 resume 机制还原上次的浏览位置。
// ============================================================

import { useLayoutEffect } from 'react'

/**
 * @param dep 变化时重新回顶（例如详情页的 songId：标 / DX 配对跳转也回到顶部）
 */
export function useScrollToTop(dep?: unknown): void {
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [dep])
}
