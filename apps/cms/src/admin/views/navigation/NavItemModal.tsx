/**
 * 导航项新增 / 编辑弹窗（站内页面、外链、分组容器）
 * 从 NavigationEditView 拆出，类型与图标辅助复用 nav-shared。
 */
import { useState } from 'react'
import { hasIcon, isBrandIcon } from 'cloud-blog/shared/icon-paths'
import { isValidExternalHref } from 'cloud-blog/shared/site-pages'
import { ShellIcon } from '../../shell/icons'
import {
  IconPreview,
  ICON_OPTIONS,
  slugToHref,
  hrefToSlug,
  tempId,
  type Level,
  type NavItem,
  type NodeType,
} from './nav-shared'

/* ========================== 导航项弹窗 ========================== */

const NODE_TYPE_OPTIONS: Record<Level, Array<{ value: NodeType; title: string; desc: string }>> = {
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

export function NavItemModal({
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
  const resolvedHref = isGroup ? '' : nodeType === 'external' ? externalHref.trim() : slugToHref(slug)

  // 如果分组被删空或改名 key（理论上不会），下拉里找不到当前值时给一个提示选项
  const parentMissing = level === 'secondary' && parentKey !== '' && !groups.some((g) => g.key === parentKey)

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
      const nextParent = parentKey && groups.some((g) => g.key === parentKey) ? parentKey : ''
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
            <ShellIcon name="layers" size={18} strokeWidth={2} />
          </span>
          <div>
            <h3>{mode === 'create' ? (level === 'primary' ? '新增一级导航' : '新增二级导航') : '编辑导航项'}</h3>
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
                  style={groups.length === 0 ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                  className={`cat__type-card${level === 'secondary' ? ' cat__type-card--active' : ''}`}
                  onClick={() => changeLevel('secondary')}
                >
                  <b>二级导航</b>
                  <i>{groups.length === 0 ? '需先添加一个一级分组容器' : '挂在某个一级分组下面的子项'}</i>
                </button>
              </div>
              <span className="cat__hint">先选层级：一级直接显示在顶栏；二级必须挂在某个一级「分组容器」下。</span>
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
              <select className="cat__input" value={parentKey} onChange={(e) => setParentKey(e.target.value)}>
                {!parentMissing && <option value="">请选择所属一级分组（必选）</option>}
                {parentMissing && <option value={parentKey}>（当前父级不存在，请重新选择）</option>}
                {groups.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label || g.key}（{g.key}）
                  </option>
                ))}
              </select>
              <span className="cat__hint">二级导航必须挂在「分组容器」类型的一级导航下</span>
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
                    className={`cat__type-card${nodeType === option.value ? ' cat__type-card--active' : ''}`}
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
                填站内英文标识或路径（随笔是 <code>notes</code>），保存后地址是 <code>{slugToHref(slug)}</code>
                ；留空表示首页 <code>/</code>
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
                需以 <code>http://</code>、<code>https://</code>、<code>mailto:</code> 或 <code>tel:</code>{' '}
                开头，前台会在新标签页打开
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
              {nodeType === 'external' ? '将保存为外部链接：前台新标签页打开' : '将保存为站内页面：前台当前标签页跳转'}{' '}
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
