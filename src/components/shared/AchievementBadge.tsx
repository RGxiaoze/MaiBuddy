// ============================================================
// AchievementBadge — FC / AP / FS / FDX 系列圆形徽章
// 配色取自官方小程序「乐曲成绩」统计区的图样
// ============================================================

const BADGE_STYLES: Record<string, string> = {
  fc: '#4CAF50',
  fcp: '#2E7D32',
  ap: '#FF9800',
  app: '#F57C00',
  fs: '#42A5F5',
  fsp: '#1E88E5',
  fsd: '#AB47BC',
  fsdp: '#7B1FA2',
}

const BADGE_LABEL: Record<string, string> = {
  fc: 'FC',
  fcp: 'FC+',
  ap: 'AP',
  app: 'AP+',
  fs: 'FS',
  fsp: 'FS+',
  fsd: 'FDX',
  fsdp: 'FDX+',
}

export default function AchievementBadge({ type }: { type: string }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-full text-white font-bold shrink-0"
      style={{ backgroundColor: BADGE_STYLES[type] ?? '#9CA3AF', width: 26, height: 26, fontSize: 9 }}
    >
      {BADGE_LABEL[type] ?? type}
    </span>
  )
}
