/**
 * 统计分析页的表单类型、默认值与单行输入字段（密码框带显隐小眼睛）
 * 从 AnalyticsViewInner 拆出。
 */
import { useState } from 'react'
import { ShellIcon } from '../../shell/icons'

export interface BaiduStatsForm {
  siteId: string
  accessToken: string
  refreshToken: string
  apiKey: string
  secretKey: string
}

export interface SmtpForm {
  host: string
  port: string
  user: string
  pass: string
}

export interface StorageForm {
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  endpoint: string
  publicBase: string
}

export interface HcaptchaForm {
  enabled: boolean
  siteKey: string
  secretKey: string
}

export interface StorageStatus {
  ready: boolean
  envReady: boolean
  hasOverride: boolean
}

export interface ThirdPartyFormState {
  baiduStats: BaiduStatsForm
  baiduKey: string
  smtp: SmtpForm
  storage: StorageForm
  storageStatus: StorageStatus
  hcaptcha: HcaptchaForm
}

export const DEFAULT_FORM: ThirdPartyFormState = {
  baiduStats: { siteId: '', accessToken: '', refreshToken: '', apiKey: '', secretKey: '' },
  baiduKey: '',
  smtp: { host: '', port: '', user: '', pass: '' },
  storage: { accessKeyId: '', secretAccessKey: '', bucket: '', endpoint: '', publicBase: '' },
  storageStatus: { ready: false, envReady: false, hasOverride: false },
  hcaptcha: { enabled: false, siteKey: '', secretKey: '' },
}

/** 小眼睛图标（open=true 睁眼 / false 闭眼斜杠） */
function EyeIcon({ open }: { open: boolean }) {
  return <ShellIcon name={open ? 'eye' : 'eyeOff'} size={16} strokeWidth={1.6} />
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
export function TextField(props: {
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
