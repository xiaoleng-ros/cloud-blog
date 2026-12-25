/**
 * 第三方流量统计平台预设与前台引导脚本（前后台共用）。
 *
 * - 后台「统计分析」页维护 items（jsonb 数组）：platformId + siteId / scriptUrl / customCode + enabled。
 * - 前台通过引导脚本（bootstrap）加载各平台官方脚本：只按平台 + 参数去重注入一次，
 *   并对支持手动上报的平台在 ClientRouter 换页时补发 PV，避免重复计数。
 * - 预设配置与站点 ID 本身属于公开可见信息（最终都会写进公开网页的 script 标签），不含密钥。
 */

export type AnalyticsPlatformId = 'baidu' | 'ga4' | 'umami' | 'clarity' | 'custom'

export interface AnalyticsPreset {
  id: AnalyticsPlatformId
  name: string
  short: string
  color: string
  /** 统计 ID 输入框标题（custom 不使用） */
  siteIdLabel: string
  siteIdPlaceholder: string
  /** 输入框下方提示（告诉用户去哪拿 ID、支持直接粘贴整段代码） */
  siteIdHint: string
  consoleUrl: string
  docs: string
  /** 卡片上的脚本域名说明 */
  hostLabel: string
}

export interface StoredAnalyticsItem {
  platformId: AnalyticsPlatformId
  /** 仅 custom 平台使用的自定义名称（如 51.LA） */
  name: string
  siteId: string
  scriptUrl: string
  customCode: string
  enabled: boolean
}

/** 下发给浏览器运行时的最小公开字段（不含后台操作信息） */
export interface PublicAnalyticsItem {
  platformId: AnalyticsPlatformId
  name: string
  siteId: string
  scriptUrl: string
  customCode: string
}

export interface AnalyticsRuntimePayload {
  stamp: string
  items: PublicAnalyticsItem[]
}

export const UMAMI_DEFAULT_SCRIPT_URL = 'https://cloud.umami.is/script.js'
const MAX_CUSTOM_CODE_LEN = 20000
const MAX_ITEMS = 30

export const ANALYTICS_PRESETS: AnalyticsPreset[] = [
  {
    id: 'baidu',
    name: '百度统计',
    short: '百',
    color: '#2932e1',
    siteIdLabel: '站点统计 ID（hm.js Key）',
    siteIdPlaceholder: '32 位十六进制 ID，或直接粘贴整段百度统计代码',
    siteIdHint: '在百度统计后台「管理 → 网站列表 → 代码获取」复制；粘贴整段代码会自动提取 32 位 ID。',
    consoleUrl: 'https://tongji.baidu.com/web/welcome/login',
    docs: 'https://tongji.baidu.com/holmes/Tongji/%E4%BD%BF%E7%94%A8%E5%85%A5%E9%97%A8/%E5%A6%82%E4%BD%95%E5%AE%89%E8%A3%85%E4%BB%A3%E7%A0%81/',
    hostLabel: 'hm.baidu.com/hm.js',
  },
  {
    id: 'ga4',
    name: 'Google Analytics 4',
    short: 'GA',
    color: '#ea4335',
    siteIdLabel: '衡量 ID（Measurement ID）',
    siteIdPlaceholder: 'G-XXXXXXXXXX，或粘贴完整 gtag.js 代码',
    siteIdHint: '在 GA 后台「管理 → 数据流 → 测量 ID」获取，格式为 G- 开头。',
    consoleUrl: 'https://analytics.google.com/',
    docs: 'https://support.google.com/analytics/answer/9304153',
    hostLabel: 'googletagmanager.com/gtag/js',
  },
  {
    id: 'umami',
    name: 'Umami',
    short: 'U',
    color: '#1f2937',
    siteIdLabel: '网站 ID（Website ID）',
    siteIdPlaceholder: '网站 UUID，如 00000000-0000-0000-0000-000000000000',
    siteIdHint: '使用 Umami Cloud 时脚本地址保持默认；自建 Umami 请改成你的域名/script.js。',
    consoleUrl: 'https://cloud.umami.is/',
    docs: 'https://umami.is/docs/add-a-website',
    hostLabel: 'umami.is / 自建 script.js',
  },
  {
    id: 'clarity',
    name: 'Microsoft Clarity',
    short: 'Cl',
    color: '#0364ff',
    siteIdLabel: '项目 ID（Project ID）',
    siteIdPlaceholder: 'Clarity 项目 ID，如 abcd1234ef',
    siteIdHint: '免费热力图与录屏分析；在 Clarity 后台「Settings → Overview」复制 Tracking code 中的 ID。',
    consoleUrl: 'https://clarity.microsoft.com/',
    docs: 'https://learn.microsoft.com/en-us/clarity/setup-and-installation/manual',
    hostLabel: 'clarity.ms/tag',
  },
  {
    id: 'custom',
    name: '自定义统计代码',
    short: '</>',
    color: '#64748b',
    siteIdLabel: '',
    siteIdPlaceholder: '',
    siteIdHint: '支持粘贴 51.LA 等平台的完整 <script> 标签，或直接粘贴纯 JavaScript 代码。',
    consoleUrl: '',
    docs: 'https://www.51.la/',
    hostLabel: '自定义 <script> 代码片段',
  },
]

