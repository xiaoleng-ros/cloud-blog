import config from '@payload-config'
import { RootPage, generatePageMetadata } from '@payloadcms/next/views'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'

import { importMap } from '../importMap.js'

type Args = {
  params: Promise<{ segments: string[] }>
  searchParams: Promise<{ [key: string]: string | string[] }>
}

export const generateMetadata = ({ params, searchParams }: Args): Promise<Metadata> =>
  generatePageMetadata({ config, params, searchParams })

/**
 * 集合「编辑页」→ 自定义创作页的重定向。
 *
 * 为什么：Payload 默认的 Edit 视图是一整块平铺表单，跟站内其他页面
 * （仪表盘 / 写文章 / 列表页）的卡片语言不一致，观感明显是「半成品」。
 * 而站内已经有更完整的创作页（/admin/write-post、/admin/write-note）：
 * 同样的 Markdown 编辑器 + 实时预览，另外还带摘要/分类/标签/封面的弹窗与发布流程。
 *
 * 所以从任何入口点进某篇文章，统一都落到创作页：
 *   /admin/collections/posts/46  →  /admin/write-post?id=46
 *   /admin/collections/notes/46  →  /admin/write-note?id=46
 *
 * 判定依据是 segments 的形状：
 *   - 3 段且第 1 段是 collections → 编辑页（集合 + 文档 id）
 *   - 2 段（collections/posts）→ 列表页，交给默认实现
 *   - 4 段（collections/posts/46/xxx）→ 子文档/版本页，也重定向到创作页
 *
 * 保留 Payload 自己的列表页（/admin/collections/posts）与新建入口
 * （/admin/collections/posts/create）：新建走创作页的新建分支（无 id），
 * 这里不拦截 create，避免和创作页的「新建」入口重复。
 */
const WRITE_PATH: Record<string, string> = {
  posts: 'write-post',
  notes: 'write-note',
}

function resolveWriteRedirect(segments: string[]): string | null {
  if (!segments || segments.length < 3) return null
  const [root, collection, id] = segments
  if (root !== 'collections') return null
  if (!id || id === 'create') return null
  const writePath = WRITE_PATH[collection]
  if (!writePath) return null
  // 4 段说明是子文档（如版本历史 / 关系页），主文档 id 仍是第 3 段
  return `/admin/${writePath}?id=${encodeURIComponent(id)}`
}

const Page = async ({ params, searchParams }: Args) => {
  const { segments } = await params
  const target = resolveWriteRedirect(segments ?? [])
  if (target) redirect(target)
  return RootPage({ config, params, searchParams, importMap })
}

export default Page
