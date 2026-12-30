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
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { PageHeader } from '../../components/PageHeader'
import { Toast, useToast } from '../../components/Toast'
import { describeApiError, fetchGlobal, updateGlobal } from '../lib/api'
import { NavItemModal } from './NavItemModal'
import {
  makeUniqueKey,
  normalizeRows,
  stripIds,
  type Level,
  type NavItem,
  type NavigationDoc,
  type TreeRow,
} from './nav-shared'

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
    const groupKeys = new Set(primaries.filter(({ item }) => item.nodeType === 'group').map(({ item }) => item.key))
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
    const groups = itemsRef.current.filter((item) => item.level === 'primary' && item.nodeType === 'group')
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
    const next = exists ? itemsRef.current.map((i) => (i.id === item.id ? item : i)) : [...itemsRef.current, item]
    setModal(null)
    commit(next, exists ? '已保存' : '已新增')
  }

  const removeItem = (item: NavItem) => {
    const childCount =
      item.level === 'primary' && item.nodeType === 'group'
        ? itemsRef.current.filter((i) => i.level === 'secondary' && i.parentKey === item.key).length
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
            <button type="button" className="manage__create" onClick={() => openCreate('primary')}>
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
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
              </svg>
            </span>
            <h3>还没有导航项</h3>
            <p>一级导航展示在前台顶栏；分组容器下可挂二级子项。站内页面与外链可分别配置， 外链会在新标签页打开。</p>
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
                <div key={item.id} className="cat__row" style={depth > 0 ? { paddingLeft: 46 } : undefined}>
                  {isGroup && item.level === 'primary' ? (
                    hasChildren ? (
                      <button
                        type="button"
                        className={`cat__disclosure${isCollapsed ? '' : ' cat__disclosure--open'}`}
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

                  <span className="cat__row-actions" style={{ display: 'inline-flex', gap: 6 }}>
                    {isGroup && item.level === 'primary' && (
                      <button type="button" className="drafts__op" onClick={() => openCreate('secondary', item.key)}>
                        新增子项
                      </button>
                    )}
                    <button type="button" className="drafts__op" onClick={() => setModal({ mode: 'edit', item })}>
                      编辑
                    </button>
                    <button type="button" className="drafts__op drafts__op--danger" onClick={() => removeItem(item)}>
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
            items.some((i) => i.level === 'secondary' && i.parentKey === modal.item.key)
              ? 'group'
              : undefined
          }
          onClose={() => setModal(null)}
          onSaved={saveItem}
        />
      )}

      {/* 删除确认卡片：删除即写库、不可撤销，所以多问一句 */}
      <ConfirmDialog open={!!confirmDel} title="确认删除" onConfirm={doRemove} onCancel={() => setConfirmDel(null)}>
        {confirmDel
          ? `导航项「${confirmDel.item.label || '未命名'}」${confirmDel.childCount > 0 ? `及其 ${confirmDel.childCount} 个二级子项` : ''}将被删除，前台会立即消失。确定继续吗？`
          : ''}
      </ConfirmDialog>

      <Toast toast={toast} />
    </div>
  )
}

export default NavigationEditView
