// ============================================================
// 舞萌DX 算法配置常量 — 所有业务语义的魔法数字集中管理
// ============================================================

// ---- B50 结构 ----

/** B50 旧版本曲目池大小（Best 35，标准谱面 + DX 谱面中旧版本曲目） */
export const B35_SIZE = 35

/** B50 新版本曲目池大小（Best 15，当前版本 DX 曲目） */
export const B15_SIZE = 15

/** 宴会场（Utage）曲目 ID 起始值，≥此值的曲目不参与 B50 计算 */
export const UTAGE_ID_THRESHOLD = 100000

// ---- Rating 计算 ----

/** 达成率理论上限（100.5%），超过部分不计入 DX Rating */
export const MAX_ACHIEVEMENTS = 100.5

// ---- 推分段位（玩家社区共识分级） ----

/** Rating 段位分界线，用于推分策略分层 */
export const RATING_TIERS = {
  /** 入门 → 铜框：8000 分以下 */
  BEGINNER: 8000,
  /** 铜框 → 金框：10000 分 */
  INTERMEDIATE: 10000,
  /** 金框 → 白金框：13000 分 */
  ADVANCED: 13000,
  /** 白金框 → 万六：15000 分 */
  EXPERT: 15000,
  /** 万六：16000 分 */
  MANSAI: 16000,
  /** 14+攻克：16200 分 */
  GRANDMASTER_INTERMEDIATE: 16200,
  /** 冲击理论：16400 分 */
  GRANDMASTER: 16400,
} as const

/** 玩家总 Rating 低于此值时，推分路线排除 15 级谱面（避免越级建议） */
export const EXCLUDE_LV15_RATING = 14500

// ---- 定数分段（推分路线四阶段） ----

/** 低定数区上限：10.0~12.5 */
export const LEVEL_TIER_LOW = 12.5

/** 中定数区上限：12.5~13.5 */
export const LEVEL_TIER_MID = 13.5

/** 高定数区上限：13.5~14.0 */
export const LEVEL_TIER_HIGH = 14.0

/** 超高定数区起始：14.0+ */
export const LEVEL_TIER_ULTRA = 14.0

/** 每阶段最多推荐的曲目数 */
export const MAX_PER_PHASE = 5

/** 推分建议每池条数上限（B15 池本就小，B35 池按官方 35 条） */
export const MAX_B15_SUGGESTIONS = 15
export const MAX_B35_SUGGESTIONS = 35
/**
 * 每池「未打过（估计成绩）」推荐的上限。
 * 这类谱的收益从池地板起算，数字偏大，不限流会把已有成绩的提升空间挤掉。
 */
export const MAX_ESTIMATED_PER_POOL = 5

/** 练习推荐每级最多曲目数 */
export const MAX_PRACTICE_PER_LEVEL = 2

/** 练习推荐最大总数 */
export const MAX_PRACTICE_TOTAL = 15

// ---- 推分建议参数 ----

/** 推分建议难度分类：diffFromLevelAvg > 此值 → easy（水分曲） */
export const EASY_DIFF_THRESHOLD = 2.0

/** 推分建议难度分类：diffFromLevelAvg < 此值 → hard（硬谱） */
export const HARD_DIFF_THRESHOLD = -1.0

/** SSS+ 率超过此值可提升难度分类一档（如 hard → medium） */
export const SSSP_RATE_BOOST = 0.15

/** 推分路线中 diffFromLevelAvg > 此值 → +2 boost（大水分优先） */
export const ROUTE_BOOST_HIGH = 1.5

/** 推分路线中 diffFromLevelAvg > 此值 → +1 boost（小水分优先） */
export const ROUTE_BOOST_LOW = 0.5

/** 无 chart_stats 时的 achievement 回退阈值：≥此值 → easy */
export const FALLBACK_EASY_ACH = 99.5

/** 无 chart_stats 时的 achievement 回退阈值：≥此值 → medium */
export const FALLBACK_MEDIUM_ACH = 98.0

/** 15 级谱面永远归类为 hard（个人差极大） */
export const ALWAYS_HARD_LEVEL = 15

/** 该定数及以上不允许标「轻松」，最低「适中」 */
export const MIN_MEDIUM_LEVEL = 14.9

