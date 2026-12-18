/**
 * 站点运行时长：起始日期 → 总天数 + 年月日拆分。
 *
 * 日历口径固定 Asia/Shanghai（与 formatDate / toShanghaiParts 同一条线），
 * 否则构建机时区一换，天数就会差一天。
 */
import { toShanghaiParts } from './post-utils'

const DAY_MS = 86_400_000

export interface SiteAge {
  /** 起始日到今天跨过的日历天数（起始当天算第 0 天） */
  totalDays: number
  years: number
  months: number
  days: number
}

/**
 * 运行时长的「天/时/分/秒」连续计时拆分。
 *
 * 与 SiteAge 的日历口径（年/月/日）不同，这里是**连续时长**：
 * 从起始时刻到当前时刻的毫秒差按 24h/1h/1min/1s 逐级取整，
 * 余数往下传给下一级（60 秒进 1 分、60 分进 1 时、24 时进 1 天）。
 *
 * 天数用本地日的实际毫秒数（夏令时那天是 23/25 小时）还是固定 24 小时？
 * 这里用固定 24 小时 —— 「已运行 N 天」是时长概念，
 * 与「过了几个日历日」无关；跨夏令时的那一天用户也不会察觉差了一小时。
 */
export interface SiteAgeElapsed {
  /** 已运行的总天数（连续时长口径，24h = 1 天） */
  days: number
  hours: number
  minutes: number
  seconds: number
}

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
const SECOND_MS = 1_000

/**
 * 把起始时刻到当前时刻的连续时长拆成 天/时/分/秒。
 *
 * @param since 起始日期，接受 ISO 串 / 时间戳 / Date；解析不出来返回 null
 * @param now   比较基准，默认当前时刻
 */
export function siteAgeElapsed(
  since?: string | number | Date | null,
  now = new Date(),
): SiteAgeElapsed | null {
  if (since === undefined || since === null || since === '') return null
  const start = since instanceof Date ? since : new Date(since)
  if (Number.isNaN(start.getTime())) return null

  const end = now instanceof Date ? now : new Date(now)
  if (Number.isNaN(end.getTime())) return null

  // 结束早于开始：视为 0（与 siteAge 的 to < from 返回 null 口径一致）
  const diff = end.getTime() - start.getTime()
  if (diff < 0) return null

  const days = Math.floor(diff / DAY_MS)
  const restAfterDays = diff - days * DAY_MS
  const hours = Math.floor(restAfterDays / HOUR_MS)
  const restAfterHours = restAfterDays - hours * HOUR_MS
  const minutes = Math.floor(restAfterHours / MINUTE_MS)
  const restAfterMinutes = restAfterHours - minutes * MINUTE_MS
  const seconds = Math.floor(restAfterMinutes / SECOND_MS)

  return { days, hours, minutes, seconds }
}

/**
 * 「本站已运行：42 天 3 时 20 分 11 秒」这类文案的统一拼装。
 *
 * 前台 Astro 组件与 CMS 注入层共用，保证两边逐字相同（否则块替换会换一套说法）。
 * 各单位前留一个空格，读起来不挤；数值为 0 的单位也保留（「0 分」比直接跳过更完整）。
 */
export function formatSiteAgeElapsed(elapsed: SiteAgeElapsed | null): string {
  if (!elapsed) return ''
  return `${elapsed.days} 天 ${elapsed.hours} 时 ${elapsed.minutes} 分 ${elapsed.seconds} 秒`
}

/** 该时刻在 Asia/Shanghai 落在哪一个日历日（用日期序号表示，避免时区与夏令时干扰） */
function dayIndex(at: Date): number | undefined {
  const parts = toShanghaiParts(at)
  if (!parts) return undefined
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / DAY_MS
}

/**
 * @param since 起始日期，接受 ISO 串 / 时间戳 / Date；后台字段是自由文本，解析不出来就返回 null
 * @param now   比较基准，默认当前时刻
 */
export function siteAge(since?: string | number | Date | null, now = new Date()): SiteAge | null {
  if (since === undefined || since === null || since === '') return null
  const start = since instanceof Date ? since : new Date(since)
  if (Number.isNaN(start.getTime())) return null

  const from = dayIndex(start)
  const to = dayIndex(now)
  if (from === undefined || to === undefined || to < from) return null

  const s = toShanghaiParts(start)!
  const t = toShanghaiParts(now)!
  const [sy, sm, sd] = [Number(s.year), Number(s.month), Number(s.day)]
  const [ty, tm, td] = [Number(t.year), Number(t.month), Number(t.day)]

  // 先数整月：没到「当月几号」就不算满这个月。
  const wholeMonths = (ty - sy) * 12 + (tm - sm) - (td < sd ? 1 : 0)
  const years = Math.floor(wholeMonths / 12)
  const months = wholeMonths % 12
  // 整月推进到的锚点日：目标月没有这一天就夹到月末（1/31 → 2 月取 28）
  const anchor = sy * 12 + (sm - 1) + wholeMonths
  const ay = Math.floor(anchor / 12)
  const am = anchor % 12
  const anchorDay = Math.min(sd, new Date(Date.UTC(ay, am + 1, 0)).getUTCDate())
  const days = to - Date.UTC(ay, am, anchorDay) / DAY_MS

  return { totalDays: to - from, years, months, days }
}
