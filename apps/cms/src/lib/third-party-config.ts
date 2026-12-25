/**
 * 第三方配置（百度统计 OpenAPI、百度统计 Key、SMTP 邮件、文件存储、hCaptcha）读写与校验。
 *
 * 落库位置：Global `analytics` 的 `third_party` jsonb 列（单 JSON 对象存全部 5 个分区）。
 * - 「百度统计 Key」同时同步到 `items` 中 platformId='baidu' 的项，复用现有前台 hm.js 注入链路。
 * - 读取带 3 秒进程内缓存：评论人机校验 / SMTP 发信频繁读取时不打满数据库，保存后立即清缓存。
 */
import { extractSiteId } from 'cloud-blog/shared/analytics-presets'
import { getDb } from './blog-sync'
import { invalidateAnalyticsCache } from './analytics-cache'
import { resolveStorageConfig, type StorageConfig } from './supabase-storage'

export interface BaiduStatsConfig {
  siteId: string
  accessToken: string
  refreshToken: string
  apiKey: string
  secretKey: string
  tokenUpdatedAt: string
}

export interface SmtpConfig {
  host: string
  port: string
  user: string
  pass: string
}

export interface StorageOverrideConfig {
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  endpoint: string
  publicBase: string
  updatedAt: string
}

export interface HcaptchaConfig {
  enabled: boolean
  siteKey: string
  secretKey: string
}

export interface ThirdPartyConfig {
  baiduStats: BaiduStatsConfig
  baiduKey: string
  smtp: SmtpConfig
  storage: StorageOverrideConfig
  hcaptcha: HcaptchaConfig
}

export type ThirdPartySection = 'baidu-stats' | 'baidu-key' | 'smtp' | 'storage' | 'hcaptcha'

const CACHE_KEY = '__cloudThirdPartyConfigCache'
const CACHE_TTL_MS = 3_000

interface CacheBox {
  value: ThirdPartyConfig | null
  at: number
}

function cacheBox(): CacheBox {
  const g = globalThis as Record<string, unknown>
  if (!g[CACHE_KEY]) g[CACHE_KEY] = { value: null, at: 0 }
  return g[CACHE_KEY] as CacheBox
}

/** 字符串字段安全归一化（字符串去首尾空白；有限数字自动转字符串，兼容端口/站点 ID 传数字） */
function str(value: unknown, max = 2000): string {
  if (typeof value === 'string') return value.trim().slice(0, max)
  if (typeof value === 'number' && Number.isFinite(value)) return String(value).slice(0, max)
  return ''
}

/** 把数据库里的任意 JSON 归一化为完整结构（兼容历史空对象/字段缺失） */
export function normalizeThirdParty(raw: unknown, fallbackBaiduKey = ''): ThirdPartyConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const baidu = (obj.baiduStats && typeof obj.baiduStats === 'object' ? obj.baiduStats : {}) as Record<string, unknown>
  const smtp = (obj.smtp && typeof obj.smtp === 'object' ? obj.smtp : {}) as Record<string, unknown>
  const storage = (obj.storage && typeof obj.storage === 'object' ? obj.storage : {}) as Record<string, unknown>
  const captcha = (obj.hcaptcha && typeof obj.hcaptcha === 'object' ? obj.hcaptcha : {}) as Record<string, unknown>

  return {
    baiduStats: {
      siteId: str(baidu.siteId, 40),
      accessToken: str(baidu.accessToken, 500),
      refreshToken: str(baidu.refreshToken, 500),
      apiKey: str(baidu.apiKey, 200),
      secretKey: str(baidu.secretKey, 200),
      tokenUpdatedAt: str(baidu.tokenUpdatedAt, 40),
    },
    baiduKey: str(obj.baiduKey, 64) || fallbackBaiduKey,
    smtp: {
      host: str(smtp.host, 200),
      port: str(smtp.port, 10),
      user: str(smtp.user, 200),
      pass: str(smtp.pass, 300),
    },
    storage: {
      accessKeyId: str(storage.accessKeyId, 200),
      secretAccessKey: str(storage.secretAccessKey, 200),
      bucket: str(storage.bucket, 120),
      endpoint: str(storage.endpoint, 300),
      publicBase: str(storage.publicBase, 300),
      updatedAt: str(storage.updatedAt, 40),
    },
    hcaptcha: {
      enabled: captcha.enabled === true,
      siteKey: str(captcha.siteKey, 200),
      secretKey: str(captcha.secretKey, 200),
    },
  }
}

/**
 * 读取第三方配置（3 秒缓存）
 * @param force - 为 true 时跳过缓存强制查库
 * @returns 完整的 ThirdPartyConfig
 */
