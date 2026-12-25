/**
 * 后台统计分析配置 API（同源，管理员登录鉴权）。
 * GET  读取配置 + 平台预设
 * PUT  保存配置（平台、站点 ID、自定义代码、启用开关）
 */
import { NextResponse } from 'next/server'
import { ANALYTICS_PRESETS } from 'cloud-blog/shared/analytics-presets'
import { getDb } from '../../../../lib/blog-sync'
import { verifyRequestUser } from '../../../../lib/feishu-session'
import { isSameOriginRequest } from '../../../../lib/same-origin'
import { decorateAnalyticsItems, readAnalyticsItems, saveAnalyticsItems } from '../../../../lib/analytics-service'

const json = (data: unknown, status = 200) => NextResponse.json(data, { status })
const err = (message: string, status = 400) => json({ error: message }, status)

async function guard(request: Request) {
  if (!isSameOriginRequest(request)) return err('跨站请求被拒绝', 403)
  const payload = await getDb()
  const user = await verifyRequestUser(request, payload)
  if (!user) return err('未登录或会话已失效', 401)
  return null
}

export async function GET(request: Request) {
  const denied = await guard(request)
  if (denied) return denied
  const items = decorateAnalyticsItems(await readAnalyticsItems())
  return json({ items, presets: ANALYTICS_PRESETS })
}

export async function PUT(request: Request) {
  const denied = await guard(request)
  if (denied) return denied

  let body: { items?: unknown }
  try {
    body = await request.json()
  } catch {
    return err('请求体必须是 JSON')
  }

  try {
    const saved = await saveAnalyticsItems(body.items)
    return json({ ok: true, items: decorateAnalyticsItems(saved) })
  } catch (e) {
    const message = (e as Error).message || '保存失败'
    const isValidation = !/postgres|database|connect|timeout/i.test(message)
    return err(isValidation ? message : `保存失败：${message}`, isValidation ? 400 : 500)
  }
}
