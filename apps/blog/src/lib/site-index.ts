/**
 * 站点索引生成（只在构建期跑）：把「站内所有可去之处」摊平成同一形状的条目。
 *
 * 口径是覆盖面优先：每个页面、每篇文章/随笔/项目、每个分类与标签都进索引，
 * 但匹配域只到标题/摘要/分类/标签/关键词，不灌正文。打分与高亮在 lib/search-match.ts。
 */
import { getCollection, type CollectionEntry } from 'astro:content'
import type { IndexEntry } from './search-match'
import { getNavItems } from './site-settings'
import {
  formatDate,
  getCategories,
  getCategoryPath,
  getPostCategory,
  getPostExcerpt,
  getPostPath,
  getPostTags,
  getTags,
  getTagPath,
  sortPosts,
} from './posts'
import { noteMonthAnchors, projectGroupIds } from './anchors'

type BlogPost = CollectionEntry<'posts'>
type Note = CollectionEntry<'notes'>
type Project = CollectionEntry<'projects'>

/** 拼小写匹配域：空值直接丢掉，避免多余空格把词切碎 */
function matchField(...parts: Array<string | string[] | undefined | null>): string {
  return parts
    .flat()
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .toLowerCase()
}

const stripMarkdown = (value: string) =>
  value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-+]\s+/, '')
    .trim()

/** 随笔大多没有标题，拿正文首行当摘要（首行即内容本身，不是全文索引） */
function firstLine(body: string): string {
  for (const line of body.split('\n')) {
    const text = stripMarkdown(line)
    if (text) return text.length > 46 ? `${text.slice(0, 46)}…` : text
  }
  return ''
}

/**
 * 导航之外的常驻页面。不走 getNavItems()——那是顶栏导航项。
 */
const EXTRA_PAGES: Array<{ href: string; label: string; keywords: string }> = [
  { href: '/categories', label: '分类', keywords: '分类 categories 目录 主题' },
  { href: '/tags', label: '标签墙', keywords: '标签 tags 分类 cloud 拾取' },
  { href: '/addlink', label: '申请友链', keywords: '申请 友链 addlink 交换 友链申请' },
  { href: '/fcircle', label: '友链朋友圈', keywords: '友链 朋友圈 fcircle 动态 订阅' },
  { href: '/comment', label: '留言板', keywords: '留言 留言板 comment 评论 反馈' },
  { href: '/subscribe', label: '订阅', keywords: '订阅 subscribe rss 邮件 更新' },
  { href: '/rewards', label: '赞助', keywords: '赞助 rewards 打赏 支持 咖啡' },
  { href: '/timeline', label: '发展历程', keywords: '发展 历程 timeline history 成长 更新 进度 沿革 大事记 关于' },
  { href: '/privacy', label: '隐私政策', keywords: '隐私 privacy 政策 条款 数据 个人信息 合规' },
]

function pageEntries(navItems: Array<{ href: string; label: string }> | null): IndexEntry[] {
  // 后台清空导航（null）时不再把四个默认项硬塞进站内搜索 ——
  // 旧实现在此处无条件兜底，与 getNavItems 的「后台可用但清空 → 隐藏」语义脱节
  const nav = (navItems ?? []).map((item) => ({
    kind: 'page' as const,
    title: item.label,
    subtitle: '',
    meta: '',
    url: item.href,
    tags: [],
    text: matchField(item.label, item.href),
  }))
  const extra = EXTRA_PAGES.map((item) => ({
    kind: 'page' as const,
    title: item.label,
    subtitle: '',
    meta: '',
    url: item.href,
    tags: [],
    text: matchField(item.label, item.href, item.keywords),
  }))
  // 顶栏导航与下方常驻页面可能重叠（如友链 / 关于），按 URL 去重，避免搜索出现重复条目
  const seen = new Set<string>()
  return [...nav, ...extra].filter((entry) => {
    if (seen.has(entry.url)) return false
    seen.add(entry.url)
    return true
  })
}

function postEntries(posts: BlogPost[]): IndexEntry[] {
  return posts.map((post) => {
    const excerpt = getPostExcerpt(post) ?? ''
    return {
      kind: 'post',
      title: post.data.title,
      subtitle: excerpt,
      meta: post.data.date ? formatDate(post.data.date) : '',
      url: getPostPath(post),
      tags: getPostTags(post),
      text: matchField(post.data.title, excerpt, getPostCategory(post), getPostTags(post), post.data.keywords),
    }
  })
}

function noteEntries(notes: Note[]): IndexEntry[] {
  const anchors = noteMonthAnchors(notes)
  return notes.map((note) => {
    const title = note.data.title?.trim()
    const excerpt = firstLine(note.body ?? '')
    const anchor = anchors.get(note.id)
    return {
      kind: 'note',
      title: title || excerpt || `${formatDate(note.data.date)} 的随笔`,
      subtitle: title ? excerpt : '',
      meta: formatDate(note.data.date),
      url: anchor ? `/notes#${anchor}` : '/notes',
      tags: note.data.tags ?? [],
      text: matchField(note.data.title, excerpt, note.data.mood, note.data.tags),
    }
  })
}

function projectEntries(projects: Project[]): IndexEntry[] {
  const groupIds = projectGroupIds(projects)
  return projects.map((project) => {
    const { data } = project
    return {
      kind: 'project',
      title: data.title,
      subtitle: data.description ?? '',
      meta: data.group,
      // 项目本身没有详情页：能跳到写它的那篇文章就跳文章，否则落到关于页的分组锚点
      url: data.articleHref ?? `/about#${groupIds.get(data.group)}`,
      tags: data.tags ?? [],
      text: matchField(data.title, data.description, data.group, data.owner, data.tags),
    }
  })
}

function termEntries(posts: BlogPost[]): IndexEntry[] {
  const categories = getCategories(posts).map((term) => ({
    kind: 'category' as const,
    title: term.name,
    subtitle: '',
    meta: `${term.count} 篇`,
    url: getCategoryPath(term.name),
    tags: [],
    text: matchField(term.name),
  }))
  const tags = getTags(posts).map((term) => ({
    kind: 'tag' as const,
    title: term.name,
    subtitle: '',
    meta: `${term.count} 篇`,
    url: getTagPath(term.name),
    tags: [],
    text: matchField(term.name),
  }))
  return [...categories, ...tags]
}

export async function buildSiteIndex(): Promise<IndexEntry[]> {
  const [posts, notes, projects, navItems] = await Promise.all([
    getCollection('posts').then(sortPosts),
    getCollection('notes'),
    getCollection('projects'),
    getNavItems(),
  ])

  return [
    ...pageEntries(navItems),
    ...postEntries(posts),
    ...noteEntries(notes),
    ...projectEntries(projects),
    ...termEntries(posts),
  ]
}
