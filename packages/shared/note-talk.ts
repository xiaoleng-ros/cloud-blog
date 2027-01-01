/**
 * 首页「说说」轮播条：把随笔列表压成一行行纯文本。
 *
 * 前台 Astro 模板（构建期）与 CMS 渲染层（运行时注入 / 同步）都要输出这份文案，
 * 两边必须逐字一致 —— 所以文本提取规则只留这一份实现，谁都不许各写各的。
 *
 * 输入是随笔集合的条目（`{ id, data, body }`）：
 *   - body 是后台 textarea 存的 Markdown 原文（不是渲染后的 HTML）；
 *   - data.date 可能是 Date（Astro content 校验后）或 ISO 字符串（CMS 同步链路），统一按时间戳比较。
 *
 * 排序：日期倒序（最新在前）；同一天按 id 升序做稳定兜底，保证两端顺序确定。
 */

export interface NoteTalkSource {
  id: string | number
  data?: {
    date?: unknown
    title?: unknown
    description?: unknown
  } | null
  body?: string | null
}

/** 没有任何已发布随笔时显示的占位文案（与旧静态模板一致） */
export const NOTE_TALK_PLACEHOLDER = '记录生活与思考的碎片…'

/** 单条最多展示的字数（按 Unicode 码点计，中文/emoji 不截半） */
export const NOTE_TALK_MAX_CHARS = 80

/** 压缩空白并裁剪到指定长度，超出加省略号 */
function truncate(text: string, maxChars: number): string {
  const chars = Array.from(text)
  if (chars.length <= maxChars) return text
  return `${chars.slice(0, maxChars).join('').trimEnd()}…`
}

/**
 * Markdown → 单行纯文本：只留人读的内容，去掉语法符号。
 *
 * 目标是轮播条那一行字好看、不被 `##` / `**` / 代码围栏之类的符号占位；
 * 不追求完整复原渲染结果（正文渲染另有 remark/rehype 链，别在这里重造一遍）。
 */
export function markdownToInlineText(markdown: unknown): string {
  if (typeof markdown !== 'string' || !markdown.trim()) return ''
  let text = markdown.replace(/^\uFEFF/, '')

  // 代码块整段跳过（围栏 / 缩进代码都读不成一句话）
  text = text.replace(/```[\s\S]*?```/g, ' ')
  text = text.replace(/~~~[\s\S]*?~~~/g, ' ')
  // 注释
  text = text.replace(/<!--[\s\S]*?-->/g, ' ')
  // 自动链接整条去掉；其余 HTML 标签只留内容
  text = text.replace(/<https?:\/\/[^>\s]+>/g, ' ')
  text = text.replace(/<[^>\n]+>/g, ' ')
  // 图片去掉；链接保留可读文字
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')

  // 行首块级标记：标题 / 引用 / 分隔线 / 列表（逐行处理，保留行间为空格）
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '')
  text = text.replace(/^[ \t]{0,3}>[ \t]?/gm, '')
  text = text.replace(/^[ \t]{0,3}(?:[-*_][ \t]*){3,}$/gm, ' ')
  text = text.replace(/^[ \t]{0,3}(?:[-*+]|\d+[.)])[ \t]+/gm, '')

  // 行内：代码保留内容、强调/删除线去掉符号
  text = text.replace(/`([^`]*)`/g, '$1')
  text = text.replace(/(\*\*|__)(.*?)\1/g, '$2')
  text = text.replace(/~~(.*?)~~/g, '$1')
  text = text.replace(/\*(.*?)\*/g, '$1')
  text = text.replace(/(^|[^\w])_(.*?)_(?!\w)/g, '$1$2')
  // 反斜杠转义还原
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1')

  // 折行 / 连续空白合成一个空格
  text = text.replace(/\s+/g, ' ').trim()
  return text
}

/** 单条随笔的轮播文案：正文纯文本 → 摘要 → 标题，取第一个非空 */
function talkLineOf(note: NoteTalkSource, maxChars: number): string {
  const bodyText = markdownToInlineText(note.body)
  if (bodyText) return truncate(bodyText, maxChars)

  const description = markdownToInlineText(note.data?.description)
  if (description) return truncate(description, maxChars)

  const title = markdownToInlineText(note.data?.title)
  return title ? truncate(title, maxChars) : ''
}

/** 时间戳（失败按 0 处理，沉到最后） */
function stampOf(note: NoteTalkSource): number {
  const raw = note.data?.date
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? 0 : raw.getTime()
  const ts = new Date(String(raw ?? '')).getTime()
  return Number.isNaN(ts) ? 0 : ts
}

/**
 * 生成轮播文案数组：已发布随笔按日期倒序，一条一行。
 * 没有随笔（或全部内容为空）时返回空数组，调用方用 NOTE_TALK_PLACEHOLDER 兜底。
 */
export function noteTalkLines(notes: readonly NoteTalkSource[], maxChars = NOTE_TALK_MAX_CHARS): string[] {
  return [...notes]
    .sort((a, b) => stampOf(b) - stampOf(a) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0))
    .map((note) => talkLineOf(note, maxChars))
    .filter((line) => line.length > 0)
}
