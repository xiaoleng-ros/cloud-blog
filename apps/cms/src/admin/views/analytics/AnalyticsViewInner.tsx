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
import { useCallback, useEffect, useRef, useState } from 'react'

import { PageHeader } from '../../components/PageHeader'
import { Toast, useToast } from '../../components/Toast'
import { apiErrorMessage, apiJson } from '../lib/api'
import { BAIDU_TUTORIAL_URL, SECTIONS, type SectionKey } from './sections'
import {
  DEFAULT_FORM,
  TextField,
  type BaiduStatsForm,
  type HcaptchaForm,
  type SmtpForm,
  type StorageForm,
  type ThirdPartyFormState,
} from './fields'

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
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 保存/报错提示统一走公共 Toast（居中卡片，与其它后台视图一致）
  const { toast, show: showNotice } = useToast()

  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current)
    },
    [],
  )

  // 从服务端加载 5 个分区的当前配置
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiJson<Partial<ThirdPartyFormState>>('GET', '/api/admin/third-party')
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
      showNotice('error', apiErrorMessage(err, '加载配置失败'))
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
      const data = await apiJson<{ value?: Record<string, unknown> }>('PUT', '/api/admin/third-party', {
        section,
        value,
      })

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
      showNotice('error', apiErrorMessage(err, '保存失败'))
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
          --tp-blue: #60a5fa;
          --tp-blue-hover: #3b82f6;
          --tp-blue-soft: rgba(96, 165, 250, 0.1);
          --tp-blue-ring: rgba(96, 165, 250, 0.16);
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
          border-radius: 8px;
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
          border-radius: 8px;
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

      <Toast toast={toast} />
    </div>
  )
}
