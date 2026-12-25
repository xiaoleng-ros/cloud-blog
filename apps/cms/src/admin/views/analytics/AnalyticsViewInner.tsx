'use client'

/**
 * 统计分析（第三方配置）管理页：版式 1:1 对齐参考图 Thrive X「第三方配置」。
 *
 * - 顶部白色圆角标题卡「第三方配置」（复用全局 .page-header）。
 * - 左侧白色圆角菜单卡：5 个菜单项（图标小方盒 + 标题 + 副标题说明），
 *   选中项浅蓝背景 + 左侧 3px 蓝色竖条 + 蓝色图标盒 + 右侧蓝色小圆点，支持 #hash 定位。
 * - 右侧白色圆角表单卡：340px 窄输入框、密码框小眼睛显隐、浅灰提示文字、
 *   340px 亮蓝「确定」按钮（仅保存当前分区，保存后前端状态立即更新、无需刷新）。
 * - 保存结果通过 portal 在屏幕正中央弹出轻提示（与全局居中提示偏好一致）。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { PageHeader } from '../../components/PageHeader'

type SectionKey = 'baidu-stats' | 'baidu-key' | 'smtp' | 'storage' | 'hcaptcha'

interface SectionDef {
  key: SectionKey
  title: string
  desc: string
  icon: ReactNode
}

const BAIDU_TUTORIAL_URL =
  'https://tongji.baidu.com/holmes/Tongji/%E4%BD%BF%E7%94%A8%E5%85%A5%E9%97%A8/%E5%A6%82%E4%BD%95%E5%AE%89%E8%A3%85%E4%BB%A3%E7%A0%81/'

/** 统一线性图标生成器 */
const icon = (children: ReactNode) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
)

const SECTIONS: SectionDef[] = [
  {
    key: 'baidu-stats',
    title: '百度统计',
    desc: '网站访问量与用户行为分析',
    icon: icon(
      <>
        <path d="M5 20v-7M11 20V5M17 20v-10" />
        <path d="M3 20h18" opacity="0.4" />
      </>,
    ),
  },
  {
    key: 'baidu-key',
    title: '百度统计 Key',
    desc: '前端页面嵌入统计脚本',
    icon: icon(
      <>
        <path d="M4 19V5" />
        <path d="m8 15 3-4 3 2 5-6" />
      </>,
    ),
  },
  {
    key: 'smtp',
    title: '邮件发送',
    desc: '留言、友链、评论的邮件通知',
    icon: icon(
      <>
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="m3.5 6 8.5 6.5L20.5 6" />
      </>,
    ),
  },
  {
    key: 'storage',
    title: '文件存储',
    desc: '本地存储或 S3 对象存储的参数配置',
    icon: icon(
      <>
        <rect x="4" y="4" width="16" height="6" rx="2" />
        <rect x="4" y="14" width="16" height="6" rx="2" />
        <path d="M8 7h.01M8 17h.01" />
      </>,
    ),
  },
  {
    key: 'hcaptcha',
    title: 'hCaptcha',
    desc: '拦截机器人与恶意请求验证',
    icon: icon(
      <>
        <path d="M12 3l8 3v6c0 4.6-3.4 7.8-8 9-4.6-1.2-8-4.4-8-9V6z" />
        <path d="m9 12 2 2 4-4" />
      </>,
    ),
  },
]

interface BaiduStatsForm {
  siteId: string
  accessToken: string
  refreshToken: string
  apiKey: string
  secretKey: string
}

interface SmtpForm {
  host: string
  port: string
  user: string
  pass: string
}

interface StorageForm {
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  endpoint: string
  publicBase: string
}

interface HcaptchaForm {
  enabled: boolean
  siteKey: string
  secretKey: string
}

interface StorageStatus {
  ready: boolean
  envReady: boolean
  hasOverride: boolean
}

interface ThirdPartyFormState {
  baiduStats: BaiduStatsForm
  baiduKey: string
  smtp: SmtpForm
  storage: StorageForm
  storageStatus: StorageStatus
  hcaptcha: HcaptchaForm
}

