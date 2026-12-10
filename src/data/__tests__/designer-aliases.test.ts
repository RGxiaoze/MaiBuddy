import { describe, it, expect } from 'vitest'
import { normalizeDesignerName, formatDesignerName } from '../designer-aliases'

describe('normalizeDesignerName', () => {
  it('全角引号包裹的 “H”ack 归并为 Jack', () => {
    expect(normalizeDesignerName('“H”ack')).toBe('Jack')
    expect(normalizeDesignerName('“H”ack underground')).toBe('Jack')
  })

  it('緑風 犬三郎 归并为 はっぴー', () => {
    expect(normalizeDesignerName('緑風 犬三郎')).toBe('はっぴー')
  })

  it('サファ太的各写法归并', () => {
    expect(normalizeDesignerName('Safata.GHz')).toBe('サファ太')
    expect(normalizeDesignerName('safaTAmago')).toBe('サファ太')
    expect(normalizeDesignerName('翠楼屋')).toBe('サファ太')
    expect(normalizeDesignerName('翡翠マナ')).toBe('サファ太')
  })

  it('7.3 系列归并为 シチミヘルツ', () => {
    expect(normalizeDesignerName('7.3Hz')).toBe('シチミヘルツ')
    expect(normalizeDesignerName('7.3GHz')).toBe('シチミヘルツ')
    expect(normalizeDesignerName('シチミッピー')).toBe('シチミヘルツ')
  })

  it('The ALiEN 归并为 隅田川星人', () => {
    expect(normalizeDesignerName('The ALiEN')).toBe('隅田川星人')
  })

  it('组合艺名不参与单人归一（Safata.Hz 是合作名义）', () => {
    expect(normalizeDesignerName('Safata.Hz')).toBe('Safata.Hz')
    expect(normalizeDesignerName('超七味星人')).toBe('超七味星人')
  })

  it('未收录的名字原样返回', () => {
    expect(normalizeDesignerName('ぴちネコ')).toBe('ぴちネコ')
    expect(normalizeDesignerName('Jack')).toBe('Jack')
  })

  it('合作署名不拆分', () => {
    expect(normalizeDesignerName('Jack vs 某S氏')).toBe('Jack vs 某S氏')
    expect(normalizeDesignerName('はっぴー vs Jack')).toBe('はっぴー vs Jack')
  })

  it('空值与空白安全处理', () => {
    expect(normalizeDesignerName('')).toBe('')
    expect(normalizeDesignerName('   ')).toBe('')
  })
})

describe('formatDesignerName', () => {
  it('有别名时显示「常用名（原名）」', () => {
    expect(formatDesignerName('“H”ack')).toBe('Jack（“H”ack）')
    expect(formatDesignerName('緑風 犬三郎')).toBe('はっぴー（緑風 犬三郎）')
  })

  it('无别名时原样显示', () => {
    expect(formatDesignerName('ぴちネコ')).toBe('ぴちネコ')
  })

  it('组合艺名展开成员', () => {
    expect(formatDesignerName('Safata.Hz')).toBe('Safata.Hz（サファ太 + シチミヘルツ）')
    expect(formatDesignerName('超七味星人')).toBe('超七味星人（サファ太 + 隅田川星人）')
    expect(formatDesignerName('隅田川華火大会')).toBe('隅田川華火大会（隅田川星人 + 華火職人）')
    expect(formatDesignerName('7.3連発華火')).toBe('7.3連発華火（シチミヘルツ + 華火職人）')
  })
})
