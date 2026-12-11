import { describe, it, expect } from 'vitest'
import {
  normalizeDesignerName,
  formatDesignerName,
  designerMatchesToken,
  matchDesignerNickname,
} from '../designer-aliases'

describe('normalizeDesignerName', () => {
  it('全角引号包裹的 “H”ack 归并为 Jack', () => {
    expect(normalizeDesignerName('“H”ack')).toBe('Jack')
    expect(normalizeDesignerName('“H”ack underground')).toBe('Jack')
  })

  it('緑風 犬三郎 归并为 はっぴー', () => {
    expect(normalizeDesignerName('緑風 犬三郎')).toBe('はっぴー')
  })

  it('あまくちジンジャー：EL DiABLO / あまくちヘルツ 是同一人的不同名义', () => {
    expect(normalizeDesignerName('EL DiABLO')).toBe('あまくちジンジャー')
    expect(normalizeDesignerName('あまくちヘルツ')).toBe('あまくちジンジャー')
  })

  it('サファ太的各写法归并', () => {
    expect(normalizeDesignerName('Safata.GHz')).toBe('サファ太')
    expect(normalizeDesignerName('safaTAmago')).toBe('サファ太')
    expect(normalizeDesignerName('翠楼屋')).toBe('サファ太')
    expect(normalizeDesignerName('翡翠マナ')).toBe('サファ太')
  })

  it('7.3 系列归并为主名 7.3Hz', () => {
    expect(normalizeDesignerName('シチミヘルツ')).toBe('7.3Hz')
    expect(normalizeDesignerName('7.3GHz')).toBe('7.3Hz')
    expect(normalizeDesignerName('シチミッピー')).toBe('7.3Hz')
    expect(normalizeDesignerName('7.3Hz')).toBe('7.3Hz')
  })

  it('Phoenix 归并为 小鳥遊さん（red phoenix 是组合，不参与单人归一）', () => {
    expect(normalizeDesignerName('Phoenix')).toBe('小鳥遊さん')
    expect(normalizeDesignerName('red phoenix')).toBe('red phoenix')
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
    expect(formatDesignerName('Safata.Hz')).toBe('Safata.Hz（サファ太 + 7.3Hz）')
    expect(formatDesignerName('超七味星人')).toBe('超七味星人（サファ太 + 隅田川星人）')
    expect(formatDesignerName('はっぴー星人')).toBe('はっぴー星人（はっぴー + 隅田川星人）')
    expect(formatDesignerName('隅田川華火大会')).toBe('隅田川華火大会（隅田川星人 + 華火職人）')
    expect(formatDesignerName('7.3連発華火')).toBe('7.3連発華火（7.3Hz + 華火職人）')
    expect(formatDesignerName('-ZONE-Phoenix')).toBe('-ZONE-Phoenix（サファ太 + 小鳥遊さん）')
    expect(formatDesignerName('jacK on Phoenix')).toBe('jacK on Phoenix（Jack + 小鳥遊さん）')
    expect(formatDesignerName('red phoenix')).toBe('red phoenix（redarrow + 小鳥遊さん）')
  })

  it('あまくちジンジャー的合作署名展开成员', () => {
    expect(formatDesignerName('Jack vs あまくちジンジャー')).toBe('Jack vs あまくちジンジャー（Jack + あまくちジンジャー）')
    expect(formatDesignerName('翠楼屋 vs あまくちジンジャー')).toBe('翠楼屋 vs あまくちジンジャー（サファ太 + あまくちジンジャー）')
  })

  it('チャン@DP皆伝的合作署名展开成员（シチミヘルツ 用常用名 7.3Hz）', () => {
    expect(formatDesignerName('チャン@DP皆伝 vs シチミヘルツ')).toBe('チャン@DP皆伝 vs シチミヘルツ（チャン@DP皆伝 + 7.3Hz）')
    expect(formatDesignerName('チャン@DP皆伝 vs Jack')).toBe('チャン@DP皆伝 vs Jack（チャン@DP皆伝 + Jack）')
  })

  it('「组合名（成员说明）」格式也展开：舞舞10年ズ（チャンとはっぴー）', () => {
    expect(formatDesignerName('舞舞10年ズ（チャンとはっぴー）')).toBe('舞舞10年ズ（チャンとはっぴー）（チャン@DP皆伝 + はっぴー）')
    expect(formatDesignerName('譜面-100号とはっぴー')).toBe('譜面-100号とはっぴー（譜面-100号 + はっぴー）')
  })
})