const DEFAULT_FORM: ThirdPartyFormState = {
  baiduStats: { siteId: '', accessToken: '', refreshToken: '', apiKey: '', secretKey: '' },
  baiduKey: '',
  smtp: { host: '', port: '', user: '', pass: '' },
  storage: { accessKeyId: '', secretAccessKey: '', bucket: '', endpoint: '', publicBase: '' },
  storageStatus: { ready: false, envReady: false, hasOverride: false },
  hcaptcha: { enabled: false, siteKey: '', secretKey: '' },
}

/** 小眼睛图标（open=true 睁眼 / false 闭眼斜杠） */
function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {open ? (
        <>
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      ) : (
        <>
          <path d="M3 3l18 18" />
          <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a18.5 18.5 0 0 1-3.2 4.1M6.5 6.5C3.6 8.3 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.7-1.2" />
        </>
      )}
    </svg>
  )
}

/**
 * 单行文本/密码输入字段
 * @param props.label - 标签文字
 * @param props.value - 当前值
 * @param props.onChange - 值变更回调
 * @param props.required - 是否带红色 * 前缀
 * @param props.placeholder - 占位提示
 * @param props.hint - 输入框下方说明文字
 * @param props.password - 是否为密码框（右侧显示小眼睛切换显隐）
 * @returns 字段 React 节点
 */
function TextField(props: {
  label: string
  value: string
  onChange: (next: string) => void
  required?: boolean
  placeholder?: string
  hint?: string
  password?: boolean
}) {
  const [reveal, setReveal] = useState(false)
  const inputType = props.password && !reveal ? 'password' : 'text'
  return (
    <div className="tp-field">
      <label className="tp-label">
        {props.required && <span className="tp-req">* </span>}
        {props.label}
      </label>
      <div className="tp-input-wrap">
        <input
          type={inputType}
          className="tp-input"
          value={props.value}
          placeholder={props.placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.password && (
          <button
            type="button"
            className="tp-eye"
            aria-label={reveal ? '隐藏内容' : '显示内容'}
            title={reveal ? '隐藏' : '显示'}
            onClick={() => setReveal((v) => !v)}
          >
            <EyeIcon open={reveal} />
          </button>
        )}
      </div>
      {props.hint && <p className="tp-hint">{props.hint}</p>}
    </div>
  )
}

/**
 * 统计分析视图主组件
 * @returns 页面 React 节点
 */