/**
 * 按平台 ID 查预设
 * @param platformId - 平台标识
 * @returns 匹配的平台预设，找不到返回 undefined
 */
export function getAnalyticsPreset(platformId: string): AnalyticsPreset | undefined {
  return ANALYTICS_PRESETS.find((p) => p.id === platformId)
}

/**
 * 从用户输入（可能是纯 ID、完整 <script> 代码或 JS 片段）中提取干净的站点 ID
 * @param platformId - 平台标识
 * @param raw - 原始输入
 * @returns 提取并清洗后的站点 ID；无法识别时返回清洗后的原文（交由校验判定）
 */
export function extractSiteId(platformId: string, raw: unknown): string {
  const text = String(raw ?? '').trim()
  if (!text) return ''
  if (platformId === 'baidu') {
    const byUrl = text.match(/hm\.js\?([0-9a-f]{32})/i)
    if (byUrl) return byUrl[1].toLowerCase()
    const direct = text.match(/[0-9a-f]{32}/i)
    return direct ? direct[0].toLowerCase() : text
  }
  if (platformId === 'ga4') {
    const match = text.match(/G-[A-Z0-9]{6,20}/i)
    return match ? match[0].toUpperCase() : text
  }
  if (platformId === 'umami') {
    const attr = text.match(/data-website-id\s*=\s*["']\s*([^"'\s]+)\s*["']/i)
    if (attr) return attr[1]
    const uuid = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
    return uuid ? uuid[0] : text
  }
  if (platformId === 'clarity') {
    const byTag = text.match(/clarity\.ms\/tag\/([a-z0-9]+)/i)
    if (byTag) return byTag[1]
    const call = text.match(/["']clarity["']\s*,\s*["']script["']\s*,\s*["']([a-z0-9]+)["']/i)
    return call ? call[1] : text
  }
  return text
}

/**
 * 校验并规范化单条统计配置（PUT 保存前调用）
 * @param input - 客户端提交的原始对象
 * @param index - 在数组中的下标（用于拼错误提示）
 * @returns 规范化后的 StoredAnalyticsItem；不合法时抛出中文错误
 */
