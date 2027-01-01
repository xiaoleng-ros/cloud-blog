/**
 * 首页与通用页头/页脚区块
 *
 * 渲染层按页面拆分的子模块之一；输出必须与拆分前逐字相同
 * （对照脚本：apps/cms/scripts/verify-render-parity.mjs）。
 */

import type { MdEntry } from '../blog-sync'
import { safeHref } from 'cloud-blog/shared/html-safety'
import { siteAgeElapsed } from 'cloud-blog/shared/site-age'
import { buildSiteStats } from 'cloud-blog/shared/site-stats'
import { hasIcon } from 'cloud-blog/shared/icon-paths'
import { NOTE_TALK_PLACEHOLDER, noteTalkLines } from 'cloud-blog/shared/note-talk'
import {
  formatDate,
  sortPosts,
  sortPostsByDate,
  getPostDescription,
  getPostExcerpt,
  getPostCategory,
  getPostCategorySegment,
  getPostCover,
  toShanghaiParts,
  getCategoryPath,
  getTagPath,
  getPostTags,
  supabaseImageTransform,
} from 'cloud-blog/shared/post-utils'
import type { SyncData } from './config'
import { site } from './config'
import { iconSvg } from './icons'
import { avatarOf, coverHue, getFooterData, getHeroData, getSocials, heroAvatarOf, icpOf } from './site-settings'
import { currentYearShanghai, escapeAttr, escapeHtml, getPostPath, toDate, toIso } from './util'

export function renderPostSummary(
  post: MdEntry,
  // 与 PostSummary.astro 的 Props 对齐保留签名；该组件实际未用 hideYear/compact 影响输出，
  // 这里忽略两个参数，输出与组件产物逐字一致
  _opts: { hideYear?: boolean; compact?: boolean } = {},
): string {
  const parts = toShanghaiParts(post.data.date)
  const day = parts ? String(parts.day).padStart(2, '0') : ''
  const excerpt = getPostExcerpt(post)

  return `<a href="${escapeAttr(getPostPath(post))}" class="post-card app-card group fuse-post-card" data-sync-block-ignore>
  <div class="card-aurora" data-card-aurora aria-hidden="true"></div>
  <div class="card-border-glow" data-card-border aria-hidden="true"></div>
  <div class="post-dot" aria-hidden="true"></div>
  <div class="post-inner">
    ${day ? `<div class="post-day">${escapeHtml(day)}</div>` : ''}
    <div class="post-info">
      <span class="post-title flex items-center gap-2">${escapeHtml(post.data.title)}</span>
      ${excerpt ? `<p class="post-desc">${escapeHtml(excerpt)}</p>` : ''}
    </div>
  </div>
</a>`
}

/** 首页 Hero 卡片内容（锚点 index.astro 的 section[data-sync-block="heroCard"] 的 innerHTML）。
 *  与 index.astro 目标站新外观逐字对齐：终端徽章 + 头像/标题 + 作者/社交行。
 *  avatar / authorName 取值规则与模板同源（siteIcon、siteAuthor||hero.name||siteName）。 */

