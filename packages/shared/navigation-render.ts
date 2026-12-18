/**
 * 分层导航的 HTML 渲染 —— 前台 Nav.astro 与 CMS 同步渲染层共用。
 *
 * 为什么抽到 shared：同步区块规则是「区块 HTML = 锚点元素的 innerHTML」，
 * 两边只要有一处空白 / 属性顺序 / 图标写法不一致，后台一保存就会让导航闪烁或变形。
 * 这里只返回两个同步锚点（navDesktop / navMobile）内部的 HTML，外层 <ul> / <nav>
 * 由各自模板提供，并统一处理：
 * - 一级直链与分组（分组桌面端为悬停下拉，移动端为可折叠 details）
 * - 二级站内页面 / 外链（外链新标签打开并带外链角标）
 * - 当前页高亮（分组内任一子项命中时分组按钮也高亮）
 * - 图标走 shared/icon-paths（线性 / 品牌同一套）
 */
import { safeHref } from './html-safety'
import {
  BRAND_ICONS,
  brandRenderSize,
  brandTransform,
  iconInnerMarkup,
  isBrandIcon,
  hasIcon,
} from './icon-paths'
import type { NavLinkNode, NavPrimaryNode } from './navigation'

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const escapeAttr = escapeHtml

/** 与后台 / Icon.astro 同一套图标输出（用于移动端分组图标与可配置子项图标） */
function iconSvg(name: string, size = 20, className?: string): string {
  const inner = iconInnerMarkup(name)
  if (!inner) return ''
  if (isBrandIcon(name)) {
    const brand = BRAND_ICONS[name]
    const renderSize = brandRenderSize(size)
    const transform = brandTransform(name)
    const cls = escapeAttr(['brand-glyph', className].filter(Boolean).join(' '))
    const style = brand.color
      ? ` style="--glyph-color:${escapeAttr(brand.color)};--glyph-color-dark:${escapeAttr(brand.darkColor ?? brand.color)};"`
      : ''
    const g = transform ? `<g transform="${escapeAttr(transform)}">` : '<g>'
    return `<svg class="${cls}"${style} width="${renderSize}" height="${renderSize}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${g}${inner}</g></svg>`
  }
  const cls = className ? ` class="${escapeAttr(className)}"` : ''
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
}

