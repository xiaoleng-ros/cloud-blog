/**
 * 渲染层基础工具：转义、日期、文章路径
 *
 * 渲染层按页面拆分的子模块之一；输出必须与拆分前逐字相同
 * （对照脚本：apps/cms/scripts/verify-render-parity.mjs）。
 */

import type { MdEntry } from '../blog-sync'
import { getPostCategorySegment, getPostSlugSegment, toShanghaiParts } from 'cloud-blog/shared/post-utils'

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** 属性值转义（用于 class 等） */

export const escapeAttr = escapeHtml

export const toDate = (value?: unknown): Date | undefined => (value ? new Date(String(value)) : undefined)

/**
 * 把任意日期输入归一化成 ISO 字符串；非法日期返回 undefined（不抛错）。
 *
 * 为什么需要它：post.data.date 在同步链路里是**字符串**（`String(doc.createdAt)`，
 * 见 blog-sync.ts 的 fetchPosts），字符串没有 .toISOString() 方法，直接调会抛
 * `TypeError: post.data.date?.toISOString is not a function`，整个区块渲染失败。
 * Astro 模板侧由 content schema 的 z.coerce.date() 保证是 Date，CMS 侧没有这层保证，
 * 所以渲染层统一走这个归一化函数。
 */
export const toIso = (value?: unknown): string | undefined => {
  const d = toDate(value)
  if (!d || isNaN(d.getTime())) return undefined
  return d.toISOString()
}

/** 当前年份（Asia/Shanghai），与前台 Astro 模板同口径，避免运行机 TZ 造成跨年一天错位 */

export const currentYearShanghai = () => Number(toShanghaiParts(new Date())?.year)

// ---------------------------------------------------------------------------
// 站点设置 / Hero / 社交 / 页脚（与前台 site-settings.ts 逻辑一致）
// ---------------------------------------------------------------------------

export const postCategoryName = (post: MdEntry): string => getPostCategorySegment(post)

/**
 * 文章详情页路径：/posts/{分类标识}/{英文slug 或数字ID}
 *
 * 末段优先用后台填的英文 slug，留空回退数字 ID（详见 shared/post-utils 的 getPostSlugSegment）。
 *
 * 末尾**不带**尾斜杠。EdgeOne CDN 会在函数之前把所有带尾斜杠的 URL 308 去斜杠，
 * 而它的 Location 头把 UTF-8 字节按 latin1 输出 —— `/posts/日常生活/46/` 会被跳到
 * `/posts/æ¥å¸¸çæ´»/46`（乱码）→ 404。不带斜杠的请求不触发这条 308。
 */

export const getPostPath = (post: MdEntry) =>
  `/posts/${encodeURIComponent(postCategoryName(post))}/${encodeURIComponent(getPostSlugSegment(post) ?? String(post.id))}`

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

/** HTML 转义（用于所有动态文本） */
