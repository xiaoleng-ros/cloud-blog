/**
 * 文章详情页区块
 *
 * 渲染层按页面拆分的子模块之一；输出必须与拆分前逐字相同
 * （对照脚本：apps/cms/scripts/verify-render-parity.mjs）。
 */

import type { MdEntry } from '../blog-sync'
import {
  formatDate,
  getShanghaiPeriod,
  sortPosts,
  getPostDescription,
  getPostDescriptionModel,
  getPostCategory,
  getPostTags,
  getPostCover,
  getCategoryPath,
  getTagPath,
  getReadingMinutes,
  getAdjacentPosts,
  getRelatedPosts,
  supabaseImageTransform,
} from 'cloud-blog/shared/post-utils'
import { getPostWordCount } from 'cloud-blog/shared/site-stats'
import { toShanghaiParts } from 'cloud-blog/shared/post-utils'
import { footerBlocks } from './blocks-home'
import type { SyncData } from './config'
import { site } from './config'
import { renderMarkdown } from './markdown'
import { escapeAttr, escapeHtml, getPostPath, toDate } from './util'

export function renderArticleHeader(post: MdEntry): string {
  const category = getPostCategory(post)
  const date = toDate(post.data.date)
  const tags = getPostTags(post)
  const readingMinutes = getReadingMinutes(post)
  const wordCount = getPostWordCount(post)
  // 「更新于」只在更新日期与发布日期不是同一天时显示（后台每次保存都会刷新
  // updatedAt；刚发布时与 createdAt 同日，显示出来只是噪音）。
  const updatedRaw = post.data.updated
  const pubParts = toShanghaiParts(post.data.date)
  const updParts = toShanghaiParts(updatedRaw)
  const sameDay = pubParts && updParts && pubParts.year === updParts.year &&
    pubParts.month === updParts.month && pubParts.day === updParts.day
  const updated = sameDay ? undefined : toDate(updatedRaw)

  const categoryHtml = category
    ? `<div class="absolute top-4 left-4 flex flex-wrap gap-1.5 sm:top-5 sm:left-5"><a href="${escapeAttr(getCategoryPath(category))}" class="post-category-badge inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent/8 px-3 py-1.5 font-cartograph text-[1.0625rem] text-accent backdrop-blur-sm transition-all duration-200 hover:border-accent/45 hover:bg-accent/14"><i class="fa-solid fa-folder text-[1rem] leading-none" aria-hidden="true"></i>${escapeHtml(category)}</a></div>`
    : ''

  const tagsHtml =
    tags.length > 0
      ? `<div class="mt-4 flex flex-wrap justify-center gap-2" aria-label="标签">${tags
          .map(
            (t) =>
              `<a href="${escapeAttr(getTagPath(t))}" class="post-tag-badge inline-flex items-center gap-1 rounded-full border border-accent/20 bg-accent/5 px-3 py-1 font-cartograph text-[0.9375rem] text-accent transition-all duration-200 hover:border-accent/40 hover:bg-accent/10"><span class="opacity-50">#</span>${escapeHtml(t)}</a>`,
          )
          .join('')}</div>`
      : ''

  const dateChip = date
    ? `<div class="inline-flex items-center gap-2 rounded-lg border border-border/25 bg-muted/10 px-3.5 py-2 backdrop-blur-sm"><i class="fa-regular fa-calendar-plus text-[1.0625rem] leading-none text-accent/70" aria-hidden="true"></i><span class="opacity-70">发布于: ${formatDate(date)}</span></div>`
    : ''
  const updatedChip = updated
    ? `<div class="inline-flex items-center gap-2 rounded-lg border border-border/25 bg-muted/10 px-3.5 py-2 backdrop-blur-sm"><i class="fa-regular fa-calendar-days text-[1.0625rem] leading-none text-accent/70" aria-hidden="true"></i><span class="opacity-70">更新于: ${formatDate(updated)}</span></div>`
    : ''
  const readingChip = `<div class="inline-flex items-center gap-2 rounded-lg border border-border/25 bg-muted/10 px-3.5 py-2 backdrop-blur-sm"><i class="fa-regular fa-clock text-[1.0625rem] leading-none text-accent/70" aria-hidden="true"></i><span class="opacity-70">${readingMinutes} 分钟</span></div>`
  const wordCountChip = `<div class="inline-flex items-center gap-2 rounded-lg border border-border/25 bg-muted/10 px-3.5 py-2 backdrop-blur-sm"><i class="fa-solid fa-book text-[1.0625rem] leading-none text-accent/70" aria-hidden="true"></i><span class="opacity-70">${wordCount.toLocaleString('zh-CN')} 字</span></div>`
  const pvChip = `<div class="inline-flex items-center gap-2 rounded-lg border border-border/25 bg-muted/10 px-3.5 py-2 backdrop-blur-sm"><i class="fa-regular fa-eye text-[1.0625rem] leading-none text-accent/70" aria-hidden="true"></i><span class="opacity-70">PV <span data-post-pv>—</span></span></div>`

  return `<div class="post-hero-bg" aria-hidden="true"></div>
      <div class="relative z-10 overflow-hidden rounded-3xl border border-border/20 bg-muted/5 backdrop-blur-md">
        <div class="relative px-6 pt-14 pb-5 sm:px-10 sm:pt-16 sm:pb-7">
          ${categoryHtml}
          <h1 class="post-title text-4xl leading-tight font-bold tracking-tight sm:text-5xl lg:text-[3.5rem]">${escapeHtml(post.data.title)}</h1>
          ${tagsHtml}
          <div class="mt-7 flex flex-col items-center gap-3 text-[1.125rem]">
            <div class="flex flex-wrap items-center justify-center gap-3">${dateChip}${updatedChip}</div>
            <div class="flex flex-wrap items-center justify-center gap-3">${readingChip}${wordCountChip}${pvChip}</div>
          </div>
        </div>
      </div>`
}
export function renderArticleSummary(post: MdEntry): string {
  const description = getPostDescription(post)
  const model = getPostDescriptionModel(post)
  const modelHtml = model
    ? `<span class="ai-summary-model" title="本摘要由 AI 生成">${escapeHtml(model)}</span>`
    : ''
  return `<section class="ai-summary-card text-start" aria-labelledby="ai-summary-title">
  <div class="ai-summary-glow" aria-hidden="true"></div>
  <div class="ai-summary-surface">
    <div class="ai-summary-head" aria-hidden="true">
      <span class="ai-summary-dot ai-summary-dot-red"></span>
      <span class="ai-summary-dot ai-summary-dot-yellow"></span>
      <span class="ai-summary-dot ai-summary-dot-green"></span>
    </div>
    <p class="ai-summary-text">${escapeHtml(description)}</p>
    <div class="ai-summary-footer">
      <div class="ai-summary-brand" id="ai-summary-title">
        <i class="fa-solid fa-wand-magic-sparkles text-[1.05rem] leading-none" aria-hidden="true"></i>
        <span>AI 摘要</span>
      </div>
      ${modelHtml}
    </div>
  </div>
