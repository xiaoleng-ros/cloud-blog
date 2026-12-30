'use client'

/**
 * 站点设置 · 自定义字段编辑器（社交链接 / 页脚链接 / 便签 / 技能环）
 *
 * 交互统一：全部采用同款分段行输入框（38px 高、竖线分栏、行尾 × 删除、下方蓝色添加按钮），
 * 行内直接修改即时生效；颜色通过行首色块展开色板选择，不再有摘要卡片与编辑弹窗。
 *
 * 数据契约不变：复用原有序列化/解析函数，写入格式与前台解析保持一致。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  parseNotes,
  parseSkills,
  PRESET_COLORS,
  stringifyNotes,
  stringifySkills,
  type NoteItem,
  type SkillItem,
} from 'cloud-blog/shared/about-format'
import { parseSocials, PLATFORM_OPTIONS, stringifySocials, type Platform } from '../../components/SocialLinksField'
import { hasIcon } from 'cloud-blog/shared/icon-paths'
import { footerIconFor, socialIconFor } from 'cloud-blog/shared/site-defaults'
import { IconPreview } from '../navigation/nav-shared'

/** 平台图标：与前台共用 shared/icon-paths 的品牌图形与官方色；查不到图标时落回灰色小圆点 */
function PlatformIcon({
  platform,
  size = 20,
  iconFor = socialIconFor,
}: {
  platform: string
  size?: number
  iconFor?: (raw: string) => string
}) {
  const icon = iconFor(platform)
  return hasIcon(icon) ? (
    <span className="soc-dd__icon">
      <IconPreview name={icon} size={size} />
    </span>
  ) : (
    <span className="soc-dd__dot" />
  )
}

/** 根据存储的颜色值（token / hex / 空）取预览色块色值，供卡片左侧色标显示 */
function resolveSwatch(color: string): string {
  if (color.startsWith('#')) return color
  const preset = PRESET_COLORS.find((c) => c.token === color)
  return preset ? preset.swatch : '#60a5fa'
}

/**
 * 行内颜色选择：色块 + 浮层色板，存值仍为预设 token / hex / 空串（与前台颜色解析完全兼容）。
 * 点击外部或 Esc 关闭，与平台下拉同一套交互。
 */
