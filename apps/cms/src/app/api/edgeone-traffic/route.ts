/**
 * EdgeOne 流量统计公开读取端点：前台「流量数据」卡动态填充用。
 *
 * GET /api/edgeone-traffic —— 公开访问。
 * 未配置 EDGEONE_SECRET_ID/KEY 或查询失败时返回 { available: false }，
 * 前端据此隐藏整张卡片，页面上绝不显示假数据。
 * 结果在 lib/edgeone-stats.ts 内已做 10 分钟进程内缓存，这里不再重复缓存。
 */
import { NextResponse } from 'next/server'
import { getEdgeOneTraffic } from '../../../lib/edgeone-stats'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const data = await getEdgeOneTraffic()
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.warn('[edgeone-traffic] 读取失败:', (err as Error).message)
    return NextResponse.json(
      { available: false, trafficBytes: 0, requests: 0, avgTimeMs: 0, points: [], updatedAt: null },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
