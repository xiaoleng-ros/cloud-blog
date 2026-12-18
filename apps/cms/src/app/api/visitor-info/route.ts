/**
 * 访客信息接口：属地、距离、时段问候。
 *
 * 这张卡的数据**因访客而异**，所以只能走独立接口按请求实时查，
 * 不能进 /api/blog-sync 的区块快照（那里是全站共用的静态外壳）。
 *
 * ==================== 隐私边界 ====================
 *
 * 1. **默认只展示脱敏 IP**：接口同时返回完整 IP（`ip`）与脱敏 IP（`maskedIp`），
 *    前台默认渲染脱敏版，鼠标悬停才在 title 里显示完整 IP。
 *    完整 IP 是**访客自己的**地址（不是别人的），展示给他本人没有问题。
 * 2. **不写库、不计数**：只读不写，访客每次刷新都会重新查一遍，
 *    没有「谁来过」的历史记录。
 * 3. **外网查询失败一律降级**：拿不到属地就返回空串，
 *    卡片显示兜底文案，绝不因为第三方接口挂了而 500。
 */
import { NextResponse, type NextRequest } from 'next/server'
import { clientIp } from '../../../lib/client-ip'
import { preflightResponse, withCors } from '../../../lib/cors'
import { greetingByHour, maskIp } from 'cloud-blog/shared/visitor-greeting'

export const dynamic = 'force-dynamic'

/**
 * 单次外部查询超时（毫秒）。第三方接口慢的时候不能让首屏卡住。
 *
 * 放宽到 4s：冷启动后第一次请求常因 DNS 尚未就绪而超时（实测 3.3s 才失败），
 * 2.5s 会让第一批访客看到「远方」。加上重试后总耗时仍可控。
 */
const GEO_TIMEOUT = 4000
/** 查询失败时的重试次数（总尝试次数 = GEO_RETRIES + 1）。 */
const GEO_RETRIES = 1

/** 博主所在地的经纬度（福建 漳州）。距离按球面距离算。 */
const OWNER_LAT = 24.513
const OWNER_LON = 117.647
/** 地球半径（公里），用于大圆距离。 */
const EARTH_RADIUS_KM = 6371

interface GeoResult {
  country: string
  region: string
  city: string
  lat: number
  lon: number
}

/**
 * 属地数据源（按顺序尝试，前一个失败自动切下一个）。
 *
 * 两个源都免费、无需 key、都返回中文国家/省/市 + 经纬度：
 *   - ip-api.com：http、字段名 status/country/regionName/city/lat/lon
 *   - ipwho.is：https、字段名 success/country/region/city/latitude/longitude
 *
 * ⚠️ ip-api.com 的 fields 里绝不能加 message：带 message 会触发它的付费字段策略，
 * 免费 key 下连接会被直接挂起（实测 connect timeout 10s，不是响应变慢）。
 */
const GEO_SOURCES: Array<{
  url: (ip: string) => string
  parse: (body: any) => GeoResult | null
}> = [
  {
    url: (ip) =>
      `http://ip-api.com/json/${encodeURIComponent(ip)}` +
      '?lang=zh-CN&fields=status,country,regionName,city,lat,lon',
    parse: (body) => {
      if (body?.status !== 'success') return null
      const country = String(body.country ?? '').trim()
      const region = String(body.regionName ?? '').trim()
      const city = String(body.city ?? '').trim()
      if (!country && !region && !city) return null
      return {
        country,
        region,
        city,
        lat: Number(body.lat),
        lon: Number(body.lon),
      }
    },
  },
  {
    url: (ip) => `https://ipwho.is/${encodeURIComponent(ip)}?lang=zh-CN`,
    parse: (body) => {
      if (body?.success !== true) return null
      const country = String(body.country ?? '').trim()
      const region = String(body.region ?? '').trim()
      const city = String(body.city ?? '').trim()
      if (!country && !region && !city) return null
      return {
        country,
        region,
        city,
        lat: Number(body.latitude),
        lon: Number(body.longitude),
      }
    },
  },
]

/**
 * 属地查询缓存。
 *
 * ip-api.com 免费额度按请求数限流（45 次/分钟），而这张卡每个访客都会打一次 ——
 * 不缓存的话，几十个访客刷新一轮就把额度耗光，后续访客全部拿不到属地。
 * 属地对同一个 IP 来说几乎不变，缓存 6 小时完全够。
 */
const geoCache = new Map<string, { value: GeoResult | null; expires: number }>()
const GEO_TTL_OK = 6 * 60 * 60 * 1000
/**
 * 失败结果的缓存时长（秒）。
 *
 * 故意压得很短：失败多半是「限流/网络抖动」这类**瞬时**问题，
 * 缓存 10 分钟会把一次限流放大成十分钟的空属地。60 秒足够挡住重复重试，
 * 又能让下一次访问很快恢复。
 */
const GEO_TTL_FAIL = 60 * 1000

/**
 * 串行队列：同一时刻只允许一个外部属地查询在跑。
 *
 * 为什么必须串行：ip-api.com 的免费额度按「每分钟请求数」限流，超了不是返回 429，
 * 而是**把连接挂起**（实测挂 8s 才断）。并发几个访客一起进来就会一起被挂住，
 * 结果是所有人超时、属地全空。
 *
 * 串行化后，即使来 10 个新 IP，也是一个接一个查（每个约 300ms~1s），
 * 既不会触发限流，也不会把请求拖死。
 */
