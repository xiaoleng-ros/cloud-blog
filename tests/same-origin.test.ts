/**
 * apps/cms/src/lib/same-origin.ts 单元测试
 *
 * 覆盖三类场景：
 * 1. 正常场景：直连 CMS、经 4321 代理转发（X-Forwarded-Host 透传真实来源）、HTTPS 反向代理；
 * 2. 边界场景：无 Origin 时按 Sec-Fetch-Site 严格判定、多值 X-Forwarded-* 头取首段、大小写与默认端口规范化；
 * 3. 异常/安全场景：跨站域名、协议不一致、伪造 X-Forwarded-Host 头但 Origin 为外部域名、非法 Origin 一律拒绝。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { isSameOriginRequest } from '../apps/cms/src/lib/same-origin.ts'

/** 构造测试请求：method 默认 POST（CSRF 关注写操作） */
function makeRequest(headers: Record<string, string>, url = 'http://localhost:9527/api/admin/ai-models'): Request {
  return new Request(url, { method: 'POST', headers })
}

describe('isSameOriginRequest：正常同源场景', () => {
  test('直连 CMS 9527：Origin 与内部地址一致时放行', () => {
    const req = makeRequest({ origin: 'http://localhost:9527', host: 'localhost:9527' })
    assert.equal(isSameOriginRequest(req), true)
  })

  test('4321 统一入口（localhost）：代理改写 Host 但带 X-Forwarded-Host 时放行', () => {
    // 复刻本次线上/本地报错请求的代理环境：上游收到 Host=localhost:9527，Origin=http://localhost:4321
    const req = makeRequest({
      origin: 'http://localhost:4321',
      host: 'localhost:9527',
      'x-forwarded-host': 'localhost:4321',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), true)
  })

  test('4321 统一入口（127.0.0.1）：同样放行', () => {
    const req = makeRequest({
      origin: 'http://127.0.0.1:4321',
      host: 'localhost:9527',
      'x-forwarded-host': '127.0.0.1:4321',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), true)
  })

  test('线上 HTTPS 反向代理：外部 https 域名 + X-Forwarded-Proto=https 时放行', () => {
    const req = makeRequest(
      {
        origin: 'https://blog.iceuu.icu',
        host: '127.0.0.1:9527',
        'x-forwarded-host': 'blog.iceuu.icu',
        'x-forwarded-proto': 'https',
      },
      'http://127.0.0.1:9527/api/admin/third-party',
    )
    assert.equal(isSameOriginRequest(req), true)
  })

  test('Origin 带默认端口 80（http://localhost:80）可正确规范化匹配 http://localhost', () => {
    const req = makeRequest({ origin: 'http://localhost', host: 'localhost:80' })
    assert.equal(isSameOriginRequest(req), true)
  })
})

describe('isSameOriginRequest：无 Origin 时的边界判定', () => {
  test('无 Origin 且 Sec-Fetch-Site 为 same-origin：放行', () => {
    assert.equal(isSameOriginRequest(makeRequest({ 'sec-fetch-site': 'same-origin' })), true)
  })

  test('无 Origin 且 Sec-Fetch-Site 为 none（地址栏直达）：放行', () => {
    assert.equal(isSameOriginRequest(makeRequest({ 'sec-fetch-site': 'none' })), true)
  })

  test('无 Origin 且 Sec-Fetch-Site 为 cross-site / same-site：拒绝', () => {
    assert.equal(isSameOriginRequest(makeRequest({ 'sec-fetch-site': 'cross-site' })), false)
    assert.equal(isSameOriginRequest(makeRequest({ 'sec-fetch-site': 'same-site' })), false)
  })

  test('既无 Origin 也无 Sec-Fetch-Site（如非浏览器直连剥头）：拒绝', () => {
    assert.equal(isSameOriginRequest(makeRequest({})), false)
  })

  test('X-Forwarded-Host 多值时取首段（浏览器侧真实代理链首跳）', () => {
    const req = makeRequest({
      origin: 'http://localhost:4321',
      host: 'localhost:9527',
      'x-forwarded-host': 'localhost:4321, internal-proxy',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), true)
  })
})

describe('isSameOriginRequest：跨站与异常输入拒绝', () => {
  test('恶意网站 Origin（evil.example.com）经 4321 代理转发：拒绝', () => {
    const req = makeRequest({
      origin: 'https://evil.example.com',
      host: 'localhost:9527',
      'x-forwarded-host': 'localhost:4321',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), false)
  })

  test('客户端伪造非本站 X-Forwarded-Host 但 Origin 为外部域名：拒绝', () => {
    // 模拟浏览器跨站携带不可信代理头时的不一致组合：Origin 为外部攻击域名，Host 为本站，
    // 只要 X-Forwarded-Host 未被外层受信代理覆盖，Origin 也必须与请求实际 Host 候选匹配。
    const req = makeRequest({
      origin: 'https://evil.example.com',
      host: 'localhost:9527',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), false)
  })

  test('Origin 协议不同（页面 https 实际代理 http）：拒绝', () => {
    const req = makeRequest({
      origin: 'https://localhost:4321',
      host: 'localhost:9527',
      'x-forwarded-host': 'localhost:4321',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), false)
  })

  test('Origin 端口不同（如 3000 前台端口直接 POST 后台自定义管理接口）：拒绝', () => {
    const req = makeRequest({
      origin: 'http://localhost:3000',
      host: 'localhost:9527',
      'x-forwarded-host': 'localhost:4321',
      'x-forwarded-proto': 'http',
    })
    assert.equal(isSameOriginRequest(req), false)
  })

  test('非法 Origin（null / 非 URL 字符串）：拒绝', () => {
    assert.equal(isSameOriginRequest(makeRequest({ origin: 'null' })), false)
    assert.equal(isSameOriginRequest(makeRequest({ origin: 'not-a-url' })), false)
  })
})
