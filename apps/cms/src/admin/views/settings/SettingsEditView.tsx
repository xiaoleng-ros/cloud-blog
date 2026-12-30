'use client'

/**
 * 站点设置整页自定义视图（替换 Payload 内置全局编辑页）
 *
 * 版式对齐参考图：左侧竖排配置菜单（图标 + 标题 + 说明，选中高亮 + 圆点），
 * 右侧内容面板（分区标题 + 字段 + 底部整宽保存按钮）。
 *
 * - 数据不走 Payload 表单上下文：GET/PATCH /api/site-settings 自管理，字段全为字符串
 * - 社交链接复用 SocialLinksField 的解析/序列化，保持「平台 链接」文本格式不变
 * - 保存只发「与加载基线有差异的字段」，落盘前重读 updatedAt 做冲突检测（root 替换后无 Payload 文档锁）
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

// 客户端在首帧绘制前跑（消除分区闪回），SSR 无 window 时退化为 useEffect 避免告警
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
import { PageHeader } from '../../components/PageHeader'
import { DateField } from '../../components/DateField'
import { legacyHtmlToMarker } from 'cloud-blog/shared/about-format'
import { CoverUploader } from '../../components/CoverUploader'
import { AccountPanel, AccountSkeleton } from './AccountPanel'
import { FooterLineEditor, NotesEditor, SkillsEditor, SocialsEditor } from './editors'
import { describeApiError, fetchGlobal, updateGlobal } from '../lib/api'

/** 字段定义：text 单行、textarea 多行、date 自定义日历；span=2 占满整行 */
interface FieldDef {
  name: string
  label: string
  type: 'text' | 'textarea' | 'date'
  editor?: 'notes' | 'skills' | 'footer'
  /** uploader = 图片上传器（与正文封面共用 CoverUploader，值同样是图片地址） */
  widget?: 'uploader'
  required?: boolean
  placeholder?: string
  hint?: string
  rows?: number
  span?: 1 | 2
  /** 整行字段收窄展示（正文这类短文本不需要铺满） */
  narrow?: boolean
}

interface SectionDef {
  key: string
  title: string
  desc: string
  icon: ReactNode
  fields: FieldDef[]
  /** 非站点设置字段的特殊面板：账号设置（账号信息 + 修改密码，数据走 users 接口而非 site-settings） */
  custom?: 'account'
}

/** 18px 线性图标，风格与回收站/分类页一致 */
const icon = (path: ReactNode) => (
  <svg
    width="17"
    height="17"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
)

