/**
 * 后台「第三方配置」读写 API（同源 + 管理员登录鉴权）。
 * GET：读取 5 个分区的配置与文件存储实际状态。
 * PUT：按分区保存（body: { section, value }），仅保存当前分区。
 */
import { NextResponse } from 'next/server'
import { getDb } from '../../../../lib/blog-sync'
import { verifyRequestUser } from '../../../../lib/feishu-session'
import { isSameOriginRequest } from '../../../../lib/same-origin'
import {
  getAdminThirdPartyPayload,
  saveThirdPartySection,
  type ThirdPartySection,
} from '../../../../lib/third-party-config'

export const dynamic = 'force-dynamic'

const SECTIONS: ThirdPartySection[] = ['baidu-stats', 'baidu-key', 'smtp', 'storage', 'hcaptcha']

const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

async function guard(request: Request) {
  if (!isSameOriginRequest(request)) return json({ error: '跨站请求被拒绝' }, 403)
  const payload = await getDb()
  const user = await verifyRequestUser(request, payload)
  if (!user) return json({ error: '未登录或会话已失效' }, 401)
  return null
}

export async function GET(request: Request) {
  const denied = await guard(request)
  if (denied) return denied
  try {
    return json(await getAdminThirdPartyPayload())
  } catch (err) {
    return json({ error: `加载配置失败：${err instanceof Error ? err.message : String(err)}` }, 500)
  }
}

export async function PUT(request: Request) {
  const denied = await guard(request)
  if (denied) return denied

  let body: { section?: string; value?: unknown }
  try {
    body = (await request.json()) as { section?: string; value?: unknown }
  } catch {
    return json({ error: '请求体必须是 JSON' }, 400)
  }
  const section = body.section as ThirdPartySection
  if (!SECTIONS.includes(section)) return json({ error: '未知的配置分区' }, 400)

  try {
    const savedValue = await saveThirdPartySection(section, body.value)
    return json({ ok: true, section, value: savedValue })
  } catch (err) {
    const message = err instanceof Error ? err.message : '保存失败'
    const isDbError = /postgres|database|connect|timeout|ECONNREFUSED/i.test(message)
    return json({ error: isDbError ? `保存失败：${message}` : message }, isDbError ? 500 : 400)
  }
}