export function sanitizeAnalyticsItem(input: unknown, index: number): StoredAnalyticsItem {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const platformId = String(raw.platformId ?? '').trim() as AnalyticsPlatformId
  const preset = getAnalyticsPreset(platformId)
  const prefix = `第 ${index + 1} 项`
  if (!preset) throw new Error(`${prefix}：未知的统计平台 ${platformId || '(空)'}`)

  const enabled = raw.enabled !== false
  if (platformId === 'custom') {
    const name = String(raw.name ?? '').trim() || '自定义统计'
    const customCode = String(raw.customCode ?? '').trim()
    if (customCode.length > MAX_CUSTOM_CODE_LEN) {
      throw new Error(`${name}：自定义统计代码过长（上限 ${MAX_CUSTOM_CODE_LEN} 字符）`)
    }
    if (enabled && !customCode) throw new Error(`${name}：请填写自定义统计代码`)
    return { platformId, name, siteId: '', scriptUrl: '', customCode, enabled }
  }

  const siteId = extractSiteId(platformId, raw.siteId)
  if (platformId === 'baidu' && !/^[0-9a-f]{32}$/.test(siteId)) {
    throw new Error('百度统计：ID 应为 32 位字母数字串（也可直接粘贴完整统计代码）')
  }
  if (platformId === 'ga4' && !/^G-[A-Z0-9]{6,20}$/.test(siteId)) {
    throw new Error('Google Analytics 4：衡量 ID 格式应为 G-XXXXXXXXXX')
  }
  if (platformId === 'umami' && !siteId) {
    throw new Error('Umami：请填写网站 ID（Website ID）')
  }
  if (platformId === 'clarity' && !/^[a-z0-9]{4,32}$/i.test(siteId)) {
    throw new Error('Microsoft Clarity：请填写有效的项目 ID（字母或数字）')
  }

  const scriptUrl = platformId === 'umami' ? String(raw.scriptUrl ?? '').trim() || UMAMI_DEFAULT_SCRIPT_URL : ''
  if (scriptUrl && !/^https?:\/\/[^\s"']+$/i.test(scriptUrl)) {
    throw new Error('Umami：统计脚本地址必须是合法的 http(s) 地址')
  }
  return { platformId, name: preset.name, siteId, scriptUrl, customCode: '', enabled }
}

/**
 * 规范化整批配置
 * @param list - 原始数组
 * @returns 清洗后的 StoredAnalyticsItem 数组
 */
export function sanitizeAnalyticsItems(list: unknown): StoredAnalyticsItem[] {
  if (!Array.isArray(list)) throw new Error('items 必须是数组')
  if (list.length > MAX_ITEMS) throw new Error(`最多只能配置 ${MAX_ITEMS} 个统计项`)
  const items = list.map((entry, index) => sanitizeAnalyticsItem(entry, index))
  // 同一非自定义平台只允许一条（避免同一份统计代码被加载两次导致数据翻倍）
  const seen = new Set<string>()
  for (const item of items) {
    if (item.platformId === 'custom') continue
    if (seen.has(item.platformId))
      throw new Error(`「${getAnalyticsPreset(item.platformId)?.name}」重复添加，请合并为一条`)
    seen.add(item.platformId)
  }
  return items
}

/**
 * 转成浏览器可见的最小公开对象
 * @param item - 存储的配置项
 * @returns 公开字段对象
 */
export function toPublicAnalyticsItem(item: StoredAnalyticsItem): PublicAnalyticsItem {
  return {
    platformId: item.platformId,
    name: item.name,
    siteId: item.siteId,
    scriptUrl: item.scriptUrl,
    customCode: item.customCode,
  }
}

/**
 * 用确定性哈希字符串生成配置版本戳（纯 JS，无 Node 依赖，浏览器也可用）
 * @param items - 公开配置列表
 * @returns 版本戳字符串
 */
export function analyticsStampOf(items: PublicAnalyticsItem[]): string {
  const text = JSON.stringify(items)
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(36) + '-' + (h1 >>> 0).toString(36) + '-' + items.length
}

/**
 * 生成用于后台「脚本预览」的官方标准代码片段（只展示/复制用，不直接 eval）
 * @param item - 统计配置
 * @returns 官方标准写法文本
 */
export function previewSnippetFor(
  item: Pick<StoredAnalyticsItem, 'platformId' | 'siteId' | 'scriptUrl' | 'customCode'>,
): string {
  if (item.platformId === 'baidu') {
    return `<script>\nvar _hmt = _hmt || [];\n(function() {\n  var hm = document.createElement("script");\n  hm.src = "https://hm.baidu.com/hm.js?${item.siteId}";\n  var s = document.getElementsByTagName("script")[0];\n  s.parentNode.insertBefore(hm, s);\n})();\n</script>`
  }
  if (item.platformId === 'ga4') {
    return `<script async src="https://www.googletagmanager.com/gtag/js?id=${item.siteId}"></script>\n<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('js', new Date());\n  gtag('config', '${item.siteId}', { send_page_view: false });\n</script>`
  }
  if (item.platformId === 'umami') {
    return `<script defer src="${item.scriptUrl || UMAMI_DEFAULT_SCRIPT_URL}" data-website-id="${item.siteId}"></script>`
  }
  if (item.platformId === 'clarity') {
    return `<script type="text/javascript">\n  (function(c,l,a,r,i,t,y){\n    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};\n    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;\n    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);\n  })(window, document, "clarity", "script", "${item.siteId}");\n</script>`
  }
  return item.customCode || ''
}

/**
 * 生成前台 HTML 内联引导脚本（生产外壳注入与 Astro <head> 共用同一份代码）
 *
 * 运行行为：
 * 1. 立即按 initial 应用已启用的平台；同时请求 /api/analytics-runtime 拉最新配置（并在之后每 20s 刷新），
 *    因此后台改完开关后已打开页面也会自动跟随。
 * 2. 外部脚本按 URL 去重只插入一次；百度/GA4 的 SPA 换页（astro:page-load）由这里补报 PV，
 *    Umami/Clarity 脚本自身支持 history 换页追踪，交给原生实现避免双算。
 * 3. 全程 DOM createElement 注入，无 eval、无 innerHTML 执行脚本。
 *
 * @param initial - 服务端已知的初始公开配置（拿不到时可传 { stamp: '', items: [] }）
 * @returns 完整的 <script data-analytics-boot="1">...</script> 字符串
 */
export function buildAnalyticsBootstrapHtml(initial: AnalyticsRuntimePayload): string {
  const payloadJson = JSON.stringify(initial)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  const code = `(function(){
if(window.__cloudAnalyticsBooted)return;
window.__cloudAnalyticsBooted=true;
var RUNTIME_URL='/api/analytics-runtime';
var REFRESH_MS=20000;
var state={activeKey:'',lastBaiduUrl:'',lastGa4Url:'',loaded:{}};
window.__cloudAnalyticsState=state;
function hash(s){var h=5381,i=s.length;while(i){h=(h*33)^s.charCodeAt(i-1);i--}return(h>>>0).toString(36)}
function loadScript(src,attrs){
  if(state.loaded[src])return state.loaded[src];
  var el=document.createElement('script');
  el.src=src;el.async=true;el.setAttribute('data-analytics-script',src);
  if(attrs){for(var k in attrs){if(Object.prototype.hasOwnProperty.call(attrs,k))el.setAttribute(k,attrs[k])}}
  document.head.appendChild(el);state.loaded[src]=el;return el;
}
function loadCustom(code){
  if(!code||state.loaded['custom:'+hash(code)])return;
  state.loaded['custom:'+hash(code)]=true;
  try{
    if(code.indexOf('<script')===-1){
      var inlineEl=document.createElement('script');inlineEl.textContent=code;
      inlineEl.setAttribute('data-analytics-script','custom-inline');
      document.head.appendChild(inlineEl);return;
    }
    var doc=new DOMParser().parseFromString(code,'text/html');
    Array.prototype.slice.call(doc.querySelectorAll('script')).forEach(function(s){
      var el=document.createElement('script');
      Array.prototype.slice.call(s.attributes).forEach(function(a){el.setAttribute(a.name,a.value)});
      if(!el.getAttribute('src'))el.textContent=s.textContent||'';
      document.head.appendChild(el);
    });
  }catch(e){}
}
function applyPayload(payload){
  var items=payload&&Array.isArray(payload.items)?payload.items:[];
  state.activeKey=items.map(function(it){return it.platformId==='custom'?'custom:'+hash(it.customCode||''):it.platformId+':'+it.siteId+(it.scriptUrl?':'+it.scriptUrl:'')}).join('|');
  window.__analyticsActiveKeys=state.activeKey.split('|').filter(Boolean);
  items.forEach(function(it){
    if(it.platformId==='baidu'){
      window._hmt=window._hmt||[];
      loadScript('https://hm.baidu.com/hm.js?'+encodeURIComponent(it.siteId));
    }else if(it.platformId==='ga4'){
      window.dataLayer=window.dataLayer||[];
      if(!window.gtag){window.gtag=function(){window.dataLayer.push(arguments)}}
      if(!window.__gtagJsInit){window.gtag('js',new Date());window.__gtagJsInit=true}
      window.gtag('config',it.siteId,{send_page_view:false});
      loadScript('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(it.siteId));
    }else if(it.platformId==='umami'){
      loadScript(it.scriptUrl||'https://cloud.umami.is/script.js',{'data-website-id':it.siteId,defer:'defer'});
    }else if(it.platformId==='clarity'){
      window.clarity=window.clarity||function(){(window.clarity.q=window.clarity.q||[]).push(arguments)};
      if(!state.loaded['clarity-queue:'+it.siteId]){
        state.loaded['clarity-queue:'+it.siteId]=true;
        loadScript('https://www.clarity.ms/tag/'+encodeURIComponent(it.siteId));
      }
    }else if(it.platformId==='custom'){
      loadCustom(it.customCode);
    }
  });
}
function trackPageview(){
  var url=location.pathname+location.search;
  var keys=window.__analyticsActiveKeys||[];
  if(keys.some(function(k){return k.indexOf('baidu:')===0})){
    if(!state.lastBaiduUrl){state.lastBaiduUrl=url}else if(state.lastBaiduUrl!==url){
      state.lastBaiduUrl=url;
      if(window._hmt&&window._hmt.push)window._hmt.push(['_trackPageview',url]);
    }
  }
  if(keys.some(function(k){return k.indexOf('ga4:')===0})){
    if(state.lastGa4Url!==url){
      state.lastGa4Url=url;
      if(window.gtag)window.gtag('event','page_view',{page_path:url,page_location:location.href,page_title:document.title});
    }
  }
}
function refresh(){
  fetch(RUNTIME_URL,{cache:'no-store',headers:{accept:'application/json'}})
    .then(function(r){return r.ok?r.json():null})
    .then(function(data){
      if(!data||typeof data.stamp!=='string')return;
      if(data.stamp===window.__cloudAnalyticsStamp)return;
      window.__cloudAnalyticsStamp=data.stamp;
      applyPayload(data);
      trackPageview();
    })
    .catch(function(){});
}
window.__cloudAnalyticsApply=applyPayload;
var initial=${payloadJson};
window.__cloudAnalyticsStamp=initial.stamp||'';
applyPayload(initial);
refresh();
document.addEventListener('astro:page-load',function(){trackPageview()});
window.addEventListener('popstate',function(){setTimeout(trackPageview,0)});
setInterval(refresh,REFRESH_MS);
})();`
  return `<script data-analytics-boot="1">${code}</script>`
}
