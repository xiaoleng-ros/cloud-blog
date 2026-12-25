/**
 * hCaptcha 人机验证服务端逻辑：
 * - 公开配置只下发 enabled 与 siteKey（绝不暴露 secretKey）；
 * - 服务端校验通过 https://api.hcaptcha.com/siteverify 完成，带超时保护。
 */
import { readThirdPartyConfig } from './third-party-config'

/**
 * 获取下发给前台浏览器的公开 hCaptcha 配置
 * @returns 仅含 enabled（开关与双密钥都齐全才真正启用）与 siteKey 的对象
 */
export async function getPublicHcaptchaConfig(): Promise<{ enabled: boolean; siteKey: string }> {
  const cfg = await readThirdPartyConfig()
  const enabled = cfg.hcaptcha.enabled && Boolean(cfg.hcaptcha.siteKey) && Boolean(cfg.hcaptcha.secretKey)
  return { enabled, siteKey: enabled ? cfg.hcaptcha.siteKey : '' }
}

/**
 * 校验访客提交的 hCaptcha token；未开启时直接放行。
 * @param token - 前端 hCaptcha 组件产生的响应 token
 * @param ip - 访客 IP（可选，传给 hcaptcha 提升风控准确度）
 * @returns ok=true 表示通过或未启用；ok=false 附带中文错误原因
 */
export async function verifyHcaptchaToken(token: string, ip?: string): Promise<{ ok: boolean; reason?: string }> {
  const cfg = await readThirdPartyConfig()
  const active = cfg.hcaptcha.enabled && Boolean(cfg.hcaptcha.siteKey) && Boolean(cfg.hcaptcha.secretKey)
  if (!active) return { ok: true }
  if (!token) return { ok: false, reason: '请先完成人机验证' }

  const body = new URLSearchParams({ secret: cfg.hcaptcha.secretKey, response: token })
  if (ip) body.set('remoteip', ip)

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch('https://api.hcaptcha.com/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: ctrl.signal,
    })
    const data = (await res.json().catch(() => ({}))) as { success?: boolean }
    if (!res.ok || data.success !== true) return { ok: false, reason: '人机验证未通过或已过期，请重新验证' }
    return { ok: true }
  } catch {
    // 校验服务暂时不可达时保守拦截（开启 hCaptcha 本身就是为拦截机器流量）
    return { ok: false, reason: '人机验证服务暂时不可用，请稍后重试' }
  } finally {
    clearTimeout(timer)
  }
}
