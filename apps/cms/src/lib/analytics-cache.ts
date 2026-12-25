/**
 * 统计平台公开配置的进程内轻量缓存（独立模块，避免 Global 钩子与 payload.config 循环引用）。
 * 挂在 globalThis 上：Next 不同路由各自打包模块实例时，写缓存与失效仍指向同一份数据。
 */
import type { AnalyticsRuntimePayload } from 'cloud-blog/shared/analytics-presets'

const CACHE_KEY = '__cloudAnalyticsRuntimeCache'
const CACHE_TTL_MS = 3_000

interface CacheBox {
  entry: { payload: AnalyticsRuntimePayload; at: number } | null
}

function box(): CacheBox {
  const g = globalThis as Record<string, unknown>
  if (!g[CACHE_KEY]) g[CACHE_KEY] = { entry: null }
  return g[CACHE_KEY] as CacheBox
}

/**
 * 读取缓存的公开统计配置
 * @returns 未过期返回 AnalyticsRuntimePayload，否则返回 null
 */
export function getCachedAnalyticsPayload(): AnalyticsRuntimePayload | null {
  const entry = box().entry
  if (!entry) return null
  if (Date.now() - entry.at > CACHE_TTL_MS) return null
  return entry.payload
}

/**
 * 写入公开统计配置缓存
 * @param payload - 公开配置负载
 */
export function setCachedAnalyticsPayload(payload: AnalyticsRuntimePayload): void {
  box().entry = { payload, at: Date.now() }
}

/**
 * 清空公开统计配置缓存（保存/全局 afterChange 时调用，让下一生效请求立刻读最新值）
 */
export function invalidateAnalyticsCache(): void {
  box().entry = null
}