function InlineColorSelect({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (color: string) => {
    onChange(color)
    setOpen(false)
  }

  return (
    <div className={`soc-color${open ? ' soc-color--open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="soc-color__trigger"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label="选择颜色"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="soc-color__chip" style={{ backgroundColor: resolveSwatch(value) }} aria-hidden="true" />
        <svg
          className="soc-dd__chevron"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="soc-dd__menu soc-color__menu" role="listbox" aria-label="选择颜色">
          {PRESET_COLORS.map((c) => (
            <button
              type="button"
              key={c.token}
              role="option"
              aria-selected={value === c.token}
              className="soc-dd__option"
              onClick={() => pick(c.token)}
            >
              <span className="soc-color__opt-chip" style={{ backgroundColor: c.swatch }} aria-hidden="true" />
              <span className="soc-dd__opt-label">{c.label}</span>
              {value === c.token && <span className="soc-dd__check">✓</span>}
            </button>
          ))}
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            className="soc-dd__option"
            onClick={() => pick('')}
          >
            <span className="soc-color__opt-chip soc-color__opt-chip--default" aria-hidden="true" />
            <span className="soc-dd__opt-label">默认色</span>
            {value === '' && <span className="soc-dd__check">✓</span>}
          </button>
          <label
            className="soc-dd__option"
            role="option"
            aria-selected={value.startsWith('#')}
            title="点击选择任意颜色"
          >
            <span
              className="soc-color__opt-chip"
              style={value.startsWith('#') ? { backgroundColor: value } : undefined}
              aria-hidden="true"
            />
            <span className="soc-dd__opt-label">{value.startsWith('#') ? value : '自定义颜色'}</span>
            <input
              type="color"
              className="soc-color__native"
              value={resolveSwatch(value)}
              onChange={(e) => onChange(e.target.value)}
              aria-label="自定义颜色"
            />
          </label>
        </div>
      )}
    </div>
  )
}

/** 行尾删除按钮（与社交链接/页脚输入框同款） */
function RemoveRowButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="soc-remove" onClick={onClick} title={`删除 ${label}`} aria-label={`删除 ${label}`}>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
  )
}

/* ---------------- 社交链接编辑器 ---------------- */

/**
 * 精致平台下拉选择器：外观与普通输入框文字一致（无原生大黑箭头），
 * 点击展开不透明白底圆角浮层菜单（平台图标 + 中文名 + 选中勾），点外部或 Esc 关闭。
 * 图标直接复用前台 Icon.astro 那张 shared/icon-paths 表，RSS 用官方橙色电波标。
 */
function PlatformDropdown({
  value,
  onChange,
  iconFor = socialIconFor,
  options = PLATFORM_OPTIONS,
}: {
  value: string
  onChange: (value: string) => void
  iconFor?: (raw: string) => string
  options?: ReadonlyArray<{ value: string; label: string }>
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const current = options.find((p) => p.value === value)
  const displayLabel = current ? current.label : value

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const chevron = (
    <svg
      className="soc-dd__chevron"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )

  const menu = open && (
    <div className="soc-dd__menu" role="listbox" aria-label="选择平台">
      {options.map((opt) => {
        const selected = opt.value === value
        return (
          <button
            type="button"
            key={opt.value}
            role="option"
            aria-selected={selected}
            className={`soc-dd__option${selected ? ' soc-dd__option--selected' : ''}`}
            onClick={() => {
              onChange(opt.value)
              setOpen(false)
            }}
          >
            <PlatformIcon platform={opt.value} iconFor={iconFor} />
            <span className="soc-dd__opt-label">{opt.label}</span>
            {selected && <span className="soc-dd__check">✓</span>}
          </button>
        )
      })}
      {!options.some((p) => p.value === value) && (
        <div className="soc-dd__option soc-dd__option--selected">
          <PlatformIcon platform={value} iconFor={iconFor} />
          <span className="soc-dd__opt-label">{value}</span>
        </div>
      )}
    </div>
  )

  return (
    <div className={`soc-dd${open ? ' soc-dd--open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="soc-dd__trigger"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
      >
        <PlatformIcon platform={value} iconFor={iconFor} />
        <span className="soc-dd__label">{displayLabel}</span>
        {chevron}
      </button>
      {menu}
    </div>
  )
}

/**
 * 社交链接面板：与全站输入框同尺寸（38px 高、14px 字号、10px 圆角）的分段输入框。
 * 左段固定 112px 窄宽放平台名，左段右边框即清晰竖线分隔（不对半开），右段占满剩余宽度填写链接。
 */
export function SocialsEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const items = useMemo(() => parseSocials(value), [value])
  const urlInputsRef = useRef<Array<HTMLInputElement | null>>([])
  const shouldFocusLastRef = useRef(false)

  // 新增输入框后自动聚焦新行的链接栏
  useEffect(() => {
    if (!shouldFocusLastRef.current) return
    shouldFocusLastRef.current = false
    urlInputsRef.current[items.length - 1]?.focus()
  }, [items.length])

  const replace = (next: typeof items) => onChange(stringifySocials(next))

  const updateItem = (index: number, patch: Partial<(typeof items)[number]>) => {
    replace(items.map((it, i) => (i === index ? { ...it, ...patch } : it)))
  }

  const addRow = () => {
    shouldFocusLastRef.current = true
    replace([...items, { platform: PLATFORM_OPTIONS[0].value as Platform, href: '' }])
  }

  return (
    <div className="settings__socials entry-socials">
      <div className="soc-list">
        {items.map((item, index) => (
          <div className="soc-field" key={index}>
            {/* 左段（窄 112px）：平台名下拉，右边框即清晰竖线分隔（不对半开） */}
            <PlatformDropdown value={item.platform} onChange={(platform) => updateItem(index, { platform })} />

            {/* 右段（宽，剩余全部空间）：具体链接 */}
            <input
              ref={(el) => {
                urlInputsRef.current[index] = el
              }}
              type="text"
              className="soc-url"
              value={item.href}
              placeholder="https://... 填写具体链接地址"
              aria-label={`第 ${index + 1} 条链接地址`}
              onChange={(e) => updateItem(index, { href: e.target.value })}
            />

            {/* 右端删除按钮 */}
            <button
              type="button"
              className="soc-remove"
              onClick={() => replace(items.filter((_, i) => i !== index))}
              title={`删除 ${item.platform} 链接`}
              aria-label={`删除第 ${index + 1} 条链接`}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>

      {items.length === 0 && <p className="soc-empty-text">还没有社交链接，点击下方按钮添加一条。</p>}

      <div className="soc-actions">
        <button type="button" className="soc-add" onClick={addRow}>
          <span className="soc-add__plus" aria-hidden="true">
            +
          </span>{' '}
          添加社交链接
        </button>
        <p className="soc-tip">左栏选择平台、右栏填写链接地址，修改完成后点击页面底部「保存」生效。</p>
      </div>
    </div>
  )
}

/* ---------------- 关于页便签编辑器 ---------------- */

/** 关于页便签：与社交链接/页脚同款分段行输入框（颜色 | 标题 | 副文字 | ×） */
export function NotesEditor({
  label,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  const items = useMemo(() => parseNotes(value), [value])
  const replace = (next: NoteItem[]) => onChange(stringifyNotes(next))
  const update = (index: number, patch: Partial<NoteItem>) =>
    replace(items.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  return (
    <div className="entry-editor-wrap">
      <span className="settings__field-label">{label}</span>
      <div className="soc-list">
        {items.map((it, index) => (
          <div className="soc-field" key={index}>
            <InlineColorSelect value={it.color} onChange={(color) => update(index, { color })} />
            <input
              type="text"
              className="soc-seg"
              value={it.title}
              placeholder="标题"
              aria-label={`第 ${index + 1} 条便签标题`}
              onChange={(e) => update(index, { title: e.target.value })}
            />
            <input
              type="text"
              className="soc-seg"
              value={it.subtitle}
              placeholder="副文字"
              aria-label={`第 ${index + 1} 条便签副文字`}
              onChange={(e) => update(index, { subtitle: e.target.value })}
            />
            <RemoveRowButton
              label={`第 ${index + 1} 条便签`}
              onClick={() => replace(items.filter((_, i) => i !== index))}
            />
          </div>
        ))}
      </div>
      <div className="soc-actions">
        <button
          type="button"
          className="soc-add"
          onClick={() => replace([...items, { title: '', subtitle: '', color: 'yellow' }])}
        >
          <span className="soc-add__plus" aria-hidden="true">
            +
          </span>{' '}
          添加便签
        </button>
      </div>
    </div>
  )
}

/* ---------------- 技能环编辑器 ---------------- */

/** 技能环：与社交链接/页脚同款分段行输入框（颜色 | 名称 | 副标题 | 数值 | ×） */
export function SkillsEditor({
  label,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  const items = useMemo(() => parseSkills(value), [value])
  const replace = (next: SkillItem[]) => onChange(stringifySkills(next))
  const update = (index: number, patch: Partial<SkillItem>) =>
    replace(items.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  return (
    <div className="entry-editor-wrap">
      <span className="settings__field-label">{label}</span>
      <div className="soc-list">
        {items.map((it, index) => (
          <div className="soc-field" key={index}>
            <InlineColorSelect value={it.color} onChange={(color) => update(index, { color })} />
            <input
              type="text"
              className="soc-seg"
              value={it.label}
              placeholder="名称"
              aria-label={`第 ${index + 1} 条技能名称`}
              onChange={(e) => update(index, { label: e.target.value })}
            />
            <input
              type="text"
              className="soc-seg"
              value={it.sublabel}
              placeholder="副标题"
              aria-label={`第 ${index + 1} 条技能副标题`}
              onChange={(e) => update(index, { sublabel: e.target.value })}
            />
            <input
              type="number"
              min={0}
              max={100}
              className="soc-seg soc-seg--num"
              value={it.value}
              placeholder="0-100"
              aria-label={`第 ${index + 1} 条技能数值`}
              onChange={(e) => update(index, { value: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
            />
            <RemoveRowButton
              label={`第 ${index + 1} 条技能`}
              onClick={() => replace(items.filter((_, i) => i !== index))}
            />
          </div>
        ))}
      </div>
      <div className="soc-actions">
        <button
          type="button"
          className="soc-add"
          onClick={() => replace([...items, { label: '', sublabel: '', value: 80, color: 'cyan' }])}
        >
          <span className="soc-add__plus" aria-hidden="true">
            +
          </span>{' '}
          添加技能
        </button>
      </div>
    </div>
  )
}

/* ---------------- 页脚行编辑器 ---------------- */

interface FooterLine {
  name: string
  href: string
}

/**
 * 页脚文本 → 行数组。切分规则与前台 parseFooterLines 一致（最后一个空格）。
 */
function parseFooterLines(raw: string): FooterLine[] {
  const out: FooterLine[] = []
  for (const line of String(raw ?? '').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const sp = trimmed.lastIndexOf(' ')
    if (sp === -1) out.push({ name: trimmed, href: '' })
    else out.push({ name: trimmed.slice(0, sp).trim(), href: trimmed.slice(sp + 1).trim() })
  }
  return out
}

/** 行数组 → 页脚文本 */
function stringifyFooterLines(items: FooterLine[]): string {
  return items.map((it) => [it.name.trim(), it.href.trim()].filter(Boolean).join(' ')).join('\n')
}

/** 页脚下拉的预设名称：value 写进存储文本，且全部能被前台 footerIconFor 命中 */
const FOOTER_PLATFORM_OPTIONS = PLATFORM_OPTIONS.map((p) => ({
  label: p.label,
  value: p.value === 'rss' ? 'RSS' : p.label,
}))

/** 页脚链接行编辑器：与社交链接完全相同的分段输入框 */
export function FooterLineEditor({
  label,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  const [rows, setRows] = useState(() => parseFooterLines(value))
  const emittedRef = useRef<string | null>(null)
  const urlInputsRef = useRef<Array<HTMLInputElement | null>>([])
  const shouldFocusLastRef = useRef(false)

  useEffect(() => {
    if (value === emittedRef.current) return
    emittedRef.current = value
    setRows(parseFooterLines(value))
  }, [value])

  // 新增行后自动聚焦新行的链接栏
  useEffect(() => {
    if (!shouldFocusLastRef.current) return
    shouldFocusLastRef.current = false
    urlInputsRef.current[rows.length - 1]?.focus()
  }, [rows.length])

  const commit = (next: FooterLine[]) => {
    const text = stringifyFooterLines(next)
    emittedRef.current = text
    setRows(next)
    onChange(text)
  }

  const updateRow = (index: number, patch: Partial<FooterLine>) =>
    commit(rows.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  const addRow = () => {
    shouldFocusLastRef.current = true
    commit([...rows, { name: FOOTER_PLATFORM_OPTIONS[0].value, href: '' }])
  }

  return (
    <div className="entry-editor-wrap">
      <span className="settings__field-label">{label}</span>
      <div className="soc-list">
        {rows.map((it, index) => (
          <div className="soc-field" key={index}>
            <PlatformDropdown
              value={it.name}
              iconFor={footerIconFor}
              options={FOOTER_PLATFORM_OPTIONS}
              onChange={(name) => updateRow(index, { name })}
            />
            <input
              ref={(el) => {
                urlInputsRef.current[index] = el
              }}
              type="text"
              className="soc-url"
              value={it.href}
              placeholder="https://... 可留空（纯文字标签）"
              aria-label={`第 ${index + 1} 条链接地址`}
              onChange={(e) => updateRow(index, { href: e.target.value })}
            />
            <button
              type="button"
              className="soc-remove"
              onClick={() => commit(rows.filter((_, i) => i !== index))}
              title={`删除 ${it.name || '此条'}`}
              aria-label={`删除第 ${index + 1} 条`}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>
      <div className="soc-actions">
        <button type="button" className="soc-add" onClick={addRow}>
          <span className="soc-add__plus" aria-hidden="true">
            +
          </span>{' '}
          添加{label.replace(/^页脚/, '') || '链接'}
        </button>
      </div>
    </div>
  )
}