</section>`
}

/** 文章正文内容（锚点 posts/[...slug].astro 的 div[data-sync-block="postContent"]） */

export async function renderArticleContent(post: MdEntry, altMap: Map<string, string>): Promise<string> {
  const { html } = await renderMarkdown(post.body, altMap)
  return html
}

/**
 * 文章侧栏目录内容（锚点 posts/[...slug].astro 的 aside[data-sync-block="tocSidebar"]）
 *
 * 条目按标题自身层级平铺（h2 顶格、h3 缩进），不做「h3 归到 h2 下」的树。
 * 原因与前台模板一致：文章里常通篇都是 h3，树状分组会把除第一条外的标题全塞成
 * 第一个 h2 的子项；而子项在 fuse 的 .toc-children 样式里默认折叠（opacity:0 /
 * max-height:0，要靠 toc-expanded 驱动，文章页没有那套交互），结果目录只剩第一条。
 */

export function renderTocSidebar(
  tocItems: Array<{ slug: string; text: string; depth: number }>,
): string {
  const items = tocItems
    .map(
      (item) => `<li data-toc-section data-toc-depth="${item.depth}">
  <a href="#${escapeAttr(item.slug)}" data-toc-link="${escapeAttr(item.slug)}" data-toc-depth="${item.depth}" class="sidebar-toc__item sidebar-toc__item--depth-${item.depth}">${escapeHtml(item.text)}</a>