// ---- 拟合定数的版本校正 ----
//
// 依据：按国服实装年统计「官标 − 水鱼拟合」，只取 Expert 及以上。
// 新曲世代单调偏低，越新的曲水鱼越认为它简单：
//   2022 +0.019、2023 +0.055、2024 +0.110、2025 +0.151、2026 +0.256
// 2020–2023 的偏差均 < 0.06，不做校正，避免过度拟合。
//
// 2025 一项来自版本口径（n=317, t=13.4）：song_data 快照没有收录 2025 年的新曲
// （首次出现年为 2025 的仅 2 首），install-year 对这批曲查不到年份，只能由
// 曲库 from 反推。同口径下 2024 +0.110、2026 +0.256 与实装年口径的
// +0.122 / +0.236 相互印证。

/** 各实装年对 fit_diff 的校正量（水鱼偏低 → 加回） */
export const FIT_DIFF_YEAR_CORRECTION: Record<number, number> = {
  2024: 0.11,
  2025: 0.15,
  2026: 0.26,
  // 2027（CiRCLE）：2026-12-16 用最新 chart_stats 按版本口径计算
  // 官标−拟合 = +0.248（n=33，sd 0.142，t=10.0）→ 取 0.25。
  // 水鱼 fit_diff 是**动态**的（同一快照对比：5624 项里 5622 项有变化，平均 0.004，
  // 最大 1.52），且新版本样本仍少 → 需用 `node scripts/calc-year-correction.mjs --no-cache`
  // 定期重算：新版本初期建议每 1–2 周检查，样本稳定后随大版本更新时重跑。
  2027: 0.25,
}

/**
 * 各实装年对 SSS 口径拟合的校正量。
 * 项目自算的 SSS 拟合与 fit_diff 方向一致但幅度小约 40%
 * （2026 −0.149 vs −0.241）。
 *
 * 2025 未单独测量，按 2024/2026 两个已知点的比值（0.42 / 0.63）取中间 0.53
 * 乘以 fit_diff 的 0.15 得到 0.08，属推算值；若将来单独测量应予替换。
 *
 * 不设 2020：installYear 取「首次出现定数的年份」，旧框曲移植到国服 DX 后
 * 全部落在 2020，使该桶被老谱占满（Expert+ 的 1295 条中 1116 条是移植谱）。
 * 老谱不吃 DX 世代的年度校正。
 */
export const SSS_FIT_YEAR_CORRECTION: Record<number, number> = {
  // 2026-12-16 用最新 chart_stats 重测（版本口径、官标 ≥12）：2024 +0.03 / 2025 +0.09 / 2026 +0.15 / 2027 +0.13
  2024: 0.03,
  2025: 0.09,
  2026: 0.15,
  2027: 0.14,
}

/**
 * 各档完成率拟合定数的年度校正量（与 TIER_FIT_SLOPE 相同的 官标 ≥12 口径）。
 *
 * 数值 = 该档「官标 − 原始拟合（官标 + slope × 率差）」的年度均值（正 = 原始拟合偏低，加回）。
 * 来源：2026-12-16 最新 chart_stats + music_data（版本口径，非 Basic 池）。
 * 未列出的年份 / 档位 = 0（偏差 <0.01）。
 */
export const TIER_FIT_YEAR_CORRECTION: Partial<Record<'ss' | 'ssp' | 'fc' | 'ap' | 'app', Record<number, number>>> = {
  ss:  { 2024: 0, 2025: 0.09, 2026: 0.14, 2027: 0.12 },
  ssp: { 2024: 0.02, 2025: 0.10, 2026: 0.15, 2027: 0.14 },
  fc:  { 2024: -0.01, 2025: 0.02, 2026: 0.05, 2027: 0.01 },
  ap:  { 2024: 0.04, 2025: 0.03, 2026: 0.07, 2027: 0.10 },
  app: { 2024: 0.03, 2025: 0.02, 2026: 0.04, 2027: 0.05 },
}