describe('designerMatchesToken', () => {
  it('原始署名命中（大小写不敏感）', () => {
    expect(designerMatchesToken('翠楼屋', '翠楼')).toBe(true)
    expect(designerMatchesToken('Jack', 'jac')).toBe(true)
  })

  it('常用名命中马甲署名', () => {
    expect(designerMatchesToken('翠楼屋', 'サファ太')).toBe(true)
    expect(designerMatchesToken('シチミヘルツ', '7.3')).toBe(true)
  })

  it('外号命中对应常用名的谱师', () => {
    expect(designerMatchesToken('翠楼屋', '沙发太')).toBe(true)
    expect(designerMatchesToken('7.3GHz', '7.3')).toBe(true)
    expect(designerMatchesToken('The ALiEN', '川哥')).toBe(true)
    expect(designerMatchesToken('はっぴー', '哈皮')).toBe(true)
    expect(designerMatchesToken('Luxizhel', '泸溪河')).toBe(true)
    expect(designerMatchesToken('鳩ホルダー', '九鸟')).toBe(true)
    expect(designerMatchesToken('ニャイン', '二大爷')).toBe(true)
    expect(designerMatchesToken('華火職人', '大国奏音')).toBe(true)
    expect(designerMatchesToken('mai-Star', 'maistar')).toBe(true)
    expect(designerMatchesToken('はっぴー', 'happy')).toBe(true)
    expect(designerMatchesToken('あまくちヘルツ', '甜口姜')).toBe(true)
    expect(designerMatchesToken('あまくちジンジャー', 'EL DiABLO')).toBe(true)
    expect(designerMatchesToken('チャン@DP皆伝', 'dp皆传')).toBe(true)
  })

  it('日本名谱师的外号与马甲', () => {
    expect(matchDesignerNickname('阿玛莉莉丝')).toBe('アマリリス')
    expect(designerMatchesToken('アマリリス', '阿玛莉莉丝')).toBe(true)
    expect(designerMatchesToken('みそかつ侍', '味噌炸猪排侍')).toBe(true)
    expect(designerMatchesToken('みそかつ侍', '侍')).toBe(true)
    expect(designerMatchesToken('カマボコ君', '鱼板君')).toBe(true)
    expect(designerMatchesToken('すきやき奉行', '奉行')).toBe(true)
    expect(designerMatchesToken('ものくろっく', '黑白键')).toBe(true)
    // 「僕の檸檬本当上手」是 じゃこレモン 的马甲
    expect(normalizeDesignerName('僕の檸檬本当上手')).toBe('じゃこレモン')
    expect(designerMatchesToken('じゃこレモン', '柠檬')).toBe(true)
    expect(formatDesignerName('サファ太 vs じゃこレモン')).toBe('サファ太 vs じゃこレモン（サファ太 + じゃこレモン）')
  })

  it('英文外号大小写不敏感', () => {
    expect(designerMatchesToken('はっぴー', 'Happy')).toBe(true)
    expect(designerMatchesToken('はっぴー', 'HAPPY')).toBe(true)
    expect(designerMatchesToken('mai-Star', 'MaiStar')).toBe(true)
  })

  it('外号不串门', () => {
    expect(designerMatchesToken('はっぴー', '沙发太')).toBe(false)
  })

  it('无效署名返回 false', () => {
    expect(designerMatchesToken('-', 'jack')).toBe(false)
    expect(designerMatchesToken('未知', 'jack')).toBe(false)
    expect(designerMatchesToken('', 'jack')).toBe(false)
  })
})

describe('matchDesignerNickname', () => {
  it('命中外号返回常用名，大小写不敏感', () => {
    expect(matchDesignerNickname('happy')).toBe('はっぴー')
    expect(matchDesignerNickname('甜口姜')).toBe('あまくちジンジャー')
    expect(matchDesignerNickname('dp皆传')).toBe('チャン@DP皆伝')
    expect(matchDesignerNickname('Happy')).toBe('はっぴー')
    expect(matchDesignerNickname('Maistar')).toBe('mai-Star')
  })

  it('未收录返回 null', () => {
    expect(matchDesignerNickname('沙发太2')).toBeNull()
    expect(matchDesignerNickname('')).toBeNull()
  })
})
