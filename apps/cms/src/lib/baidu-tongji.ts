/**
 * 百度统计「数据导出」OpenAPI 集成：
 * - Access Token 过期前通过 Refresh Token + ApiKey/SecretKey 自动续期并回写数据库；
 * - onInit 启动定时器（每 6 小时检查一次，token 使用满 6 天或缺失即自动刷新，保证每周自动续期）；
 * - 提供按站点 ID 拉取概览数据的函数（供后端接口/后续数据看板使用）。
 */
import { getDb } from './blog-sync'
import { readThirdPartyConfig, invalidateThirdPartyCache } from './third-party-config'

const TIMER_KEY = '__cloudBaiduTokenAutoRenewTimer'
/** access token 百度官方有效期 30 天，满 6 天即刷新实现「每周自动续期」 */
const REFRESH_AFTER_MS = 6 * 24 * 60 * 60 * 1000

/**
 * 使用 Refresh Token 换取新的 Access Token 并持久化到数据库
 * @param force - 为 true 强制刷新；false 时仅在 token 过期（满 6 天）或缺失时刷新
 * @returns 当前有效的 accessToken（不满足续期条件且已有 token 时返回原 token；无 token 且缺三件套返回空串）
 */
export async function refreshBaiduAccessToken(force = false): Promise<string> {
  const cfg = await readThirdPartyConfig(true)
  const baidu = cfg.baiduStats
  const updatedAtMs = baidu.tokenUpdatedAt ? Date.parse(baidu.tokenUpdatedAt) : 0
  const stale = !updatedAtMs || Date.now() - updatedAtMs >= REFRESH_AFTER_MS

  if (!force && baidu.accessToken && !stale) return baidu.accessToken
  if (!baidu.refreshToken || !baidu.apiKey || !baidu.secretKey) {
    if (baidu.accessToken) return baidu.accessToken
    throw new Error('自动续期需同时填写 Refresh Token、ApiKey（client_id）与 SecretKey（client_secret）')
  }

  const url = new URL('https://openapi.baidu.com/oauth/2.0/token')
  url.searchParams.set('grant_type', 'refresh_token')
  url.searchParams.set('refresh_token', baidu.refreshToken)
  url.searchParams.set('client_id', baidu.apiKey)
  url.searchParams.set('client_secret', baidu.secretKey)

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  let data: {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    error?: string
    error_description?: string
  }
  try {
    const res = await fetch(url.toString(), { signal: ctrl.signal, headers: { Accept: 'application/json' } })
    data = (await res.json().catch(() => ({}))) as typeof data
    if (!res.ok || data.error || !data.access_token) {
      throw new Error(data.error_description || data.error || `百度 OAuth 接口返回 HTTP ${res.status}`)
    }
  } catch (err) {
    throw new Error(`百度 Access Token 刷新失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    clearTimeout(timer)
  }

  // 写回最新 token（保留同分区其它字段与其它分区配置）
  const latest = await readThirdPartyConfig(true)
  latest.baiduStats = {
    ...latest.baiduStats,
    accessToken: data.access_token!,
    refreshToken: data.refresh_token || latest.baiduStats.refreshToken,
    tokenUpdatedAt: new Date().toISOString(),
  }
  const payload = await getDb()
  await payload.updateGlobal({
    slug: 'analytics',
    overrideAccess: true,
    data: { thirdParty: latest } as never,
  })
  invalidateThirdPartyCache()
  return data.access_token!
}

/**
 * 启动百度 token 定时自动续期（挂在 globalThis 上防重复注册，unref 不阻止进程退出）
 */
export function startBaiduTokenAutoRenew(): void {
  const g = globalThis as Record<string, unknown>
  if (g[TIMER_KEY]) return
  const tick = () => {
    void refreshBaiduAccessToken(false).catch((err: unknown) => {
      // 未填写三件套属于正常未启用自动续期，不打警告日志
      if (err instanceof Error && err.message.includes('需同时填写')) return
      console.warn('[baidu-stats] 定时自动续期检查未成功:', err instanceof Error ? err.message : err)
    })
  }
  const interval = setInterval(tick, 6 * 60 * 60 * 1000)
  interval.unref?.()
  const first = setTimeout(tick, 20_000)
  first.unref?.()
  g[TIMER_KEY] = interval
}

/**
 * 调用百度统计「数据导出 API」获取指定日期范围的概览指标
 * @param startDate - 开始日期 YYYY-MM-DD
 * @param endDate - 结束日期 YYYY-MM-DD
 * @returns 百度 API 返回的汇总指标数组
 */
export async function queryBaiduTongjiSummary(startDate: string, endDate: string): Promise<unknown> {
  const cfg = await readThirdPartyConfig(true)
  if (!cfg.baiduStats.siteId) throw new Error('未配置百度统计站点 ID')
  const token = await refreshBaiduAccessToken(false)
  if (!token) throw new Error('未配置百度统计 Access Token')

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  try {
    const res = await fetch('https://api.baidu.com/json/tongji/v1/ReportService/getData', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        header: { password: token, service_type: 'analytics' },
        body: {
          method: 'Analytics.getSummary',
          params: {
            site_id: cfg.baiduStats.siteId,
            start_date: startDate,
            end_date: endDate,
            metrics: 'pv_count,visitor_count,ip_count,bounce_ratio,avg_visit_time',
          },
        },
      }),
    })
    const json = (await res.json().catch(() => null)) as {
      header?: { status?: number; desc?: string; failReason?: Array<{ code?: number; content?: string }> }
    } | null
    if (!res.ok || (json?.header && json.header.status !== 0)) {
      const reason = json?.header?.failReason?.[0]?.content || json?.header?.desc || `HTTP ${res.status}`
      throw new Error(`百度数据导出接口报错：${reason}`)
    }
    return json
  } finally {
    clearTimeout(timer)
  }
}