const SECTIONS: SectionDef[] = [
  {
    key: 'site',
    title: '站点信息',
    desc: '站点名称、作者与第三方服务',
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" />
      </>,
    ),
    fields: [
      { name: 'siteName', label: '站点名称', type: 'text', required: true },
      { name: 'siteAuthor', label: '作者', type: 'text' },
      { name: 'githubUser', label: 'GitHub 用户名', type: 'text' },
      { name: 'githubRepo', label: 'GitHub 仓库地址', type: 'text' },
      { name: 'neteasePlaylistId', label: '网易云歌单 ID', type: 'text' },
      { name: 'siteDescription', label: '站点简介', type: 'textarea', span: 2, rows: 3 },
    ],
  },
  {
    key: 'site-config',
    title: '网站配置',
    desc: '图标、备案号与创建时间',
    icon: icon(
      <>
        <path d="M4 7h8M18 7h2M4 12h2M12 12h8M4 17h6M16 17h4" />
        <circle cx="15" cy="7" r="2.2" />
        <circle cx="9" cy="12" r="2.2" />
        <circle cx="13.5" cy="17" r="2.2" />
      </>,
    ),
    fields: [
      {
        name: 'siteIcon',
        label: '网站图标',
        type: 'text',
        span: 2,
        widget: 'uploader',
        hint: '用作浏览器标签页图标与页脚头像；留空则用站点默认头像。',
      },
      {
        name: 'siteIcp',
        label: 'ICP 备案号',
        type: 'text',
        span: 2,
        placeholder: '例：豫ICP备2020031040号-1',
      },
      { name: 'siteCreatedAt', label: '网站创建时间', type: 'date', span: 2 },
    ],
  },
  {
    key: 'hero',
    title: '首页 Hero',
    desc: '问候语、名字与介绍文字',
    icon: icon(
      <>
        <path d="M4 5h16v10H4z" />
        <path d="M9 19h6M12 15v4" />
      </>,
    ),
    fields: [
      { name: 'greeting', label: '问候语', type: 'text' },
      { name: 'name', label: '名字', type: 'text' },
      { name: 'subtitle', label: '副标题', type: 'text', span: 2 },
      { name: 'bio', label: '介绍文字', type: 'textarea', span: 2, rows: 4 },
    ],
  },
  {
    key: 'socials',
    title: '社交链接',
    desc: '头像旁的社交平台图标',
    icon: icon(
      <>
        <circle cx="6" cy="12" r="2.6" />
        <circle cx="17.5" cy="6" r="2.6" />
        <circle cx="17.5" cy="18" r="2.6" />
        <path d="m8.4 10.8 6.8-3.6M8.4 13.2l6.8 3.6" />
      </>,
    ),
    fields: [{ name: 'socials', label: '社交链接', type: 'textarea', span: 2 }],
  },
  {
    key: 'footer',
    title: '页脚',
    desc: '页脚副标题、链接与群组',
    icon: icon(
      <>
        <path d="M4 5h16M4 10h16M4 15h10M4 20h16" />
      </>,
    ),
    fields: [
      { name: 'footerSubtitle', label: '页脚副标题', type: 'text', span: 2 },
      {
        name: 'footerChannels',
        label: '页脚链接',
        type: 'textarea',
        editor: 'footer',
        span: 2,
        rows: 5,
        hint: '名称首词命中图标才有图形：Bilibili / YouTube / RSS / X / 抖音 / 小红书 / 网易云音乐 / QQ / 微信 / GitHub，或线性图标名（mail / archive / globe…），其余按文字展示。http 链接新标签打开。',
      },
      {
        name: 'footerGroups',
        label: '页脚群组',
        type: 'textarea',
        editor: 'footer',
        span: 2,
        rows: 4,
        hint: '链接可留空，只填名称时前台展示为纯文字标签。支持 QQ / 微信图标。',
      },
    ],
  },
  {
    key: 'about',
    title: '关于页',
    desc: '关于页标题、正文与便签',
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
      </>,
    ),
    fields: [
      {
        name: 'aboutParagraphs',
        label: '关于页正文',
        type: 'textarea',
        span: 2,
        narrow: true,
        rows: 6,
        hint: '一行一段，想换行直接回车；给部分文字加高亮写成 ==这样== 即可，不需要懂 HTML。',
      },
      {
        name: 'aboutNotes',
        label: '关于页便签',
        type: 'textarea',
        editor: 'notes',
        span: 2,
        rows: 4,
        hint: '每条便签一行：标题、副文字，颜色点色板即选（含自定义任意色）。',
      },
      {
        name: 'skills',
        label: '技能环',
        type: 'textarea',
        editor: 'skills',
        span: 2,
        rows: 6,
        hint: '每条技能一行：名称、副标题、数值 0-100，颜色点色板即选（含自定义任意色）。',
      },
    ],
  },
  {
    key: 'account',
    title: '账号设置',
    desc: '账号信息与修改密码',
    icon: icon(
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
      </>,
    ),
    fields: [],
    custom: 'account',
  },
]

type Values = Record<string, string>

const emptyValues = (): Values => ({})

/** 全部字段名（打平各分区），用于「脏字段集合」与冲突比对的基准 */
const ALL_FIELD_NAMES: string[] = SECTIONS.flatMap((s) => s.fields.map((f) => f.name))

/** 带 updatedAt 的全局文档切片（updatedAt 用于保存前冲突检测） */
type GlobalDoc = Record<string, unknown> & { updatedAt?: string }

/** 从文档抽取本视图关心的字段值（缺省补空串） */
const pickValues = (doc: GlobalDoc | null | undefined): Values => {
  const next: Values = {}
  for (const name of ALL_FIELD_NAMES) {
    const v = doc?.[name]
    let s = typeof v === 'string' ? v : ''
    // 存量正文可能还是旧 HTML 写法（marker-highlight span / <br>）：
    // 载入即转成 ==记号==，用户第一次保存后字段里就不再有 HTML
    if (name === 'aboutParagraphs') s = legacyHtmlToMarker(s)
    next[name] = s
  }
  return next
}