/**
 * 分档拟合定数：各档斜率与回归 R²。
 *
 * 模型：拟合定数 = 官标定数 + slope × (该谱该档累计率 − 同档平均累计率)
 *
 * 来源：2026-11-26 用全量 chart_stats（5632 个谱面）+ 曲库官标定数，对官标 ≥12 的
 * 1806 个谱面逐档做「过原点」线性回归，目标值取 (水鱼 fit_diff − 官标定数)：
 *
 * | 档位       | n    | slope  | R²    | 处理 |
 * |------------|------|--------|-------|------|
 * | ≥99（SS）  | 1806 | -1.216 | 0.483 | 正常 |
 * | ≥99.5      | 1806 | -1.187 | 0.492 | 正常 |
 * | ≥100（SSS）| 1806 | -1.165 | 0.474 | 沿用 SSS_FIT_SLOPE |
 * | ≥100.5     | 1806 | -1.157 | 0.412 | 直接用水鱼 fit_diff（实测） |
 * | FC         | 1806 | -1.031 | 0.213 | 正常 |
 * | AP         | 1806 | -1.551 | 0.102 | 展示但标注可信度低 |
 * | AP+        | 1806 | -1.145 | 0.039 | 展示但标注可信度低 |
 *
 * AP / AP+ 的回归质量明显不足，但**仍给出数值并标注可信度**——
 * 显示「—」会让人误以为算不出来，实际是「算得出来仅供参考」。
 *
 * SSS 与 SSS+ 不走此表：前者沿用已有的 SSS_FIT_SLOPE，后者直接用 fit_diff ——
 * 这样表格与详情页上面那一行的数字完全一致，不会同屏出现两套口径。
 */
export const TIER_FIT_SLOPE: Partial<Record<'ss' | 'ssp' | 'fc' | 'ap' | 'app', number>> = {
  ss: -1.216,
  ssp: -1.187,
  fc: -1.031,
  ap: -1.551,
  app: -1.145,
}

/** 各档回归的 R²，用于表格的「可信度」列 */
export const TIER_FIT_R2: Partial<Record<'ss' | 'ssp' | 'fc' | 'ap' | 'app', number>> = {
  ss: 0.483,
  ssp: 0.492,
  fc: 0.213,
  ap: 0.102,
  app: 0.039,
}

/** SSS 口径回归的 R²（既有常量，2026-11-09 标定） */
export const SSS_FIT_R2 = 0.376

/** 可信度分档：R² ≥ 高 → 高；≥ 中 → 中；否则低 */
export const TIER_CONFIDENCE_HIGH = 0.45
export const TIER_CONFIDENCE_MEDIUM = 0.15

/** 该谱样本量低于此值，表格标注「样本少」（仍显示数值） */
export const TIER_LOW_SAMPLE_COUNT = 100

/** 同定数档内谱面数低于此值，表格标注「样本少」 */
export const TIER_LOW_LEVEL_CHARTS = 3

/**
 * 早期曲版本阈值：`version <= 此值`（GreeN PLUS 及以前）的谱面
 * 异常率 10.4%，是后期（3.2%）的 3.3 倍。
 * 原因是早期制谱思路不规范、配置少见不规律，不是定数调整。
 */
export const EARLY_VERSION_MAX = 210

/** 推分建议中排除"随便打打"的低定数低达成率曲目：定数 < 此值且达成率 < 97% */
export const SKIP_LOW_LEVEL = 14

/** 推分建议中排除低达成率曲目的最低达成率阈值 */
export const SKIP_LOW_ACH = 97

// ---- classifyDifficulty 加权参数（综合全服数据 + 当前→目标 gap） ----

/** 社区统计权重（diffFromLevelAvg 归一化后） */
export const DIFF_WEIGHT_COMMUNITY = 0.6

/** gap 维度权重（(目标−当前) 归一化后） */
export const DIFF_WEIGHT_GAP = 0.4

/** 复合分 ≥ 此值 → easy（基础值，实际阈值随定数线性上浮） */
export const DIFF_COMPOSITE_EASY = 0.67

/** 复合分 ≥ 此值 → medium（基础值，实际阈值随定数线性上浮） */
export const DIFF_COMPOSITE_MEDIUM = 0.38

/** 定数每高于 base 一级，easy/medium 阈值上浮此值 */
export const DIFF_LEVEL_PENALTY = 0.06

/** 定数 ≤ 此值时阈值不变（12 级及以下保持基准） */
export const DIFF_LEVEL_BASE = 12

/** gap 归一化分母（超出此值 gap 分归零） */
export const DIFF_GAP_NORM_MAX = 15