</li>`,
    )
    .join('')
  return `<div class="card-glow-effect" aria-hidden="true"></div>
<div class="relative z-5">
  <div class="sidebar-toc-title"><i class="fa-solid fa-list-ul" aria-hidden="true"></i>目录</div>
  <ul class="sidebar-toc-list">${items}</ul>
</div>`
}
/**
 * 文章版权条（锚点 posts/[...slug].astro 的 section.post-license）。
 * 与 Astro 模板里的同名区块逐字对应：三行扁平信息 + 右上角 CC 水印。
 * 日期与时段走 shared/post-utils 的固定 Asia/Shanghai 实现，
 * 「文章地址」用文章标题（不是 URL）—— 与前台一致，正文里另有 <a> 指向绝对地址。
 */

export function renderArticleLicense(post: MdEntry, author: string, siteName: string): string {
  const url = `${site.url.replace(/\/$/, '')}${getPostPath(post)}`
  const owner = escapeHtml(author)
  const title = escapeHtml(post.data.title)
  const brand = escapeHtml(siteName)
  const date = post.data.date
  const dateText = formatDate(date)
  const period = getShanghaiPeriod(date)
  // post.data.date 在同步链路里来自 `String(doc.createdAt)`（见 blog-sync.ts），
  // 是字符串而不是 Date，所以 <time datetime> 要重新归一化成 ISO，
  // 否则会把非标准日期串原样塞进属性里。归一化失败就不写这个属性。
  const iso = (() => {
    if (!date) return ''
    const d = date instanceof Date ? date : new Date(date as string)
    return isNaN(d.getTime()) ? '' : d.toISOString()
  })()
  const posted = dateText
    ? ` 于 <time${iso ? ` datetime="${escapeAttr(iso)}"` : ''}>${dateText}${period ? ` ${period}` : ''}</time> 发布`
    : ' 发布'

  return `<span class="post-license__watermark" aria-hidden="true">CC</span>
    <p class="post-license__line">本文由 <span class="post-license__author">${owner}</span>${posted}</p>
    <p class="post-license__line">文章地址：<a class="post-license__title-link" href="${escapeAttr(url)}">${title}</a></p>
    <p class="post-license__line">本站原创文章除特别声明外，均采用 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a> 许可协议。完整转载请注明来自 <a href="/">${brand}</a>！</p>`
}

/**
 * 相邻文章卡（上一篇/下一篇）：封面大图横幅，文字是「标题【分类】」。
 * 与 posts/[...slug].astro 里 adjacentCards 的 markup 逐字对应。
 *
 * 缺哪一侧就渲染一张不可点击的虚线占位卡，而不是只渲染一张：
 * 两列网格里只剩一张会撑满整行，且卡片会左右跳位，观感比「明确告诉读者到头了」更糟。
 *
 * 封面走 <img> 而不是内联 style 的 background-image —— 客户端同步净化器会把
 * style 里带 url( 的整条属性丢掉，写进 style 的背景在实时同步后会消失。
 */

export function renderAdjacentCard(direction: 'prev' | 'next', post: MdEntry | undefined): string {
  const label = direction === 'prev' ? '上一篇' : '下一篇'
  if (!post) {
    const emptyLabel = direction === 'prev' ? '已经是最早一篇了' : '已经是最新一篇了'
    return `<span class="post-nav__card post-nav__card--${direction} post-nav__card--empty">
  <span class="post-nav__text">
    <span class="post-nav__label">${label}</span>
    <span class="post-nav__title">${emptyLabel}</span>
  </span>
</span>`
  }

  // 相邻文章封面缩略图（显示 ~72px）：400px webp 变换
  const cover = supabaseImageTransform(getPostCover(post), { width: 400, quality: 72 })
  const category = getPostCategory(post)
  const thumb = cover
    ? `<img class="post-nav__cover" src="${escapeAttr(cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
    : `<span class="post-nav__cover post-nav__cover--fallback" aria-hidden="true"></span>`

  return `<a class="post-nav__card post-nav__card--${direction}" href="${escapeAttr(getPostPath(post))}">
  ${thumb}
  <span class="post-nav__mask" aria-hidden="true"></span>
  <span class="post-nav__text">
    <span class="post-nav__label">${label}</span>
    <span class="post-nav__title">${escapeHtml(post.data.title)}${
      category ? `<span class="post-nav__category">【${escapeHtml(category)}】</span>` : ''
    }</span>
  </span>
</a>`
}