export const SettingsEditView = () => {
  const [values, setValues] = useState<Values>(emptyValues)
  // 加载基线：与 values 做 diff 得到脏字段，PATCH 只发这部分的改动
  const [baseline, setBaseline] = useState<Values>(emptyValues)
  const [loading, setLoading] = useState(true)
  // 加载失败 / 冲突（他人已改）：锁存并提示重载，禁止落盘（root 替换后 Payload 文档锁失效，需自行防覆盖）
  const [loadFailed, setLoadFailed] = useState(false)
  const [conflict, setConflict] = useState(false)
  // null = 尚未从 URL 判定分区：SSR 首帧不预选「站点信息」，避免刷新时先闪错误分区
  const [active, setActive] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const loadedUpdatedAtRef = useRef('')
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    setConflict(false)
    setError('')
    try {
      const doc = await fetchGlobal<GlobalDoc>('site-settings')
      const next = pickValues(doc)
      setValues(next)
      setBaseline(next)
      loadedUpdatedAtRef.current = typeof doc?.updatedAt === 'string' ? doc.updatedAt : ''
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

  // 刷新/直达后停留在同一分区：水合后首帧绘制前从 location.hash 判定，无效哈希回落默认分区
  useIsoLayoutEffect(() => {
    const restore = () => {
      const hash = window.location.hash.replace(/^#/, '')
      setActive(SECTIONS.some((s) => s.key === hash) ? hash : SECTIONS[0].key)
    }
    restore()
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [])

  const goSection = useCallback((key: string) => {
    setActive(key)
    window.history.replaceState(null, '', `#${key}`)
  }, [])

  // 「已保存 ✓」提示到点自动收起，卸载时清掉未触发的定时器
  useEffect(
    () => () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    },
    [],
  )

  const setValue = useCallback((name: string, v: string) => {
    setValues((prev) => ({ ...prev, [name]: v }))
    setSaved(false)
  }, [])

  const section = useMemo(() => SECTIONS.find((s) => s.key === active) ?? SECTIONS[0], [active])

  // 与基线的差异字段：无差异则不发空 PATCH
  const dirty = useMemo(() => {
    const out: Values = {}
    for (const name of ALL_FIELD_NAMES) {
      if ((values[name] ?? '') !== (baseline[name] ?? '')) out[name] = values[name] ?? ''
    }
    return out
  }, [values, baseline])

  const hasDirty = Object.keys(dirty).length > 0

  const save = async () => {
    if (!values.siteName?.trim()) {
      goSection('site')
      setError('站点名称不能为空')
      return
    }
    if (!hasDirty) return
    setBusy(true)
    setError('')
    try {
      // 落盘前重读全局文档：updatedAt 变化说明他人/他处已改，拒绝覆盖并提示重载
      const latest = await fetchGlobal<GlobalDoc>('site-settings')
      const latestUpdatedAt = typeof latest?.updatedAt === 'string' ? latest.updatedAt : ''
      if (loadedUpdatedAtRef.current && latestUpdatedAt && latestUpdatedAt !== loadedUpdatedAtRef.current) {
        setConflict(true)
        setError('站点设置已被他人或他处修改，为避免覆盖你的改动未保存，请重载后再编辑')
        return
      }
      const patched = await updateGlobal<GlobalDoc>('site-settings', dirty)
      setBaseline((prev) => ({ ...prev, ...dirty }))
      loadedUpdatedAtRef.current =
        typeof patched?.updatedAt === 'string' ? patched.updatedAt : loadedUpdatedAtRef.current
      setSaved(true)
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
      savedTimerRef.current = setTimeout(() => setSaved(false), 2500)
    } catch (e) {
      setError(describeApiError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings">
      <PageHeader title="站点设置" />

      <div className="settings__layout">
        <nav className="settings__menu" aria-label="配置分区">
          {/* 页面不滚，滚动只发生在卡内部；这层只管目录条目的等距竖排 */}
          <div className="settings__menu-inner">
            {SECTIONS.map((s) => (
              <button
                type="button"
                key={s.key}
                data-sec={s.key}
                className={`settings__menu-item${active === s.key ? ' settings__menu-item--active' : ''}`}
                onClick={() => {
                  goSection(s.key)
                  setError('')
                }}
              >
                <span className="settings__menu-icon" aria-hidden="true">
                  {s.icon}
                </span>
                <span className="settings__menu-text">
                  <span className="settings__menu-title">{s.title}</span>
                  <span className="settings__menu-desc">{s.desc}</span>
                </span>
                {active === s.key && <span className="settings__menu-dot" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </nav>

        <section className="settings__panel">
          {active === null ? (
            // SSR/水合前：每个分区的标题、说明、输入框骨架、保存钮全部就位，
            // 由 CSS :target 按 URL 哈希只显示对应分区（无哈希显示默认第一项），
            // 刷新首帧版式就是完整的，只有输入框里的值等数据到了再填。
            // 水合完成后切换到受控的单分区渲染。
            <div className="settings__ssr">
              {SECTIONS.map((s, i) => (
                <div
                  key={s.key}
                  id={s.key}
                  className={`settings__ssr-sec${i === 0 ? ' settings__ssr-sec--default' : ''}`}
                >
                  <h2 className="settings__panel-title">{s.title}</h2>
                  {s.custom === 'account' ? (
                    // 账号设置的数据来自 users 接口，版式与 AccountPanel 同构，避免刷新时这块空白
                    <AccountSkeleton />
                  ) : (
                    <>
                      <fieldset className="settings__body" disabled>
                        <SectionBody sec={s} values={emptyValues()} onField={noopField} />
                      </fieldset>
                      <button type="button" className="settings__submit settings__submit--fit" disabled>
                        保存
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          ) : section.custom ? (
            // 账号设置（账号信息 + 修改密码合并在一个分区）：数据走 /api/users 与 /api/change-password，不走 site-settings 保存
            <>
              <h2 className="settings__panel-title">{section.title}</h2>
              <AccountPanel />
            </>
          ) : (
            <>
              <h2 className="settings__panel-title">{section.title}</h2>
              <fieldset className="settings__body" data-loading={loading || undefined} disabled={loading}>
                <SectionBody sec={section} values={values} onField={setValue} />
              </fieldset>
              {error && <p className="settings__error">{error}</p>}
              {loadFailed || conflict ? (
                <button
                  type="button"
                  className="settings__submit settings__submit--fit"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  重新加载
                </button>
              ) : (
                <button
                  type="button"
                  className="settings__submit settings__submit--fit"
                  disabled={loading || busy || !hasDirty}
                  onClick={() => void save()}
                >
                  {busy ? '保存中…' : saved ? '已保存 ✓' : '保存'}
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

const noopField = () => {}

/** 分区字段主体：SSR 骨架（空值 + 外层 disabled）与水合后受控渲染共用同一套版式 */
function SectionBody({
  sec,
  values,
  onField,
}: {
  sec: SectionDef
  values: Values
  onField: (name: string, v: string) => void
}) {
  if (sec.key === 'socials') {
    return <SocialsEditor value={values.socials ?? ''} onChange={(v) => onField('socials', v)} />
  }
  return (
    <div className="settings__grid">
      {sec.fields.map((f) =>
        f.editor ? (
          <div className="settings__field settings__field--full" key={f.name}>
            {f.editor === 'notes' ? (
              <NotesEditor
                label={f.label}
                hint={f.hint}
                value={values[f.name] ?? ''}
                onChange={(v) => onField(f.name, v)}
              />
            ) : f.editor === 'skills' ? (
              <SkillsEditor
                label={f.label}
                hint={f.hint}
                value={values[f.name] ?? ''}
                onChange={(v) => onField(f.name, v)}
              />
            ) : (
              <FooterLineEditor
                label={f.label}
                hint={f.hint}
                value={values[f.name] ?? ''}
                onChange={(v) => onField(f.name, v)}
              />
            )}
          </div>
        ) : f.widget === 'uploader' ? (
          <div className="settings__field settings__field--full" key={f.name}>
            <span className="settings__field-label">{f.label}</span>
            {f.hint && <span className="settings__field-hint">{f.hint}</span>}
            <CoverUploader
              value={values[f.name] ?? ''}
              onChange={(v) => onField(f.name, v)}
              placeholder="请输入图标地址"
              className="cover-uploader--icon"
            />
          </div>
        ) : (
          <label
            key={f.name}
            className={`settings__field${f.span === 2 ? ' settings__field--full' : ''}${f.narrow ? ' settings__field--narrow' : ''}`}
          >
            <span className="settings__field-label">
              {f.label}
              {f.required && <i className="settings__field-req">*</i>}
            </span>
            {f.hint && <span className="settings__field-hint">{f.hint}</span>}
            {f.type === 'textarea' ? (
              <textarea
                value={values[f.name] ?? ''}
                onChange={(e) => onField(f.name, e.target.value)}
                placeholder={f.placeholder}
                rows={f.rows ?? 4}
              />
            ) : f.type === 'date' ? (
              <DateField value={values[f.name] ?? ''} onChange={(v) => onField(f.name, v)} />
            ) : (
              <input
                type="text"
                value={values[f.name] ?? ''}
                onChange={(e) => onField(f.name, e.target.value)}
                placeholder={f.placeholder}
              />
            )}
          </label>
        ),
      )}
    </div>
  )
}

/* ---------- 自定义日期选择器：见 components/DateField.tsx（与评论管理页共用） ---------- */

export default SettingsEditView
