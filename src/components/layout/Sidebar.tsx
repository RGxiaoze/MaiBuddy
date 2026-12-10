// ============================================================
// Sidebar navigation — collapsible on desktop, hidden on mobile
// ============================================================

import { useState } from 'react'
import { NavLink, Link } from 'react-router'
import { Music, User, BarChart3, BookOpen, ClipboardList, Sparkles, Trophy } from 'lucide-react'
import { ENABLE_DIMENSION_ANALYSIS } from '@/config/features'
import { REPO_URL } from '@/config/links'
import UserInfoCard from './UserInfoCard'

const links = [
  { to: '/songs',    label: '曲目检索',   Icon: Music },
  { to: '/player',   label: '成绩统计',   Icon: User },
  { to: '/recommend', label: '推荐',      Icon: Sparkles },
  { to: '/rank',      label: '达成率排行', Icon: Trophy },
  ...(ENABLE_DIMENSION_ANALYSIS
    ? [{ to: '/analysis', label: '五维分析', Icon: BarChart3 }]
    : []),
  { to: '/guide',     label: '使用指南',   Icon: BookOpen },
  { to: '/changelog', label: '更新记录',   Icon: ClipboardList },
]

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onMobileClose: () => void
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }: SidebarProps) {
  const [aboutOpen, setAboutOpen] = useState(false)
  const sidebarContent = (
    <nav
      className={`flex flex-col h-full transition-all duration-200
        ${collapsed ? 'w-16' : 'w-[220px]'}`}
    >
      {/* Logo area */}
      <div className={`px-4 py-5 border-b border-border ${collapsed ? 'text-center' : ''}`}>
        {collapsed ? (
          <span className="text-xl font-semibold text-text-secondary">DX</span>
        ) : (
          <>
            <h1 className="text-base font-semibold text-text m-0">舞萌DX伴侣</h1>
            <p className="text-[11px] text-text-tertiary mt-0.5">maimai DX Companion</p>
          </>
        )}
      </div>

      {/* User info card */}
      <UserInfoCard collapsed={collapsed} />

      {/* Nav links */}
      <ul className="list-none p-0 m-0 mt-2 flex-1">
        {links.map((link) => (
          <li key={link.to}>
            <NavLink
              to={link.to}
              end={link.to === '/songs'}
              onClick={onMobileClose}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 text-sm no-underline transition-colors
                ${isActive
                  ? 'bg-primary/15 text-primary border-r-2 border-accent font-medium'
                  : 'text-text-secondary hover:bg-surface-light hover:text-text border-r-2 border-transparent'
                }
                ${collapsed ? 'justify-center px-2' : ''}`
              }
              title={collapsed ? link.label : undefined}
            >
              <link.Icon size={18} className="shrink-0" />
              {!collapsed && <span>{link.label}</span>}
            </NavLink>
          </li>
        ))}
      </ul>

      {/* About section — collapsible */}
      <div className="border-t border-border">
        {!collapsed && (
          <button
            onClick={() => setAboutOpen(!aboutOpen)}
            className="w-full flex items-center justify-between px-4 py-2.5 text-xs text-text-tertiary
                       hover:bg-surface-light hover:text-text-secondary transition-colors
                       cursor-pointer border-none bg-transparent"
          >
            <span className="font-medium">关于</span>
            <span className={`text-xs transition-transform ${aboutOpen ? 'rotate-90' : ''}`}>▶</span>
          </button>
        )}
        {collapsed && (
          <button
            onClick={() => setAboutOpen(!aboutOpen)}
            className="w-full flex justify-center py-2 text-xs text-text-tertiary
                       hover:bg-surface-light hover:text-text-secondary transition-colors
                       cursor-pointer border-none bg-transparent"
            title="关于"
          >
            <span className="text-sm font-semibold text-text-secondary">DX</span>
          </button>
        )}

        {aboutOpen && (
          <div className={`px-4 pb-3 space-y-3 text-[11px] text-text-tertiary overflow-y-auto max-h-[50vh] ${collapsed ? 'text-center px-1' : ''}`}>
            {!collapsed ? (
              <>
                <div className="leading-relaxed">
                  <p className="text-text-secondary font-medium mb-1">数据来源</p>
                  <p>Diving-Fish API</p>
                  <p className="text-xs">maimaidxprober · 曲目/成绩/统计</p>
                  <p>Yuzu-ChaN 社区别名</p>
                  <p className="text-xs">maimaiDX 社区别名数据库</p>
                </div>
                <div className="leading-relaxed">
                  <p className="text-text-secondary font-medium mb-1">参考项目</p>
                  <p>maimaidx-prober (Diving-Fish)</p>
                  <p>maimaiDX (Yuri-YuzuChaN)</p>
                  <p>MaimaiData (PaperPig)</p>
                  <p>落雪咖啡屋 (Lxns-Network)</p>
                </div>
                <div className="leading-relaxed">
                  <p className="text-text-secondary font-medium mb-1">算法参考</p>
                  <p>RemyWiki Rating 算法</p>
                  <p>IIDX 非公式難易度表</p>
                  <p>SDVX Effect Radar</p>
                </div>
                <div className="leading-relaxed">
                  <p className="text-text-secondary font-medium mb-1">技术栈</p>
                  <p>React · TypeScript · Vite</p>
                  <p>TailwindCSS · Zustand · Dexie</p>
                  <p>ECharts · Lucide · marked</p>
                </div>
                <p>舞萌 / maimai DX © SEGA</p>
                <p>版本 v0.4.0</p>
                <div className="flex items-center gap-3 pt-1">
                  <Link
                    to="/docs"
                    onClick={onMobileClose}
                    className="text-xs text-primary hover:underline"
                  >
                    <BookOpen size={14} className="inline mr-1" />开发文档
                  </Link>
                  <a
                    href={REPO_URL}
                    className="text-xs text-text-tertiary hover:text-primary transition-colors no-underline"
                    title="在 GitHub 查看项目源码"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    GitHub ↗
                  </a>
                </div>
              </>
            ) : (
              <div className="space-y-1 text-xs">
                <p className="font-medium text-text-secondary">v0.4.0</p>
                <Link to="/docs" onClick={onMobileClose} className="text-primary hover:underline block">
                  <BookOpen size={16} />
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapse toggle (desktop only) */}
      <div className="hidden md:block border-t border-border p-3">
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-center gap-2 py-2 rounded text-xs text-text-tertiary
                     hover:bg-surface-light hover:text-text-secondary transition-colors cursor-pointer border-none bg-transparent"
          title={collapsed ? '展开侧边栏' : '收起侧边栏'}
        >
          <span className="text-sm">{collapsed ? '▶' : '◀'}</span>
          {!collapsed && <span>收起</span>}
        </button>
      </div>
    </nav>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex h-screen sticky top-0 bg-bg-surface border-r border-border shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
            onClick={onMobileClose}
          />
          {/* Slide-out panel */}
          <aside className="relative bg-bg-surface border-r border-border h-full animate-slide-in">
            <div className="w-[240px] h-full">
              {sidebarContent}
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
