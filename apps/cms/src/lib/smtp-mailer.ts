/**
 * 基于 nodemailer 的动态 SMTP 邮件服务：
 * - 作为 Payload `email` 适配器接入，后台密码重置等系统邮件自动走后台配置的 SMTP；
 * - 每次发信动态读取数据库里的 SMTP 配置（3s 缓存），保存配置后无需重启即刻生效；
 * - 未配置 SMTP 时回退为输出到服务端日志（与 Payload 默认行为一致）；
 * - 提供评论、友链申请的管理员邮件通知。
 */
import nodemailer, { type Transporter } from 'nodemailer'
import { getDb } from './blog-sync'
import { readThirdPartyConfig, type SmtpConfig } from './third-party-config'

const TRANSPORTER_KEY = '__cloudSmtpTransporterCache'

/** 判断 SMTP 四项参数是否齐全 */
export function isSmtpReady(cfg: SmtpConfig): boolean {
  return Boolean(cfg.host && cfg.port && cfg.user && cfg.pass)
}

/** 按配置签名缓存 transporter（配置变更自动重建，避免连接池泄漏） */
function getTransporter(smtp: SmtpConfig): Transporter {
  const g = globalThis as Record<string, unknown>
  const sig = `${smtp.host}:${smtp.port}:${smtp.user}:${smtp.pass}`
  const box = (g[TRANSPORTER_KEY] as { sig: string; transporter: Transporter } | undefined) ?? undefined
  if (box && box.sig === sig) return box.transporter

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: Number(smtp.port),
    secure: Number(smtp.port) === 465, // 465 为 SSL 直连，587/25 走 STARTTLS
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    tls: { minVersion: 'TLSv1.2' },
  })
  g[TRANSPORTER_KEY] = { sig, transporter }
  return transporter
}

/** 发送邮件底层封装：未配置 SMTP 时返回 false 并打印日志 */
async function deliverMail(options: {
  to: string
  subject: string
  text?: string
  html?: string
  replyTo?: string
}): Promise<boolean> {
  const cfg = await readThirdPartyConfig()
  if (!isSmtpReady(cfg.smtp)) {
    console.info(`[email] 未配置 SMTP，跳过真实发信（收件人=${options.to}，主题=${options.subject}）`)
    return false
  }
  await getTransporter(cfg.smtp).sendMail({
    from: `博客通知 <${cfg.smtp.user}>`,
    to: options.to,
    subject: options.subject,
    ...(options.text ? { text: options.text } : {}),
    ...(options.html ? { html: options.html } : {}),
    ...(options.replyTo ? { replyTo: options.replyTo } : {}),
  })
  return true
}

/**
 * Payload 自定义邮件适配器：动态从数据库读取 SMTP 配置发信。
 * 在 sendEmail 内强制把 from 归一到当前配置的邮箱账号，防止服务商因发件人不一致拒信。
 */
export const smtpEmailAdapter = ({ payload }: { payload: { logger?: { info: (msg: string) => void } } }) => ({
  name: 'dynamic-smtp',
  defaultFromAddress: process.env.SMTP_FROM || 'noreply@localhost',
  defaultFromName: 'Cloud Blog',
  sendEmail: async (message: Record<string, unknown>) => {
    const cfg = await readThirdPartyConfig()
    if (!isSmtpReady(cfg.smtp)) {
      const text = `[email fallback] 未配置 SMTP，邮件转日志：to=${String(message.to ?? '')} subject=${String(message.subject ?? '')}\n${String(message.text ?? '')}`
      if (payload.logger) payload.logger.info(text)
      else console.info(text)
      return { messageId: 'console-fallback' }
    }
    const transporter = getTransporter(cfg.smtp)
    return transporter.sendMail({
      ...message,
      from: cfg.smtp.user,
      to: message.to as string | string[] | undefined,
      subject: String(message.subject ?? ''),
    })
  },
})

/** 查站点管理员的接收邮箱（取首个后台用户邮箱，兜底发件邮箱自身） */
async function adminRecipient(fallback: string): Promise<string> {
  try {
    const payload = await getDb()
    const res = await payload.find({ collection: 'users', limit: 1, depth: 0, overrideAccess: true })
    const email = (res.docs[0] as { email?: string } | undefined)?.email
    return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : fallback
  } catch {
    return fallback
  }
}

/** HTML 特殊字符转义（评论正文来自访客，绝不能直接拼进 HTML 邮件） */
function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  )
}

/**
 * 发送新评论邮件通知（异步 fire-and-forget 调用，失败只记日志不影响评论提交）
 * @param input - 评论摘要信息
 */
export async function notifyNewCommentEmail(input: {
  nick: string
  mail: string
  comment: string
  url: string
}): Promise<void> {
  try {
    const cfg = await readThirdPartyConfig()
    if (!isSmtpReady(cfg.smtp)) return
    const to = await adminRecipient(cfg.smtp.user)
    const safeNick = escapeHtml(input.nick)
    const safeComment = escapeHtml(input.comment.slice(0, 2000)).replace(/\n/g, '<br>')
    const safeUrl = escapeHtml(input.url)
    await deliverMail({
      to,
      replyTo: input.mail,
      subject: `【博客新评论】${input.nick.slice(0, 30)} 发表了新评论`,
      text: `昵称：${input.nick}\n页面：${input.url}\n\n${input.comment.slice(0, 2000)}`,
      html: `<div style="font-family:sans-serif;line-height:1.7"><p><b>昵称：</b>${safeNick}</p><p><b>页面：</b>${safeUrl}</p><div style="padding:12px 16px;background:#f6f8fa;border-radius:8px">${safeComment}</div></div>`,
    })
  } catch (err) {
    console.warn('[smtp-mailer] 新评论通知邮件发送失败:', err instanceof Error ? err.message : err)
  }
}

/**
 * 发送友链申请邮件通知（异步调用，失败只记日志）
 * @param input - 友链申请摘要信息
 */
export async function notifyFriendApplyEmail(input: {
  name: string
  url: string
  email: string
  message: string
}): Promise<void> {
  try {
    const cfg = await readThirdPartyConfig()
    if (!isSmtpReady(cfg.smtp)) return
    const to = await adminRecipient(cfg.smtp.user)
    await deliverMail({
      to,
      ...(input.email ? { replyTo: input.email } : {}),
      subject: `【友链申请】${input.name.slice(0, 30)} 申请添加友链`,
      text: `站点名称：${input.name}\n站点地址：${input.url}\n联系邮箱：${input.email || '未填写'}\n\n${input.message}`,
      html: `<div style="font-family:sans-serif;line-height:1.7"><p><b>站点名称：</b>${escapeHtml(input.name)}</p><p><b>站点地址：</b>${escapeHtml(input.url)}</p><p><b>联系邮箱：</b>${escapeHtml(input.email || '未填写')}</p><div style="padding:12px 16px;background:#f6f8fa;border-radius:8px">${escapeHtml(input.message)}</div></div>`,
    })
  } catch (err) {
    console.warn('[smtp-mailer] 友链申请通知邮件发送失败:', err instanceof Error ? err.message : err)
  }
}
