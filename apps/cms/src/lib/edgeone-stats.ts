/**
 * 腾讯云 EdgeOne「流量数据」卡真实数据源。
 *
 * 调用 EdgeOne 数据分析接口 DescribeTimingL7AnalysisData（teo.tencentcloudapi.com，
 * 云 API 3.0 TC3-HMAC-SHA256 签名，纯 node:crypto 实现，不引入 SDK）：
 *   - 近 24 小时、1 小时粒度
 *   - l7Flow_outFlux：EdgeOne 响应流量（Byte）→ 卡片「流量」与折线图
 *   - l7Flow_request：访问请求数（次）→ 卡片「请求数」
 *   - l7Flow_avgResponseTime：平均响应耗时（ms）→ 卡片「平均耗时」（按请求量加权）
 *
 * 凭据从环境变量读取：EDGEONE_SECRET_ID / EDGEONE_SECRET_KEY（腾讯云 CAM API 密钥），
 * 可选 EDGEONE_ZONE_ID 指定站点，缺省用 `*` 查主账号下全部站点。
 * 官方说明数据有约 10 分钟延迟，因此进程内缓存 10 分钟，避免每个访客都打一次腾讯云 API。
 */
import { createHash, createHmac } from 'node:crypto'

const HOST = 'teo.tencentcloudapi.com'
const ACTION = 'DescribeTimingL7AnalysisData'
const VERSION = '2022-09-01'
/** 接口数据延迟约 10 分钟，查询终点回退这么久 */
const DATA_LAG_MS = 10 * 60 * 1000
/** 查询窗口：近 24 小时 */
const WINDOW_MS = 24 * 60 * 60 * 1000
/** 结果进程内缓存时长（与官方数据延迟同量级） */
const CACHE_TTL_MS = 10 * 60 * 1000

export interface EdgeOneTrafficSummary {
  available: boolean
  /** 近 24 小时总流量（Byte） */
  trafficBytes: number
  /** 近 24 小时总请求数（次） */
  requests: number
  /** 加权平均响应耗时（ms） */
  avgTimeMs: number
  /** 逐小时流量点（折线图用，按时间升序） */
  points: { t: number; bytes: number }[]
  /** 数据统计到的时刻（ISO 串） */
  updatedAt: string | null
}

/** 进程内缓存：模块级变量 + 时间戳（TTL 内直接复用，避免高频打腾讯云 API） */
let cache: { at: number; data: EdgeOneTrafficSummary } | null = null

/** ISO8601 带时区偏移的时间戳（腾讯云要求形如 2022-08-29T19:17:59+08:00） */
function isoWithOffset(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number, len = 2) => String(n).padStart(len, '0')
  const offsetMin = -d.getTimezoneOffset()
  const sign = offsetMin >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMin)
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  )
}

/**
 * 生成腾讯云 API 3.0 的 TC3-HMAC-SHA256 签名请求头
 * @param payload - JSON 请求体
 * @returns 可直接用于 fetch 的鉴权头
 */