export function renderHeroCard(
  hero: { greeting: string; name: string; subtitle: string; bio: string },
  socials: Array<{ href: string; icon: string; label: string }>,
  avatar: string,
  authorName: string,
): string {
  const socialHtml =
    socials.length > 0
      ? `<span class="hero-sep hidden opacity-40 sm:inline">|</span>
        <div class="flex flex-wrap items-center gap-1">${socials
          .map((item) => {
            const isHttp = item.href.startsWith('http')
            const ext = isHttp ? ' target="_blank" rel="noopener noreferrer"' : ''
            const inner = hasIcon(item.icon)
              ? iconSvg(item.icon, 24)
              : `<span class="text-base">${escapeHtml(item.label)}</span>`
            return `<a tabindex="0" href="${escapeAttr(item.href)}" title="${escapeAttr(
              item.label,
            )}"${ext} class="group inline-flex items-center gap-1 hover:text-accent p-2 hover:rotate-6 sm:p-1">${inner}<span class="sr-only">${escapeHtml(item.label)}</span></a>`
          })
          .join('')}</div>`
      : ''

  const titleHtml =
    hero.greeting || hero.name
      ? `<h1 class="hero-title mb-3 pb-1 text-6xl leading-[1.18] font-bold tracking-tight sm:text-7xl lg:text-8xl">
                ${escapeHtml(hero.greeting)}${escapeHtml(hero.name)}
              </h1>`
      : ''

  return `<div class="relative z-10">
        <div class="flex items-center gap-6 lg:gap-8">
          ${
            avatar
              ? `<img src="${escapeAttr(avatar)}" alt="" class="hero-avatar hidden size-40 shrink-0 rounded-full border border-border/30 object-cover shadow-lg shadow-accent/8 sm:block lg:size-44" loading="eager" decoding="async" aria-hidden="true" data-site-avatar="hero" />`
              : ''
          }
          <div class="min-w-0">
            ${titleHtml}
            ${hero.subtitle ? `<p class="hero-subtitle mt-7 max-w-xl text-lg leading-relaxed opacity-75 sm:text-xl">${escapeHtml(hero.subtitle)}</p>` : ''}
            ${hero.bio && !hero.subtitle ? `<p class="hero-subtitle mt-7 max-w-xl text-lg leading-relaxed opacity-75 sm:text-xl">${escapeHtml(hero.bio)}</p>` : ''}
            <p class="hero-extra mt-4 max-w-xl text-lg leading-relaxed opacity-75 sm:text-xl">小泠的个人空间 | 记录剪辑，AI 与代码</p>
            <p class="hero-code-quote mt-3 max-w-xl text-lg leading-relaxed opacity-75 sm:text-xl"><code>${escapeHtml('System.out.print("有些梦虽然遥不可及，但并不是不可能实现！");')}</code></p>
          </div>
        </div>
        <div class="hero-author-row mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
          <p class="flex-shrink-0 text-[0.9375rem] opacity-50">作者
            <a tabindex="0" href="/about" class="group inline-flex items-center gap-1 hover:text-accent font-medium underline decoration-dashed underline-offset-4">${escapeHtml(authorName)}</a>
          </p>
          ${socialHtml}
        </div>
      </div>`
}

/** 首页精选内容（锚点 index.astro 的 aside[data-sync-block="heroPicks"]） */

export function renderHeroPicks(picks: MdEntry[]): string {
  if (picks.length === 0) return ''
  const first = picks[0]
  // hero 大图是 LCP 元素（fetchpriority=high）：Supabase 原图 → 800px webp 变换（实测 286KB→29KB）
  const cover = supabaseImageTransform(getPostCover(first), { width: 800, quality: 72 })
  const category = getPostCategory(first)
  const date = toDate(first.data.date)
  const thumb = cover
    ? `<span class="pick-hero__thumb"><img src="${escapeAttr(cover)}" alt="${escapeAttr(first.data.coverAlt ?? '')}" loading="eager" fetchpriority="high" referrerpolicy="no-referrer" /></span>`
    : `<span class="pick-hero__thumb pick__thumb--fallback" style="--h:${coverHue(String(first.data.title))}"></span>`

  const side = picks
    .slice(1, 5)
    .map((post) => {
      // 侧栏小图显示 132px：400px webp 足够（2x 高清屏）
      const c = supabaseImageTransform(getPostCover(post), { width: 400, quality: 72 })
      const d = toDate(post.data.date)
      const t = c
        ? `<span class="pick-side__thumb"><img src="${escapeAttr(c)}" alt="${escapeAttr(post.data.coverAlt ?? '')}" loading="lazy" referrerpolicy="no-referrer" /></span>`
        : `<span class="pick-side__thumb pick__thumb--fallback" style="--h:${coverHue(String(post.data.title))}"></span>`
      return `<li>
  <a class="pick-side__item" href="${escapeAttr(getPostPath(post))}">
    ${t}
    <span class="pick-side__text">
      <span class="pick-side__title">${escapeHtml(post.data.title)}</span>
      ${d ? `<time class="pick-side__date" datetime="${d.toISOString()}">${formatDate(d)}</time>` : ''}
    </span>
  </a>
