// ============================================================
// SearchFieldSelector — 搜索栏下方的字段限定 chip
//
// 空选 = 模糊搜索（曲名/曲师/谱师/别名任一命中，保持旧行为）。
// 勾选「谱师」时，谱师条件会与难度/定数筛选绑定到同一个谱面。
// ============================================================

import { useSongStore, type SearchField } from '@/store/songStore'

const FIELDS: { key: SearchField; label: string; hint: string }[] = [
  { key: 'title', label: '曲名', hint: '只匹配曲名' },
  { key: 'artist', label: '曲师', hint: '只匹配曲师' },
  { key: 'designer', label: '谱师', hint: '只匹配谱师（与难度筛选绑定同一谱面）' },
  { key: 'alias', label: '别名', hint: '只匹配社区别名' },
]

export default function SearchFieldSelector() {
  const searchFields = useSongStore((s) => s.searchFields)
  const toggleSearchField = useSongStore((s) => s.toggleSearchField)

  return (
    <div className="flex items-center gap-1.5 flex-wrap mt-2">
      <span className="text-[11px] text-text-tertiary shrink-0">
        {searchFields.length === 0 ? '模糊搜索（全部字段）' : '只搜：'}
      </span>
      {FIELDS.map((f) => {
        const active = searchFields.includes(f.key)
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => toggleSearchField(f.key)}
            aria-pressed={active}
            title={f.hint}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              active
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border bg-bg-gray text-text-secondary hover:border-accent/50'
            }`}
          >
            {f.label}
          </button>
        )
      })}
    </div>
  )
}