/**
 * 目标与当前达成率的差距（百分点）→ 难度下限。
 *
 * 全服数据只能说明「这首谱对大家好不好吃分」，说明不了「你还差多远」。
 * 差距超过阈值时抬到对应档位，避免「98.7% 推 100.5%（+19 分）」被标成「轻松」。
 *
 * 阈值有意设得保守（1.0 / 3.0）：只纠正明显不合理的情况，
 * 不粗暴覆盖全服信号，否则所有卡片都会变成「挑战」而失去区分度。
 */
export const DIFF_GAP_MEDIUM = 1.0
export const DIFF_GAP_HARD = 3.0

// ---- 推分建议的定数上限（以 B35 众数为锚点） ----
//
// 锚「当前最强一手」B1 会让一条侥幸打出的高分把整张推荐表拉到那个强度：
// 实测有玩家 B1 落在 14+ 但 B35 有 24/35 在 13+，结果满屏 14.5+。
// 改用 B35 众数（稳定水平）后，上限跟着日常水平走，不是跟着最好那一次走。

/** 硬上限：B35 众数 + 0.3 */
export const RECOMMEND_CAP_ABOVE_MODE = 0.3
/** 「特简单」谱可放宽到的上限：众数 + 0.5 */
export const RECOMMEND_CAP_SIMPLE_ABOVE_MODE = 0.5
/** 拟合定数比官标低多少算「特简单」 */
export const SIMPLE_FIT_DIFF_GAP = 0.3
/** 破顶谱的目标达成率封顶（鸟） */
export const SIMPLE_TARGET_FLOOR = 100.0

// ---- 推分填充段（核心推荐填不满名额时补位） ----

/** 填充段目标达成率下限：S+（与 SKIP_LOW_ACH 同口径），低于它的推荐按垃圾分处理 */
export const FILL_MIN_ACH = 97
/** 填充段定数上限的第二道保险：跟随池内最高谱 + 此值 */
export const FILL_LEVEL_ABOVE_POOL = 0.3
/** 填充段定数上限的兜底：众数 + 此值（池内只剩一两条时上限不至于过窄） */
export const FILL_LEVEL_ABOVE_MODE = 0.9
/** 填充段：进池门槛允许超出个人可达目标的余量（percent） */
export const FILL_TARGET_TOLERANCE = 0.3

/**
 * 跳级谱降权门槛：当前拟合定数比官标高至少这么多才降权。
 * 名单只记录「历史上升过档」，数据可能已经回归——回归后（甚至变成水分）
 * 就不该再按「拟合虚高」处理，否则会出现「拟合更低却排在低收益推荐里」。
 */
export const LEVEL_JUMP_FIT_GAP = 0.2

/**
 * 预测玩家水平时的有效成绩下限。
 *
 * 低于此值的记录多半是初见、试玩或中途放弃，不代表能力。
 * 不过滤的话，一位 W64 玩家的「9% 初见」会把他在该定数的预测拉到 SS 以下。
 */
export const PREDICT_MIN_ACH = 80

/** diffFromLevelAvg 归一化偏移（diff + offset）/ (offset*2) 映射到 [0,1] */
export const DIFF_COMMUNITY_NORM_OFFSET = 5

/** 无 chart_stats 回退：gap > 此值降一级难度 */
export const DIFF_FALLBACK_GAP_THRESHOLD = 5

/** 推分建议排序时 ratingGain 平局判定容差 */
export const SUGGESTION_SORT_TOLERANCE = 0.1

// ---- realisticTargetAch 分段（谱面定数与舒适区的差距 → 合理目标达成率） ----

/** gap ≤ -0.5（远低于舒适区）→ 理论天花板 */
export const TARGET_GAP_WELL_BELOW = -0.5

/** gap ≤ 0（在舒适区内）→ 理论天花板 */
export const TARGET_GAP_AT_COMFORT = 0

/** gap ≤ 0.3（紧凑伸展）→ 理论天花板 SSS+ */
export const TARGET_GAP_CLOSE = 0.3

/** gap ≤ 0.7（中度伸展）→ SSS (100.0%) */
export const TARGET_GAP_MODERATE = 0.7

/** gap ≤ 1.2（远伸展）→ SS+ (99.0%) */
export const TARGET_GAP_FAR = 1.2

/** 超出伸展区外的回退达成率 → SS+ (98.5%) */
export const TARGET_FALLBACK_ACH = 98.5

/** B35 众数计算最小曲目数（不足时回退为均值） */
export const B35_MODE_MIN_COUNT = 5