let geoQueue: Promise<unknown> = Promise.resolve()
/** 队列里最多排多少人；超了直接放弃（返回查不到），不让请求无限堆积。 */
const GEO_QUEUE_MAX = 20
let geoQueueLength = 0

function enqueueGeo<T>(task: () => Promise<T>): Promise<T> {
  if (geoQueueLength >= GEO_QUEUE_MAX) {
    return Promise.reject(new Error('geo queue full'))
  }
  geoQueueLength += 1
  const run = geoQueue.then(task, task)
  // 让队列本身不因某个任务失败而中断
  geoQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run.finally(() => {
    geoQueueLength -= 1
  })
}

/**
 * 球面大圆距离（haversine），单位公里。
 *
 * 用它而不是「经纬度差 × 111km」的平面近似：
 * 高纬地区平面近似会明显偏小，跨国距离更是离谱。
 */
function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number | null {
  if (![lat1, lon1, lat2, lon2].every((n) => Number.isFinite(n))) return null
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  // 2R·asin(√a)：a 接近 1 时（对跖点）asin 会不稳，用 atan2 更稳
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return EARTH_RADIUS_KM * c
}

/**
 * 查访客属地与经纬度（多源故障转移）。
 *
 * 主源 ip-api.com、备源 ipwho.is：都是免费、无需 key、都给中文国家/省/市 + 经纬度。
 *
 * 为什么要有备源：ip-api.com 免费额度限流很紧（45 次/分钟），超了**不是返回 429，
 * 而是挂住连接**（实测挂 8s）。并发几个访客一起进来就会一起被挂住。
 * 串行队列能缓解，但突发流量仍可能把主源打挂 —— 这时切备源，属地照样出得来。
 *
 * 失败一律返回 null（调用方降级），绝不抛错。
 */
async function lookupGeo(ip: string): Promise<GeoResult | null> {
  const cached = geoCache.get(ip)
  if (cached) {
    if (cached.expires < Date.now()) geoCache.delete(ip)
    else return cached.value
  }

  for (const source of GEO_SOURCES) {
    for (let attempt = 0; attempt <= GEO_RETRIES; attempt++) {
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), GEO_TIMEOUT)
        // 串行执行：见 enqueueGeo 的注释（并发会触发限流挂连接）
        const response = await enqueueGeo(() =>
          fetch(source.url(ip), {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
        )
        clearTimeout(timer)
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const value = source.parse(await response.json())
        if (!value) throw new Error('parse failed')
        geoCache.set(ip, { value, expires: Date.now() + GEO_TTL_OK })
        return value
      } catch {
        // 失败就换一次再试：冷启动 DNS 未就绪是最常见的失败原因，重试一次通常就好。
        if (attempt < GEO_RETRIES) continue
      }
    }
    // 这个源彻底不行，换下一个源
  }

  // 所有源都失败：短暂缓存失败结果，避免同一 IP 反复打外网。
  // TTL 短（1 分钟），下一次访问很快会再试。
  geoCache.set(ip, { value: null, expires: Date.now() + GEO_TTL_FAIL })
  return null
}

/** 上海时区当前小时数（0–23）。问候语按访客本地时间给，更贴合「下午好」的语义。 */
function shanghaiHour(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date())
  const hour = Number(parts)
  return Number.isFinite(hour) ? hour : 12
}

export async function GET(request: NextRequest) {
  const ip = clientIp(request)
  const greeting = greetingByHour(shanghaiHour())

  // 拿不到可信 IP（内网访问 / 平台没注入 XFF）：只给问候语，其余留空。
  // 这不是错误 —— 前台会显示「欢迎来访」的兜底文案。
  if (!ip) {
    return withCors(
      request,
      NextResponse.json(
        { region: '', ip: '', maskedIp: '', distanceKm: null, greeting },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } },
      ),
    )
  }

  const geo = await lookupGeo(ip)
  if (!geo) {
    // 属地查不到（第三方接口挂了/限流），但 IP 本身是可信的，照样给出去。
    return withCors(
      request,
      NextResponse.json(
        { region: '', ip, maskedIp: maskIp(ip), distanceKm: null, greeting },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } },
      ),
    )
  }

  const parts = [geo.country, geo.region, geo.city].filter(Boolean)
  const region = parts.join(' ')
  const km = distanceKm(geo.lat, geo.lon, OWNER_LAT, OWNER_LON)

  return withCors(
    request,
    NextResponse.json(
      // ip 给完整值：前台默认只显示脱敏版，鼠标悬停才展示完整 IP（title 属性）。
      // 这是访客自己的 IP，不是别人的 —— 展示给他本人没有问题。
      { region, ip, maskedIp: maskIp(ip), distanceKm: km, greeting },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    ),
  )
}

/** CORS 预检：本地 dev 前台 3000/4321 与后台 9527 跨端口时必需 */
export async function OPTIONS(request: NextRequest) {
  return preflightResponse(request)
}
