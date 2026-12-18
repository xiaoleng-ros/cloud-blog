/**
 * 数据迁移脚本：将前台 cloud-blog 的 Markdown 内容导入 Payload 后台
 *
 * 功能：
 * 1. 递归扫描前台 src/content/posts 与 src/content/notes 下的 .md 文件
 * 2. 解析 frontmatter（gray-matter）
 * 3. 同步 分类/标签 → 文章/随笔，保持前台 id（文件相对路径）与后台 slug 一致
 * 4. 幂等：已存在的记录按 slug 更新，不重复创建
 *
 * 用法（在 apps/cms 目录下执行）：
 *   npm run import:data
 *   可选危险开关：--force-dedupe（仅清理「同日期且内容完全一致」的重复随笔；默认不删任何文档）
 */
import 'dotenv/config'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { getPayload } from 'payload'
import config from '../payload.config'

/** 前台内容根目录（跨项目引用）：scripts → src → cms → apps → blog（apps/blog） */
const CLOUD_BLOG_DIR = path.resolve(import.meta.dirname, '../../../blog')

/** 递归收集目录下所有 .md 文件，返回 [文件相对路径(去扩展名), 绝对路径] */
function collectMarkdown(dir: string, base: string): Array<[string, string]> {
  if (!existsSync(dir)) return []
  const results: Array<[string, string]> = []

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectMarkdown(full, base))
    } else if (entry.name.endsWith('.md')) {
      const id = path.relative(base, full).replace(/\\/g, '/').replace(/\.md$/, '')
      results.push([id, full])
    }
  }
  return results.sort((a, b) => a[0].localeCompare(b[0]))
}

/** 将数组字符串转换为「每行一个」的文本（与后台 keywords/ai 字段约定一致） */
function toLines(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const list = Array.isArray(value) ? value.map(String) : [String(value)]
  return list.join('\n')
}

