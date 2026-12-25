/**
 * 统计分析配置读写与公开负载组装。
 */
import {
  getAnalyticsPreset,
  analyticsStampOf,
  sanitizeAnalyticsItems,
  toPublicAnalyticsItem,
  type AnalyticsPreset,
  type AnalyticsRuntimePayload,
  type StoredAnalyticsItem,
} from 'cloud-blog/shared/analytics-presets'
import { getDb } from './blog-sync'
import { getCachedAnalyticsPayload, setCachedAnalyticsPayload, invalidateAnalyticsCache } from './analytics-cache'

export interface AdminAnalyticsItem extends StoredAnalyticsItem {
  index: number
  platformName: string
  short: string
  color: string
  hostLabel: string
  consoleUrl: string
  docs: string
}

/**
 * 为后台页面拼装带展示元信息的配置列表
 * @param items - 数据库中的原始条目
 * @returns 带名称/品牌色/文档链接的条目列表
 */
export function decorateAnalyticsItems(items: StoredAnalyticsItem[]): AdminAnalyticsItem[] {
  return items.map((item, index) => {
    const preset: AnalyticsPreset | undefined = getAnalyticsPreset(item.platformId)
    return {
      ...item,
      index,
      platformName: preset?.name ?? item.platformId,
      short: preset?.short ?? item.platformId.slice(0, 2).toUpperCase(),
      color: preset?.color ?? '#64748b',
      hostLabel: item.platformId === 'umami' ? item.scriptUrl || preset?.hostLabel || '' : (preset?.hostLabel ?? ''),
      consoleUrl: preset?.consoleUrl ?? '',
      docs: preset?.docs ?? '',
    }
  })
}

/**
 * 从 Global 读取并校验已存配置；表尚未建好等异常一律降级为空数组（绝不拖垮前台页面）
 * @returns 已保存的 StoredAnalyticsItem 数组
 */
export async function readAnalyticsItems(): Promise<StoredAnalyticsItem[]> {
  try {
    const payload = await getDb()
    const doc = await payload.findGlobal({ slug: 'analytics', overrideAccess: true, depth: 0 })
    const raw = (doc as unknown as { items?: unknown })?.items
    if (!Array.isArray(raw) || raw.length === 0) return []
    return sanitizeAnalyticsItems(raw)
  } catch (err) {
    console.warn('[analytics] 读取统计配置失败，本次按空配置处理:', (err as Error).message)
    return []
  }
}

/**
 * 校验并保存统计平台配置
 * @param input - 客户端提交的 items 数组
 * @returns 规范化后的配置数组
 */
export async function saveAnalyticsItems(input: unknown): Promise<StoredAnalyticsItem[]> {
  const items = sanitizeAnalyticsItems(input)
  const payload = await getDb()
  await payload.updateGlobal({ slug: 'analytics', overrideAccess: true, data: { items } as never })
  invalidateAnalyticsCache()
  return items
}

/**
 * 获取下发给前台浏览器的公开统计配置（3s 进程内缓存 + 仅返回 enabled 项）
 * @returns 带版本戳的公开负载
 */
export async function getPublicAnalyticsPayload(): Promise<AnalyticsRuntimePayload> {
  const cached = getCachedAnalyticsPayload()
  if (cached) return cached
  const items = await readAnalyticsItems()
  const publicItems = items.filter((item) => item.enabled).map(toPublicAnalyticsItem)
  const payload: AnalyticsRuntimePayload = { stamp: analyticsStampOf(publicItems), items: publicItems }
  setCachedAnalyticsPayload(payload)
  return payload
}