export function AnalyticsViewInner() {
  const [active, setActive] = useState<SectionKey>('baidu-stats')
  const [form, setForm] = useState<ThirdPartyFormState>(DEFAULT_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<SectionKey | null>(null)
  const [savedKey, setSavedKey] = useState<SectionKey | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [mounted, setMounted] = useState(false)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text })
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 2800)
  }, [])

  useEffect(() => {
    setMounted(true)
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
      if (savedTimer.current) clearTimeout(savedTimer.current)
    }
  }, [])

  // 从服务端加载 5 个分区的当前配置
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/third-party', { headers: { Accept: 'application/json' } })
      const data = (await res.json().catch(() => ({}))) as Partial<ThirdPartyFormState> & { error?: string }
      if (!res.ok) throw new Error(data.error || '加载配置失败')
      setForm((prev) => ({
        ...prev,
        baiduStats: { ...prev.baiduStats, ...(data.baiduStats || {}) },
        baiduKey: data.baiduKey ?? prev.baiduKey,
        smtp: { ...prev.smtp, ...(data.smtp || {}) },
        storage: { ...prev.storage, ...(data.storage || {}) },
        storageStatus: { ...prev.storageStatus, ...(data.storageStatus || {}) },
        hcaptcha: { ...prev.hcaptcha, ...(data.hcaptcha || {}) },
      }))
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [showNotice])

  useEffect(() => {
    void load()
  }, [load])

  // #hash 记忆当前分区
  useEffect(() => {
    const restore = () => {
      const hash = window.location.hash.replace(/^#/, '')
      const mapped = (hash === 'baidu' ? 'baidu-key' : hash) as SectionKey
      if (SECTIONS.some((s) => s.key === mapped)) setActive(mapped)
    }
    restore()
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [])

  const goSection = (key: SectionKey) => {
    setActive(key)
    setSavedKey(null)
    window.history.replaceState(null, '', `#${key}`)
  }

  // 各分区输入变更（局部 patch，前端立即更新）
  const patchBaiduStats = (patch: Partial<BaiduStatsForm>) =>
    setForm((f) => ({ ...f, baiduStats: { ...f.baiduStats, ...patch } }))
  const patchSmtp = (patch: Partial<SmtpForm>) => setForm((f) => ({ ...f, smtp: { ...f.smtp, ...patch } }))
  const patchStorage = (patch: Partial<StorageForm>) => setForm((f) => ({ ...f, storage: { ...f.storage, ...patch } }))
  const patchHcaptcha = (patch: Partial<HcaptchaForm>) =>
    setForm((f) => ({ ...f, hcaptcha: { ...f.hcaptcha, ...patch } }))

  /**
   * 保存当前分区：提交 PUT /api/admin/third-party，成功后立即用服务端返回值回填
   */
  const saveSection = async (section: SectionKey) => {
    let value: unknown = {}
    if (section === 'baidu-stats') value = form.baiduStats
    else if (section === 'baidu-key') value = { key: form.baiduKey }
    else if (section === 'smtp') value = form.smtp
    else if (section === 'storage') value = form.storage
    else if (section === 'hcaptcha') value = form.hcaptcha

    setSaving(section)
    try {
      const res = await fetch('/api/admin/third-party', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section, value }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string; value?: Record<string, unknown> }
      if (!res.ok) throw new Error(data.error || '保存失败')

      // 保存成功立即回填规范化后的值（如提取后的纯 32 位 Key）
      if (section === 'baidu-key' && data.value?.key) {
        setForm((f) => ({ ...f, baiduKey: String(data.value!.key) }))
      } else if (section === 'hcaptcha' && data.value) {
        const hc = data.value as unknown as HcaptchaForm
        setForm((f) => ({ ...f, hcaptcha: hc }))
      }

      setSavedKey(section)
      showNotice('success', `${SECTIONS.find((s) => s.key === section)?.title} 保存成功`)
      if (savedTimer.current) clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSavedKey(null), 2500)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(null)
    }
  }

  /** 底部蓝色「确定」按钮 */
  const renderSubmit = (section: SectionKey) => {
    const busy = saving === section
    const done = savedKey === section
    return (
      <button type="button" className="tp-submit" disabled={busy || loading} onClick={() => void saveSection(section)}>
        {busy ? '保存中…' : done ? '已保存 ✓' : '确 定'}
      </button>
    )
  }

  /** 按当前分区渲染右侧表单卡内容（严格对齐参考图字段与顺序） */
  const renderPanel = () => {
    if (active === 'baidu-stats') {
      return (
        <>
          <h2 className="tp-title">百度统计</h2>
          <TextField
            label="站点 ID"
            required
            value={form.baiduStats.siteId}
            placeholder="0"
            onChange={(v) => patchBaiduStats({ siteId: v })}
          />
          <TextField
            label="Access Token"
            required
            password
            value={form.baiduStats.accessToken}
            placeholder="请输入百度统计数据导出 Access Token"
            onChange={(v) => patchBaiduStats({ accessToken: v })}
          />
          <TextField
            label="Refresh Token"
            password
            value={form.baiduStats.refreshToken}
            placeholder="填写后启用自动续期"
            hint="长期刷新凭证（有效期 10 年），与 ApiKey/SecretKey 一起配置后 token 每周自动续期，无需再手动更换"
            onChange={(v) => patchBaiduStats({ refreshToken: v })}
          />
          <TextField
            label="ApiKey（client_id）"
            value={form.baiduStats.apiKey}
            placeholder="与 Refresh Token 配套填写"
            hint="百度统计「数据导出」应用管理中的 ApiKey"
            onChange={(v) => patchBaiduStats({ apiKey: v })}
          />
          <TextField
            label="SecretKey（client_secret）"
            password
            value={form.baiduStats.secretKey}
            placeholder="百度统计「数据导出」应用管理中的 SecretKey"
            hint="百度统计「数据导出」应用管理中的 SecretKey"
            onChange={(v) => patchBaiduStats({ secretKey: v })}
          />
          {renderSubmit('baidu-stats')}
        </>
      )
    }

    if (active === 'baidu-key') {
      return (
        <>
          <h2 className="tp-title">百度统计 Key</h2>
          <div className="tp-field">
            <div className="tp-label-line">
              <label className="tp-label" htmlFor="tp-baidu-key-input">
                <span className="tp-req">* </span>Key
              </label>
              <a className="tp-link" href={BAIDU_TUTORIAL_URL} target="_blank" rel="noreferrer">
                配置教程
              </a>
            </div>
            <input
              id="tp-baidu-key-input"
              type="text"
              className="tp-input"
              value={form.baiduKey}
              placeholder="e5bf799a3e49312141c8b677b7bec1c2"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setForm((f) => ({ ...f, baiduKey: e.target.value }))}
            />
          </div>
          {renderSubmit('baidu-key')}
        </>
      )
    }

    if (active === 'smtp') {
      return (
        <>
          <h2 className="tp-title">邮件发送</h2>
          <TextField
            label="SMTP 主机"
            required
            value={form.smtp.host}
            placeholder="smtp.qq.com"
            onChange={(v) => patchSmtp({ host: v })}
          />
          <TextField
            label="端口号"
            required
            value={form.smtp.port}
            placeholder="465"
            onChange={(v) => patchSmtp({ port: v })}
          />
          <TextField
            label="发件邮箱账号"
            required
            value={form.smtp.user}
            placeholder="yourname@example.com"
            onChange={(v) => patchSmtp({ user: v })}
          />
          <TextField
            label="授权码 / 密码"
            required
            password
            value={form.smtp.pass}
            placeholder="邮箱 SMTP 授权码或登录密码"
            onChange={(v) => patchSmtp({ pass: v })}
          />
          {renderSubmit('smtp')}
        </>
      )
    }

    if (active === 'storage') {
      // 与参考图一致：存储配置未就绪时仅展示黄色告警框（提示补齐后保存/重启生效）
      if (!form.storageStatus.ready) {
        return (
          <>
            <h2 className="tp-title">文件存储</h2>
            <div className="tp-storage-warn" role="alert">
              <span className="tp-warn-icon" aria-hidden="true">
                !
              </span>
              <div className="tp-warn-body">
                <p className="tp-warn-title">未找到存储配置项（storage）</p>
                <p className="tp-warn-text">
                  请确认后端服务已更新为包含本地存储支持的版本并重启，启动时会自动补齐该配置项；在此之前无法切换或保存存储方式。
                </p>
              </div>
            </div>
          </>
        )
      }
      return (
        <>
          <h2 className="tp-title">文件存储</h2>
          <TextField
            label="Access Key ID"
            required
            value={form.storage.accessKeyId}
            placeholder="S3 Access Key ID"
            onChange={(v) => patchStorage({ accessKeyId: v })}
          />
          <TextField
            label="Secret Access Key"
            required
            password
            value={form.storage.secretAccessKey}
            placeholder="S3 Secret Access Key"
            onChange={(v) => patchStorage({ secretAccessKey: v })}
          />
          <TextField
            label="Bucket"
            required
            value={form.storage.bucket}
            placeholder="blog-media"
            onChange={(v) => patchStorage({ bucket: v })}
          />
          <TextField
            label="Endpoint"
            required
            value={form.storage.endpoint}
            placeholder="https://example.supabase.co/storage/v1/s3"
            onChange={(v) => patchStorage({ endpoint: v })}
          />
          <TextField
            label="公开地址前缀"
            required
            value={form.storage.publicBase}
            placeholder="https://example.supabase.co/storage/v1/object/public"
            hint="保存后评论配图上传立即按以上配置读写对象存储"
            onChange={(v) => patchStorage({ publicBase: v })}
          />
          {renderSubmit('storage')}
        </>
      )
    }

    // hCaptcha：标签 → 开关 → 说明文字 →（开启时补充 Site Key / Secret Key）→ 确定
    return (
      <>
        <h2 className="tp-title">hCaptcha</h2>
        <div className="tp-field">
          <span className="tp-label">启用人机验证</span>
          <div className="tp-switch-row">
            <button
              type="button"
              role="switch"
              aria-checked={form.hcaptcha.enabled}
              aria-label="启用人机验证"
              className={`tp-switch${form.hcaptcha.enabled ? ' tp-switch--on' : ''}`}
              onClick={() => patchHcaptcha({ enabled: !form.hcaptcha.enabled })}
            >
              <span className="tp-switch-knob" />
            </button>
          </div>
          <p className="tp-hint">
            开启后登录、评论、留言、友链申请等接口将强制 hCaptcha 校验，博客前端同步显示验证码；关闭则完全停用
          </p>
        </div>
        {form.hcaptcha.enabled && (
          <>
            <TextField
              label="Site Key"
              required
              value={form.hcaptcha.siteKey}
              placeholder="hCaptcha 后台提供的 Site Key"
              onChange={(v) => patchHcaptcha({ siteKey: v })}
            />
            <TextField
              label="Secret Key"
              required
              password
              value={form.hcaptcha.secretKey}
              placeholder="hCaptcha 后台提供的 Secret Key"
              onChange={(v) => patchHcaptcha({ secretKey: v })}
            />
          </>
        )}
        {renderSubmit('hcaptcha')}
      </>
    )
  }

  return (
    <div className="settings tp-view">
      <style>{`
        .tp-view {
          --tp-blue: #5aa2f4;
          --tp-blue-hover: #4a93ee;
          --tp-blue-soft: rgba(90, 162, 244, 0.1);
          --tp-blue-ring: rgba(90, 162, 244, 0.16);
          --tp-w: 50%;
          gap: 10px;
        }
        .tp-view .settings__layout {
          gap: 14px;
          grid-template-columns: 300px minmax(0, 1fr);
        }
        .tp-view .settings__menu {
          padding: 14px 12px;
        }
        .tp-view .settings__menu-inner {
          gap: 6px;
        }
        .tp-view .settings__menu-item {
          padding: 12px 12px;
          border-radius: 8px;
        }
        .tp-view .settings__menu-item:hover {
          background: var(--theme-elevation-100);
        }
        .tp-view .settings__menu-icon {
          width: 36px;
          height: 36px;
          border-radius: 8px;
          background: var(--theme-elevation-100);
          color: #8ea0b8;
        }
        .tp-view .settings__menu-title {
          font-size: 14px;
          font-weight: 600;
        }
        .tp-view .settings__menu-desc {
          font-size: 12px;
          color: var(--theme-elevation-500);
          white-space: nowrap;
          max-width: none;
        }
        .tp-view .settings__menu-item--active,
        .tp-view .settings__layout:has(.tp-view) .settings__menu-item--active {
          background: var(--tp-blue-soft);
          box-shadow: inset 3px 0 0 var(--tp-blue);
        }
        .tp-view .settings__menu-item--active .settings__menu-icon {
          background: var(--tp-blue);
          color: #fff;
        }
        .tp-view .settings__menu-item--active .settings__menu-title {
          color: var(--tp-blue);
        }
        .tp-view .settings__menu-dot {
          width: 6px;
          height: 6px;
          background: var(--tp-blue);
        }

        .tp-panel {
          padding: 24px 26px 28px !important;
        }
        .tp-title {
          margin: 0 0 20px;
          font-size: 15px;
          font-weight: 600;
          color: var(--theme-elevation-900);
          line-height: 1.4;
        }
        .tp-field {
          margin-top: 20px;
          width: var(--tp-w);
          max-width: 100%;
        }
        .tp-title + .tp-field {
          margin-top: 18px;
        }
        .tp-label-line {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .tp-label {
          display: block;
          font-size: 13px;
          font-weight: 400;
          color: var(--theme-elevation-800);
          line-height: 1.4;
          margin-bottom: 10px;
        }
        .tp-label-line .tp-label {
          margin-bottom: 0;
        }
        .tp-label-line + .tp-input-wrap,
        .tp-label-line + .tp-input {
          margin-top: 10px;
        }
        .tp-req {
          color: #ef4444;
          margin-right: 2px;
        }
        .tp-link {
          font-size: 12px;
          color: var(--tp-blue);
          text-decoration: none;
        }
        .tp-link:hover {
          text-decoration: underline;
        }
        .tp-input-wrap {
          position: relative;
          width: 100%;
        }
        .tp-input {
          display: block;
          box-sizing: border-box;
          width: 100%;
          height: 38px;
          padding: 0 14px;
          font-size: 14px;
          line-height: 38px;
          color: var(--theme-elevation-900);
          background: var(--theme-elevation-0);
          border: 1px solid var(--theme-elevation-200);
          border-radius: 6px;
          outline: none;
          box-shadow: none;
          transition: border-color 120ms ease, box-shadow 120ms ease;
        }
        .tp-input-wrap .tp-input {
          padding-right: 36px;
        }
        .tp-input::placeholder {
          color: var(--theme-elevation-400);
          opacity: 0.85;
        }
        .tp-input:focus {
          border-color: var(--tp-blue);
          box-shadow: 0 0 0 3px var(--tp-blue-ring);
        }
        .tp-eye {
          position: absolute;
          right: 6px;
          top: 50%;
          transform: translateY(-50%);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 26px;
          height: 26px;
          padding: 0;
          border: none;
          background: transparent;
          color: var(--theme-elevation-500);
          cursor: pointer;
          border-radius: 4px;
        }
        .tp-eye:hover {
          color: var(--tp-blue);
        }
        .tp-hint {
          margin: 9px 0 0;
          width: 100%;
          font-size: 12px;
          line-height: 1.7;
          color: var(--theme-elevation-500);
        }

        .tp-submit {
          display: block;
          width: var(--tp-w);
          max-width: 100%;
          height: 36px;
          margin-top: 22px;
          border: none;
          border-radius: 6px;
          background: var(--tp-blue);
          color: #fff;
          font-size: 14px;
          font-weight: 500;
          cursor: pointer;
          transition: background 120ms ease, opacity 120ms ease;
        }
        .tp-submit:hover:not(:disabled) {
          background: var(--tp-blue-hover);
        }
        .tp-submit:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .tp-switch-row {
          margin: 2px 0 0;
        }
        .tp-switch {
          position: relative;
          width: 36px;
          height: 20px;
          padding: 0;
          border: none;
          border-radius: 999px;
          background: #cbd5e1;
          cursor: pointer;
          transition: background 150ms ease;
        }
        .tp-switch--on {
          background: var(--tp-blue);
        }
        .tp-switch-knob {
          position: absolute;
          top: 2px;
          left: 2px;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: #fff;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
          transition: transform 150ms ease;
        }
        .tp-switch--on .tp-switch-knob {
          transform: translateX(16px);
        }

        .tp-storage-warn {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          width: var(--tp-w);
          max-width: 100%;
          padding: 15px 18px;
          background: #fef9e7;
          border: 1px solid #fbeec2;
          border-radius: 8px;
        }
        .tp-warn-icon {
          flex-shrink: 0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 20px;
          height: 20px;
          margin-top: 1px;
          border-radius: 50%;
          background: #f5c518;
          color: #fff;
          font-size: 13px;
          font-weight: 700;
          line-height: 1;
        }
        .tp-warn-title {
          margin: 0 0 6px;
          font-size: 13px;
          font-weight: 600;
          color: #4b5563;
          line-height: 1.4;
        }
        .tp-warn-text {
          margin: 0;
          font-size: 12px;
          line-height: 1.65;
          color: #6b7280;
        }

        @media (max-width: 900px) {
          .tp-view {
            --tp-w: 100%;
          }
          .tp-view .settings__layout {
            grid-template-columns: 1fr;
          }
          .tp-view .settings__menu-item {
            flex: 1 1 240px;
          }
        }
      `}</style>

      <PageHeader title="第三方配置" />

      <div className="settings__layout">
        <nav className="settings__menu" aria-label="第三方配置菜单">
          <div className="settings__menu-inner">
            {SECTIONS.map((s) => (
              <button
                type="button"
                key={s.key}
                className={`settings__menu-item${active === s.key ? ' settings__menu-item--active' : ''}`}
                onClick={() => goSection(s.key)}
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

        <section className="settings__panel tp-panel">{renderPanel()}</section>
      </div>

      {mounted &&
        notice &&
        createPortal(
          <div className={`account-view__toast account-view__toast--${notice.type}`} role="status">
            <span className="account-view__toast-icon" aria-hidden="true">
              {notice.type === 'success' ? '✓' : '!'}
            </span>
            <span>{notice.text}</span>
          </div>,
          document.body,
        )}
    </div>
  )
}