/** 归一化路径为带尾斜杠形态（与前台路由判定同口径） */
function normalizePath(pathname: string): string {
  const raw = String(pathname || '/')
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`
  const clean = withLeading.split(/[?#]/)[0]
  return clean.endsWith('/') ? clean : `${clean}/`
}

function isCurrentHref(href: string, pathname: string): boolean {
  const path = normalizePath(pathname)
  const target = normalizePath(href)
  return target === '/' ? path === '/' : path === target || path.startsWith(target)
}

const externalAttrs = (item: NavLinkNode): string =>
  item.external ? ' target="_blank" rel="noopener noreferrer"' : ''

const linkHref = (item: NavLinkNode): string => safeHref(item.href, '#')

const label = (item: NavLinkNode): string => escapeHtml(item.label)

/** 移动端子项图标：外链用外链角标，配置了图标用共享图标，缺省用圆点 */
function mobileLinkIcon(item: NavLinkNode): string {
  if (item.external) {
    return '<i class="fa-solid fa-arrow-up-right-from-square mobile-nav-link-icon" aria-hidden="true"></i>'
  }
  if (item.icon && hasIcon(item.icon)) {
    return iconSvg(item.icon, 20, 'mobile-nav-link-icon')
  }
  return '<i class="fa-regular fa-circle mobile-nav-link-icon" aria-hidden="true"></i>'
}

function groupHasCurrent(node: Extract<NavPrimaryNode, { kind: 'group' }>, pathname: string): boolean {
  return node.children.some((child) => !child.external && isCurrentHref(child.href, pathname))
}

/**
 * 桌面端顶栏 `<ul data-glide-track>` 的 innerHTML。
 * 空导航返回空串（后台清空导航时整块隐藏，不留分隔线）。
 */
export function renderNavigationDesktop(nav: ReadonlyArray<NavPrimaryNode>, pathname: string): string {
  if (!Array.isArray(nav) || nav.length === 0) return ''
  const parts: string[] = ['<li class="glide-pill" data-glide-pill aria-hidden="true"></li>']

  for (const node of nav) {
    if (node.kind === 'group') {
      if (node.children.length === 0) continue
      const current = groupHasCurrent(node, pathname)
      const children = node.children
        .map((child: NavLinkNode) => {
          const href = linkHref(child)
          const currentChild = !child.external && isCurrentHref(href, pathname)
          const cls = `nav-dropdown-link${currentChild ? ' is-current' : ''}`
          const externalMark = child.external
            ? '<i class="fa-solid fa-arrow-up-right-from-square nav-dropdown-external" aria-hidden="true"></i>'
            : ''
          return `<li><a href="${escapeAttr(href)}" class="${cls}" data-glide-item data-nav-route data-fuse-nav${externalAttrs(child)}>${label(child)}${externalMark}</a></li>`
        })
        .join('')
      parts.push(
        `<li class="nav-menu-item relative"><button type="button" class="nav-link nav-dropdown-trigger${current ? ' is-current' : ''}" data-glide-item aria-haspopup="true" aria-expanded="false"><span>${escapeHtml(node.label)}</span></button><ul class="nav-dropdown" data-glide-track><li class="glide-pill" data-glide-pill aria-hidden="true"></li>${children}</ul></li>`,
      )
      continue
    }

    const href = linkHref(node)
    const current = !node.external && isCurrentHref(href, pathname)
    const cls = `nav-link${current ? ' is-current' : ''}`
    parts.push(
      `<li class="nav-menu-item"><a href="${escapeAttr(href)}" class="${cls}" data-nav-route data-fuse-nav${externalAttrs(node)}>${label(node)}</a></li>`,
    )
  }

  parts.push(
    '<li class="flex items-center px-1" aria-hidden="true"><div class="h-4 w-px bg-border/30"></div></li>',
  )
  return parts.join('')
}

/**
 * 移动端 `nav.mobile-nav-groups` 的 innerHTML。
 * 分组用 details/summary，与前台原折叠交互一致；空导航返回空串。
 */
export function renderNavigationMobile(nav: ReadonlyArray<NavPrimaryNode>, pathname: string): string {
  if (!Array.isArray(nav) || nav.length === 0) return ''
  const parts: string[] = []
  let groupIndex = 0

  for (const node of nav) {
    if (node.kind === 'group') {
      if (node.children.length === 0) continue
      groupIndex += 1
      const groupIcon =
        node.icon && hasIcon(node.icon)
          ? iconSvg(node.icon, 20, 'mobile-nav-icon')
          : '<i class="fa-regular fa-circle mobile-nav-icon" aria-hidden="true"></i>'
      const children = node.children
        .map((child: NavLinkNode) => {
          const href = linkHref(child)
          const currentChild = !child.external && isCurrentHref(href, pathname)
          const cls = `mobile-nav-link${currentChild ? ' is-current' : ''}`
          return `<a href="${escapeAttr(href)}" class="${cls}" data-nav-route data-mobile-close data-fuse-nav${externalAttrs(child)}>${mobileLinkIcon(child)}<span>${label(child)}</span></a>`
        })
        .join('')
      parts.push(
        `<details class="mobile-nav-group" style="--i:${groupIndex + 1}"><summary class="mobile-nav-group-trigger"><span class="mobile-nav-group-main">${groupIcon}<span>${escapeHtml(node.label)}</span></span><i class="fa-solid fa-chevron-down mobile-nav-chevron" aria-hidden="true"></i></summary><div class="mobile-nav-links">${children}</div></details>`,
      )
      continue
    }

    const href = linkHref(node)
    const current = !node.external && isCurrentHref(href, pathname)
    const cls = `mobile-nav-link${current ? ' is-current' : ''}`
    parts.push(
      `<a href="${escapeAttr(href)}" class="${cls}" data-nav-route data-mobile-close data-fuse-nav${externalAttrs(node)}>${mobileLinkIcon(node)}<span>${escapeHtml(node.label)}</span></a>`,
    )
  }

  return parts.join('')
}
