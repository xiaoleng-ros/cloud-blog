/**
 * 一次性清理：从「导航管理」的 navItems 里移除已下线的「统计」入口。
 *
 * 背景：统计页（/stats）已从代码里删除（页面文件、渲染层、站内索引、sitemap 均已移除）。
 * 导航树里若仍残留指向 /stats 的节点（含二级子项），前台会照配置渲染，点进去就是 404。
 *
 * 用法（在 apps/cms 目录下）：
 *   npx tsx src/scripts/remove-stats-nav.ts
 */
import dotenv from 'dotenv'
import { getPayload } from 'payload'
import config from '../payload.config'

// 与 dev server 的加载顺序一致：.env.development.local → .env.local → .env。
// 只 import 'dotenv/config' 会只读 .env（本地 PG），连不上线上 Supabase 库。
// dotenv 默认不覆盖已存在的键，按优先级从高到低依次加载即可。
dotenv.config({ path: '.env.development.local' })
dotenv.config({ path: '.env.local' })
dotenv.config({ path: '.env' })

type NavItem = {
  key: string
  label: string
  level: 'primary' | 'secondary'
  nodeType: 'page' | 'external' | 'group'
  href?: string | null
  parentKey?: string | null
  icon?: string | null
  sort?: number | null
  visible?: boolean | null
  id?: string | null
}

const payload = await getPayload({ config })

const nav = (await payload.findGlobal({ slug: 'navigation', depth: 0 })) as unknown as {
  navItems?: NavItem[] | null
} | null
const before = Array.isArray(nav?.navItems) ? nav.navItems : []
const isStats = (item: NavItem) => /(^|\/)stats(\/|$)/.test(String(item.href ?? ''))

const kept = before.filter((item) => !isStats(item))
const removed = before.filter(isStats)

if (removed.length === 0) {
  console.log('[nav] navItems 里没有统计项，无需改动')
} else {
  await payload.updateGlobal({
    slug: 'navigation',
    // 重新编号同级 sort，避免删中间项后留下空档
    data: {
      navItems: kept.map((item, index) => ({ ...item, sort: index })),
    },
  })
  console.log(`[nav] 已从 navItems 移除：${removed.map((i) => i.label).join('、')}`)
  console.log(`[nav] 保留：${kept.map((i) => i.label).join('、') || '（空）'}`)
}

process.exit(0)
