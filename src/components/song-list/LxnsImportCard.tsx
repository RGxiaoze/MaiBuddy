// ============================================================
// LxnsImportCard — 导入弹窗里的「落雪」卡片：OAuth 授权 / 个人 API 密钥 / 退出授权
//
// 从 SongList.tsx 原样搬出，行为不变。状态与回调仍由 SongList 持有，
// 这里只做展示与转发。
// ============================================================

interface LxnsImportCardProps {
  /** 是否已配置落雪应用 ID（未配置时只提示用密钥导入） */
  configured: boolean
  onOAuthLogin: () => void
  keyValue: string
  onKeyChange: (value: string) => void
  onKeyImport: (key: string) => void
  importing: boolean
  /** 是否已持有落雪授权令牌 */
  hasToken: boolean
  onRevoke: () => void
}

export default function LxnsImportCard({
  configured,
  onOAuthLogin,
  keyValue,
  onKeyChange,
  onKeyImport,
  importing,
  hasToken,
  onRevoke,
}: LxnsImportCardProps) {
  return (
    <div className="bg-accent/5 border border-accent/20 rounded-lg p-3 sm:p-4 mb-3">
      <div className="flex items-center gap-2 mb-2">
        <span className="px-1.5 py-0.5 rounded text-xs font-semibold bg-accent text-white">落雪</span>
        <p className="text-xs text-text font-medium">通过落雪咖啡屋账号导入</p>
      </div>

      {configured ? (
        <button
          onClick={onOAuthLogin}
          className="w-full py-2 rounded-md text-sm font-semibold bg-accent text-white border-none cursor-pointer hover:opacity-90 transition-opacity"
        >
          授权落雪并导入
        </button>
      ) : (
        <p className="text-[11px] text-text-tertiary leading-relaxed">
          落雪授权尚未配置应用 ID，请使用下方的个人 API 密钥导入。
        </p>
      )}

      <details className="mt-2">
        <summary className="text-[11px] text-text-tertiary cursor-pointer select-none hover:text-primary transition-colors">
          使用个人 API 密钥导入
        </summary>
        <div className="mt-2 space-y-2">
          <input
            type="password"
            value={keyValue}
            onChange={(e) => onKeyChange(e.target.value)}
            placeholder="粘贴落雪个人 API 密钥"
            className="w-full px-3 py-2 rounded-md border border-border text-sm font-mono
                       focus:outline-none focus:border-primary bg-surface transition-colors"
          />
          <button
            onClick={() => onKeyImport(keyValue.trim())}
            disabled={importing || !keyValue.trim()}
            className="w-full px-4 py-2.5 rounded-md bg-surface border border-border text-text-secondary text-sm font-medium
                       hover:border-primary hover:text-primary transition-all cursor-pointer
                       disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {importing ? '导入中...' : '导入'}
          </button>
          <p className="text-xs text-text-tertiary">密钥只用于本次请求，不会保存在本地。</p>
        </div>
      </details>

      {hasToken && (
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
          <span className="text-[11px] text-text-tertiary">已授权落雪账号</span>
          <button
            onClick={onRevoke}
            className="text-[11px] text-error hover:underline cursor-pointer border-none bg-transparent p-0"
          >
            退出授权
          </button>
        </div>
      )}
    </div>
  )
}