</li>`
    })
    .join('')

  return `<p class="hero__picks-label">精选</p>
  <div class="picks">
    <a class="pick-hero" href="${escapeAttr(getPostPath(first))}">
      ${thumb}
      <span class="post-meta">
        ${category ? `<span>${escapeHtml(category)}</span>` : ''}
        ${date ? `<time datetime="${date.toISOString()}">${formatDate(date)}</time>` : ''}
      </span>
      <span class="pick-hero__title">${escapeHtml(first.data.title)}</span>
      <span class="pick-hero__desc">${escapeHtml(getPostDescription(first))}</span>
    </a>
    ${picks.length > 1 ? `<ul class="pick-side">${side}</ul>` : ''}
  </div>`
}

/**
 * 访客问候卡（骨架）。
 *
 * 这张卡的数据因访客而异（属地、距离、时段），CMS 注入请求来自 EdgeOne 网关、
 * 不是真实访客，拿不到访客 IP —— 所以这里只输出**骨架**（与 VisitorGreeting.astro
 * 的服务端产物逐字一致），真实数据由前台的 VisitorGreeting.astro 脚本去
 * /api/visitor-info 取回后回填。
 *
 * 骨架里的占位值（「远方」「—」「***」）就是「还没查到」的样子：
 * 无 JS、接口挂了、拿不到公网 IP 时，卡片显示的就是它，不会开天窗。
 */
export function renderVisitorGreeting(): string {
  return `<section class="visitor-greeting" data-visitor-greeting>
  <p class="visitor-greeting__line">
    嗷嗷！来自<span class="visitor-greeting__country" data-visitor="country">远方</span><span class="visitor-greeting__province" data-visitor="province"></span> 的朋友！
  </p>
  <p class="visitor-greeting__line">
    疯狂星期四，V我50！
  </p>
  <p class="visitor-greeting__line">
    白云苍狗，岁月悠悠 <span aria-hidden="true">🚩</span>
  </p>
  <p class="visitor-greeting__line">
    你目前距博主约 <b class="visitor-greeting__distance" data-visitor="distance">—</b> 公里。
  </p>
  <p class="visitor-greeting__line">
    你的网络 IP 为：<b class="visitor-greeting__ip" data-visitor="ip">***</b>
  </p>
  <p class="visitor-greeting__line visitor-greeting__line--tip">
    <span aria-hidden="true">🌤️</span> <b data-visitor="greeting">你好</b>，饮茶先啦！
  </p>
