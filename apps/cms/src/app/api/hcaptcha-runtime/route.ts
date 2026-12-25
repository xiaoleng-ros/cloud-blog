/**
 * 前台 hCaptcha 公开配置接口：只返回 enabled 与 siteKey，绝不泄露 secretKey。
 */
import { NextResponse } from 'next/server'
import { getPublicHcaptchaConfig } from '../../../lib/hcaptcha'

export const dynamic = 'force-dynamic'

export async function GET() {
  const cfg = await getPublicHcaptchaConfig()
  return NextResponse.json(cfg, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
}