export async function readThirdPartyConfig(force = false): Promise<ThirdPartyConfig> {
  const box = cacheBox()
  if (!force && box.value && Date.now() - box.at < CACHE_TTL_MS) return box.value

  const payload = await getDb()
  const doc = (await payload.findGlobal({ slug: 'analytics', overrideAccess: true, depth: 0 })) as unknown as {
    items?: Array<{ platformId?: string; siteId?: string }>
    thirdParty?: unknown
  }
  const items = Array.isArray(doc?.items) ? doc.items : []
  const baiduItem = items.find((it) => it?.platformId === 'baidu' && it.siteId)
  const value = normalizeThirdParty(doc?.thirdParty, baiduItem?.siteId ? String(baiduItem.siteId) : '')
  box.value = value
  box.at = Date.now()
  return value
}

/** 清空第三方配置进程内缓存 */
export function invalidateThirdPartyCache(): void {
  const box = cacheBox()
  box.value = null
  box.at = 0
}

/**
 * 计算当前实际生效的对象存储配置：环境变量为底，数据库保存的非空字段覆盖。
 * @param cfg - 可选，已读出的第三方配置
 * @returns 与 resolveStorageConfig 同构的存储配置（含 ready 标志）
 */
export function effectiveStorageFromConfig(cfg: ThirdPartyConfig): StorageConfig {
  const env = resolveStorageConfig()
  const s = cfg.storage
  const merged = {
    accessKeyId: s.accessKeyId || env.accessKeyId,
    secretAccessKey: s.secretAccessKey || env.secretAccessKey,
    bucket: s.bucket || env.bucket,
    endpoint: s.endpoint || env.endpoint,
    publicBase: s.publicBase || env.publicBase,
  }
  return {
    ...merged,
    ready: Boolean(
      merged.accessKeyId && merged.secretAccessKey && merged.bucket && merged.endpoint && merged.publicBase,
    ),
  }
}

/**
 * 异步获取生效存储配置（供评论配图上传等运行时路径使用）
 * @returns 实际生效的 StorageConfig
 */
export async function resolveEffectiveStorageConfig(): Promise<StorageConfig> {
  try {
    const cfg = await readThirdPartyConfig()
    return effectiveStorageFromConfig(cfg)
  } catch {
    return resolveStorageConfig()
  }
}

/**
 * 后台页面读取用：返回表单回显值与存储状态
 * @returns 后台 GET /api/admin/third-party 的响应体
 */
export async function getAdminThirdPartyPayload() {
  const cfg = await readThirdPartyConfig(true)
  const envStorage = resolveStorageConfig()
  const eff = effectiveStorageFromConfig(cfg)
  return {
    baiduStats: cfg.baiduStats,
    baiduKey: cfg.baiduKey,
    smtp: cfg.smtp,
    storage: {
      // 表单优先回显 DB 覆盖值；没填过 DB 时预填环境变量生效值，保证直接点确定不会把密钥清空
      accessKeyId: cfg.storage.accessKeyId || eff.accessKeyId || '',
      secretAccessKey: cfg.storage.secretAccessKey || eff.secretAccessKey || '',
      bucket: cfg.storage.bucket || eff.bucket || '',
      endpoint: cfg.storage.endpoint || eff.endpoint || '',
      publicBase: cfg.storage.publicBase || eff.publicBase || '',
    },
    storageStatus: {
      ready: eff.ready,
      envReady: envStorage.ready,
      hasOverride: Boolean(cfg.storage.updatedAt),
      endpoint: eff.endpoint || '',
      bucket: eff.bucket || '',
      publicBase: eff.publicBase || '',
    },
    hcaptcha: cfg.hcaptcha,
  }
}

/** 保存辅助：整块读改写回 third_party，同时可选一并写 items（避免分两次 updateGlobal） */
async function persistThirdParty(next: ThirdPartyConfig, nextItems?: unknown) {
  const payload = await getDb()
  await payload.updateGlobal({
    slug: 'analytics',
    overrideAccess: true,
    data: {
      thirdParty: next,
      ...(nextItems !== undefined ? { items: nextItems } : {}),
    } as never,
  })
  invalidateThirdPartyCache()
  invalidateAnalyticsCache()
}

/**
 * 校验并保存单个分区的第三方配置
 * @param section - 分区标识
 * @param input - 前端提交的该分区原始字段对象
 * @returns 保存后的该分区值（供前端立即回填状态）
 */