</section>`
}

/** ICP 备案号：后台留空则整块不渲染（与 Footer.astro 的守卫一致） */

export function renderSiteAge(
  settings: SyncData['settings'] | null | undefined,
  posts: MdEntry[] = [],
): string {
  // 网站信息卡的数据：文章数/字数走真实统计（与前台 SiteInfoCard.astro 同源），
  // 访客数/访问量暂不显示（等百度数据导出 API 开通后接真实数据再恢复）。
  const siteStats = buildSiteStats(posts)
  const latestStamp = posts[0]?.data?.date ? new Date(posts[0].data.date).getTime() : Number.NaN
  const daysSince = Number.isNaN(latestStamp)
    ? null
    : Math.max(0, Math.floor((Date.now() - latestStamp) / 86_400_000))
  const lastUpdated = daysSince === null ? '—' : daysSince === 0 ? '今天' : `${daysSince}天前`
  const since = String(settings?.siteCreatedAt ?? '').trim()
  const elapsed = siteAgeElapsed(since)
  // 与 SiteAge.astro 组件产物逐字一致（后台留空时 elapsed 为 falsy，组件渲染为空，外层卡片仍保留）
  const siteAgeHtml = elapsed
    ? `<section class="site-age" data-site-age data-since="${escapeAttr(since)}">
      <div class="site-age__card">
        <header class="site-age__head">
          ${iconSvg('clock', 15)}
          <h2>站点运行时间</h2>
        </header>
        <div class="site-age__figure">
          ${iconSvg('clock', 30, 'site-age__glyph')}
          <p class="site-age__count">
            <span class="site-age__num" data-age="days">${elapsed.days}</span>
            <span class="site-age__unit">天</span>
          </p>
        </div>
        <ul class="site-age__chips" aria-label="运行时长拆分">
          <li class="site-age__chip site-age__chip--yellow"><b data-age="hours">${elapsed.hours}</b>时</li>
          <li class="site-age__chip site-age__chip--cyan"><b data-age="minutes">${elapsed.minutes}</b>分</li>
          <li class="site-age__chip site-age__chip--green"><b data-age="seconds">${elapsed.seconds}</b>秒</li>
        </ul>
      </div>
    </section>`
    : ''
  // siteAge 锚点（aside）的 innerHTML = SiteAge 卡片包装 + 访客问候卡 + 流量数据卡 + 网站信息卡（与 index.astro 逐字对齐）。
  // 注意：流量数据卡这里只输出占位 DOM（数值由前台全局脚本实时请求 /api/edgeone-traffic 填充），
  // 绝不能在这里写死数值——否则 blog-sync 覆盖区块时会把线上卡片刷成假数据。
  return `<div data-fuse-site-age class="app-card app-card-glow card-glow mb-6 p-4">
  ${siteAgeHtml}
</div>
<div class="app-card app-card-glow card-glow mb-6 p-4">
  <div class="card-glow-effect" aria-hidden="true"></div>
  <div class="relative z-5">
    ${renderVisitorGreeting()}
  </div>
</div>
<div class="traffic-card app-card app-card-glow card-glow mb-6 p-4" data-traffic-card>
  <div class="card-glow-effect" aria-hidden="true"></div>
  <div class="relative z-5">
    <div class="mb-3 flex items-center justify-between">
      <div class="flex items-center gap-2"><i class="fa-solid fa-chart-line text-accent"></i><h3 class="text-[1rem] font-bold">流量数据</h3></div>
      <span class="traffic-badge" data-traffic-badge>已更新</span>
    </div>
    <p class="traffic-sub">近 24 小时 CDN 流量</p>
    <div class="traffic-chart">
      <svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="20" x2="300" y2="20" class="traffic-grid"/>
        <line x1="0" y1="40" x2="300" y2="40" class="traffic-grid"/>
        <line x1="0" y1="60" x2="300" y2="60" class="traffic-grid"/>
        <polyline class="traffic-line" data-traffic-line points="" fill="none"/>
      </svg>
    </div>
    <div class="traffic-total">
      <span class="traffic-label">流量</span>
      <span class="traffic-value"><span data-traffic-value>—</span> <b data-traffic-unit>GB</b></span>
    </div>
    <div class="traffic-stats">
      <div class="traffic-stat"><span class="traffic-stat-label">请求数</span><span class="traffic-stat-val" data-traffic-req>—</span></div>
      <div class="traffic-stat"><span class="traffic-stat-label">平均耗时</span><span class="traffic-stat-val" data-traffic-avg>—</span></div>
    </div>
  </div>
</div>
<div class="traffic-card app-card app-card-glow card-glow mb-6 p-4">
  <div class="card-glow-effect" aria-hidden="true"></div>
  <div class="relative z-5">
    <div class="mb-3 flex items-center gap-2"><i class="fa-solid fa-circle-info text-accent"></i><h3 class="text-[1rem] font-bold">网站信息</h3></div>
    <ul class="traffic-info-list">
      <li><span>文章数目</span><b>${siteStats.postCount}</b></li>
      <li><span>本站总字数</span><b>${siteStats.wordCount.toLocaleString('zh-CN')}</b></li>
      <li><span>最后更新时间</span><b>${lastUpdated}</b></li>
    </ul>
  </div>