/** B35 均值的回退定数（B35 为空时） */
export const B35_FALLBACK_LEVEL = 14.0

// ---- 谱面分类阈值（chartTags.ts） ----

/** 技巧型：TOUCH 占比 > 3% */
export const TECH_TOUCH_MIN = 0.03

/** 技巧型：SLIDE 占比 > 25% */
export const TECH_SLIDE_MIN = 0.25

/** 星星型：SLIDE 占比 > 20% */
export const STAR_SLIDE_MIN = 0.20

/** 体力型：总物量 > 900 */
export const STAMINA_NOTES_MIN = 900

/** 体力型：BPM > 170 */
export const STAMINA_BPM_MIN = 170

/** 纵连型：TAP 占比 > 65% */
export const JACK_TAP_MIN = 0.65

/** 纵连型：BREAK 占比 > 2% */
export const JACK_BREAK_MIN = 0.02

/** 跳拍型：SLIDE 占比 < 10% */
export const JUMP_SLIDE_MAX = 0.10

/** 跳拍型：TOUCH 占比 < 1% */
export const JUMP_TOUCH_MAX = 0.01

/** 跳拍型：BREAK 占比 > 5% */
export const JUMP_BREAK_MIN = 0.05

/** 跳拍型：BPM > 150 */
export const JUMP_BPM_MIN = 150

/** 交互型：TAP 占比 > 60% */
export const STREAM_TAP_MIN = 0.60

/** 交互型：BPM > 160 */
export const STREAM_BPM_MIN = 160

// ---- 五维分析参数（dimensions.ts） ----

/** 底力归一化最大值：BPM × 总物量 */
export const DIM_NORM_PROCESSING = 20000

/** 体力归一化最大值：总物量 × 估算时长 */
export const DIM_NORM_STAMINA = 50000

/** 爆发归一化最大值：BPM × 峰值密度 */
export const DIM_NORM_BURST = 30000

/** 定位归一化最大值：位置比值 */
export const DIM_NORM_POSITIONING = 0.8

/** 技巧归一化最大值：技巧比值 */
export const DIM_NORM_TECHNIQUE = 0.7

/** 估算谱面时长时的 BPM→秒 换算系数（total/BPM × 60） */
export const DIM_BPM_TO_SECONDS = 60

/** 无法计算时长时的回退值（秒，约 2 分钟） */
export const DIM_FALLBACK_LENGTH = 120

/** 峰值密度放大系数（peak ≈ average × 1.5） */
export const DIM_PEAK_MULTIPLIER = 1.5

/** 定位维度：SLIDE 权重 */
export const DIM_POS_SLIDE_WEIGHT = 1.5

/** 定位维度：HOLD 权重 */
export const DIM_POS_HOLD_WEIGHT = 0.8

/** 技巧维度：SLIDE 权重 */
export const DIM_TECH_SLIDE_WEIGHT = 1.2

/** 技巧维度：TOUCH 权重 */
export const DIM_TECH_TOUCH_WEIGHT = 1.1

/** 五维能力计算最低达成率门槛（≥ 97% 的成绩才参与） */
export const DIM_MIN_ACHIEVEMENTS = 97

/** 练习推荐：已达标曲目的包含阈值（步进系数） */
export const PRACTICE_INCLUDE_THRESHOLD = 0.8

/** 练习推荐：渐进式递增步长 */
export const PRACTICE_LEVEL_STEP = 0.3

/** 练习推荐：同级判定容差 */
export const PRACTICE_LEVEL_TOLERANCE = 0.2

// ---- 短板分析参数（weaknessAnalysis.ts） ----

/** 短板分析最低样本量（至少 N 首该标签的谱面成绩才纳入短板判定） */
export const WEAKNESS_MIN_SAMPLES = 3

/** 强弱判定分界线：达成率 ≥ 97% 为强（strong），否则为弱（weak） */
export const WEAKNESS_STRONG_THRESHOLD = 97

// ---- 成就/理论值参数（strategy.ts） ----

/** AP 追踪的定数下限（14.0~14.9 区间追 AP） */
export const AP_TRACK_LEVEL_MIN = 14.0

/** AP 追踪的定数上限 */
export const AP_TRACK_LEVEL_MAX = 15.0

/** AP 预览最多显示曲目数 */
export const AP_PREVIEW_MAX = 5
