'use client'

/**
 * 站点设置 · 账号设置面板（账号信息 + 修改密码）
 *
 * 从 SettingsEditView 拆出的子组件：数据走 /api/users 与 /api/change-password，
 * 不走 site-settings 保存；结果提示统一用公共 Toast，账号读取/保存统一走 apiJson。
 */
import { useEffect, useState } from 'react'
import { Toast, useToast } from '../../components/Toast'
import { apiJson, describeApiError } from '../lib/api'
import { PASSWORD_RULE_TEXT, validatePasswordStrength } from '../../../lib/password'

/* ===================== 账号信息 / 修改密码（由原「账号设置」页并入） ===================== */

type MeUser = { id: number; email: string; name?: string }

/** 账号设置面板：账号信息与修改密码合在同一个分区里，上下排列 */
export function AccountPanel() {
  return (
    <>
      <section className="account-block" aria-label="账号信息">
        <AccountInfoPanel />
      </section>
      <section className="account-block" aria-label="修改密码">
        <AccountPasswordPanel />
      </section>
    </>
  )
}

/**
 * 账号设置 SSR 骨架：与 AccountPanel 完全同构的静态标记（标题、标签、输入框、按钮齐全，
 * 只是输入框为空且只读）。刷新首帧由它把版式画完整，水合后 AccountPanel 接管，
 * 只有输入框里的值等 /api/users/me 返回后填入，其他部分不闪、不空白。
 */
export function AccountSkeleton() {
  return (
    <>
      <section className="account-block" aria-label="账号信息">
        <div className="settings__grid">
          <label className="settings__field settings__field--full">
            <span className="settings__field-label">昵称</span>
            <input type="text" placeholder="给自己起个好听的名字" readOnly defaultValue="" />
          </label>
          <label className="settings__field settings__field--full">
            <span className="settings__field-label">邮箱（登录账号）</span>
            <input type="email" placeholder="you@example.com" readOnly defaultValue="" />
          </label>
        </div>
        <button type="button" className="settings__submit settings__submit--fit" disabled>
          保存资料
        </button>
      </section>
      <section className="account-block" aria-label="修改密码">
        <div className="settings__grid">
          <label className="settings__field settings__field--full">
            <span className="settings__field-label">旧密码</span>
            <input type="password" placeholder="输入当前密码" readOnly defaultValue="" />
          </label>
          <label className="settings__field settings__field--full">
            <span className="settings__field-label">新密码</span>
            <input type="password" placeholder={PASSWORD_RULE_TEXT} readOnly defaultValue="" />
          </label>
          <label className="settings__field settings__field--full">
            <span className="settings__field-label">确认新密码</span>
            <input type="password" placeholder="再次输入新密码" readOnly defaultValue="" />
          </label>
        </div>
        <button type="button" className="settings__submit settings__submit--fit" disabled>
          更新密码
        </button>
      </section>
    </>
  )
}

/** 账号信息面板：昵称 + 邮箱（登录账号）。数据走 /api/users，不走 site-settings。 */
function AccountInfoPanel() {
  const [user, setUser] = useState<MeUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [saving, setSaving] = useState(false)
  const { toast, show } = useToast()

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        // 统一走 apiJson：内置 35s 超时与错误包装（原先手写 AbortController 的逻辑已收口）
        const json = await apiJson<{ user?: MeUser }>('GET', '/api/users/me')
        const u = json?.user
        if (cancelled) return
        if (u) {
          setUser(u)
          setName(u.name ?? '')
          setEmail(u.email)
        } else {
          show('error', '未能读取当前登录账户，请刷新页面。')
        }
      } catch {
        if (!cancelled) show('error', '加载账户信息失败（可能后台响应过慢），请刷新页面。')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [show])

  const saveProfile = async () => {
    if (!user) return
    if (!email.trim()) {
      show('error', '邮箱不能为空')
      return
    }
    setSaving(true)
    try {
      await apiJson('PATCH', `/api/users/${user.id}`, { name: name.trim(), email: email.trim() })
      setUser((prev) => (prev ? { ...prev, name: name.trim(), email: email.trim() } : prev))
      show('success', '保存成功')
    } catch (e) {
      show('error', describeApiError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Toast toast={toast} />
      <div className="settings__grid">
        <label className="settings__field settings__field--full">
          <span className="settings__field-label">昵称</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="给自己起个好听的名字"
          />
        </label>
        <label className="settings__field settings__field--full">
          <span className="settings__field-label">邮箱（登录账号）</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </label>
      </div>
      <button
        type="button"
        className="settings__submit settings__submit--fit"
        onClick={() => void saveProfile()}
        disabled={saving || loading}
      >
        {saving ? '保存中…' : '保存资料'}
      </button>
    </>
  )
}

/** 修改密码面板：旧密码 + 新密码 + 确认；服务端校验旧密码后落库 */
function AccountPasswordPanel() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const { toast, show } = useToast()

  const savePassword = async () => {
    const strengthError = validatePasswordStrength(newPassword)
    if (strengthError) {
      show('error', strengthError)
      return
    }
    if (newPassword !== confirm) {
      show('error', '两次输入的密码不一致')
      return
    }
    setSaving(true)
    try {
      await apiJson('POST', '/api/change-password', { currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirm('')
      show('success', '密码已更新')
    } catch (e) {
      show('error', describeApiError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Toast toast={toast} />
      <div className="settings__grid">
        <label className="settings__field settings__field--full">
          <span className="settings__field-label">旧密码</span>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="输入当前密码"
            autoComplete="current-password"
          />
        </label>
        <label className="settings__field settings__field--full">
          <span className="settings__field-label">新密码</span>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={PASSWORD_RULE_TEXT}
            autoComplete="new-password"
          />
        </label>
        <label className="settings__field settings__field--full">
          <span className="settings__field-label">确认新密码</span>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="再次输入新密码"
            autoComplete="new-password"
          />
        </label>
      </div>
      <button
        type="button"
        className="settings__submit settings__submit--fit"
        onClick={() => void savePassword()}
        disabled={saving}
      >
        {saving ? '更新中…' : '更新密码'}
      </button>
    </>
  )
}
