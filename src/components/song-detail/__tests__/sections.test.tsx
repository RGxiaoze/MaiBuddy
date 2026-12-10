// @vitest-environment node
// 组件冒烟测试：只验证「能渲染、关键文案在」。交互与数据加载交给浏览器验证。
// 用 react-dom/server 的 renderToString 而不是 testing-library —— 不引入新依赖，
// 也不需要 DOM 环境；renderToString 不执行 useEffect，所以不会触发任何网络请求。

import { describe, it, expect } from 'vitest'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import SongHeader from '../SongHeader'
import ChartInfoCard from '../ChartInfoCard'
import RateDistribution from '../RateDistribution'
import ScoreList from '../ScoreList'
import type { ChartDifficulty, Song } from '@/types'
import type { ChartStatSummary } from '@/services/statsService'

const makeDiff = (o: Partial<ChartDifficulty> = {}): ChartDifficulty => ({
  type: 'standard',
  levelIndex: 3,
  level: '12',
  levelValue: 12.4,
  noteDesigner: 'テスト',
  notes: null,
  ...o,
})

const makeSong = (o: Partial<Song> = {}): Song => ({
  id: 8,
  title: 'True Love Song',
  artist: 'Kai',
  bpm: 150,
  from: 'maimai',
  genre: '舞萌',
  imageUrl: '',
  isNew: false,
  version: 100,
  difficulties: { standard: [makeDiff()], dx: [] },
  ...o,
})

/** 只填组件实际读取的字段；其余用断言绕过，避免为了测试而伪造完整数据 */
const stats = {
  stdDev: 1.2,
  sssRate: 0.21,
  sssPlusRate: 0.11,
  apRate: 0.05,
  fitDiff: 12.42,
  fitDiffRaw: 12.18,
  installYear: 2025,
  installYearInferred: false,
  sampleCount: 16221,
  reliable: true,
} as unknown as ChartStatSummary

const headerProps = {
  aliases: ['true love song'],
  allDiffs: [makeDiff()],
  selectedLevel: 3 as const,
  onSelectLevel: () => {},
  pairedSong: null,
}

describe('SongDetail 拆出的组件', () => {
  it('SongHeader 渲染曲名、BPM、别名与难度按钮', () => {
    const html = renderToString(
      <MemoryRouter>
        <SongHeader
          song={makeSong()}
          installYear={2025}
          earliestInstallYear={2025}
          {...headerProps}
        />
      </MemoryRouter>,
    )
    expect(html).toContain('True Love Song')
    expect(html).toContain('BPM')
    expect(html).toContain('别名')
    expect(html).toContain('Master')
  })

  it('SongHeader 显示条目实装日期', () => {
    const html = renderToString(
      <MemoryRouter>
        <SongHeader
          song={makeSong({ releaseDate: '2019-12-05' })}
          installYear={2019}
          earliestInstallYear={2019}
          {...headerProps}
        />
      </MemoryRouter>,
    )
    expect(html).toContain('实装')
    expect(html).toContain('2019-12-05')
    expect(html).not.toContain('追加')
  })

  it('当前难度晚于曲目最早实装年时标注「该难度 XXXX 年追加」', () => {
    const html = renderToString(
      <MemoryRouter>
        <SongHeader
          song={makeSong({ releaseDate: '2019-12-05' })}
          installYear={2025}
          earliestInstallYear={2019}
          {...headerProps}
        />
      </MemoryRouter>,
    )
    expect(html).toContain('该难度 2025 年追加')
  })

  it('实装年缺失时不标注追加（旧框曲查不到年份）', () => {
    const html = renderToString(
      <MemoryRouter>
        <SongHeader
          song={makeSong({ releaseDate: '2019-12-05' })}
          installYear={null}
          earliestInstallYear={null}
          {...headerProps}
        />
      </MemoryRouter>,
    )
    expect(html).toContain('2019-12-05')
    expect(html).not.toContain('追加')
  })

  it('没有实装日期时整行不渲染', () => {
    const html = renderToString(
      <MemoryRouter>
        <SongHeader song={makeSong()} installYear={2025} earliestInstallYear={2025} {...headerProps} />
      </MemoryRouter>,
    )
    expect(html).not.toContain('实装')
  })

  it('ChartInfoCard 渲染谱面信息、拟合定数与物量', () => {
    const html = renderToString(
      <ChartInfoCard
        songId={1}
        currentDiff={makeDiff({ notes: { total: 302, tap: 263, hold: 14, slide: 19, touch: 6, break: 6 } })}
        selectedLevel={3}
        chartStats={stats}
        sssFit={12.31}
        sssFitRaw={12.16}
        levelPoints={null}
        historyYears={[]}
        tierRows={[]}
        songVersion={100}
      />,
    )
    expect(html).toContain('谱面信息')
    expect(html).toContain('定数')
    expect(html).toContain('拟合定数')
    expect(html).toContain('总物量')
  })

  it('RateDistribution 无数据给降级提示，有数据渲染三率', () => {
    const empty = renderToString(
      <RateDistribution chartStats={null} statsLoaded onRankClick={() => {}} />,
    )
    expect(empty).toContain('统计数据暂不可用')

    const html = renderToString(
      <RateDistribution chartStats={stats} statsLoaded={false} onRankClick={() => {}} />,
    )
    expect(html).toContain('全服水平')
    expect(html).toContain('SSS 率')
    expect(html).toContain('AP 率')
  })

  it('ScoreList 空成绩时显示占位与录入入口', () => {
    const html = renderToString(
      <ScoreList songScores={[]} allDiffs={[makeDiff()]} onEdit={() => {}} onDelete={() => {}} onAdd={() => {}} />,
    )
    expect(html).toContain('暂无成绩记录')
    expect(html).toContain('录入成绩')
  })
})
