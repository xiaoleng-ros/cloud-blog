/**
 * 博客前台数据同步 —— 服务端渲染层（门面）
 *
 * 功能：把 Payload 最新数据渲染为与 Astro 静态构建**完全一致**的 HTML 区块。
 * 两个消费方：
 *   1. /api/blog-sync → 前台客户端轮询/SSE 后用 innerHTML 局部替换；
 *   2. [[...path]]/route.ts → 响应 HTML 前直接注入，保证首屏就是最新数据（不闪烁）。
 *
 * 拆分说明：具体区块渲染在 ./render/ 下按页面分文件，这里只做「按路径分发」。
 * 拆分只为可读性，输出必须与拆分前逐字相同（见 apps/cms/scripts/verify-render-parity.mjs）。
 *
 * ⚠️ 区块约定：**每个区块返回的都是锚点元素的 innerHTML**，
 *    即 <div class="hero__card" data-sync-block="heroCard">…这里…</div>
 *    渲染函数不再自带这一层容器，否则每同步一次就会多套一层同名容器（双层内边距/边框）。
 *    内层结构与对应 *.astro 模板保持一致，class 名一致以保证样式不变。
 */

import { getSyncData } from './blog-sync'
import { getBlock, setBlock } from './sync-cache'
export { buildSiteIndex } from './render/site-index'
import {
  renderNavigationDesktop,
  renderNavigationMobile,
} from 'cloud-blog/shared/navigation-render'
import { getCategories, getTags, getArchiveTotalPages, parseArchivePage } from 'cloud-blog/shared/post-utils'
import { aboutBlocks } from './render/blocks-about'
import { archiveBlocks } from './render/blocks-archive'
import { friendsBlocks } from './render/blocks-friends'
import { footerBlocks, homeBlocks } from './render/blocks-home'
import { notesBlocks } from './render/blocks-notes'
import { postBlocks } from './render/blocks-post'
import { tagsIndexBlocks, termBlocks } from './render/blocks-term'
import type { SyncData } from './render/config'
import { site } from './render/config'
import { aboutAvatarOf, avatarOf, heroAvatarOf } from './render/site-settings'
import { siteIconUrl } from 'cloud-blog/shared/site-icon'
import { getPostPath } from './render/util'

export async function resolveLegacyPostPath(pathname: string): Promise<string | null> {
  const legacy = /^\/posts\/([^/]+)\/?$/.exec(pathname)
  const current = /^\/posts\/([^/]+)\/([^/]+)\/?$/.exec(pathname)
  if (!legacy && !current) return null

  // 段是 URL 编码的；decodeURIComponent 对畸形输入会抛，交给调用方的 try/catch 兜底
  const decode = (value: string | undefined) => decodeURIComponent(value ?? '')
  const lastSegment = legacy ? decode(legacy[1]) : decode(current?.[2])

  const snapshot = await getSyncData()

  /**
   * 末段可能有两种形态：
   *   1. 纯数字      → 最早/上一版路径（/posts/46、/posts/daily/46）
   *   2. 英文 slug   → 现行路径（/posts/daily/hello-world）
   * 两种都要能定位到文章，否则老链接会 404（已被搜索引擎收录）。
   */
  const post = /^\d+$/.test(lastSegment)
    ? snapshot.posts.find((entry) => String(entry.id) === lastSegment)
    : snapshot.posts.find((entry) => {
        const slug = typeof entry.data?.slug === 'string' ? entry.data.slug.trim() : ''
        return slug !== '' && slug === lastSegment
      })
  if (!post) return null

  const canonical = getPostPath(post)
  // 已经是规范形态就返回 null，避免自我 301 死循环
  if (current) {
    const categorySegment = parsePostSegment(canonical)
    // 分类段与末段都一致才算「已规范」；否则（分类名被改、末段还是旧 ID）都要 301
    const finalSegment = decodeURIComponent(canonical.split('/')[3] ?? '')
    if (decode(current[1]) === categorySegment && lastSegment === finalSegment) return null
  }
  return canonical
}

/** 从规范文章路径 /posts/{segment}/{id} 里取出分类段 */

export function parsePostSegment(canonical: string): string {
  return decodeURIComponent(canonical.split('/')[2] ?? '')
}

// ---------------------------------------------------------------------------
// 站内搜索索引（/site-index.json）：与前台 Astro 端点（apps/blog/src/lib/site-index.ts）同口径。
// 9527/线上由 CMS 动态生成 —— 新发的文章立刻能搜到，不再依赖外壳重建。
// ---------------------------------------------------------------------------