</div>`
}

/**
 * 页脚两个区块（footerInner / footerBar）的统一组装：
 * 作者、ICP、头像、版权年、底栏声明都从同一份 settings 取值，避免各页面 blocks 重复展开。
 */

export function footerBlocks(settings: SyncData['settings'] | null | undefined): {
  footerInner: string
  footerBar: string
} {
  const doc = settings ?? null
  return {
    footerInner: renderFooterInner(
      getFooterData(doc),
      settings?.siteName ?? site.name,
      icpOf(settings),
      avatarOf(settings),
    ),
    footerBar: renderFooterBar(settings?.siteAuthor ?? site.author, currentYearShanghai(), icpOf(settings)),
  }
}

/** 页脚主体内容（锚点Footer.astro 的 div[data-sync-block="footerInner"]） */

export function renderFooterInner(
  footer: {
    subtitle: string
    channels: Array<{ name: string; icon: string; href: string }>
  },
  siteName: string,
  icp = '',
  avatarSrc = '/avatars/avatar.png',
): string {
  const hasLinks = footer.channels.length > 0
  const socialHtml = footer.channels
    .map((item) => {
      const href = safeHref(item.href, '')
      const icon = hasIcon(item.icon) ? iconSvg(item.icon, 18) : `<span class="text-xs">${escapeHtml(item.name.slice(0, 2))}</span>`
      const inner = `${icon}<span class="sr-only">${escapeHtml(item.name)}</span>`
      return href
        ? `<li><a tabindex="0" href="${escapeAttr(href)}" aria-label="${escapeAttr(item.name)}" title="${escapeAttr(item.name)}"${href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : ''} class="footer-social-btn group relative flex size-9 items-center justify-center rounded-xl border border-border/20 bg-muted/20 transition-all duration-300 hover:-translate-y-1 hover:border-accent/40 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none">${inner}</a></li>`
        : `<li><span class="footer-social-btn group relative flex size-9 items-center justify-center rounded-xl border border-border/20 bg-muted/20">${inner}</span></li>`
    })
    .join('')
  return `<div class="flex flex-col items-center gap-3 text-center md:flex-row md:items-center md:justify-between md:text-start">
        <div class="flex flex-col items-center gap-2 md:items-start">
          <a href="/" aria-label="返回 ${escapeAttr(siteName)} 首页" class="footer-brand-link group flex items-center gap-2 rounded-md">
            <img src="${escapeAttr(avatarSrc)}" alt="" class="footer-avatar size-8 rounded-full object-cover" loading="lazy" decoding="async" aria-hidden="true" data-site-avatar="footer" />
            <span class="footer-logo h-8 text-xl font-bold tracking-tight font-cartograph">${escapeHtml(siteName)}</span>
            <span class="sr-only">${escapeHtml(siteName)}</span>
          </a>
          ${footer.subtitle ? `<p class="max-w-xl text-[0.9375rem] leading-relaxed text-foreground/58">${escapeHtml(footer.subtitle)}</p>` : ''}
        </div>
        <nav aria-label="页脚社交" class="flex flex-col items-center gap-2 md:items-end">
          <p class="text-[0.9375rem] tracking-wide text-foreground/48">联系方式</p>
          ${hasLinks ? `<ul class="flex flex-wrap items-center justify-center gap-2 md:justify-end" role="list">${socialHtml}</ul>` : ''}
          <div class="footer-line justify-center text-foreground/52 md:justify-end">
            <a href="/timeline" class="footer-inline-link">发展历程</a>
            <span class="footer-separator" aria-hidden="true"></span>
            <a href="/privacy" class="footer-inline-link">隐私政策</a>
          </div>
        </nav>
      </div>
      <div class="h-px w-full bg-linear-to-r from-transparent via-border/25 to-transparent"></div>`
}

/**
 * 页脚底栏内容（锚点 Footer.astro 的 div[data-sync-block="footerBar"]）；
 * 声明文字字段已按用户要求删除，仅留版权行 + 隐私政策 / 发展历程入口。
 *
 * ⚠️ 这两个链接都是**固定**的（/privacy、/timeline 都是 Astro 静态页，不来自后台数据），
 * 但底栏整块由同步覆盖，所以这里必须跟着 Footer.astro 一起输出，
 * 否则后台一同步这两条链接就会消失。
 */

export function renderFooterBar(author: string, year: number, icp = ''): string {
  const icpHtml = icp
    ? `<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer nofollow" class="footer-inline-link">${iconSvg('shield', 14)} ${escapeHtml(icp)}</a>`
    : ''
  return `<div class="flex flex-col items-center gap-2 text-center md:items-start md:text-start">
          <p class="footer-line text-foreground/70">
            <i class="fa-regular fa-copyright" aria-hidden="true"></i>
            <span><span data-copyright-year>${year}</span> ${escapeHtml(author)}</span>
          </p>
          ${icpHtml}
        </div>
        <p class="footer-line text-center text-foreground/50 md:text-end">由 Astro 驱动 · Powered by Payload</p>`
}

