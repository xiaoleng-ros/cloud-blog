/**
 * 评论管理视图的展示辅助（纯函数 / 小图标 / 状态映射）
 *
 * 从 CommentsViewInner 拆出，减少主组件体积；不依赖任何组件状态。
 */
import type React from 'react'
import type { CommentFilter, CommentRow } from '../lib/api'

export const PAGE_SIZE = 10

/** 状态筛选顺序与文案（待审 / 垃圾带数量角标） */
export const FILTERS: Array<{ key: CommentFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'waiting', label: '待审' },
  { key: 'approved', label: '已通过' },
  { key: 'spam', label: '垃圾' },
]

/** Waline 的状态值 → 后台展示的中文与样式 */
const STATUS_META: Record<string, { label: string; className: string }> = {
  waiting: { label: '待审', className: 'comments__pill--waiting' },
  approved: { label: '已通过', className: 'comments__pill--approved' },
  spam: { label: '垃圾', className: 'comments__pill--spam' },
}

export const statusMeta = (status: string) =>
  STATUS_META[status] ?? { label: status || '未知', className: 'comments__pill--other' }

/** Waline 存的是提交页地址（完整 URL 或裸路径），展示只留路径 */
export const postPath = (url: string) => {
  if (!url) return '—'
  try {
    return new URL(url, 'http://local').pathname
  } catch {
    return url
  }
}

/** 访客网址只放行 http(s)，其余按纯文字展示 */
export const safeLink = (href: string) => (/^https?:\/\//i.test(href) ? href : '')

export const clip = (text: string, max = 60) => {
  const plain = text.replace(/\s+/g, ' ').trim()
  return plain.length > max ? `${plain.slice(0, max)}…` : plain
}

export const glyph = (paths: React.ReactNode, size = 14) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {paths}
  </svg>
)

export const searchGlyph = glyph(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>,
)

export const resetGlyph = glyph(
  <>
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  </>,
)

export const clickGlyph = glyph(
  <path d="M4.04 4.69a.5.5 0 0 1 .65-.65l16 6.5a.5.5 0 0 1-.06.94l-6.13 1.58a2 2 0 0 0-1.43 1.44l-1.58 6.12a.5.5 0 0 1-.95.07z" />,
  13,
)

export const trayGlyph = glyph(
  <>
    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
    <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
  </>,
  22,
)

export const chatGlyph = glyph(<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />, 22)

/** 行内动作：按当前状态只给出用得上的那几个 */
export type RowAction = 'approve' | 'spam' | 'waiting' | 'delete'

export const rowActions = (row: CommentRow): Array<{ label: string; run: RowAction; danger?: boolean }> => {
  const actions: Array<{ label: string; run: RowAction; danger?: boolean }> = [
    row.status !== 'approved' ? { label: '批准', run: 'approve' } : { label: '退回', run: 'waiting' },
  ]
  if (row.status !== 'spam') actions.push({ label: '垃圾', run: 'spam' })
  actions.push({ label: '删除', run: 'delete', danger: true })
  return actions
}

/** 把一棵回复子树摊平成「行 + 相对根的层深」，表格才能一行一格地渲染 */
export const flattenReplies = (node: CommentRow, depth = 1): Array<{ row: CommentRow; depth: number }> =>
  node.replies.flatMap((child) => [{ row: child, depth }, ...flattenReplies(child, depth + 1)])

/** 把线程森林展平成 id → 行，供详情面板与哈希还原按 id 取任意一层评论 */
export function indexRows(rows: CommentRow[]): Map<number, CommentRow> {
  const map = new Map<number, CommentRow>()
  const walk = (list: CommentRow[]) => {
    for (const row of list) {
      map.set(row.id, row)
      walk(row.replies)
    }
  }
  walk(rows)
  return map
}

/** 自身之外的祖先 id（近父 → 根）；父不在本页数据里就到此为止 */
export function ancestorIds(row: CommentRow, index: Map<number, CommentRow>): number[] {
  const chain: number[] = []
  const seen = new Set<number>([row.id])
  let cursor = row.parentId
  while (cursor != null && !seen.has(cursor)) {
    const parent = index.get(cursor)
    if (!parent) break
    chain.push(parent.id)
    seen.add(parent.id)
    cursor = parent.parentId
  }
  return chain
}