/** 文章页脚内容（锚点 posts/[...slug].astro 的 footer[data-sync-block="articleFooter"]） */

export function renderArticleFooter(
  newer: MdEntry | undefined,
  older: MdEntry | undefined,
  related: MdEntry[],
  post: MdEntry,
  author: string,
  siteName: string,
): string {
  const licenseHtml = `<section class="post-license" aria-label="文章版权">
    ${renderArticleLicense(post, author, siteName)}
  </section>`

  // 横幅排在版权条**上方**（与模板顺序一致）。
  // 始终渲染：只有一篇文章时两侧都是空态虚线占位卡，而不是整块消失
  // （与 Astro 模板保持同口径）。
  const navHtml = `<nav class="post-nav" aria-label="相邻文章">
    ${renderAdjacentCard('prev', older)}
    ${renderAdjacentCard('next', newer)}
  </nav>`

  const relatedHtml =
    related.length > 0
      ? `<section class="related-posts" aria-labelledby="related-heading">
  <h2 id="related-heading">相关文章</h2>
  <div class="related-posts__grid">
    ${related
      .map(
        (p) => `<a href="${escapeAttr(getPostPath(p))}">
    <span>${escapeHtml(getPostCategory(p) ?? '文章')}</span>
    <strong>${escapeHtml(p.data.title)}</strong>
    <small>${escapeHtml(getPostDescription(p))}</small>
  </a>`,
      )
      .join('')}
  </div>
</section>`
      : ''

  // 顺序必须与模板一致：横幅在上，版权条在中，相关文章在下。
  return `${navHtml}
  ${licenseHtml}
  ${relatedHtml}`
}

/** 归档页 header（分页时补上页码信息，与 archive/[page].astro 的文案保持一致） */

export async function postBlocks(ctx: SyncData, pathname: string): Promise<Record<string, string | null>> {
  const segs = pathname.split('/')
  // 例：/posts/tech/42 → ['','posts','tech','42']
  const postId = decodeURIComponent(segs[3] ?? '')
  const posts = sortPosts(ctx.posts)
  const post = posts.find((p) => String(p.id) === postId)
  if (!post) return { postContent: null }

  const { html, headings } = await renderMarkdown(post.body, ctx.mediaAltMap)
  const tocList = headings.filter((h) => h.depth >= 2 && h.depth <= 3)
  // 按标题自身层级平铺（h2 顶格、h3 缩进），与前台模板一致。
  // 详见 renderTocSidebar 的注释：树状分组 + fuse 的折叠样式会让目录只剩第一条。
  const tocItems = tocList.map((heading) => ({
    slug: heading.slug,
    text: heading.text,
    depth: heading.depth,
  }))

  // 与 Astro 模板保持同一口径：h2+h3 的标题数 ≥2 就算有目录（模板用
  // tableOfContents.length >= 2）。之前这里错用了「h2 分组数」，导致只有 h3
  // 的文章模板判定有目录、注入侧判定无目录，侧栏被清空成空白列。
  const hasToc = tocList.length >= 2
  const { newer, older } = getAdjacentPosts(posts, post)
  const related = getRelatedPosts(posts, post)
  const settings = ctx.settings
  const siteName = settings?.siteName ?? site.name

  return {
    brandName: siteName,
    ...footerBlocks(settings),
    // 标题保持原始文本（未转义）：客户端直接赋给 document.title，
    // 服务端注入 <title> 时再统一做一次 HTML 转义。
    pageTitle: `${post.data.title} - ${siteName}`,
    articleHeader: renderArticleHeader(post),
    articleSummary: renderArticleSummary(post),
    postContent: html,
    tocSidebar: hasToc ? renderTocSidebar(tocItems) : '',
    articleFooter: renderArticleFooter(newer, older, related, post, settings?.siteAuthor ?? site.author, siteName),
  }
}

/** 归档分页条（锚点 archive/[...page].astro 的 div[data-sync-block="archivePager"]）；单页时返回 '' 清空 */
