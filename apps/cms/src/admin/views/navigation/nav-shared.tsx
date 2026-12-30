/**
 * 导航管理的类型与纯函数辅助（编辑态节点 / 后台行归一化 / 图标预览）
 * 从 NavigationEditView 拆出，主视图与导航项弹窗共用。
 */
import {
  LINE_ICONS,
  BRAND_ICONS,
  brandRenderSize,
  brandTransform,
  iconInnerMarkup,
  isBrandIcon,
} from 'cloud-blog/shared/icon-paths'
import { isExternalHref } from 'cloud-blog/shared/site-pages'
import { normalizeSiteHref } from 'cloud-blog/shared/free-text-lines'

export type Level = 'primary' | 'secondary'
export type NodeType = 'page' | 'external' | 'group'

/** 编辑态导航节点（id 仅作 React key，保存时剥掉） */
export interface NavItem {
  id: string
  key: string
  label: string
  level: Level
  nodeType: NodeType
  href: string
  parentKey: string
  icon: string
  sort: number
  visible: boolean
}

/** 后台返回的原始数组项（id 是 Payload array 行标识） */
export interface RawNavItem {
  id?: string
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

/** 导航 Global 的 GET 形状 */
export interface NavigationDoc {
  navItems?: RawNavItem[] | null
}

/** Payload array 的每行 id 在 POST 时不能传（会被当成关系字段），保存前剥掉 */
export function stripIds(items: NavItem[]): Omit<NavItem, 'id'>[] {
  return items.map(({ id: _id, ...rest }) => rest)
}

export const ICON_OPTIONS = [...Object.keys(LINE_ICONS), ...Object.keys(BRAND_ICONS)]

/** 生成临时行 id（编辑态用，保存时剥掉） */
export const tempId = () => `tmp_${Math.random().toString(36).slice(2, 9)}`

/** 生成不冲突的稳定 key（保存后长期保持不变，供二级 parentKey 引用） */
export function makeUniqueKey(used: Set<string>): string {
  let key = ''
  do {
    key = `nav-${Math.random().toString(36).slice(2, 8)}`
  } while (used.has(key))
  used.add(key)
  return key
}

/**
 * 在后台画一个图标。
 *
 * 和前台 Icon.astro 用同一张表、同一套渲染规则：线性图标走 stroke，
 * 品牌图标走 fill（品牌图形铺满 viewBox，按 brandRenderSize 收一档才视觉等大）。
 * 后台不引天价依赖，直接拿 shared 里的 path 字面量拼 SVG。
 */
export function IconPreview({ name, size = 20 }: { name: string; size?: number }) {
  const isBrand = isBrandIcon(name)
  const inner = iconInnerMarkup(name)
  if (!inner) return null

  if (isBrand) {
    const brand = BRAND_ICONS[name]
    const renderSize = brandRenderSize(size)
    const transform = brandTransform(name)
    // 官方色写进内联自定义属性，由 admin-theme.css 的 .cat__brand-glyph 决定实际 fill：
    // X 的官方规范就是纯黑或纯白两种，深色底上必须换成白色那份，否则整块看不见。
    const style = brand.color
      ? ({
          '--glyph-color': brand.color,
          '--glyph-color-dark': brand.darkColor ?? brand.color,
        } as React.CSSProperties)
      : undefined
    return (
      <svg
        className="cat__brand-glyph"
        style={style}
        width={renderSize}
        height={renderSize}
        viewBox="0 0 24 24"
        aria-hidden="true"
        // path 字面量来自本项目 shared/icon-paths.ts，不是用户输入
        dangerouslySetInnerHTML={{ __html: `<g transform="${transform ?? ''}">${inner}</g>` }}
      />
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  )
}

/** 站内英文标识 → 站内地址（与旧版一致：notes → /notes，留空 = 首页 /） */
export function slugToHref(slug: string): string {
  const clean = slug.trim().replace(/^\/+/, '').replace(/\/+$/, '')
  return clean ? normalizeSiteHref(`/${clean}`) : '/'
}

/** 反向：把已存在的站内地址还原成英文标识（/notes → notes，/ → 空） */
export function hrefToSlug(href: string): string {
  return href.trim().replace(/^\/+/, '').replace(/\/+$/, '')
}

/** 后台行 → 编辑态节点（兼容缺 key / 旧字段形态） */
export function normalizeRows(raw?: RawNavItem[] | null): NavItem[] {
  const used = new Set<string>()
  return (raw ?? []).map((r) => {
    let key = String(r.key ?? '').trim()
    if (!key || used.has(key)) key = makeUniqueKey(used)
    else used.add(key)

    const level: Level = r.level === 'secondary' ? 'secondary' : 'primary'
    let nodeType: NodeType = r.nodeType === 'group' ? 'group' : r.nodeType === 'external' ? 'external' : 'page'
    // 分组只允许一级；二级旧脏数据兜底为页面
    if (nodeType === 'group' && level !== 'primary') nodeType = 'page'
    const rawHref = String(r.href ?? '').trim()
    // 站内类型却写了完整 URL：按前台判定口径归为外链，避免提交时前后不一致
    if (nodeType === 'page' && rawHref && isExternalHref(rawHref)) nodeType = 'external'

    return {
      id: r.id ?? tempId(),
      key,
      label: String(r.label ?? ''),
      level,
      nodeType,
      href: nodeType === 'group' ? '' : rawHref,
      parentKey: level === 'secondary' ? String(r.parentKey ?? '').trim() : '',
      icon: String(r.icon ?? '').trim(),
      sort: Number.isFinite(Number(r.sort)) ? Number(r.sort ?? 0) : 0,
      visible: r.visible !== false,
    }
  })
}

export interface TreeRow {
  item: NavItem
  depth: 0 | 1
  hasChildren: boolean
  orphan: boolean
}