async function main() {
  const payload = await getPayload({ config })

  console.log('📂 开始扫描前台 Markdown 文件…')
  const postFiles = collectMarkdown(
    path.join(CLOUD_BLOG_DIR, 'src/content/posts'),
    path.join(CLOUD_BLOG_DIR, 'src/content/posts'),
  )
  const noteFiles = collectMarkdown(
    path.join(CLOUD_BLOG_DIR, 'src/content/notes'),
    path.join(CLOUD_BLOG_DIR, 'src/content/notes'),
  )
  console.log(`  文章 ${postFiles.length} 篇，随笔 ${noteFiles.length} 篇`)

  // ---------- 1. 同步分类与标签 ----------
  // 随笔默认分类（frontmatter 未指定时兜底使用，保证 required 校验通过）
  const NOTES_DEFAULT_CATEGORY = '随笔'
  const categoryNames = new Set<string>([NOTES_DEFAULT_CATEGORY])
  const tagNames = new Set<string>()

  for (const [, file] of [...postFiles, ...noteFiles]) {
    const { data } = matter(readFileSync(file, 'utf-8'))
    const cats = Array.isArray(data.categories) ? data.categories : data.categories ? [data.categories] : []
    const tags = Array.isArray(data.tags) ? data.tags : data.tags ? [data.tags] : []
    cats.forEach((c: unknown) => c && categoryNames.add(String(c)))
    tags.forEach((t: unknown) => t && tagNames.add(String(t)))
  }

  /** 按名称查找或创建 分类/标签，返回其 id */
  const ensureTerms = async (collection: 'categories' | 'tags', names: Set<string>) => {
    const idMap = new Map<string, number>()
    for (const name of names) {
      const existing = await payload.find({
        collection,
        where: { name: { equals: name } },
        limit: 1,
      })
      if (existing.docs.length > 0) {
        idMap.set(name, existing.docs[0].id)
      } else {
        const created = await payload.create({
          collection,
          data: { name, slug: name },
        })
        idMap.set(name, created.id)
        console.log(`  新增${collection === 'categories' ? '分类' : '标签'}：${name}`)
      }
    }
    return idMap
  }
  const categoryIds = await ensureTerms('categories', categoryNames)
  const tagIds = await ensureTerms('tags', tagNames)
  console.log(`✅ 分类 ${categoryIds.size} 个，标签 ${tagIds.size} 个`)

  // ---------- 2. 同步文章 ----------
  for (const [id, file] of postFiles) {
    const { data, content } = matter(readFileSync(file, 'utf-8'))
    // 文章 categories 已改为「单选必填」：取 frontmatter 首个分类
    const firstCategory =
      (Array.isArray(data.categories) ? data.categories[0] : data.categories) !== undefined
        ? categoryIds.get(String(Array.isArray(data.categories) ? data.categories[0] : data.categories))
        : undefined
    const tags = (Array.isArray(data.tags) ? data.tags : data.tags ? [data.tags] : [])
      .map((t: unknown) => tagIds.get(String(t)))
      .filter(Boolean)

    // 无分类的文章无法通过 required 校验，跳过并告警
    if (!firstCategory) {
      console.warn(`⚠️  跳过文章（缺少分类）：${id}`)
      continue
    }

    const docData = {
      title: String(data.title ?? id),
      description: data.description ? String(data.description) : undefined,
      cover: data.cover ? String(data.cover) : undefined,
      categories: firstCategory,
      tags: tags as number[],
      keywords: toLines(data.keywords),
      ai: toLines(data.ai),
      sticky: data.sticky !== undefined && data.sticky !== null ? Number(data.sticky) : undefined,
      status: 'published',
      // 后台已无 date 字段：用 frontmatter 日期写入 createdAt，保持文章时间排序正确
      ...(data.date ? { createdAt: new Date(String(data.date)) } : {}),
      content: content,
    }

    // 幂等：以标题匹配（slug 字段已删除）
    const existing = await payload.find({
      collection: 'posts',
      where: { title: { equals: docData.title } },
      limit: 1,
    })

    if (existing.docs.length > 0) {
      // 更新时剥离 createdAt（Payload 会忽略该字段，且重导不应改写创建时间）
      const updateData = { ...docData }
      delete updateData.createdAt
      await payload.update({ collection: 'posts', id: existing.docs[0].id, data: updateData as never })
      console.log(`🔄 更新文章：${id}`)
    } else {
      await payload.create({ collection: 'posts', data: docData as never })
      console.log(`✅ 新建文章：${id}`)
    }
  }

  // ---------- 3. 同步随笔 ----------
  // 以「本地时区日期」作为幂等键（Payload 按 UTC 存储日期，直接用 ISO 前缀会因时区偏移不匹配）
  const localDateKey = (value: string | Date) => {
    const d = new Date(value)
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${d.getFullYear()}-${mm}-${dd}`
  }

  const existingNotes = await payload.find({ collection: 'notes', limit: 0, sort: 'date' })
  const notesByDate = new Map<string, { id: number; date: string | Date }[]>()
  for (const note of existingNotes.docs) {
    const key = localDateKey(note.date as string | Date)
    notesByDate.set(key, [...(notesByDate.get(key) ?? []), { id: note.id, date: note.date as string | Date }])
  }

  // 历史重复记录清理：**默认不删除任何文档**。
  // 旧版本按「同日期」硬删只保留一条，但同一天完全可能有多个真实内容不同的随笔，
  // 等于静默丢数据。现在仅当显式传入 --force-dedupe 时才清理，且只删
  // 「日期相同且正文内容完全一致（trim 后逐字相等）」的多余副本。
  const FORCE_DEDUPE = process.argv.includes('--force-dedupe')
  if (FORCE_DEDUPE) {
    for (const [key, list] of notesByDate) {
      if (list.length <= 1) continue
      const seenContents = new Set<string>()
      const keep: typeof list = []
      for (const item of list) {
        const full = await payload.findByID({ collection: 'notes', id: item.id, depth: 0 })
        const norm = String((full as unknown as { content?: unknown }).content ?? '').trim()
        if (seenContents.has(norm)) {
          await payload.delete({ collection: 'notes', id: item.id })
          console.log(`🧹 清理重复随笔（同日期且内容完全一致）：${key}`)
        } else {
          seenContents.add(norm)
          keep.push(item)
        }
      }
      notesByDate.set(key, keep)
    }
  } else {
    const dupDays = [...notesByDate.values()].filter((l) => l.length > 1).length
    if (dupDays > 0) {
      console.log(
        `ℹ️  ${dupDays} 个日期存在多条随笔；默认不删除任何文档。确需清理完全相同的副本请加 --force-dedupe 重跑`,
      )
    }
  }

  for (const [id, file] of noteFiles) {
    const { data, content } = matter(readFileSync(file, 'utf-8'))
    // 随笔 categories 已改为「单选必填」：优先取 frontmatter 首个分类，
    // 否则回退到「随笔」默认分类，保证 required 校验通过
    const firstCategory =
      (Array.isArray(data.categories) ? data.categories[0] : data.categories) !== undefined
        ? categoryIds.get(String(Array.isArray(data.categories) ? data.categories[0] : data.categories))
        : (categoryIds.get('随笔') ?? categoryIds.values().next().value)
    const tags = (Array.isArray(data.tags) ? data.tags : data.tags ? [data.tags] : [])
      .map((t: unknown) => tagIds.get(String(t)))
      .filter(Boolean)

    // 日期必须转成 ISO 8601 字符串：SQLite 宽松接受 JS Date 的 toStr/格式，
    // 但 PostgreSQL 只认 ISO 格式，否则抛 "invalid input syntax for type timestamp"
    const noteDate = data.date instanceof Date ? data.date.toISOString() : String(data.date)

    const docData = {
      date: noteDate,
      title: data.title ? String(data.title) : undefined,
      mood: data.mood ? String(data.mood) : undefined,
      categories: firstCategory as number,
      tags: tags as number[],
      // 随笔也支持草稿：从本地 md 导入的内容视为已发布
      status: 'published' as const,
      content: content,
    }

    // 随笔无 slug 字段，以「本地时区日期」作为幂等标识。
    // 注意：不能用 String(data.date) —— frontmatter 的 date 已被 gray-matter
    // 解析为 Date，String() 得到 "Thu Dec 20 ..." 而非 ISO，无法匹配数据库键。
    const key = localDateKey(data.date as string | Date)
    const existing = notesByDate.get(key) ?? []

    if (existing.length > 0) {
      await payload.update({ collection: 'notes', id: existing[0].id, data: docData })
      console.log(`🔄 更新随笔：${id}`)
    } else {
      await payload.create({ collection: 'notes', data: docData })
      console.log(`✅ 新建随笔：${id}`)
    }
  }

  // ---------- 4. 同步站点设置（Global 单例） ----------
  const siteConfigFile = path.join(CLOUD_BLOG_DIR, 'src/data/site.config.json')
  if (existsSync(siteConfigFile)) {
    const siteConfig = JSON.parse(readFileSync(siteConfigFile, 'utf-8'))
    const global = await payload.findGlobal({ slug: 'site-settings' })

    // 仅当对应区块为空时才写入默认值，避免覆盖后台已手动修改的内容
    const site = global?.siteName
      ? global
      : {
          siteName: siteConfig.siteName,
          siteDescription: siteConfig.siteDescription,
          siteAuthor: siteConfig.siteAuthor,
          githubUser: siteConfig.githubUser,
          githubRepo: siteConfig.githubRepo,
          neteasePlaylistId:
            (siteConfig.neteasePlaylistId as string | undefined) ?? Number(siteConfig.neteasePlaylistId)?.toString(),
        }
    const hero = global?.name
      ? global
      : {
          greeting: '嗨，我是',
          name: '云岫',
          subtitle: '又名 YUN XIU · 爱折腾的剪辑创作者',
          bio: '小冷的个人空间 · 记录剪辑、AI 与代码\nSystem.out.print("有些梦虽然遥不可及，但并不是不可能实现!");',
        }
    // 社交链接：textarea 字符串（每行「平台 链接」）
    const socials =
      global?.socials && String(global.socials).trim()
        ? global.socials
        : [
            'bilibili https://space.bilibili.com/1459419286',
            'douyin https://www.douyin.com/user/self',
            'github https://github.com/xiaoleng-ros',
            '邮箱 mailto:1873048956@qq.com',
            'rss /rss.xml',
          ].join('\n')

    await payload.updateGlobal({
      slug: 'site-settings',
      data: { ...site, ...hero, socials },
    })

    // 导航已拆分到「导航管理」(navigation) Global，使用统一的一/二级 navItems 层级数组。
    // 仅当后台为空时写入默认值，避免覆盖用户已配置的导航。
    const navGlobal = await payload.findGlobal({ slug: 'navigation' })
    const hasNavItems =
      Array.isArray(navGlobal?.navItems) && navGlobal.navItems.length > 0
    if (!hasNavItems) {
      await payload.updateGlobal({
        slug: 'navigation',
        data: {
          navItems: [
            { key: 'home', label: '首页', level: 'primary', nodeType: 'page', href: '/', sort: 0, visible: true },
            { key: 'notes', label: '随笔', level: 'primary', nodeType: 'page', href: '/notes', sort: 1, visible: true },
            {
              key: 'organize',
              label: '整理',
              level: 'primary',
              nodeType: 'group',
              icon: 'layers',
              sort: 2,
              visible: true,
            },
            {
              key: 'archive',
              label: '归档',
              level: 'secondary',
              nodeType: 'page',
              href: '/archive',
              parentKey: 'organize',
              icon: 'archive',
              sort: 0,
              visible: true,
            },
            {
              key: 'categories',
              label: '分类',
              level: 'secondary',
              nodeType: 'page',
              href: '/categories',
              parentKey: 'organize',
              icon: 'hash',
              sort: 1,
              visible: true,
            },
            {
              key: 'tags',
              label: '标签墙',
              level: 'secondary',
              nodeType: 'page',
              href: '/tags',
              parentKey: 'organize',
              icon: 'tag',
              sort: 2,
              visible: true,
            },
            {
              key: 'navigate',
              label: '导航',
              level: 'primary',
              nodeType: 'group',
              icon: 'compass',
              sort: 3,
              visible: true,
            },
            {
              key: 'github',
              label: 'GitHub',
              level: 'secondary',
              nodeType: 'external',
              href: 'https://github.com/xiaoleng-ros/cloud-blog',
              parentKey: 'navigate',
              icon: 'github',
              sort: 0,
              visible: true,
            },
            {
              key: 'travel',
              label: '旅行',
              level: 'secondary',
              nodeType: 'external',
              href: 'https://travel.iceuu.icu/',
              parentKey: 'navigate',
              icon: 'globe',
              sort: 1,
              visible: true,
            },
            { key: 'friends', label: '友链', level: 'primary', nodeType: 'page', href: '/friends', sort: 4, visible: true },
            { key: 'about', label: '关于', level: 'primary', nodeType: 'page', href: '/about', sort: 5, visible: true },
          ],
        },
      })
    }

    // ---- 页脚（均已拆到站点设置 Global，仅当为空时写入默认值，避免覆盖后台改动） ----
    const footerSubtitle = global?.footerSubtitle ?? '剪辑 · AI · Code'
    const footerChannels =
      global?.footerChannels ??
      [
        'Bilibili https://space.bilibili.com/1459419286',
        'GitHub https://github.com/xiaoleng-ros',
        '邮箱 mailto:1873048956@qq.com',
        'RSS /rss.xml',
      ].join('\n')
    const footerGroups = global?.footerGroups ?? ''

    // ---- 关于页（同样仅当为空时写入默认值） ----
    const aboutParagraphs =
      global?.aboutParagraphs ??
      [
        '我喜欢==神秘感==——云雾之间。',
        '白天：每天起床==剪视频==。',
        '晚上：幻想==挣大钱==。',
        '梦想是想去看祖国的==大好河山==。',
      ].join('\n')
    const aboutNotes =
      global?.aboutNotes ??
      ['坐标成都|2003 年出生|yellow', '剪辑师|1 年经验|green', '内容创作者|挣大钱|purple'].join('\n')
    const skills =
      global?.skills ??
      [
        '剪辑|易学难入|30|green',
        'HTML / CSS|全靠 AI|60|purple',
        'AI 工具|听之任之|75|pink',
        'JavaScript|会点魔术|65|yellow',
      ].join('\n')

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        ...site,
        ...hero,
        socials,
        footerSubtitle,
        footerChannels,
        footerGroups,
        aboutParagraphs,
        aboutNotes,
        skills,
      },
    })

    console.log('✅ 站点设置已从 site.config.json 同步（含导航同步到导航管理、页脚与关于页默认值）')
  }

  console.log('\n🎉 迁移完成')
  await payload.db?.destroy?.()
  process.exit(0)
}

main().catch((err) => {
  console.error('❌ 迁移失败：', err)
  process.exit(1)
})
