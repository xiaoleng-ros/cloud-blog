'use client'

/**
 * 导航管理整页自定义视图（替换 Payload 内置全局编辑页）
 *
 * 数据结构：单个 navItems 扁平数组，通过 key/parentKey 表达一/二级树：
 *  - 一级（level=primary）：直接展示在顶栏，可为站内页面、外部链接或分组容器（group）
 *  - 二级（level=secondary）：必须挂在某个一级分组下，可为站内页面或外部链接
 * 前台桌面端分组为悬停下拉，移动端为可折叠 details；二级子项按站内/外链区分行为
 * （外链新标签打开并带角标）。
 *
 * 一次改动整体 POST /api/globals/navigation（Payload globals 只支持整体替换），
 * 提交按操作顺序进入 Promise 队列串行执行；保存前剥掉数组行 id（Payload 会重新生成），
 * 父子关系只依赖稳定的 key/parentKey。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PageHeader } from '../../components/PageHeader'
import { Toast, useToast } from '../../components/Toast'
import { describeApiError, fetchGlobal, updateGlobal } from '../lib/api'
import {
  LINE_ICONS,
  BRAND_ICONS,
  brandRenderSize,
  brandTransform,
  hasIcon,
  iconInnerMarkup,
  isBrandIcon,
} from 'cloud-blog/shared/icon-paths'
import { isExternalHref, isValidExternalHref } from 'cloud-blog/shared/site-pages'
import { normalizeSiteHref } from 'cloud-blog/shared/free-text-lines'

type Level = 'primary' | 'secondary'
type NodeType = 'page' | 'external' | 'group'

/** 编辑态导航节点（id 仅作 React key，保存时剥掉） */
interface NavItem {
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
interface RawNavItem {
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
interface NavigationDoc {
  navItems?: RawNavItem[] | null
}

/** Payload array 的每行 id 在 POST 时不能传（会被当成关系字段），保存前剥掉 */
function stripIds(items: NavItem[]): Omit<NavItem, 'id'>[] {
  return items.map(({ id: _id, ...rest }) => rest)
}

const ICON_OPTIONS = [...Object.keys(LINE_ICONS), ...Object.keys(BRAND_ICONS)]

/** 生成临时行 id（编辑态用，保存时剥掉） */
const tempId = () => `tmp_${Math.random().toString(36).slice(2, 9)}`

/** 生成不冲突的稳定 key（保存后长期保持不变，供二级 parentKey 引用） */
function makeUniqueKey(used: Set<string>): string {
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
function IconPreview({ name, size = 20 }: { name: string; size?: number }) {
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
function slugToHref(slug: string): string {
  const clean = slug.trim().replace(/^\/+/, '').replace(/\/+$/, '')
  return clean ? normalizeSiteHref(`/${clean}`) : '/'
}

/** 反向：把已存在的站内地址还原成英文标识（/notes → notes，/ → 空） */
function hrefToSlug(href: string): string {
  return href.trim().replace(/^\/+/, '').replace(/\/+$/, '')
}

/** 后台行 → 编辑态节点（兼容缺 key / 旧字段形态） */
function normalizeRows(raw?: RawNavItem[] | null): NavItem[] {
  const used = new Set<string>()
  return (raw ?? []).map((r) => {
    let key = String(r.key ?? '').trim()
    if (!key || used.has(key)) key = makeUniqueKey(used)
    else used.add(key)

    const level: Level = r.level === 'secondary' ? 'secondary' : 'primary'
    let nodeType: NodeType =
      r.nodeType === 'group' ? 'group' : r.nodeType === 'external' ? 'external' : 'page'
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

interface TreeRow {
  item: NavItem
  depth: 0 | 1
  hasChildren: boolean
  orphan: boolean
}

export const NavigationEditView = () => {
  const [items, setItems] = useState<NavItem[]>([])
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState('')
  const { toast, show } = useToast()

  /**
   * 数组的最新值镜像。setState 是异步的，而「立即落库」需要在同一次点击里
   * 拿到改动后的完整数组，所以每次提交同时写入 ref。
   */
  const itemsRef = useRef<NavItem[]>([])

  /**
   * 写入队列：每次改动把完整 navItems 整体 POST 回后台，串行执行，
   * 避免并发提交乱序把后一次改动覆盖掉；前一项失败不阻塞后续项。
   */
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())

  const [modal, setModal] = useState<
    | { mode: 'create'; level: Level; parentKey: string; suggestedSort: number; newKey: string }
    | { mode: 'edit'; item: NavItem }
    | null
  >(null)
  const [confirmDel, setConfirmDel] = useState<{ item: NavItem; childCount: number } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    setError('')
    try {
      const doc = await fetchGlobal<NavigationDoc>('navigation')
      const next = normalizeRows(doc?.navItems)
      itemsRef.current = next
      setItems(next)
      setCollapsed(new Set())
    } catch (e) {
      setLoadFailed(true)
      setError(describeApiError(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const enqueuePersist = useCallback(
    (nextItems: NavItem[], successToast: string): Promise<void> => {
      const task = queueRef.current
        .catch(() => undefined) // 前一项失败不应阻塞后续提交
        .then(async () => {
          setError('')
          await updateGlobal<NavigationDoc>('navigation', {
            navItems: stripIds(nextItems),
          })
          show('success', successToast)
        })
        .catch((e) => {
          const msg = describeApiError(e)
          setError(msg)
          show('error', msg)
        })
      queueRef.current = task
      return task
    },
    [show],
  )

  /** 提交最新数组（写 ref + setState + 落库，保持三者一致） */
  const commit = useCallback(
    (next: NavItem[], successToast: string) => {
      itemsRef.current = next
      setItems(next)
      void enqueuePersist(next, successToast)
    },
    [enqueuePersist],
  )

  const primaryGroups = useMemo(
    () =>
      items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => item.level === 'primary' && item.nodeType === 'group')
        .sort((a, b) => a.item.sort - b.item.sort || a.index - b.index)
        .map(({ item }) => item),
    [items],
  )

  const rows = useMemo<TreeRow[]>(() => {
    const withIndex = items.map((item, index) => ({ item, index }))
    const cmp = (a: { item: NavItem; index: number }, b: { item: NavItem; index: number }) =>
      a.item.sort - b.item.sort || a.index - b.index
    const primaries = withIndex.filter(({ item }) => item.level === 'primary').sort(cmp)
    const secondaries = withIndex.filter(({ item }) => item.level === 'secondary').sort(cmp)
    const groupKeys = new Set(
      primaries.filter(({ item }) => item.nodeType === 'group').map(({ item }) => item.key),
    )
    const childrenByParent = new Map<string, typeof secondaries>()
    const orphans: typeof secondaries = []

    for (const entry of secondaries) {
      if (entry.item.parentKey && groupKeys.has(entry.item.parentKey)) {
        const list = childrenByParent.get(entry.item.parentKey) ?? []
        list.push(entry)
        childrenByParent.set(entry.item.parentKey, list)
      } else {
        orphans.push(entry)
      }
    }

    const out: TreeRow[] = []
    for (const entry of primaries) {
      const isGroup = entry.item.nodeType === 'group'
      const kids = isGroup ? (childrenByParent.get(entry.item.key) ?? []) : []
      out.push({ item: entry.item, depth: 0, hasChildren: kids.length > 0, orphan: false })
      if (kids.length > 0 && !collapsed.has(entry.item.key)) {
        for (const child of kids) {
          out.push({ item: child.item, depth: 1, hasChildren: false, orphan: false })
        }
      }
    }
    // 父级不存在/不是分组的二级项：展示出来让用户能编辑改挂或删除
    for (const entry of orphans) {
      out.push({ item: entry.item, depth: 0, hasChildren: false, orphan: true })
    }
    return out
  }, [items, collapsed])

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const nextSortFor = (level: Level, parentKey: string): number => {
    const siblings = itemsRef.current.filter(
      (item) => item.level === level && (level === 'primary' || item.parentKey === parentKey),
    )
    return siblings.length > 0 ? Math.max(...siblings.map((item) => item.sort)) + 1 : 0
  }

  const openCreate = (level: Level, parentKey?: string) => {
    const groups = itemsRef.current.filter(
      (item) => item.level === 'primary' && item.nodeType === 'group',
    )
    if (level === 'secondary' && groups.length === 0) {
      show('error', '请先新增一个一级「分组容器」，再把二级导航挂到分组下')
      return
    }
    const pk = level === 'secondary' ? (parentKey ?? groups[0]?.key ?? '') : ''
    setModal({
      mode: 'create',
      level,
      parentKey: pk,
      suggestedSort: nextSortFor(level, pk),
      newKey: makeUniqueKey(new Set(itemsRef.current.map((item) => item.key))),
    })
  }

  const saveItem = (item: NavItem) => {
    const exists = itemsRef.current.some((i) => i.id === item.id)
    const next = exists
      ? itemsRef.current.map((i) => (i.id === item.id ? item : i))
      : [...itemsRef.current, item]
    setModal(null)
    commit(next, exists ? '已保存' : '已新增')
  }

  const removeItem = (item: NavItem) => {
    const childCount =
      item.level === 'primary' && item.nodeType === 'group'
        ? itemsRef.current.filter(
            (i) => i.level === 'secondary' && i.parentKey === item.key,
          ).length
        : 0
    setConfirmDel({ item, childCount })
  }

  const doRemove = () => {
    if (!confirmDel) return
    const { item } = confirmDel
    setConfirmDel(null)
    const next = itemsRef.current.filter((i) => {
      if (i.id === item.id) return false
      // 删除分组时一并移除挂在其下的二级子项，避免留下父级缺失的孤儿节点
      if (
        item.level === 'primary' &&
        item.nodeType === 'group' &&
        i.level === 'secondary' &&
        i.parentKey === item.key
      ) {
        return false
      }
      return true
    })
    commit(next, '已删除')
  }

  return (
    <div className="drafts cat">
      <PageHeader title="导航管理" />

      <div className="cat__panel">
        <div className="cat__toolbar">
          <div className="cat__legend">
            <span>
              <i className="cat__dot cat__dot--category" />
              一级导航（顶栏）
            </span>
            <span>
              <i className="cat__dot cat__dot--nav" />
              分组容器
            </span>
            <span>
              <i className="cat__dot cat__dot--page" />
              二级子项
            </span>
          </div>
          <div className="cat__tools">
            <button
              type="button"
              className="manage__create"
              onClick={() => openCreate('primary')}
            >
              + 新增导航
            </button>
          </div>
        </div>

        {loading ? (
          <p className="drafts__empty">加载中…</p>
        ) : loadFailed ? (
          <p className="drafts__empty">未能读取导航配置。{error}</p>
        ) : items.length === 0 ? (
          <div className="cat__empty">
            <span className="cat__empty-icon" aria-hidden="true">
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
              </svg>
            </span>
            <h3>还没有导航项</h3>
            <p>
              一级导航展示在前台顶栏；分组容器下可挂二级子项。站内页面与外链可分别配置，
              外链会在新标签页打开。
            </p>
            <button type="button" className="manage__create" onClick={() => openCreate('primary')}>
              新增导航
            </button>
          </div>
        ) : (
          <div className="cat__tree">
            {rows.map(({ item, depth, hasChildren, orphan }) => {
              const isGroup = item.nodeType === 'group'
              const isCollapsed = collapsed.has(item.key)
              return (
                <div
                  key={item.id}
                  className="cat__row"
                  style={depth > 0 ? { paddingLeft: 46 } : undefined}
                >
                  {isGroup && item.level === 'primary' ? (
                    hasChildren ? (
                      <button
                        type="button"
                        className={`cat__disclosure${
                          isCollapsed ? '' : ' cat__disclosure--open'
                        }`}
                        aria-label={isCollapsed ? '展开二级导航' : '折叠二级导航'}
                        aria-expanded={!isCollapsed}
                        onClick={() => toggleGroup(item.key)}
                      >
                        ›
                      </button>
                    ) : (
                      <span className="cat__disclosure-spacer" />
                    )
                  ) : depth > 0 ? (
                    <span className="cat__disclosure-spacer" />
                  ) : null}

                  <span className="cat__name">{item.label || '未命名'}</span>

                  <code
                    className="cat__slug"
                    style={{
                      maxWidth: 280,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={isGroup ? '分组容器不可点击' : item.href}
                  >
                    {isGroup ? '分组' : item.href}
                  </code>

                  {item.nodeType === 'external' && <i className="cat__tag">外链</i>}
                  {isGroup && !hasChildren && <i className="cat__tag">空分组</i>}
                  {orphan && <i className="cat__tag cat__tag--hidden">父级缺失</i>}
                  {item.visible === false && <i className="cat__tag cat__tag--hidden">已隐藏</i>}
                  <code className="cat__slug" title="稳定标识（保存时保持不变）">
                    {item.key}
                  </code>
                  <span className="cat__weight" title="排序权重">
                    {Number(item.sort ?? 0) || ''}
                  </span>

                  <span
                    className="cat__row-actions"
                    style={{ display: 'inline-flex', gap: 6 }}
                  >
                    {isGroup && item.level === 'primary' && (
                      <button
                        type="button"
                        className="drafts__op"
                        onClick={() => openCreate('secondary', item.key)}
                      >
                        新增子项
                      </button>
                    )}
                    <button
                      type="button"
                      className="drafts__op"
                      onClick={() => setModal({ mode: 'edit', item })}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="drafts__op drafts__op--danger"
                      onClick={() => removeItem(item)}
                    >
                      删除
                    </button>
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {error && !loadFailed && (
        <p className="cat__error" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      {modal && modal.mode === 'create' && (
        <NavItemModal
          mode="create"
          level={modal.level}
          initialLevelParentKey={modal.parentKey}
          suggestedSort={modal.suggestedSort}
          groups={primaryGroups}
          newKey={modal.newKey}
          suggestSort={nextSortFor}
          onClose={() => setModal(null)}
          onSaved={saveItem}
        />
      )}

      {modal && modal.mode === 'edit' && (
        <NavItemModal
          mode="edit"
          level={modal.item.level}
          initial={modal.item}
          groups={primaryGroups}
          newKey={modal.item.key}
          suggestSort={nextSortFor}
          lockedNodeType={
            modal.item.nodeType === 'group' &&
            modal.item.level === 'primary' &&
            items.some(
              (i) => i.level === 'secondary' && i.parentKey === modal.item.key,
            )
              ? 'group'
              : undefined
          }
          onClose={() => setModal(null)}
          onSaved={saveItem}
        />
      )}

      {/* 删除确认卡片：删除即写库、不可撤销，所以多问一句 */}
      {confirmDel && (
        <div className="drafts__confirm-mask" onClick={() => setConfirmDel(null)}>
          <div className="drafts__confirm" onClick={(e) => e.stopPropagation()}>
            <h3>确认删除</h3>
            <p>
              导航项「{confirmDel.item.label || '未命名'}」
              {confirmDel.childCount > 0
                ? `及其 ${confirmDel.childCount} 个二级子项`
                : ''}
              将被删除，前台会立即消失。确定继续吗？
            </p>
            <div className="drafts__confirm-actions">
              <button type="button" className="drafts__op" onClick={() => setConfirmDel(null)}>
                取消
              </button>
              <button
                type="button"
                className="drafts__op drafts__op--danger"
                onClick={doRemove}
              >
                删除
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} />
    </div>
  )
}

/* ========================== 导航项弹窗 ========================== */

const NODE_TYPE_OPTIONS: Record<
  Level,
  Array<{ value: NodeType; title: string; desc: string }>
> = {
  primary: [
    { value: 'page', title: '站内页面', desc: '顶栏直链，站内路径如 /archive' },
    { value: 'external', title: '外部链接', desc: '顶栏直链，新标签打开外部地址' },
    { value: 'group', title: '分组容器', desc: '只在一级，悬停/折叠展开二级子项' },
  ],
  secondary: [
    { value: 'page', title: '站内页面', desc: '下拉/折叠里的站内路径' },
    { value: 'external', title: '外部链接', desc: '下拉/折叠里的外链，新标签打开' },
  ],
}

function NavItemModal({
  mode,
  level: initialLevel,
  initial,
  initialLevelParentKey,
  suggestedSort,
  groups,
  newKey,
  lockedNodeType,
  suggestSort,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit'
  level: Level
  initial?: NavItem
  initialLevelParentKey?: string
  suggestedSort?: number
  groups: NavItem[]
  newKey: string
  lockedNodeType?: NodeType
  /** 按层级/父级给出下一个排序建议（新增时切换层级会用到） */
  suggestSort?: (level: Level, parentKey: string) => number
  onClose: () => void
  onSaved: (item: NavItem) => void
}) {
  // 新增时层级可选（先选一级/二级）；编辑时保持原有层级不变
  const [level, setLevel] = useState<Level>(initialLevel)
  const [label, setLabel] = useState(initial?.label ?? '')
  const [nodeType, setNodeType] = useState<NodeType>(() => initial?.nodeType ?? 'page')
  const [parentKey, setParentKey] = useState(() => {
    if (initialLevel !== 'secondary') return ''
    // 二级必须显式选一个一级父级：不从分组列表里自动预选第一个
    const preferred = initial?.parentKey || initialLevelParentKey || ''
    return groups.some((g) => g.key === preferred) ? preferred : ''
  })
  const [slug, setSlug] = useState(() =>
    initial && initial.nodeType === 'page' && initial.href ? hrefToSlug(initial.href) : '',
  )
  const [externalHref, setExternalHref] = useState(() =>
    initial && initial.nodeType === 'external' ? initial.href : '',
  )
  const [icon, setIcon] = useState(initial?.icon ?? '')
  const [sort, setSort] = useState<string>(String(initial?.sort ?? suggestedSort ?? 0))
  const [visible, setVisible] = useState<boolean>(initial?.visible !== false)
  const [error, setError] = useState('')

  const isGroup = nodeType === 'group'
  const resolvedHref = isGroup
    ? ''
    : nodeType === 'external'
      ? externalHref.trim()
      : slugToHref(slug)

  // 如果分组被删空或改名 key（理论上不会），下拉里找不到当前值时给一个提示选项
  const parentMissing =
    level === 'secondary' && parentKey !== '' && !groups.some((g) => g.key === parentKey)

  /**
   * 切换层级：选二级时必须先有可挂载的一级分组；切到二级自动选中第一个分组并把
   * 节点类型从「分组容器」纠正回「站内页面」；切回一级则清空父级。
   */
  const changeLevel = (next: Level) => {
    if (mode !== 'create' || next === level) return
    if (next === 'secondary' && groups.length === 0) {
      setError('请先新增一个一级「分组容器」，再把二级导航挂到它下面')
      return
    }
    setError('')
    setLevel(next)
    if (next === 'secondary') {
      const nextParent =
        parentKey && groups.some((g) => g.key === parentKey) ? parentKey : ''
      setParentKey(nextParent)
      if (nodeType === 'group') setNodeType('page')
      if (suggestSort) setSort(String(suggestSort('secondary', nextParent)))
    } else {
      setParentKey('')
      if (suggestSort) setSort(String(suggestSort('primary', '')))
    }
  }

  const submit = () => {
    if (!label.trim()) {
      setError('请填写导航文字')
      return
    }
    if (isGroup && level !== 'primary') {
      setError('只有一级导航可以设为分组容器')
      return
    }
    if (level === 'secondary') {
      if (!parentKey.trim()) {
        setError('请选择所属一级分组')
        return
      }
      if (!groups.some((g) => g.key === parentKey)) {
        setError('所属一级分组不存在，请重新选择')
        return
      }
    }
    if (!isGroup) {
      if (nodeType === 'external') {
        if (!externalHref.trim()) {
          setError('请填写外部链接地址')
          return
        }
        if (!isValidExternalHref(externalHref)) {
          setError('外部链接需以 http://、https://、mailto: 或 tel: 开头')
          return
        }
      } else if (/[\s?#:\\]/.test(slug.trim())) {
        setError('站内路径只能填英文字母、数字、连字符和斜杠（外链请切换为「外部链接」）')
        return
      }
    }
    if (icon && !hasIcon(icon)) {
      setError(`图标名「${icon}」不存在，请从图标面板重新选择`)
      return
    }
    onSaved({
      id: initial?.id ?? tempId(),
      key: initial?.key ?? newKey,
      label: label.trim(),
      level,
      nodeType,
      href: resolvedHref,
      parentKey: level === 'secondary' ? parentKey : '',
      icon: icon.trim(),
      sort: Number(sort) || 0,
      visible,
    })
  }

  return (
    <div className="drafts__confirm-mask" onClick={onClose}>
      <div className="cat__modal" onClick={(e) => e.stopPropagation()}>
        <header className="cat__modal-head">
          <span className="cat__modal-icon" aria-hidden="true">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 2 2 7l10 5 10-5-10-5Z" />
              <path d="m2 17 10 5 10-5" />
            </svg>
          </span>
          <div>
            <h3>
              {mode === 'create'
                ? level === 'primary'
                  ? '新增一级导航'
                  : '新增二级导航'
                : '编辑导航项'}
            </h3>
            <p>
              {level === 'primary'
                ? '一级导航直接展示在顶栏，可为站内页面、外部链接或分组容器'
                : '二级导航挂在某个一级分组下，在前台下拉/折叠菜单中展示'}
            </p>
          </div>
          <button type="button" className="cat__modal-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </header>

        <div className="cat__form">
          {mode === 'create' && (
            <div className="cat__field">
              <span className="cat__label">层级</span>
              <div
                className="cat__types"
                style={{ gridTemplateColumns: '1fr 1fr' }}
                role="radiogroup"
                aria-label="层级"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={level === 'primary'}
                  className={`cat__type-card${level === 'primary' ? ' cat__type-card--active' : ''}`}
                  onClick={() => changeLevel('primary')}
                >
                  <b>一级导航</b>
                  <i>直接展示在顶栏（站内页面 / 外部链接 / 分组容器）</i>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={level === 'secondary'}
                  disabled={groups.length === 0}
                  title={groups.length === 0 ? '请先新增一个一级「分组容器」' : undefined}
                  style={
                    groups.length === 0 ? { opacity: 0.45, cursor: 'not-allowed' } : undefined
                  }
                  className={`cat__type-card${level === 'secondary' ? ' cat__type-card--active' : ''}`}
                  onClick={() => changeLevel('secondary')}
                >
                  <b>二级导航</b>
                  <i>
                    {groups.length === 0
                      ? '需先添加一个一级分组容器'
                      : '挂在某个一级分组下面的子项'}
                  </i>
                </button>
              </div>
              <span className="cat__hint">
                先选层级：一级直接显示在顶栏；二级必须挂在某个一级「分组容器」下。
              </span>
            </div>
          )}

          <label className="cat__field">
            <span className="cat__label">导航文字</span>
            <input
              className="cat__input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="例如：首页"
            />
          </label>

          {level === 'secondary' && (
            <label className="cat__field">
              <span className="cat__label">所属一级分组</span>
              <select
                className="cat__input"
                value={parentKey}
                onChange={(e) => setParentKey(e.target.value)}
              >
                {!parentMissing && (
                  <option value="">请选择所属一级分组（必选）</option>
                )}
                {parentMissing && (
                  <option value={parentKey}>（当前父级不存在，请重新选择）</option>
                )}
                {groups.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label || g.key}（{g.key}）
                  </option>
                ))}
              </select>
              <span className="cat__hint">
                二级导航必须挂在「分组容器」类型的一级导航下
              </span>
            </label>
          )}

          <div className="cat__field">
            <span className="cat__label">节点类型</span>
            <div
              className="cat__types"
              style={level === 'secondary' ? { gridTemplateColumns: '1fr 1fr' } : undefined}
              role="radiogroup"
              aria-label="节点类型"
            >
              {NODE_TYPE_OPTIONS[level].map((option) => {
                const locked = Boolean(lockedNodeType && lockedNodeType !== option.value)
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={nodeType === option.value}
                    disabled={locked}
                    title={locked ? '分组下还有二级子项，暂不能改成其他类型' : undefined}
                    style={locked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                    className={`cat__type-card${
                      nodeType === option.value ? ' cat__type-card--active' : ''
                    }`}
                    onClick={() => {
                      if (!locked) setNodeType(option.value)
                    }}
                  >
                    <b>{option.title}</b>
                    <i>{option.desc}</i>
                  </button>
                )
              })}
            </div>
            {lockedNodeType && (
              <span className="cat__hint">
                该分组下仍有二级子项，不能改成其他类型；请先移除子项或把它们改挂到别的分组。
              </span>
            )}
          </div>

          {!isGroup && nodeType === 'page' && (
            <label className="cat__field">
              <span className="cat__label">站内路径 / 导航英文</span>
              <input
                className="cat__input"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="例如：notes"
                aria-label="站内路径或导航英文"
              />
              <span className="cat__hint">
                填站内英文标识或路径（随笔是 <code>notes</code>），保存后地址是{' '}
                <code>{slugToHref(slug)}</code>；留空表示首页 <code>/</code>
              </span>
            </label>
          )}

          {!isGroup && nodeType === 'external' && (
            <label className="cat__field">
              <span className="cat__label">外部链接地址</span>
              <input
                className="cat__input"
                value={externalHref}
                onChange={(e) => setExternalHref(e.target.value)}
                placeholder="https://github.com/yourname"
                aria-label="外部链接地址"
              />
              <span className="cat__hint">
                需以 <code>http://</code>、<code>https://</code>、<code>mailto:</code> 或{' '}
                <code>tel:</code> 开头，前台会在新标签页打开
              </span>
            </label>
          )}

          {isGroup && (
            <p className="cat__hint">
              分组容器本身不可点击，前台桌面端悬停展开、移动端点击折叠展开；至少添加一个二级子项才会在导航中显示。
            </p>
          )}

          <div className="cat__field">
            <span className="cat__label">
              图标 <i>（可选，移动端分组/子项展示）</i>
            </span>
            <div className="cat__icon-grid" role="radiogroup" aria-label="图标">
              <button
                type="button"
                role="radio"
                aria-checked={icon === ''}
                aria-label="无图标"
                title="无图标"
                className={`cat__icon-cell${icon === '' ? ' cat__icon-cell--active' : ''}`}
                onClick={() => setIcon('')}
              >
                <span className="cat__icon-none">无</span>
              </button>
              {ICON_OPTIONS.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={icon === name}
                  aria-label={name}
                  title={name}
                  className={`cat__icon-cell${icon === name ? ' cat__icon-cell--active' : ''}`}
                  onClick={() => setIcon(name)}
                >
                  <IconPreview name={name} size={20} />
                </button>
              ))}
            </div>
            <span className="cat__hint">
              {icon ? (
                <>
                  已选 <code>{icon}</code>
                  {isBrandIcon(icon) ? '（品牌图形）' : '（线性图形）'}
                </>
              ) : (
                '不选则只显示文字（子项在移动端默认显示圆点，外链固定显示外链角标）'
              )}
            </span>
          </div>

          <div className="cat__row2">
            <label className="cat__field">
              <span className="cat__label">
                排序权重 <i>（可选，数字越小越靠前）</i>
              </span>
              <input
                className="cat__input"
                type="number"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                placeholder="0"
              />
            </label>
            <label className="cat__field">
              <span className="cat__label">
                前台可见 <i>（可选）</i>
              </span>
              <div className="cat__segmented" role="radiogroup" aria-label="前台可见">
                <button
                  type="button"
                  role="radio"
                  aria-checked={visible}
                  className={`cat__seg${visible ? ' cat__seg--active' : ''}`}
                  onClick={() => setVisible(true)}
                >
                  显示
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!visible}
                  className={`cat__seg${!visible ? ' cat__seg--active' : ''}`}
                  onClick={() => setVisible(false)}
                >
                  隐藏
                </button>
              </div>
            </label>
          </div>

          {!isGroup && (
            <span className="cat__hint">
              {nodeType === 'external'
                ? '将保存为外部链接：前台新标签页打开'
                : '将保存为站内页面：前台当前标签页跳转'}{' '}
              · <code>{resolvedHref || '（未填写）'}</code>
            </span>
          )}
          {mode === 'edit' && (
            <span className="cat__hint">
              内部稳定标识：<code>{initial?.key ?? newKey}</code>（保存时保持不变，供二级挂载）
            </span>
          )}

          {error && <p className="cat__error">{error}</p>}
        </div>

        <footer className="cat__modal-foot">
          <button type="button" className="cat__btn" onClick={onClose}>
            取消
          </button>
          <button type="button" className="cat__btn cat__btn--primary" onClick={submit}>
            {mode === 'create' ? '新增' : '保存修改'}
          </button>
        </footer>
      </div>
    </div>
  )
}

export default NavigationEditView
