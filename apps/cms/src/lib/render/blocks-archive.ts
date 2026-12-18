/**
 * 归档页与分类/标签通用区块
 *
 * 渲染层按页面拆分的子模块之一；输出必须与拆分前逐字相同
 * （对照脚本：apps/cms/scripts/verify-render-parity.mjs）。
 */

import type { MdEntry } from '../blog-sync'
import {
  sortPosts,
  ARCHIVE_PAGE_SIZE,
  getArchivePagePath,
  getArchivePageNumbers,
  getArchivePageYears,
  getArchiveTotalPages,
  parseArchivePage,
} from 'cloud-blog/shared/post-utils'
import { footerBlocks, renderPostSummary } from './blocks-home'
import type { SyncData } from './config'
import { site } from './config'
import { iconSvg } from './icons'
import { escapeAttr, escapeHtml } from './util'

export function renderArchiveHeader(count: number, page: number, totalPages: number): string {
  const rangeLabel =
    count === 0 ? '暂无文章' : `${(page - 1) * ARCHIVE_PAGE_SIZE + 1} - ${Math.min(page * ARCHIVE_PAGE_SIZE, count)}`
  const meta =
    totalPages > 1 ? `<p class="archive-page__meta">第 ${page} / ${totalPages} 页 · 本页 ${rangeLabel} 篇</p>` : ''
  return `<p class="eyebrow">Archive</p>
  <h1>文章归档</h1>
  <p>目前收录 ${count} 篇文章，按发布时间倒序排列。</p>
  ${meta}`
}

/** 归档页按年份分组列表（只渲染当前页的切片，页大小与前台共用 shared 口径） */

const ARCHIVE_MONTHS = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"]

export function renderArchiveYears(years: Array<{ year: string; posts: MdEntry[]; yearCount: number }>): string {
  if (years.length === 0) return `<p class="text-foreground/50 py-12 text-center">这一页还没有文章。</p>`
  return years
    .map((group) => {
      const byMonth = new Map<number, MdEntry[]>()
      for (const post of group.posts) {
        const d = post.data.date
        const m = d ? new Date(d).getMonth() : 0
        if (!byMonth.has(m)) byMonth.set(m, [])
        byMonth.get(m)!.push(post)
      }
      const months = [...byMonth.entries()].sort((a, b) => b[0] - a[0])
      return `<div class="year-section">
                <div class="year-marker" data-aurora-card>
                  <div class="year-aurora" data-card-aurora aria-hidden="true"></div>
                  <span class="year-label">${escapeHtml(group.year)}</span>
                  <span class="year-count">${group.yearCount}</span>
                </div>
                ${months
                  .map(
                    ([m, posts]) => `<div class="month-section">
                      <div class="month-header">
                        <span class="month-name">${ARCHIVE_MONTHS[m]}</span>
                        <span class="month-count">${posts.length}</span>
                        <div class="month-line" aria-hidden="true"></div>
                      </div>
                      <div class="posts-list">${posts.map((post) => renderPostSummary(post, { hideYear: true, compact: true })).join("")}</div>
                    </div>`,
                  )
                  .join("")}
              </div>`
    })
    .join("")
}

/** 分类/标签切换器内容（锚点 categories|tags/*.astro 的 nav[data-sync-block="termSwitcher"]） */

export function renderArchivePager(page: number, totalPages: number): string {
  if (totalPages <= 1) return ""
  const step = (dir: string, href: string | null) => {
    const isPrev = dir === "prev"
    const icon = isPrev ? iconSvg("arrow-left", 14) : iconSvg("arrow-right", 14)
    const inner = isPrev ? `${icon}上一页` : `下一页${icon}`
    return href
      ? `<a class="inline-flex items-center gap-1 rounded-full border border-border/30 bg-card-bg px-3 py-1.5 text-sm hover:border-accent hover:text-accent" href="${escapeAttr(href)}" rel="${dir}">${inner}</a>`
      : `<span class="inline-flex items-center gap-1 rounded-full border border-border/15 px-3 py-1.5 text-sm opacity-40" aria-hidden="true">${inner}</span>`
  }
  const list = getArchivePageNumbers(page, totalPages)
    .map((num) =>
      num === 0
        ? `<li class="px-1 opacity-50">…</li>`
        : num === page
          ? `<li><span class="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white text-sm" aria-current="page">${num}</span></li>`
          : `<li><a class="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/30 text-sm hover:border-accent hover:text-accent" href="${escapeAttr(getArchivePagePath(num))}">${num}</a></li>`,
    )
    .join("")
  return `<nav class="flex items-center justify-center gap-2 mt-10 flex-wrap" aria-label="归档分页" data-archive-pager>
    ${step("prev", page > 1 ? getArchivePagePath(page - 1) : null)}
    <ol class="flex items-center gap-1">${list}</ol>
    ${step("next", page < totalPages ? getArchivePagePath(page + 1) : null)}
  </nav>`
}

/** 归档页。path 形如 /archive/ 或 /archive/2/，只渲染该页的切片。 */
export async function archiveBlocks(ctx: SyncData, path: string): Promise<Record<string, string | null>> {
  const posts = sortPosts(ctx.posts)
  const page = parseArchivePage(path)
  const totalPages = getArchiveTotalPages(posts.length)
  const pageYears = getArchivePageYears(posts, page)
  const settings = ctx.settings
  const siteName = settings?.siteName ?? site.name
  const pagePath = getArchivePagePath(page)

  return {
    brandName: siteName,
    ...footerBlocks(settings),
    archiveHeader: renderArchiveHeader(posts.length, page, totalPages),
    archiveYears: renderArchiveYears(pageYears),
    archivePager: renderArchivePager(page, totalPages),
  }
}

/** 随笔页 */
