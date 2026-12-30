/**
 * HTML 转义工具（全站唯一实现）
 *
 * 独立成 .mjs 而不是写在 html-safety.ts 里：remark/rehype 插件（.mjs）在 Astro 配置、
 * Next 构建、裸 Node 三种环境下都要被加载，无法稳定 import TypeScript 源码；
 * 由 html-safety.ts 统一转出，业务代码一律从 `cloud-blog/shared/html-safety` 引用。
 */

/**
 * 基础 HTML 转义：& < > "（用于 HTML 文本节点与双引号属性值）
 * @param {unknown} value - 待转义的值（null/undefined 按空串处理）
 * @returns {string} 转义后的字符串
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/**
 * 严格转义：在基础转义之上再处理单引号（' → &#39;）
 * 用于邮件 HTML、评论正文回退等“整段 HTML 字符串拼接”的场景，避免单引号属性值逃逸。
 * @param {unknown} value - 待转义的值
 * @returns {string} 转义后的字符串
 */
export function escapeHtmlStrict(value) {
  return escapeHtml(value).replaceAll("'", '&#39;')
}