export async function saveThirdPartySection(section: ThirdPartySection, input: unknown): Promise<unknown> {
  if (!input || typeof input !== 'object') throw new Error('请求参数格式不正确')
  const raw = input as Record<string, unknown>
  const current = await readThirdPartyConfig(true)

  if (section === 'baidu-stats') {
    const siteId = str(raw.siteId, 40)
    const accessToken = str(raw.accessToken, 500)
    if (!siteId) throw new Error('请填写站点 ID')
    if (!/^\d+$/.test(siteId)) throw new Error('站点 ID 应为数字（百度统计后台「网站列表」中的站点 ID）')
    if (!accessToken) throw new Error('请填写 Access Token')

    const prevToken = current.baiduStats.accessToken
    current.baiduStats = {
      siteId,
      accessToken,
      refreshToken: str(raw.refreshToken, 500),
      apiKey: str(raw.apiKey, 200),
      secretKey: str(raw.secretKey, 200),
      tokenUpdatedAt:
        accessToken !== prevToken
          ? new Date().toISOString()
          : current.baiduStats.tokenUpdatedAt || new Date().toISOString(),
    }
    await persistThirdParty(current)

    // 配置了 Refresh Token 三件套时，后台异步校验并换取最新 Access Token（不阻塞保存响应）
    if (current.baiduStats.refreshToken && current.baiduStats.apiKey && current.baiduStats.secretKey) {
      void import('./baidu-tongji')
        .then((m) => m.refreshBaiduAccessToken(true))
        .catch((err: unknown) => {
          console.warn('[baidu-stats] 保存后自动换取 Access Token 未完成:', err instanceof Error ? err.message : err)
        })
    }
    return current.baiduStats
  }

  if (section === 'baidu-key') {
    const siteId = extractSiteId('baidu', raw.key)
    if (!/^[0-9a-f]{32}$/.test(siteId)) {
      throw new Error('Key 应为 32 位字母数字串（也可直接粘贴完整百度统计代码）')
    }
    current.baiduKey = siteId

    const payload = await getDb()
    const doc = (await payload.findGlobal({ slug: 'analytics', overrideAccess: true, depth: 0 })) as unknown as {
      items?: Array<Record<string, unknown>>
    }
    const items = Array.isArray(doc?.items) ? [...doc.items] : []
    const baiduEntry = {
      platformId: 'baidu',
      name: '百度统计',
      siteId,
      scriptUrl: '',
      customCode: '',
      enabled: true,
    }
    const idx = items.findIndex((it) => it?.platformId === 'baidu')
    if (idx >= 0) items[idx] = { ...items[idx], ...baiduEntry }
    else items.push(baiduEntry)

    await persistThirdParty(current, items)
    return { key: siteId }
  }

  if (section === 'smtp') {
    const host = str(raw.host, 200)
    const port = str(raw.port, 10)
    const user = str(raw.user, 200)
    const pass = str(raw.pass, 300)
    if (!host || /\s/.test(host)) throw new Error('请填写正确的 SMTP 主机（如 smtp.qq.com）')
    const portNum = Number(port)
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) throw new Error('端口号应为 1-65535 的整数')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) throw new Error('发件邮箱账号格式不正确')
    if (!pass) throw new Error('请填写授权码 / 密码')
    current.smtp = { host, port: String(portNum), user, pass }
    await persistThirdParty(current)
    return current.smtp
  }

  if (section === 'storage') {
    const accessKeyId = str(raw.accessKeyId, 200)
    const secretAccessKey = str(raw.secretAccessKey, 200)
    const bucket = str(raw.bucket, 120)
    const endpoint = str(raw.endpoint, 300).replace(/\/+$/, '')
    const publicBase = str(raw.publicBase, 300).replace(/\/+$/, '')
    if (!accessKeyId || !secretAccessKey || !bucket)
      throw new Error('请完整填写 Access Key ID、Secret Access Key 与 Bucket')
    if (!/^https?:\/\/[^\s]+$/i.test(endpoint)) throw new Error('Endpoint 必须是合法的 http(s) 地址')
    if (!/^https?:\/\/[^\s]+$/i.test(publicBase)) throw new Error('公开地址前缀必须是合法的 http(s) 地址')
    current.storage = {
      accessKeyId,
      secretAccessKey,
      bucket,
      endpoint,
      publicBase,
      updatedAt: new Date().toISOString(),
    }
    await persistThirdParty(current)
    return {
      accessKeyId: current.storage.accessKeyId,
      secretAccessKey: current.storage.secretAccessKey,
      bucket: current.storage.bucket,
      endpoint: current.storage.endpoint,
      publicBase: current.storage.publicBase,
    }
  }

  if (section === 'hcaptcha') {
    const enabled = raw.enabled === true
    const siteKey = str(raw.siteKey, 200)
    const secretKey = str(raw.secretKey, 200)
    if (enabled && !siteKey) throw new Error('开启人机验证前请填写 Site Key')
    if (enabled && !secretKey) throw new Error('开启人机验证前请填写 Secret Key')
    current.hcaptcha = { enabled, siteKey, secretKey }
    await persistThirdParty(current)
    return current.hcaptcha
  }

  throw new Error('未知的配置分区')
}
