#!/usr/bin/env node
/**
 * 线上探活：从外部（GitHub Actions 或本机）检查站点最关键的几条公开链路。
 *
 * 检查项（全部匿名可访问，不需要任何密钥）：
 *   1. GET /                        首页能渲染（200 且返回完整 HTML）
 *   2. GET /api/blog-sync?digest=1  同步接口能通、返回合法 JSON（说明 Payload + 数据库活着）
 *   3. GET /about                   另一个静态页（验证整站而不只是首页）
 *   4. GET /api/health              可选：配置了 HEALTH_TOKEN 才测（生产未带 token 会 404，
 *                                   所以没配就跳过；配了则要求 200 且 payload.ok === true）
 *
 * 失败时：
 *   - 打印每个检查项的耗时/状态/原因，进程以 1 退出 → GitHub Actions 会把这次运行标红并
 *     给仓库主人发失败邮件（零配置告警）；
 *   - 若配置了 ALERT_WEBHOOK_URL，再额外 POST 一条提醒（飞书机器人自动用飞书格式，
 *     其他地址发通用 JSON { text }）。
 *
 * 用法：
 *   node apps/cms/scripts/uptime-check.mjs
 *   SITE_URL=https://blog.iceuu.icu HEALTH_TOKEN=xxx node apps/cms/scripts/uptime-check.mjs
 */
const SITE = (process.env.SITE_URL || 'https://blog.iceuu.icu').replace(/\/+$/, '')
const HEALTH_TOKEN = process.env.HEALTH_TOKEN?.trim()
const ALERT_WEBHOOK_URL = process.env.ALERT_WEBHOOK_URL?.trim()

const CHECK_TIMEOUT_MS = 20_000
// /api/health 会现场 getPayload（走一遍真实数据库初始化），冷实例上比普通页慢，单给更大的超时
const HEALTH_TIMEOUT_MS = 40_000

const results = []

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✅' : '❌'} ${name}  ${detail}`)
}

async function checkPage(name, url, validate) {
  const startedAt = Date.now()
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS), headers: { accept: 'text/html' } })
    const body = await res.text()
    const ms = Date.now() - startedAt
    if (!res.ok) return record(name, false, `HTTP ${res.status}（${ms}ms）`)
    const problem = validate(res, body)
    if (problem) return record(name, false, `${problem}（HTTP ${res.status}，${body.length}B，${ms}ms）`)
    record(name, true, `HTTP ${res.status}，${body.length}B，${ms}ms`)
  } catch (err) {
    record(name, false, `${err?.name || 'Error'}: ${err?.message || err}（${Date.now() - startedAt}ms）`)
  }
}

await checkPage('首页 /', `${SITE}/`, (res, body) => {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('text/html')) return `content-type 不是 HTML: ${type}`
  if (!body.includes('<html')) return '响应体不含 <html'
  if (body.length < 5_000) return `响应体异常小（${body.length}B），疑似空壳/降级页`
  return null
})

await checkPage('同步接口 /api/blog-sync?digest=1', `${SITE}/api/blog-sync?digest=1`, (res, body) => {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) return `content-type 不是 JSON: ${type}`
  let json
  try {
    json = JSON.parse(body)
  } catch {
    return '响应体不是合法 JSON'
  }
  if (!json || typeof json.digests !== 'object' || json.digests === null)
    return '响应缺少 digests 字段（后台或数据库可能不可用）'
  return null
})

await checkPage('关于页 /about', `${SITE}/about`, (res, body) => {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('text/html')) return `content-type 不是 HTML: ${type}`
  if (!body.includes('<html')) return '响应体不含 <html'
  return null
})

if (HEALTH_TOKEN) {
  const startedAt = Date.now()
  try {
    const res = await fetch(`${SITE}/api/health`, {
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      headers: { 'x-health-token': HEALTH_TOKEN, accept: 'application/json' },
    })
    const body = await res.text()
    const ms = Date.now() - startedAt
    if (res.status === 404) {
      record('健康检查 /api/health', false, `HTTP 404（HEALTH_TOKEN 与线上不一致？）（${ms}ms）`)
    } else {
      let ok = res.ok
      let reason = ''
      try {
        const json = JSON.parse(body)
        ok = ok && json?.payload?.ok === true
        if (json?.payload?.ok !== true)
          reason = ` payload.ok=${json?.payload?.ok} 错误: ${json?.payload?.error ?? '(未知)'}`
      } catch {
        ok = false
        reason = ' 响应不是合法 JSON'
      }
      record('健康检查 /api/health', ok, `HTTP ${res.status}，${ms}ms${reason}`)
    }
  } catch (err) {
    record('健康检查 /api/health', false, `${err?.name || 'Error'}: ${err?.message || err}`)
  }
} else {
  console.log('⏭️  跳过 /api/health（未配置 HEALTH_TOKEN）')
}

const failures = results.filter((r) => !r.ok)
if (failures.length === 0) {
  console.log('\n[uptime] 全部通过')
  process.exit(0)
}

const summary =
  `[cloud-blog 探活失败] ${new Date().toISOString()}\n` + failures.map((f) => `- ${f.name}: ${f.detail}`).join('\n')
console.error(`\n[uptime] ${failures.length}/${results.length} 项失败`)

if (ALERT_WEBHOOK_URL) {
  try {
    // 飞书自定义机器人（open.feishu.cn / larksuite）用 msg_type 结构；其余按通用 { text } 发
    const isFeishu = /feishu\.cn|larksuite\.com/i.test(ALERT_WEBHOOK_URL)
    const payload = isFeishu ? { msg_type: 'text', content: { text: summary } } : { text: summary }
    const res = await fetch(ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    })
    console.log(`[uptime] webhook 通知已发送：HTTP ${res.status}`)
  } catch (err) {
    console.error(`[uptime] webhook 通知失败：${err?.message || err}`)
  }
}

process.exit(1)