/** 文章详情头部内容（锚点 posts/[...slug].astro 的 header[data-sync-block="articleHeader"]）
 *  注意：详情页不渲染封面图（原先的两处 cover 判断口径不一，会叠出两张同款图）；
 *  封面只用于列表卡片、OG 分享图与 JSON-LD 的 image。 */

export function renderHomePostCard(post: MdEntry): string {
  const tags = getPostTags(post)
  const catSegment = getPostCategorySegment(post)
  const cat = getPostCategory(post)
  const desc = getPostDescription(post) || getPostExcerpt(post) || ""
  const parts = toShanghaiParts(post.data.date)
  // date 在同步链路里是字符串（String(doc.createdAt)），必须归一化后再取 ISO：
  // 直接调 post.data.date?.toISOString() 会抛 "is not a function"，整页渲染失败。
  const iso = toIso(post.data.date)
  const dateHtml = parts
    ? `<div class="flex items-center gap-x-2 text-foreground/80">
          <i class="fa-regular fa-calendar-days inline-block leading-none min-w-4 text-base" aria-hidden="true"></i>
          <time class="text-sm whitespace-nowrap"${iso ? ` datetime="${escapeAttr(iso)}"` : ''}>${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}</time>
        </div>`
    : ""
  const catHtml =
    cat && catSegment
      ? `<a href="${escapeAttr(getCategoryPath(catSegment))}" class="relative z-20 inline-flex items-center gap-1 rounded-full border border-accent/15 bg-accent/8 px-2 py-0.5 text-accent/70 transition-colors hover:border-accent/30 hover:bg-accent/15 hover:text-accent"><i class="fa-solid fa-folder text-[0.875rem] leading-none" aria-hidden="true"></i>${escapeHtml(cat)}</a>`
      : ""
  const tagsHtml =
    tags.length > 0
      ? `<div class="flex flex-wrap gap-2.5">${tags
          .slice(0, 4)
          .map((tag) => `<a href="${escapeAttr(getTagPath(tag))}" class="relative z-20 text-foreground/40 underline decoration-foreground/25 decoration-dashed underline-offset-4 transition-colors hover:text-accent hover:decoration-accent/60">#${escapeHtml(tag)}</a>`)
          .join("")}</div>`
      : ""
  return `<li class="post-preview-card app-card-interactive app-card-glow card-glow group/card relative rounded-2xl border backdrop-blur-sm my-3 p-4 sm:p-5 border-border/25 bg-[var(--card-bg)] focus-within:border-accent/40 focus-within:bg-accent/5 hover:border-accent/40 hover:bg-accent/5 focus-within:shadow-accent/10 hover:shadow-accent/10">
                  <div class="card-glow-effect" aria-hidden="true"></div>
                  <div class="relative z-5">
                    <a href="${escapeAttr(getPostPath(post))}" class="rounded-sm font-semibold text-foreground transition-colors duration-200 text-[1.25rem] group-hover/card:text-accent">
                      <h3>${escapeHtml(post.data.title)}</h3>
                      <span class="absolute inset-0 z-10" aria-hidden="true"></span>
                    </a>
                    ${desc ? `<p class="mt-2 text-[0.9375rem] leading-relaxed text-foreground/60 line-clamp-2">${escapeHtml(desc)}</p>` : ""}
                    <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.875rem]">${dateHtml}${catHtml}${tagsHtml}</div>
                  </div>
                </li>`
}

export function renderPostList(posts: MdEntry[], compact = false): string {
  return posts.map((p) => renderPostSummary(p, { compact })).join('')
}

/**
 * 首页「说说」轮播条（锚点 index.astro 的 ul.talk-list[data-sync-block="notesTalk"] 的 innerHTML）。
 *
 * 已发布随笔按日期倒序全部输出成 <li>，由前台脚本逐条轮播；没有随笔时输出占位句。
 * 文案提取共用 packages/shared/note-talk.ts（与 index.astro 构建期输出同源，防两套模板漂移）。
 */
export function renderNotesTalk(notes: MdEntry[]): string {
  const lines = noteTalkLines(notes)
  if (lines.length === 0) {
    return `<li class="item is-active"><span class="talk-text">${escapeHtml(NOTE_TALK_PLACEHOLDER)}</span></li>`
  }
  return lines
    .map((line, i) => `<li class="item${i === 0 ? ' is-active' : ''}"><span class="talk-text">${escapeHtml(line)}</span></li>`)
    .join('')
}

// ---------------------------------------------------------------------------
// 随笔页（notes.astro）
// ---------------------------------------------------------------------------

export async function homeBlocks(ctx: SyncData): Promise<Record<string, string | null>> {
  const { posts, notes, settings } = ctx
  const sorted = sortPosts(posts)
  const featured = sorted.filter((p) => Number(p.data.sticky ?? 0) > 0)
  // 与前台 index.astro 保持一致：latestPosts 输出**全量**，
  // 分批展开由页内脚本完成（前台 PAGE=5）。这里若再 slice(0, 8)，
  // 后台同步一次就会把首页列表打回 8 条，与构建产物对不上。
  const latest = sortPostsByDate(sorted)
  const heroPicks = [...featured, ...latest.filter((p) => !featured.some((f) => f.id === p.id))].slice(0, 5)

  const hero = getHeroData(settings)
  const socials = getSocials(settings)
  const siteName = settings?.siteName ?? site.name
  // 与 index.astro 同源：头像取 siteIcon（留空则不渲染 <img>），作者名优先 siteAuthor
  // 头像走运行时缩略图端点（heroAvatarOf），后台换图后同步即可立即生效
  const avatar = heroAvatarOf(settings)
  const authorName = settings?.siteAuthor || hero.name || siteName

  return {
    brandName: siteName,
    ...footerBlocks(settings),
    heroCard: renderHeroCard(hero, socials, avatar, authorName),
    heroPicks: renderHeroPicks(heroPicks),
    latestPosts: latest.map((p) => renderHomePostCard(p)).join(''),
    notesTalk: renderNotesTalk(notes),
    heroCount: `全部 ${posts.length} 篇`,
    siteAge: renderSiteAge(settings, sorted),
  }
}

/** 文章详情页：URL 形如 /posts/{分类标识}/{数字ID}，按数字 ID 精确匹配（分类段不参与匹配） */
