/**
 * 分层导航（一级顶栏 + 二级下拉/移动端分组）—— 前台、同步渲染与后台共用。
 *
 * 后台「导航管理」用一张扁平数组存所有节点，节点用 `level` 区分一/二级，
 * 二级用 `parentKey` 挂到某个一级分组（`nodeType === 'group'`）的 `key` 上。
 * 这里负责把这套原始行数据还原成前台直接消费的树，并统一「本站页面 / 外链」
 * 的判定与离线兜底，避免前台、CMS 注入层各自维护一份不一致的结构。
 */
import { normalizeSiteHref } from './free-text-lines'
import { isExternalHref } from './site-pages'

export type NavigationLevel = 'primary' | 'secondary'
export type NavigationNodeType = 'page' | 'external' | 'group'

/** Payload navigation Global 里 navItems 数组的原始行形状 */
export interface RawNavigationItem {
  id?: string | null
  key?: string | null
  label?: string | null
  level?: string | null
  nodeType?: string | null
  href?: string | null
  parentKey?: string | null
  icon?: string | null
  sort?: number | null
  visible?: boolean | null
}

/** 一个可点击的导航项（一级直链或二级子项） */
export interface NavLinkNode {
  key: string
  label: string
  href: string
  external: boolean
  icon?: string
}

/** 一级直链：直接展示为顶栏链接 */
export interface NavLinkPrimaryNode extends NavLinkNode {
  kind: 'link'
}

/** 一级分组容器：顶栏按钮 + 下拉（移动端可折叠分组） */
export interface NavGroupNode {
  key: string
  kind: 'group'
  label: string
  icon?: string
  children: NavLinkNode[]
}

export type NavPrimaryNode = NavLinkPrimaryNode | NavGroupNode

/** 后台不可用 / 数据尚未迁移时的导航兜底（与站点当前顶栏结构一致） */
export const OFFLINE_NAVIGATION: ReadonlyArray<NavPrimaryNode> = [
  { key: 'home', kind: 'link', label: '首页', href: '/', external: false },
  { key: 'notes', kind: 'link', label: '随笔', href: '/notes', external: false },
  {
    key: 'organize',
    kind: 'group',
    label: '整理',
    icon: 'layers',
    children: [
      { key: 'archive', label: '归档', href: '/archive', external: false },
      { key: 'categories', label: '分类', href: '/categories', external: false },
      { key: 'tags', label: '标签墙', href: '/tags', external: false },
    ],
  },
  {
    key: 'navigate',
    kind: 'group',
    label: '导航',
    icon: 'compass',
    children: [
      {
        key: 'github',
        label: 'GitHub',
        href: 'https://github.com/xiaoleng-ros/cloud-blog',
        external: true,
      },
      { key: 'travel', label: '旅行', href: 'https://travel.iceuu.icu/', external: true },
    ],
  },
  { key: 'friends', kind: 'link', label: '友链', href: '/friends', external: false },
  { key: 'about', kind: 'link', label: '关于', href: '/about', external: false },
]

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/**
 * 把 navigation.navItems 原始行还原成前台树。
 *
 * 规则：
 * - visible === false、label 空、链接缺失（分组/不可点项除外）的节点不展示
 * - 二级必须挂在存在且为分组的一级下；孤儿节点直接忽略
 * - 一级分组在存在可见二级时才展示（空分组不占顶栏位置）
 * - 同级按 sort 升序，sort 相同保持原数组顺序
 */
export function buildNavigationTree(raw?: RawNavigationItem[] | null): NavPrimaryNode[] {
  if (!Array.isArray(raw)) return []

  interface Prepared {
    key: string
    label: string
    level: NavigationLevel
    nodeType: NavigationNodeType
    href: string
    external: boolean
    parentKey: string
    icon?: string
    sort: number
    visible: boolean
    index: number
  }

  const prepared: Prepared[] = raw.map((item, index) => {
    const key = str(item?.key) || `row-${index}`
    const label = str(item?.label)
    const level: NavigationLevel = item?.level === 'secondary' ? 'secondary' : 'primary'
    const nodeType: NavigationNodeType =
      item?.nodeType === 'group' ? 'group' : item?.nodeType === 'external' ? 'external' : 'page'
    const rawHref = str(item?.href)
    const external = nodeType === 'external' || (rawHref !== '' && isExternalHref(rawHref))
    const href = rawHref === '' ? '' : external ? rawHref : normalizeSiteHref(rawHref)
    const sortValue = Number(item?.sort ?? 0)
    return {
      key,
      label,
      level,
      nodeType,
      href,
      external,
      parentKey: str(item?.parentKey),
      icon: str(item?.icon) || undefined,
      sort: Number.isFinite(sortValue) ? sortValue : 0,
      visible: item?.visible !== false,
      index,
    }
  })

  prepared.sort((a, b) => a.sort - b.sort || a.index - b.index)

  const childrenByParent = new Map<string, NavLinkNode[]>()
  for (const item of prepared) {
    if (item.level !== 'secondary' || !item.visible || !item.label || !item.href) continue
    if (!item.parentKey) continue
    const child: NavLinkNode = {
      key: item.key,
      label: item.label,
      href: item.href,
      external: item.external,
      ...(item.icon ? { icon: item.icon } : {}),
    }
    const list = childrenByParent.get(item.parentKey)
    if (list) list.push(child)
    else childrenByParent.set(item.parentKey, [child])
  }

  const tree: NavPrimaryNode[] = []
  for (const item of prepared) {
    if (item.level !== 'primary' || !item.visible || !item.label) continue
    if (item.nodeType === 'group') {
      const children = childrenByParent.get(item.key) ?? []
      if (children.length === 0) continue
      tree.push({
        key: item.key,
        kind: 'group',
        label: item.label,
        ...(item.icon ? { icon: item.icon } : {}),
        children,
      })
      continue
    }
    if (!item.href) continue
    tree.push({
      key: item.key,
      kind: 'link',
      label: item.label,
      href: item.href,
      external: item.external,
      ...(item.icon ? { icon: item.icon } : {}),
    })
  }
  return tree
}

/** 把树摊平成可点击链接列表（先一级直链与分组子项按界面顺序展开），供站内搜索等场景使用 */
export function flattenNavigationLinks(nav: ReadonlyArray<NavPrimaryNode>): NavLinkNode[] {
  const out: NavLinkNode[] = []
  for (const node of nav) {
    if (node.kind === 'group') out.push(...node.children)
    else out.push(node)
  }
  return out
}

/**
 * 从 navigation Global 响应解析导航树。
 *
 * - 返回 null：接口没给 navItems（旧版 topNav/morePanel 结构）或数据不可用 → 调用方用离线兜底
 * - 返回 []：后台可用且用户明确清空了导航 → 前台尊重为空
 */
export function navigationFromGlobal(
  data: { navItems?: RawNavigationItem[] | null } | null | undefined,
): NavPrimaryNode[] | null {
  if (!data || !Array.isArray(data.navItems)) return null
  return buildNavigationTree(data.navItems)
}
