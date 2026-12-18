/**
 * 访客问候卡：文案拼装与距离计算。
 *
 * 这张卡的数据**因人而异**（访客 IP 决定的属地、距离、时段），
 * 所以前台靠 /api/visitor-info 拿到数据后再填，CMS 注入层拿不到访客 IP
 * （注入请求来自 EdgeOne 网关，不是真实访客），只能输出占位骨架。
 *
 * 文案拼装放在共享包里：Astro 前台与 CMS 注入层用同一套措辞，
 * 否则 CMS 同步一次就会把卡片换成另一套说法。
 */

/** 访客信息（由 /api/visitor-info 返回，前台与 CMS 共用同一形状） */
export interface VisitorInfo {
  /** 访客属地，如「中国 福建 漳州」；查不到时为空串 */
  region: string
  /** 访客完整 IP；查不到时为空串。前台默认不显示它，只在悬停提示里用 */
  ip: string
  /** 访客脱敏 IP（默认展示的那一版） */
  maskedIp: string
  /** 访客到博主的距离（公里，真实球面距离）；算不出时为 null */
  distanceKm: number | null
  /** 时段问候语，如「下午好」 */
  greeting: string
}

/**
 * 距离的展示文案。
 *
 * < 1km 写「不到 1 公里」，更近的按米算（朋友串门也得说个具体数）；
 * >= 1km 保留一位小数，超过 1000 公里不再给小数（那时候小数没意义）。
 */
export function formatDistance(km: number | null): string {
  if (km === null || !Number.isFinite(km) || km < 0) return ''
  if (km < 1) return '不到 1 公里'
  if (km >= 1000) return `${Math.round(km).toLocaleString('zh-CN')} 公里`
  return `${km.toFixed(1)} 公里`
}

/**
 * 时段问候语（按 Asia/Shanghai 的小时数）。
 *
 * 与 shared/post-utils 的 getShanghaiPeriod 同一套时间词，
 * 但这里的措辞是问候语（「下午好」而不是「下午」）。
 */
export function greetingByHour(hour: number): string {
  if (!Number.isFinite(hour)) return '你好'
  const h = ((Math.floor(hour) % 24) + 24) % 24
  if (h < 5) return '夜深了'
  if (h < 9) return '早上好'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  if (h < 23) return '晚上好'
  return '夜深了'
}

/**
 * 把访客属地拆成「国家 + 省市」两段，分别给两种颜色上色。
 *
 * 数据源 ip.zxinc.org 的 country 字段形如「中国 福建 漳州」/「日本」：
 *   - 只有国家 → 整段算国家
 *   - 有省市 → 第一段是国家，其余合并成「省市」
 *
 * 拆不出来时两段都返回空串，调用方自行决定兜底文案。
 */
export function splitRegion(region: string): { country: string; province: string } {
  const text = (region ?? '').trim()
  if (!text) return { country: '', province: '' }
  const parts = text.split(/\s+/).filter(Boolean)
  if (parts.length <= 1) return { country: text, province: '' }
  return { country: parts[0] ?? '', province: parts.slice(1).join(' ') }
}

/**
 * 属地整段的展示文案：国家与省市之间留一个空格（图片里的「中国 福建 漳州」就是这种）。
 *
 * 单独返回 country/province 是为了给两段分别上色；这一份是给「不分色」的场景用的。
 */
export function regionText(region: string): string {
  const { country, province } = splitRegion(region)
  if (country && province) return `${country} ${province}`
  return country || province
}

/**
 * IP 脱敏：保留前两段与后一段，中间用 * 代替。
 *
 * 「你的网络 IP 为」这一行会出现在公开页面上，完整 IP 不该裸奔；
 * 保留首尾足够让访客自己认得出是哪个地址。
 */
 function maskIp(ip: string): string {
  const text = (ip ?? '').trim()
  if (!text) return ''
  if (text.includes(':')) {
    // IPv6：只留前两段，后面的全打码
    const groups = text.split(':')
    if (groups.length <= 2) return text
    return `${groups[0]}:${groups[1]}:****`
  }
  const parts = text.split('.')
  if (parts.length !== 4) return text
  return `${parts[0]}.${parts[1]}.***.${parts[3]}`
}

/** 一次性拿到「国家 + 省市」的脱敏属地文案 */
export function formatRegion(region: string): { country: string; province: string } {
  const { country, province } = splitRegion(region)
  return { country, province }
}

export { maskIp }
