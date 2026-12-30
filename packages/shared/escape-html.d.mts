/** 基础 HTML 转义：& < > " */
export function escapeHtml(value: unknown): string
/** 严格 HTML 转义：额外把单引号转成 &#39; */
export function escapeHtmlStrict(value: unknown): string
