// ============================================================
// Footer — page footer with sponsor/GitHub links + version
// ============================================================

import { useState } from 'react'
import { ExternalLink, Heart } from 'lucide-react'
import { REPO_URL, ISSUES_URL } from '@/config/links'

export default function Footer() {
  const [showSupport, setShowSupport] = useState(false)

  return (
    <footer className="mt-6 pt-4 border-t border-border">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Version */}
        <span className="text-xs text-text-tertiary">
          舞萌DX伴侣 v0.4.0
        </span>

        {/* Links */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowSupport(true)}
            className="flex items-center gap-1.5 text-xs text-text-tertiary bg-transparent border-none p-0 cursor-pointer
                       hover:text-primary transition-colors"
            title="了解如何支持开发"
          >
            <Heart size={14} />
            <span>支持开发</span>
          </button>
          <a
            href={REPO_URL}
            className="flex items-center gap-1.5 text-xs text-text-tertiary no-underline
                       hover:text-primary transition-colors"
            title="在 GitHub 查看项目源码"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={14} />
            <span>GitHub</span>
          </a>
        </div>
      </div>

      {/* 赞助通道占位：收款码补齐后替换此处内容 */}
      {showSupport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 animate-fade-in"
          onClick={() => setShowSupport(false)}
          role="dialog"
          aria-modal="true"
          aria-label="支持开发"
        >
          <div
            className="bg-surface border border-border rounded-lg shadow-lg max-w-sm w-full p-5 animate-dialog-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-text m-0">支持开发</h3>
            <p className="mt-2 text-xs text-text-secondary leading-relaxed">
              赞助通道还在准备中，收款码稍后补上。
            </p>
            <p className="mt-2 text-xs text-text-secondary leading-relaxed">
              在那之前，帮忙试用、把用着别扭的地方提出来，就是最实在的支持。
            </p>
            <a
              href={ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              前往反馈区
              <ExternalLink size={12} />
            </a>
            <div className="mt-4 flex justify-end">
              <button
                onClick={() => setShowSupport(false)}
                className="px-3 py-1.5 rounded-md bg-primary text-white text-xs font-medium
                           border-none cursor-pointer hover:bg-primary-dark transition-colors"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  )
}
