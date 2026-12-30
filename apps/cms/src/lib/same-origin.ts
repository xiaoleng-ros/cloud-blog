/**
 * 同源请求判定（CSRF 防护）
 *
 * 作用：带 cookie 的写接口必须确认请求来自本站页面，防止恶意网站借浏览器自动携带的登录态跨站发起写操作。
 *
 * 历史教训（2026-12 回归测试发现）：旧实现在缺少 Origin 头时直接 `return true`（认为非浏览器放行）。
 * 但中间人/恶意扩展/curl 伪造很容易剥掉 Origin 头，形成 CSRF 绕过缺口。
 *
 * 因此统一改为「拒绝匿名缺省」策略（security review §4.3 / §5.2）：
 * - 有 Origin：必须与浏览器实际访问本站的同源地址严格一致（协议 + 域名 + 端口全等）。
 * - 无 Origin：要求 `Sec-Fetch-Site: same-origin`（现代浏览器对同源 fetch/form 都会自动带上），
 *   或明确为 `none`（地址栏直接访问/书签触发）。`cross-site` / `same-site`（不同端口子域）一律拒绝。
 * - Origin 解析失败一律拒绝，不做「解析失败即放行」的宽松处理。
 *
 * 关于 4321 单端口统一入口（proxy.mjs → CMS 9527）：
 * 代理会把上游 Host 改写成 `localhost:9527`，若只拿它和 `Origin: http://localhost:4321` 比对，必然误判跨站。
 * 标准做法是由代理透传 `X-Forwarded-Host` / `X-Forwarded-Proto`（浏览器真实访问的地址），
 * 后端据此还原外部 Origin 参与严格全等比对；跨站域名（如 https://evil.example.com）依旧不在候选集中、仍然拒绝。
 * 注意：浏览器不允许跨站脚本伪造 Host 头，自定义 X-Forwarded-Host 在非简单请求下也会先触发 CORS 预检并被拒绝。
 */

/** 取多值转发头的首段并去空白（形如 "https, http" 或 "a.com, b.com"） */
function firstHeaderToken(value: string | null): string {
  if (!value) return ''
  return value.split(',')[0].trim()
}

/**
 * 汇总本次请求合法的「本站外部 Origin」候选集合。
 * 包含：上游内部 URL Origin、Host 头拼出的 Origin、代理透传 X-Forwarded-Host 拼出的 Origin。
 *
 * @param request 传入的 Fetch Request
 * @returns 合法外部 Origin 字符串集合（形如 http://localhost:4321）
 */
function getExpectedOrigins(request: Request): Set<string> {
  const expected = new Set<string>()
  let urlProto = 'http:'
  try {
    const u = new URL(request.url)
    expected.add(u.origin)
    urlProto = u.protocol
  } catch {
    /* request.url 异常时忽略该候选 */
  }

  const forwardedProtoRaw = firstHeaderToken(request.headers.get('x-forwarded-proto'))
  const forwardedProto = forwardedProtoRaw.endsWith(':')
    ? forwardedProtoRaw
    : forwardedProtoRaw
      ? `${forwardedProtoRaw}:`
      : urlProto

  // Host 与 X-Forwarded-Host 各自配上转发协议与直连协议组成候选，再统一用 URL 规范化默认端口
  const forwardedHost = firstHeaderToken(request.headers.get('x-forwarded-host'))
  const directHost = firstHeaderToken(request.headers.get('host'))
  const pairs: Array<[string, string]> = [
    [forwardedProto, forwardedHost],
    [urlProto, forwardedHost],
    [forwardedProto, directHost],
    [urlProto, directHost],
  ]
  for (const [proto, host] of pairs) {
    if (!host || !/^https?:$/.test(proto)) continue
    try {
      expected.add(new URL(`${proto}//${host}`).origin)
    } catch {
      /* 非法 Host 跳过 */
    }
  }
  return expected
}

/**
 * 判断请求是否来自本站同源。
 * @param request 传入的 Fetch Request
 * @returns 是否同源可信（true 才允许执行写操作）
 */
export function isSameOriginRequest(request: Request): boolean {
  const originHeader = request.headers.get('origin')
  if (originHeader) {
    try {
      const origin = new URL(originHeader).origin
      return getExpectedOrigins(request).has(origin)
    } catch {
      return false
    }
  }

  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase()
  if (fetchSite === 'same-origin' || fetchSite === 'none') return true
  return false
}