function signedHeaders(payload: string): Record<string, string> {
  const secretId = process.env.EDGEONE_SECRET_ID ?? ''
  const secretKey = process.env.EDGEONE_SECRET_KEY ?? ''
  const now = Math.floor(Date.now() / 1000)
  const date = new Date(now * 1000).toISOString().slice(0, 10) // UTC yyyy-MM-dd

  const hashedPayload = createHash('sha256').update(payload).digest('hex')
  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/json; charset=utf-8\nhost:${HOST}\n`,
    'content-type;host',
    hashedPayload,
  ].join('\n')

  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(now),
    `${date}/${'teo'}/tc3_request`,
    createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n')

  // kSigning = HMAC(HMAC(HMAC('TC3'+SecretKey, Date), Service), 'tc3_request')
  let kDate = createHmac('sha256', `TC3${secretKey}`).update(date).digest()
  const kService = createHmac('sha256', kDate).update('teo').digest()
  const kSigning = createHmac('sha256', kService).update('tc3_request').digest()
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex')

  return {
    'Content-Type': 'application/json; charset=utf-8',
    Host: HOST,
    'X-TC-Action': ACTION,
    'X-TC-Version': VERSION,
    'X-TC-Timestamp': String(now),
    Authorization:
      `TC3-HMAC-SHA256 Credential=${secretId}/${date}/teo/tc3_request, ` +
      `SignedHeaders=content-type;host, Signature=${signature}`,
  }
}

/** 空结果（未配置密钥 / 查询失败时返回，前端据此隐藏卡片） */
function unavailable(): EdgeOneTrafficSummary {
  return { available: false, trafficBytes: 0, requests: 0, avgTimeMs: 0, points: [], updatedAt: null }
}

/** 从时序明细里取指定指标的记录 */
function metricOf(
  data: { TypeValue?: { MetricName?: string; Detail?: { Timestamp: number; Value: number }[]; Avg?: number }[] } | undefined,
  name: string,
): { Detail: { Timestamp: number; Value: number }[]; Avg: number } | null {
  const hit = data?.TypeValue?.find((item) => item?.MetricName === name)
  if (!hit) return null
  return { Detail: Array.isArray(hit.Detail) ? hit.Detail : [], Avg: Number(hit.Avg ?? 0) }
}

/**
 * 查询近 24 小时 EdgeOne 流量统计（带 10 分钟进程内缓存）
 * @returns 汇总数据；未配置密钥或查询失败时 available=false
 */
export async function getEdgeOneTraffic(): Promise<EdgeOneTrafficSummary> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.data

  const secretId = process.env.EDGEONE_SECRET_ID ?? ''
  const secretKey = process.env.EDGEONE_SECRET_KEY ?? ''
  if (!secretId || !secretKey) return unavailable()

  try {
    const end = Date.now() - DATA_LAG_MS
    const start = end - WINDOW_MS
    const zoneId = process.env.EDGEONE_ZONE_ID?.trim() || '*'
    const payload = JSON.stringify({
      StartTime: isoWithOffset(start),
      EndTime: isoWithOffset(end),
      Interval: 'hour',
      MetricNames: ['l7Flow_outFlux', 'l7Flow_request', 'l7Flow_avgResponseTime'],
      ZoneIds: [zoneId],
    })

    const res = await fetch(`https://${HOST}/`, {
      method: 'POST',
      headers: signedHeaders(payload),
      body: payload,
      signal: AbortSignal.timeout(10_000),
    })
    const json = (await res.json()) as {
      Response?: {
        Error?: { Code?: string; Message?: string }
        Data?: { TypeValue?: { MetricName?: string; Detail?: { Timestamp: number; Value: number }[] }[] }[]
      }
    }
    const resp = json.Response
    if (!res.ok || resp?.Error) {
      throw new Error(`EdgeOne API ${resp?.Error?.Code ?? res.status}: ${resp?.Error?.Message ?? '请求失败'}`)
    }

    const flux = metricOf(resp?.Data?.[0], 'l7Flow_outFlux')
    const req = metricOf(resp?.Data?.[0], 'l7Flow_request')
    const avgTime = metricOf(resp?.Data?.[0], 'l7Flow_avgResponseTime')

    const points = (flux?.Detail ?? [])
      .map((d) => ({ t: d.Timestamp * 1000, bytes: Number(d.Value ?? 0) }))
      .sort((a, b) => a.t - b.t)
    const trafficBytes = points.reduce((sum, p) => sum + p.bytes, 0)
    const requestDetail = req?.Detail ?? []
    const requests = requestDetail.reduce((sum, d) => sum + Number(d.Value ?? 0), 0)

    // 平均耗时按小时请求量加权平均（直接取 Sum/Avg 口径都会被低峰小时带偏）
    let weightSum = 0
    let acc = 0
    for (const d of avgTime?.Detail ?? []) {
      const reqCount = requestDetail.find((r) => r.Timestamp === d.Timestamp)?.Value ?? 0
      acc += Number(d.Value ?? 0) * Number(reqCount ?? 0)
      weightSum += Number(reqCount ?? 0)
    }
    const avgTimeMs = weightSum > 0 ? Math.round(acc / weightSum) : Math.round(avgTime?.Avg ?? 0)

    const data: EdgeOneTrafficSummary = {
      available: true,
      trafficBytes,
      requests,
      avgTimeMs,
      points,
      updatedAt: new Date(end).toISOString(),
    }
    cache = { at: Date.now(), data }
    return data
  } catch (err) {
    console.warn('[edgeone-stats] 查询流量数据失败:', (err as Error).message)
    // 失败时若有过期缓存就先用旧值顶上（比直接隐藏卡片体验好）
    if (cache) return cache.data
    return unavailable()
  }
}