export async function renderBlocksForPathname(pathname: string): Promise<{
  version: string
  title: string | null
  blocks: Record<string, string | null>
  /** 数据层不存在该页面（文章/分类/标签/归档页码）：外壳缺失的模板兜底据此改判 404 */
  notFound: boolean
  /**
   * 非 DOM 区块的运行时值（页面脚本按需应用，见 BaseLayout 的 applyRuntime）：
   * - icon / favicon / appleTouchIcon / avatars：站点图标与各页头像的运行时缩略图 URL
   *   （/api/site-icon/<variant>?v=<siteIcon 指纹>）。后台改了「网站图标」后，
   *   服务端注入直接改写静态外壳里的 favicon / 头像属性，客户端轮询/SSE 也会
   *   在数据版本变化时更新这些属性，无需重新部署。
   * - playlist：后台歌单 ID 的「已校验」值；null = 后台留空（前台退回构建期兜底/env），
   *   '' = 明确失效（应隐藏播放器）。非法值不回退 env，与 MusicPlayer 构建期口径一致。
   * 与区块缓存同版本键控：version 变化才重新计算，缓存命中时按同一快照现算（开销可忽略）。
   */
  runtime: {
    /** 兼容旧字段：页脚 / 友链小头像（80×80） */
    icon: string
    favicon: string
    appleTouchIcon: string
    avatars: { hero: string; footer: string; about: string; friends: string }
    /** 通用站点文本（静态页里带 data-site-text 标记的元素，如关于/时间线/隐私页的作者名） */
    texts: { siteName: string; siteAuthor: string; siteDescription: string; siteUrl: string; siteHost: string }
    playlist: string | null
  }
}> {
  const snapshot = await getSyncData()
  const version = snapshot.version

  const playlistRaw = String(snapshot.settings?.neteasePlaylistId ?? '').trim()
  const rawIcon = String(snapshot.settings?.siteIcon ?? '').trim()
  const siteName = snapshot.settings?.siteName ?? site.name
  const siteAuthor = snapshot.settings?.siteAuthor ?? site.author
  const siteDescription = snapshot.settings?.siteDescription ?? site.description
  const siteUrl = (snapshot.settings?.siteUrl ?? '').trim() || site.url
  const runtime = {
    icon: avatarOf(snapshot.settings),
    favicon: siteIconUrl(rawIcon, 'favicon'),
    appleTouchIcon: siteIconUrl(rawIcon, 'apple-touch'),
    avatars: {
      hero: heroAvatarOf(snapshot.settings),
      footer: avatarOf(snapshot.settings),
      about: aboutAvatarOf(snapshot.settings),
      friends: avatarOf(snapshot.settings),
    },
    texts: {
      siteName,
      siteAuthor,
      siteDescription,
      siteUrl,
      siteHost: siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    },
    playlist: /^\d+$/.test(playlistRaw) ? playlistRaw : playlistRaw ? '' : null,
  }

  // 路径归一化：/about 与 /about/ 视为同一份缓存（服务端注入与前台轮询拿到的 URL 形式可能不同）
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`

  // 命中区块缓存：版本号一致 → 直接返回，零查库、零渲染（~1ms）
  const cached = getBlock(path)
  if (cached && cached.version === version) {
    return { version, title: cached.title, blocks: cached.blocks, notFound: cached.notFound ?? false, runtime }
  }

  const ctx: SyncData = {
    posts: snapshot.posts,
    notes: snapshot.notes,
    projects: snapshot.projects,
    friends: snapshot.friends,
    settings: snapshot.settings,
    nav: snapshot.nav,
    mediaAltMap: snapshot.mediaAltMap,
    version,
  }

  let title: string | null = siteName
  let blocks: Record<string, string | null>
  let notFound = false

  if (path === '/') {
    blocks = await homeBlocks(ctx)
    title = siteName
  } else if (path.startsWith('/posts/')) {
    blocks = await postBlocks(ctx, path)
    title = (blocks.pageTitle as string) ?? siteName
    // postBlocks 查无文章时只返回 { postContent: null }
    notFound = Object.keys(blocks).length === 1 && blocks.postContent === null
  } else if (path === '/notes/') {
    blocks = await notesBlocks(ctx)
    title = `随笔 - ${siteName}`
  } else if (path === '/archive/' || /^\/archive\/\d+\/$/.test(path)) {
    // 归档已分页：/archive/、/archive/2/ … 都要按 path 里的页码切出对应那页
    blocks = await archiveBlocks(ctx, path)
    const page = parseArchivePage(path)
    title = page > 1 ? `归档 - 第 ${page} 页 - ${siteName}` : `归档 - ${siteName}`
    notFound = page < 1 || page > getArchiveTotalPages(ctx.posts.length)
  } else if (path === '/about/') {
    blocks = await aboutBlocks(ctx)
    title = `关于 - ${siteName}`
  } else if (path === '/friends/') {
    blocks = await friendsBlocks(ctx)
    title = `友链 - ${siteName}`
  } else if (path === '/tags/') {
    // 必须排在 startsWith('/tags/') 之前：否则标签墙页会落进「标签词条页」的分支
    blocks = await tagsIndexBlocks(ctx)
    title = `标签墙 - ${siteName}`
  } else if (path.startsWith('/categories/')) {
    const term = decodeURIComponent(path.split('/')[2] ?? '')
    blocks = await termBlocks(ctx, path, 'categories')
    title = `分类 - ${siteName}`
    notFound = !getCategories(ctx.posts).some((t) => t.name === term)
  } else if (path.startsWith('/tags/')) {
    const term = decodeURIComponent(path.split('/')[2] ?? '')
    blocks = await termBlocks(ctx, path, 'tags')
    title = `标签 - ${siteName}`
    notFound = !getTags(ctx.posts).some((t) => t.name === term)
  } else {
    blocks = {}
    // 纯静态页（timeline / privacy / search / addlink …）的 <title> 由各自 Astro 模板决定：
    // title=null 让 injectSyncBlocks 保持外壳里的 <title> 不动，不能统一改成站点名。
    title = null
  }

  // 全站公共区块：所有页面共用同一份顶栏品牌名 / 页脚 / 移动端导航渲染。
  // 放在 notFound 判定之后注入，避免影响文章/分类/标签 404 判断。
  // （timeline / privacy 这类纯静态页没有页面专属 blocks，以前整页不同步；
  //  合并公共区块后它们的页头站点名与页脚也会随后台设置实时更新。）
  blocks = {
    ...blocks,
    brandName: siteName,
    ...footerBlocks(snapshot.settings),
    navDesktop: renderNavigationDesktop(ctx.nav, path),
    navMobile: renderNavigationMobile(ctx.nav, path),
  }

  setBlock(path, { version, title, blocks, notFound, ts: Date.now() })
  return { version, title, blocks, notFound, runtime }
}
