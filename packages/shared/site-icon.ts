/**
 * 站点图标（后台 SiteSettings.siteIcon）的运行时缩略图地址。
 *
 * 背景：siteIcon 是后台随时可改的字段，原先 favicon / 头像引用构建期生成的
 * 静态小图（optimize-site-icons.mjs），改后台后必须重新部署才会换图。
 * 现在统一指向运行时端点 /api/site-icon/<variant>：请求时按最新后台设置
 * 读取原图、用 sharp 生成对应尺寸并缓存；URL 里的 v 是原图地址的短指纹，
 * 后台换了图 → 指纹变 → 浏览器/CDN 立刻按新 URL 取新图，无需重新部署。
 *
 * 前台（Astro 模板）与 CMS 渲染层共用这一份函数，输出必须逐字一致
 * （apps/cms/scripts/verify-render-parity.mjs 会校验）。
 *
 * 注意：这里只做 URL 拼装，不读环境变量；dev 下 /api/* 已由 Astro dev server
 * 代理到 CMS（apps/blog/astro.config.mjs 的 dev-api-proxy-to-cms），所以 dev 与
 * 生产走同一条路径。
 */

/** 后台 siteIcon 留空时的兜底头像（仓库内置默认图） */
export const SITE_ICON_FALLBACK = '/avatars/avatar.png'

export type SiteIconVariant = 'favicon' | 'apple-touch' | 'avatar-sm' | 'avatar-md' | 'avatar-lg'

export interface SiteIconVariantSpec {
  size: number
  format: 'png' | 'webp'
  quality: number
}

/**
 * 各变体的输出规格（CMS 端点与模板共用）：
 * - favicon      64×64   PNG  浏览器标签页（2x 屏也清晰）
 * - apple-touch  180×180 PNG  苹果主屏图标（必须 PNG）
 * - avatar-sm    80×80   WebP 页脚 / 友链信息小头像（显示 32~40px，2x）
 * - avatar-md    320×320 WebP 关于页头像
 * - avatar-lg    400×400 WebP 首页 Hero 头像（显示 160~176px，2x）
 */
export const SITE_ICON_VARIANTS: Record<SiteIconVariant, SiteIconVariantSpec> = {
  favicon: { size: 64, format: 'png', quality: 100 },
  'apple-touch': { size: 180, format: 'png', quality: 100 },
  'avatar-sm': { size: 80, format: 'webp', quality: 82 },
  'avatar-md': { size: 320, format: 'webp', quality: 80 },
  'avatar-lg': { size: 400, format: 'webp', quality: 80 },
}

/**
 * 短内容指纹（djb2 → base36）：仅用于 URL 缓存键，不是安全哈希。
 * 同一 siteIcon 地址得到同一结果；两端实现相同，可安全用于渲染对照。
 */
export function siteIconVersion(iconUrl: string): string {
  let hash = 5381
  for (let i = 0; i < iconUrl.length; i += 1) {
    hash = ((hash << 5) + hash + iconUrl.charCodeAt(i)) >>> 0
  }
  return hash.toString(36)
}

/**
 * 后台 siteIcon → 指定变体的运行时 URL。
 * 留空时回退仓库内置默认头像（与旧行为一致：留空用默认图）。
 */
export function siteIconUrl(iconUrl: string | null | undefined, variant: SiteIconVariant): string {
  const raw = String(iconUrl ?? '').trim()
  if (!raw) return SITE_ICON_FALLBACK
  return `/api/site-icon/${variant}?v=${siteIconVersion(raw)}`
}
