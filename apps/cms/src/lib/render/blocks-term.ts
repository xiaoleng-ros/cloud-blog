/**
 * 分类页 / 标签词条页 / 标签墙
 *
 * 渲染层按页面拆分的子模块之一；输出必须与拆分前逐字相同
 * （对照脚本：apps/cms/scripts/verify-render-parity.mjs）。
 */

import { buildSiteStats } from 'cloud-blog/shared/site-stats'
import {
  sortPosts,
  getTagPath,
  getPostsByCategory,
  getPostsByTag,
} from 'cloud-blog/shared/post-utils'
import { footerBlocks, renderHomePostCard } from './blocks-home'
import type { SyncData } from './config'
import { site } from './config'
import { iconSvg } from './icons'
import { tagColorSlots } from './palette'
import { escapeAttr, escapeHtml } from './util'

export async function termBlocks(
  ctx: SyncData,
  pathname: string,
  kind: 'categories' | 'tags',
): Promise<Record<string, string | null>> {
  const term = decodeURIComponent(pathname.split('/')[2] ?? '')
  const allPosts = sortPosts(ctx.posts)
  const posts = kind === 'categories' ? getPostsByCategory(allPosts, term) : getPostsByTag(allPosts, term)
  const settings = ctx.settings
  const siteName = settings?.siteName ?? site.name
  return {
    brandName: siteName,
    ...footerBlocks(settings),
    termTitle: escapeHtml(term),
    // 文章列表与首页「最新文章」同构：同一个 renderHomePostCard（.post-preview-card）。
    termPostList: posts.map((p) => renderHomePostCard(p)).join(''),
    termCount:
      kind === 'categories' ? `浏览“${term}”分类下的全部文章。` : `浏览带有“${term}”标签的全部文章。`,
  }
}

/**
 * 标签墙页（/tags/）：页头 + 标签胶囊区。
 * 注意：/tags/ 必须排在 termBlocks 的 `startsWith('/tags/')` 之前，
 * 否则计数会按「空标签」的 termBlocks 分支渲染出错误内容。
 */

export async function tagsIndexBlocks(ctx: SyncData): Promise<Record<string, string | null>> {
  const settings = ctx.settings
  const siteName = settings?.siteName ?? site.name
  const tags = buildSiteStats(sortPosts(ctx.posts)).tags
  const colorSlots = tagColorSlots(tags.map((t) => t.name))

  const tagWall =
    tags.length === 0
      ? `<p class="tags-empty">还没有标签。</p>`
      : tags
          .map(
            (tag) => `<a href="${escapeAttr(getTagPath(tag.name))}" class="tag-card group" data-aurora-card>
              <div class="card-aurora" data-card-aurora aria-hidden="true"></div>
              <div class="card-border-glow" data-card-border aria-hidden="true"></div>
              <div class="tag-content">
                <div class="flex items-center gap-1.5">
                  <i class="fa-solid fa-hashtag text-xl leading-none text-accent opacity-60 transition-opacity group-hover:opacity-100" aria-hidden="true"></i>
                  <span class="tag-name">${escapeHtml(tag.name)}</span>
                </div>
                <div class="tag-count">
                  <span class="tag-count-number">${tag.count}</span>
                  <span class="tag-count-label">篇</span>
                </div>
              </div>
              <div class="tag-orbit" aria-hidden="true"><span></span><span></span><span></span></div>
            </a>`,
          )
          .join("")

  const tagsHeader = `<h1 class="text-3xl font-bold tracking-tight sm:text-4xl"><span class="glow-text">标签</span></h1>
          <p class="mt-3 max-w-lg text-foreground/70 italic">探索所有博客主题，每个标签都是一个内容宇宙。</p>
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <span class="hero-badge">${tags.length} 个标签</span>
            <span class="hero-badge">${sortPosts(ctx.posts).length} 篇文章</span>
          </div>`

  return {
    brandName: siteName,
    ...footerBlocks(settings),
    tagsHeader,
    tagWall,
  }
}
