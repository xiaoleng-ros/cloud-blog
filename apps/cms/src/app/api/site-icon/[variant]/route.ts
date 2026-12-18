/**
 * 站点图标 / 头像的运行时缩略图端点。
 *
 * GET /api/site-icon/<variant>?v=<siteIcon 短指纹>
 *
 * 为什么需要它：后台「站点设置 → 网站图标（siteIcon）」随时可能更换，
 * 原先 favicon 与各页头像引用构建期静态产物（optimize-site-icons.mjs），
 * 改后台后必须重新部署才会换图。这里改为每次请求按**最新**后台设置读取原图，
 * 用 sharp 生成对应尺寸并做内存缓存；模板里的 URL 带原图地址指纹 v，
 * 后台换图 → 指纹变化 → 浏览器/CDN 立即按新 URL 取新图，无需重新部署。
 *
 * 安全：
 * - 不接受任意 URL 参数，只读后台站点设置里的 siteIcon（管理员可写字段）；
 * - 仅允许 http/https，拒绝回环/内网地址（SSRF 兜底）；
 * - 限制下载体积（25MB）与像素数，请求带超时；
 * - 站内相对地址直接 307 跳转，不去 fetch 自己。
 */

import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { SITE_ICON_VARIANTS, type SiteIconVariant } from 'cloud-blog/shared/site-icon'
import { getSyncData } from '../../../../lib/blog-sync'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** 单张原图下载上限（正常后台图标远小于此值） */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024
/** 解码像素上限，防解压缩炸弹 */
const MAX_INPUT_PIXELS = 50_000_000
/** 内存缓存条数（每个变体一条；后台换图后旧条目自然淘汰） */
const CACHE_LIMIT = 48

interface CachedImage {
  body: ArrayBuffer
  contentType: string
}

const cache = new Map<string, CachedImage>()
/** 同一 key 的并发生成只跑一次，避免多标签页同时请求时重复下载/解码 */
const inFlight = new Map<string, Promise<CachedImage>>()

/**
 * 原图短期缓存：同一张图标的不同变体（favicon / 各尺寸头像）共享一次下载。
 * 首页一次会同时请求 favicon + hero + footer，没有这层就会把 2.4MB 原图拉三遍。
 */
const SOURCE_CACHE_LIMIT = 4
const sourceCache = new Map<string, Buffer>()
const sourceInFlight = new Map<string, Promise<Buffer>>()

async function loadSource(iconUrl: string): Promise<Buffer> {
  const cached = sourceCache.get(iconUrl)
  if (cached) return cached
  let job = sourceInFlight.get(iconUrl)
  if (!job) {
    job = (async () => {
      const res = await fetch(iconUrl, {
        signal: AbortSignal.timeout(15_000),
        headers: { accept: 'image/*' },
        cache: 'no-store',
      })
      if (!res.ok) throw new Error(`fetch siteIcon failed: HTTP ${res.status}`)
      const declaredLength = Number(res.headers.get('content-length') ?? 0)
      if (declaredLength > MAX_SOURCE_BYTES) throw new Error('siteIcon source too large')
      const input = Buffer.from(await res.arrayBuffer())
      if (input.length === 0) throw new Error('siteIcon source is empty')
      if (input.length > MAX_SOURCE_BYTES) throw new Error('siteIcon source too large')
      return input
    })().finally(() => {
      sourceInFlight.delete(iconUrl)
    })
    sourceInFlight.set(iconUrl, job)
  }
  const buf = await job
  sourceCache.set(iconUrl, buf)
  while (sourceCache.size > SOURCE_CACHE_LIMIT) {
    const oldest = sourceCache.keys().next().value
    if (oldest === undefined) break
    sourceCache.delete(oldest)
  }
  return buf
}

function remember(key: string, value: CachedImage): void {
  cache.set(key, value)
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

/** 私有/回环地址判定（hostname 形态：IPv4 点分十进制、IPv6 字面量、localhost） */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return true
  if (host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host === '::1' || host === '::') return true
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true
  // IPv6 ULA / link-local（fc00::/7、fe80::/10）
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) return true
  return false
}

async function generate(iconUrl: string, variant: SiteIconVariant): Promise<CachedImage> {
  const spec = SITE_ICON_VARIANTS[variant]
  const input = await loadSource(iconUrl)

  const pipeline = sharp(input, { failOn: 'none', limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize(spec.size, spec.size, { fit: 'cover', withoutEnlargement: true })

  const body =
    spec.format === 'webp'
      ? await pipeline.webp({ quality: spec.quality }).toBuffer()
      : await pipeline.png({ compressionLevel: 9, palette: true }).toBuffer()

  return { body: new Uint8Array(body).buffer as ArrayBuffer, contentType: spec.format === 'webp' ? 'image/webp' : 'image/png' }
}

function imageResponse(image: CachedImage): NextResponse {
  return new NextResponse(image.body, {
    status: 200,
    headers: {
      'Content-Type': image.contentType,
      'Content-Length': String(image.body.byteLength),
      // 响应体不可变（每次新生成 ArrayBuffer）
      // URL 带 siteIcon 指纹：同一 URL 永远对应同一张原图，可以放心长缓存
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export async function GET(request: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant: rawVariant } = await params
  if (!Object.prototype.hasOwnProperty.call(SITE_ICON_VARIANTS, rawVariant)) {
    return new NextResponse('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
  const variant = rawVariant as SiteIconVariant

  let iconUrl = ''
  try {
    const snapshot = await getSyncData()
    iconUrl = String(snapshot.settings?.siteIcon ?? '').trim()
  } catch (err) {
    console.error('[site-icon] 读取站点设置失败:', err)
    return new NextResponse('Service Unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  if (!iconUrl) {
    // 后台留空 → 与旧行为一致：使用仓库内置默认头像
    return NextResponse.redirect(new URL('/avatars/avatar.png', request.url), {
      status: 307,
      headers: { 'Cache-Control': 'no-store' },
    })
  }

  let target: URL
  try {
    target = new URL(iconUrl, request.url)
  } catch {
    return new NextResponse('Bad Request', { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  // 站内相对地址（本地媒体、/avatars/... 等）：直接跳转，不经过 fetch，避免自请求与内网绕过
  if (!/^https?:\/\//i.test(iconUrl)) {
    return NextResponse.redirect(target, { status: 307, headers: { 'Cache-Control': 'no-store' } })
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return new NextResponse('Bad Request', { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }
  if (isPrivateHost(target.hostname)) {
    return new NextResponse('Bad Request', { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  // 缓存 key 只含「变体 + 原图地址」：站点设置里改别的字段不会触发重新生成
  const key = `${variant}|${iconUrl}`
  const hit = cache.get(key)
  if (hit) return imageResponse(hit)

  let job = inFlight.get(key)
  if (!job) {
    job = generate(iconUrl, variant)
      .then((image) => {
        remember(key, image)
        return image
      })
      .finally(() => {
        inFlight.delete(key)
      })
    inFlight.set(key, job)
  }

  try {
    return imageResponse(await job)
  } catch (err) {
    console.error('[site-icon] 生成缩略图失败:', err)
    return new NextResponse('Bad Gateway', { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
