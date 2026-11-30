// ============================================================
// LoginToGetToken — 用 Diving-Fish 账号换 Import-Token 后直接导入
//
// 从 SongList.tsx 原样搬出，行为不变。登录与换票逻辑在此组件内完成，
// 拿到 token 后通过 onToken / onLoginAndImport 交回调用方。
// ============================================================

import { useCallback, useState } from 'react'
import { loginToProber, generateImportToken } from '@/services/divingFishApi'

export default function LoginToGetToken({ onToken, onLoginAndImport }: { onToken: (token: string) => void; onLoginAndImport: (token: string) => Promise<void> }) {
  const [loginUser, setLoginUser] = useState(() => {
    try { return localStorage.getItem('maimai-df-remember-user') || '' } catch { return '' }
  })
  const [loginPass, setLoginPass] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [loginSuccess, setLoginSuccess] = useState(false)
  const [remember, setRemember] = useState(() => {
    try { return localStorage.getItem('maimai-df-remember-user') !== null } catch { return false }
  })

  const handleLogin = useCallback(async () => {
    if (!loginUser.trim() || !loginPass.trim()) return
    setLoginLoading(true)
    setLoginError(null)
    setLoginSuccess(false)
    try {
      await loginToProber(loginUser.trim(), loginPass)
      const token = await generateImportToken()
      setLoginSuccess(true)
      setLoginPass('')
      if (remember) {
        try { localStorage.setItem('maimai-df-remember-user', loginUser.trim()) } catch {}
      } else {
        try { localStorage.removeItem('maimai-df-remember-user') } catch {}
      }
      // Save token + trigger import
      onToken(token)
      await onLoginAndImport(token)
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : '登录失败')
    } finally {
      setLoginLoading(false)
    }
  }, [loginUser, loginPass, onToken, onLoginAndImport, remember])

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs text-text-secondary mb-1 font-medium">Diving-Fish 用户名</label>
        <input
          type="text"
          value={loginUser}
          onChange={(e) => setLoginUser(e.target.value)}
          placeholder="输入 Diving-Fish 用户名"
          className="w-full px-3 py-2 rounded-md border border-border text-sm
                     focus:outline-none focus:border-primary bg-surface transition-colors"
        />
      </div>
      <div>
        <label className="block text-xs text-text-secondary mb-1 font-medium">密码</label>
        <input
          type="password"
          value={loginPass}
          onChange={(e) => setLoginPass(e.target.value)}
          placeholder="输入 Diving-Fish 密码"
          className="w-full px-3 py-2 rounded-md border border-border text-sm
                     focus:outline-none focus:border-primary bg-surface transition-colors"
        />
      </div>
      <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary select-none">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="w-3.5 h-3.5 rounded border-border cursor-pointer accent-primary"
        />
        记住账号
      </label>
      <button
        onClick={handleLogin}
        disabled={loginLoading || !loginUser.trim() || !loginPass.trim()}
        className="w-full px-4 py-2.5 rounded-md bg-primary text-white text-sm font-semibold
                   hover:bg-primary-dark active:scale-[0.98] transition-all cursor-pointer
                   disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
      >
        {loginLoading ? (
          <span className="inline-flex items-center gap-2">
            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            登录并导入中...
          </span>
        ) : '登录并导入'}
      </button>
      {loginError && (
        <p className="text-xs text-error bg-error/5 rounded-md px-3 py-2">{loginError}</p>
      )}
      {loginSuccess && (
        <p className="text-xs text-success bg-success/5 rounded-md px-3 py-2">✓ Token 已获取，正在导入成绩...</p>
      )}
    </div>
  )
}
