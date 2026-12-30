'use client'

/**
 * 站点设置 · 自定义字段编辑器（社交链接 / 页脚行 / 便签 / 技能环）
 *
 * 从 SettingsEditView 拆出的受控子组件（value + onChange）：
 * 社交链接复用 SocialLinksField 的平台解析/序列化，便签/技能环复用 shared/about-format，
 * 存储格式与前台解析保持一致。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  notesFromBatch,
  notesToBatch,
  parseNotes,
  parseSkills,
  PRESET_COLORS,
  skillsFromBatch,
  skillsToBatch,
  stringifyNotes,
  stringifySkills,
  type NoteItem,
  type SkillItem,
} from 'cloud-blog/shared/about-format'
import { parseSocials, PLATFORM_OPTIONS, stringifySocials, type Platform } from '../../components/SocialLinksField'

/** 社交链接面板：与 SocialLinksField 相同的行卡片交互，但值来自本视图 state */ export function SocialsEditor({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const items = parseSocials(value)

  const replace = (next: typeof items) => onChange(stringifySocials(next))

  return (
    <div className="social-links-field settings__socials">
      <div className="social-links-field__list">
        {items.length === 0 && (
          <div className="social-links-field__empty">还没有添加社交链接，点击下方按钮添加一条。</div>
        )}
        {items.map((item, index) => {
          const option = PLATFORM_OPTIONS.find((p) => p.value === item.platform) ?? PLATFORM_OPTIONS[0]
          return (
            <div className="social-links-field__row" key={`${item.platform}-${index}`}>
              <div className="social-links-field__platform">
                <span
                  className="social-links-field__dot"
                  style={{ backgroundColor: option.color }}
                  aria-hidden="true"
                />
                <select
                  value={item.platform}
                  onChange={(e) =>
                    replace(items.map((it, i) => (i === index ? { ...it, platform: e.target.value as Platform } : it)))
                  }
                  className="social-links-field__select"
                >
                  {PLATFORM_OPTIONS.map((opt) => (
                    <option value={opt.value} key={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={item.href}
                onChange={(e) => replace(items.map((it, i) => (i === index ? { ...it, href: e.target.value } : it)))}
                placeholder="https://..."
                className="social-links-field__input"
              />
              <button
                type="button"
                onClick={() => replace(items.filter((_, i) => i !== index))}
                className="social-links-field__remove"
                aria-label="删除此链接"
                title="删除"
              >
                ×
              </button>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => replace([...items, { platform: 'bilibili' as Platform, href: '' }])}
        className="social-links-field__add"
      >
        + 添加社交链接
      </button>
      <p className="social-links-field__hint">
        每行保存为「平台 链接」格式，前台会自动匹配对应图标。支持 {PLATFORM_OPTIONS.map((p) => p.label).join(' / ')}
        ；认不出图标的平台不会消失，前台按纯文字显示平台名。
      </p>
    </div>
  )
}

/** 颜色选择：5 个预设主题色点 + 原生取色器（任意颜色）。存 token 或 hex，空 = 前台默认色 */
function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const isCustom = value.startsWith('#')
  return (
    <span className="about-color">
      {PRESET_COLORS.map((c) => (
        <button
          type="button"
          key={c.token}
          className={`about-color__dot${value === c.token ? ' about-color__dot--on' : ''}`}
          style={{ backgroundColor: c.swatch }}
          title={c.label}
          aria-label={c.label}
          onClick={() => onChange(c.token)}
        />
      ))}
      <label
        className={`about-color__dot about-color__dot--custom${isCustom ? ' about-color__dot--on' : ''}`}
        style={isCustom ? { backgroundColor: value } : undefined}
        title="自定义颜色"
      >
        <input type="color" value={isCustom ? value : '#ffdf8a'} onChange={(e) => onChange(e.target.value)} />
      </label>
    </span>
  )
}

/** 行编辑器公共外壳：头部（字段名 + 「批量文本」切换胶囊）+ 列表 + 添加按钮；批量模式整块换成 textarea */
const DEFAULT_BATCH_PLACEHOLDER = '每行一条，用竖线分隔，颜色可省略：\n坐标广州|1995 年生|green\n吃素|偶尔|#c9e6a4'

function ListEditorShell({
  label,
  hint,
  batch,
  batchText,
  emptyText,
  addLabel,
  batchPlaceholder,
  onAdd,
  onToggleBatch,
  onBatchText,
  children,
}: {
  label: string
  hint?: string
  batch: boolean
  batchText: string
  emptyText: string
  addLabel: string
  batchPlaceholder?: string
  onAdd: () => void
  onToggleBatch: () => void
  onBatchText: (t: string) => void
  children: ReactNode
}) {
  const isEmpty = Array.isArray(children) && children.length === 0
  return (
    <div className="social-links-field about-list-field">
      <div className="about-list-field__head">
        <div className="about-list-field__titles">
          <span className="settings__field-label">{label}</span>
          {hint && <span className="settings__field-hint">{hint}</span>}
        </div>
        <button type="button" className="about-list-field__toggle" onClick={onToggleBatch}>
          {batch ? '逐条编辑' : '批量文本'}
        </button>
      </div>
      {batch ? (
        <textarea
          className="about-list-field__batch"
          value={batchText}
          rows={6}
          placeholder={batchPlaceholder ?? DEFAULT_BATCH_PLACEHOLDER}
          onChange={(e) => onBatchText(e.target.value)}
        />
      ) : (
        <>
          <div className="social-links-field__list">
            {isEmpty ? <div className="social-links-field__empty">{emptyText}</div> : children}
          </div>
          <button type="button" className="social-links-field__add" onClick={onAdd}>
            {addLabel}
          </button>
        </>
      )}
    </div>
  )
}

/** 便签行编辑器：每行「标题 + 副文字 + 颜色点」，可切批量文本模式 */
export function NotesEditor({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  const items = useMemo(() => parseNotes(value), [value])
  const [batch, setBatch] = useState(false)
  const [batchText, setBatchText] = useState('')

  const replace = (next: NoteItem[]) => onChange(stringifyNotes(next))
  const update = (index: number, patch: Partial<NoteItem>) =>
    replace(items.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  const toggleBatch = () => {
    if (!batch) setBatchText(notesToBatch(items))
    else onChange(stringifyNotes(notesFromBatch(batchText, items)))
    setBatch(!batch)
  }

  return (
    <ListEditorShell
      label={label}
      hint={hint}
      batch={batch}
      batchText={batchText}
      onBatchText={(t) => {
        setBatchText(t)
        onChange(stringifyNotes(notesFromBatch(t, items)))
      }}
      emptyText="还没有便签，点击下方按钮添加一条。"
      addLabel="+ 添加便签"
      onAdd={() => replace([...items, { title: '', subtitle: '', color: '' }])}
      onToggleBatch={toggleBatch}
    >
      {items.map((it, index) => (
        <div className="social-links-field__row about-row" key={index}>
          <span className="about-row__cell about-row__cell--grow">
            <i className="about-row__cap">标题</i>
            <input
              type="text"
              className="social-links-field__input"
              value={it.title}
              onChange={(e) => update(index, { title: e.target.value })}
            />
          </span>
          <span className="about-row__cell about-row__cell--grow">
            <i className="about-row__cap">副文字</i>
            <input
              type="text"
              className="social-links-field__input"
              value={it.subtitle}
              onChange={(e) => update(index, { subtitle: e.target.value })}
            />
          </span>
          <span className="about-row__cell about-row__cell--end">
            <ColorPicker value={it.color} onChange={(c) => update(index, { color: c })} />
          </span>
          <button
            type="button"
            className="social-links-field__remove about-row__remove"
            aria-label="删除此便签"
            title="删除"
            onClick={() => replace(items.filter((_, i) => i !== index))}
          >
            ×
          </button>
        </div>
      ))}
    </ListEditorShell>
  )
}

/** 技能环行编辑器：每行「名称 + 副标题 + 数值 + 颜色点」，可切批量文本模式 */
export function SkillsEditor({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  const items = useMemo(() => parseSkills(value), [value])
  const [batch, setBatch] = useState(false)
  const [batchText, setBatchText] = useState('')

  const replace = (next: SkillItem[]) => onChange(stringifySkills(next))
  const update = (index: number, patch: Partial<SkillItem>) =>
    replace(items.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  const toggleBatch = () => {
    if (!batch) setBatchText(skillsToBatch(items))
    else onChange(stringifySkills(skillsFromBatch(batchText, items)))
    setBatch(!batch)
  }

  return (
    <ListEditorShell
      label={label}
      hint={hint}
      batch={batch}
      batchText={batchText}
      onBatchText={(t) => {
        setBatchText(t)
        onChange(stringifySkills(skillsFromBatch(t, items)))
      }}
      emptyText="还没有技能，点击下方按钮添加一条。"
      addLabel="+ 添加技能"
      onAdd={() => replace([...items, { label: '', sublabel: '', value: 80, color: '' }])}
      onToggleBatch={toggleBatch}
    >
      {items.map((it, index) => (
        <div className="social-links-field__row about-row" key={index}>
          <span className="about-row__cell about-row__cell--grow">
            <i className="about-row__cap">名称</i>
            <input
              type="text"
              className="social-links-field__input"
              value={it.label}
              onChange={(e) => update(index, { label: e.target.value })}
            />
          </span>
          <span className="about-row__cell about-row__cell--grow">
            <i className="about-row__cap">副标题</i>
            <input
              type="text"
              className="social-links-field__input"
              value={it.sublabel}
              onChange={(e) => update(index, { sublabel: e.target.value })}
            />
          </span>
          <span className="about-row__cell about-row__cell--num">
            <i className="about-row__cap">数值</i>
            <input
              type="number"
              className="social-links-field__input about-row__num"
              value={it.value}
              min={0}
              max={100}
              aria-label="数值 0-100"
              onChange={(e) => update(index, { value: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
            />
          </span>
          <span className="about-row__cell about-row__cell--end">
            <ColorPicker value={it.color} onChange={(c) => update(index, { color: c })} />
          </span>
          <button
            type="button"
            className="social-links-field__remove about-row__remove"
            aria-label="删除此技能"
            title="删除"
            onClick={() => replace(items.filter((_, i) => i !== index))}
          >
            ×
          </button>
        </div>
      ))}
    </ListEditorShell>
  )
}

/** 页脚一行：名称可含空格（前台按最后一个空格切分），链接可留空 */
interface FooterLine {
  name: string
  href: string
}

/**
 * 页脚文本 → 行数组。切分规则与前台 parseFooterLines 一致（最后一个空格），
 * 空行直接忽略：新加的空行由组件本地 state 持有，不靠文本里的空行占位。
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

/** 行数组 → 页脚文本：名称与链接都空的行写成空行，前台解析会跳过 */
function stringifyFooterLines(items: FooterLine[]): string {
  return items.map((it) => [it.name.trim(), it.href.trim()].filter(Boolean).join(' ')).join('\n')
}

/** 页脚行编辑器：每行「名称 + 链接」，可切批量文本模式（批量文本就是存储格式本身） */
export function FooterLineEditor({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  // 行内容以本地 state 为准：文本格式对「名称里正在输入的空格」是有损的
  // （"QQ " 存成 "QQ"），若每帧从 value 反解，「QQ 交流群」这种带空格的名永远打不出来。
  const [rows, setRows] = useState(() => parseFooterLines(value))
  const [batch, setBatch] = useState(false)
  const emittedRef = useRef<string | null>(null)

  // value 被外部改写（首次载入、批量文本）才重新反解；自己刚写回的那次跳过
  useEffect(() => {
    if (value === emittedRef.current) return
    emittedRef.current = value
    setRows(parseFooterLines(value))
  }, [value])

  const commit = (next: FooterLine[]) => {
    const text = stringifyFooterLines(next)
    emittedRef.current = text
    setRows(next)
    onChange(text)
  }
  const update = (index: number, patch: Partial<FooterLine>) =>
    commit(rows.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  return (
    <ListEditorShell
      label={label}
      hint={hint}
      batch={batch}
      batchText={value}
      onBatchText={onChange}
      emptyText="还没有条目，点击下方按钮添加一条。"
      addLabel="+ 添加一条"
      batchPlaceholder={'每行一条「名称 链接」：\nBilibili https://space.bilibili.com/1459419286\nRSS /rss.xml'}
      onAdd={() => commit([...rows, { name: '', href: '' }])}
      onToggleBatch={() => setBatch(!batch)}
    >
      {rows.map((it, index) => (
        <div className="social-links-field__row about-row" key={index}>
          <span className="about-row__cell about-row__cell--grow">
            <i className="about-row__cap">名称</i>
            <input
              type="text"
              className="social-links-field__input"
              value={it.name}
              placeholder="Bilibili"
              onChange={(e) => update(index, { name: e.target.value })}
            />
          </span>
          <span className="about-row__cell about-row__cell--url">
            <i className="about-row__cap">链接</i>
            <input
              type="text"
              className="social-links-field__input"
              value={it.href}
              placeholder="https://... 或 /rss.xml"
              onChange={(e) => update(index, { href: e.target.value })}
            />
          </span>
          <button
            type="button"
            className="social-links-field__remove about-row__remove"
            aria-label="删除此条"
            title="删除"
            onClick={() => commit(rows.filter((_, i) => i !== index))}
          >
            ×
          </button>
        </div>
      ))}
    </ListEditorShell>
  )
}
