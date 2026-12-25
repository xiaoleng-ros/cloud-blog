/**
 * 前台统计引导脚本的公开配置接口（只返回已启用的平台 ID / 公开脚本代码，不含后台私有信息）。
 */
import { NextResponse } from 'next/server'
import { getPublicAnalyticsPayload } from '../../../lib/analytics-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  const payload = await getPublicAnalyticsPayload()
  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}
