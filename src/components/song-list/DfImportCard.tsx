// ============================================================
// DfImportCard — 导入弹窗里的「水鱼」卡片：OAuth 授权 + Import-Token 备用方式
//
// 从 SongList.tsx 原样搬出，行为不变。所有状态与回调仍由 SongList 持有，
// 这里只做展示与转发（ref 也通过 props 传入，用于展开折叠区时自动聚焦）。
// ============================================================

import type { RefObject } from 'react'

interface DfImportCardProps {
  onOAuthLogin: () => void
  hasOAuthProxy: () => boolean
  /** 折叠区元素，OAuth 不可达时由外部展开并聚焦输入框 */
  detailsRef: RefObject<HTMLDetailsElement | null>
  tokenInputRef: RefObject<HTMLInputElement | null>
  token: string
  onTokenChange: (token: string) => void
  onImport: (token: string) => void
  importing: boolean
  rememberToken: boolean
  onRememberChange: (next: boolean, token: string) => void
}

export default function DfImportCard({
  onOAuthLogin,
  hasOAuthProxy,
  detailsRef,
  tokenInputRef,
  token,
  onTokenChange,
  onImport,
  importing,
  rememberToken,
  onRememberChange,
}: DfImportCardProps) {
  return (
    <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 sm:p-4 mb-3">
      <div className="flex items-center gap-2 mb-2">
        <span className="px-1.5 py-0.5 rounded text-xs font-semibold bg-primary text-white">水鱼</span>
        <p className="text-xs text-text font-medium">通过水鱼账号授权，一步导入</p>
      </div>
      <button
        onClick={onOAuthLogin}
        className="w-full py-2 rounded-md text-sm font-semibold bg-primary text-white border-none cursor-pointer hover:bg-primary-dark transition-colors"
      >
        授权并导入
      </button>
      <p className="text-[11px] text-text-tertiary mt-2 leading-relaxed">
        在你自己的水鱼账号页面完成登录与授权，本站接触不到你的密码。
      </p>
      {hasOAuthProxy() && (
        <p className="text-xs text-text-tertiary mt-1">
          需代理环境：境内未翻墙时授权会失败，请展开下方 Import-Token 导入
        </p>
      )}

      {/* 同一张卡内提供备用方式：授权不可用时直接用 Import-Token */}
      <details ref={detailsRef} open={!import.meta.env.DEV} className="mt-3 pt-3 border-t border-primary/15 text-xs text-text-secondary">
        <summary className="hover:text-primary transition-colors select-none cursor-pointer">
          {import.meta.env.DEV ? '备用：使用 Import-Token 导入' : '无法授权？使用 Import-Token 导入'}
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-text-tertiary leading-relaxed">
            在 Diving-Fish 网站「编辑个人资料」中生成 Token 后粘贴到下方
          </p>
          <input
            ref={tokenInputRef}
            type="password"
            value={token}
            onChange={(e) => onTokenChange(e.target.value)}
            placeholder="粘贴 Import-Token"
            className="w-full px-3 py-2 rounded-md border border-border text-sm font-mono
                       focus:outline-none focus:border-primary bg-surface transition-colors"
          />
          <button
            onClick={() => onImport(token.trim())}
            disabled={importing || !token.trim()}
            className="w-full px-4 py-2.5 rounded-md bg-surface border border-border text-text-secondary text-sm font-medium
                       hover:border-primary hover:text-primary transition-all cursor-pointer
                       disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {importing ? '导入中...' : '用 Token 导入'}
          </button>
          <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary select-none">
            <input
              type="checkbox"
              checked={rememberToken}
              onChange={(e) => onRememberChange(e.target.checked, token)}
              className="w-3.5 h-3.5 rounded border-border cursor-pointer accent-primary"
            />
            记住 Token
          </label>
        </div>
      </details>
    </div>
  )
}
