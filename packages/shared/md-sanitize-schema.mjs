/**
 * 文章正文净化白名单（Astro 构建链与 CMS blog-render 共用，两侧行为必须一致）。
 * GFM 默认基础上补齐 legacy 短代码与存量文章的标签/属性；
 * href/src 协议白名单挡住 javascript:/vbscript:，script/on* 事件属性一律丢弃。
 * 改动本文件必须同步回归测试：javascript:、实体伪装、属性注入三类样例。
 *
 * 为什么这里是「传入 defaultSchema 的工厂函数」而不是直接 import rehype-sanitize：
 * shared/ 通过 cloud-blog 包名被两个 app 引用，文件真实路径在仓库根，
 * 那里没有 node_modules —— 任何裸包 import 都会在运行时解析失败
 * （表现为 Astro 加载配置直接报错）。依赖只允许留在各 app 内部。
 */
export const MD_EXTRA_TAGS = [
  'details',
  'summary',
  'iframe',
  'figure',
  'figcaption',
  'mark',
  'sub',
  'sup',
  'video',
  'audio',
  'source',
  // 文章页脚的「上一篇/下一篇」横幅容器。defaultSchema 没有 nav，
  // 净化时会 unwrap 掉外层，两张卡片会从并排栅格掉成上下堆叠 ——
  // 首次服务端渲染正常，一旦 SSE 实时同步重放该区块就会塌。
  // nav 只是语义容器，不承载任何可执行内容，放行无额外风险。
  'nav',
  // 首页「站点运行时间」卡的抬头：class="site-age__head" 上的 flex 横排 /
  // 虚线分隔 / 淡色字号全靠这个 <header> 承载。defaultSchema 没有 header，
  // 首屏服务端渲染正常，一旦 SSE 同步重放 siteAge 区块，header 被 unwrap，
  // class 一同丢失，时钟图标与标题就塌成上下堆叠的裸元素（浓黑大字、无虚线）。
  // header 同为纯语义容器，放行无额外风险。
  'header',
  // 导航下拉分组的触发器是 <button>：Nav.astro 的同步区块（ul/nav innerHTML）经客户端
  // 兜底净化重放时，若 button 不在白名单会被 unwrap 成裸文本，丢失按钮语义与点击区。
  'button',
]

/**
 * iframe 允许嵌入的 host 白名单（精确匹配或子域）。
 * 全仓 grep 无任何现存 iframe 嵌入：博客音乐播放器是 fetch + <audio> 自研实现
 * （Meting API host：api.injahow.cn），不经过 iframe，净化规则不会影响它；
 * 这里保留音乐/常见视频平台的官方嵌入 host，供后台作者在正文里手动嵌歌单/视频。
 */
export const MD_IFRAME_HOSTS = [
  'music.163.com', // 网易云官方外链播放器
  'meting.mikus.ink', // 音乐播放器（Meting）实际 host
  'player.bilibili.com', // B 站官方外链播放器
  'www.youtube.com',
  'youtube.com',
]

/** iframe src 必须是白名单 host 的绝对 http(s) 地址；非白名单 host 的 src 会被净化器剥掉 */
export const MD_IFRAME_SRC_PATTERN = new RegExp(
  '^https?://(?:' +
    MD_IFRAME_HOSTS.map((host) => host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ')(?:[/?#:]|$)',
  'i',
)

export const MD_EXTRA_ATTRIBUTES = {
  // aria-current 由导航脚本挂当前页；客户端兜底净化按白名单保留 aria 语义属性
  a: ['href', 'title', 'target', 'rel', 'ariaCurrent'],
  // 相邻文章横幅的封面是外链，带 no-referrer 与首页封面卡同口径
  img: ['src', 'alt', 'loading', 'decoding', 'width', 'height', 'style', 'referrerPolicy'],
  // src 用正则限定 host：hast-util-sanitize 对 [name, ...allowed] 形态按允许值列表校验，
  // 非白名单 iframe 的 src 会被剥掉；整节点丢弃由 astro.config 挂的 mdIframeHostGuard 兜住。
  iframe: [
    ['src', MD_IFRAME_SRC_PATTERN],
    'width',
    'height',
    'title',
    'loading',
    'frameBorder',
    'allow',
    'allowFullScreen',
    'sandbox',
    'referrerpolicy',
  ],
  video: ['src', 'poster', 'controls', 'loop', 'muted', 'preload', 'width', 'height'],
  audio: ['src', 'controls', 'loop', 'muted', 'preload'],
  source: ['src', 'type', 'srcSet'],
  td: ['colSpan', 'rowSpan', 'style'],
  th: ['colSpan', 'rowSpan', 'style'],
  del: ['cite', 'datetime'],
  ins: ['cite', 'datetime'],
  time: ['datetime'],
  // 导航下拉分组按钮：aria-haspopup/expanded 声明可展开；type 为按钮类型
  button: ['type', 'disabled', 'ariaHasPopup', 'ariaExpanded'],
  // 装饰性图标/滑块/分隔线需要 aria-hidden 才不被读屏重复朗读
  i: ['ariaHidden'],
  li: ['ariaHidden'],
  // 移动端导航分组 details 用内联 --i 控制展开项错峰入场
  details: ['style'],
}

export const MD_EXTRA_PROTOCOLS = {
  href: ['http', 'https', 'mailto', 'tel'],
  src: ['http', 'https'],
}

/** 客户端兜底净化需要按 URL 语义校验的属性（DOM 小写名）；srcset/formaction 明确纳入 */
export const MD_URL_ATTRIBUTES = ['href', 'src', 'srcset', 'formaction', 'action', 'cite', 'longdesc', 'poster']

const camelToHtmlAttr = (name) => {
  const lower = name.toLowerCase()
  if (lower === 'classname') return 'class'
  if (lower === 'htmlfor') return 'for'
  // hast 的 aria 属性是驼峰（ariaHidden / ariaDescribedBy），HTML 里必须是
  // aria-hidden / aria-describedby：直接小写会得到 ariahidden，客户端白名单就对不上。
  if (/^aria[A-Z]/.test(name)) return `aria-${name.slice(4).toLowerCase()}`
  return lower
}

/** 把 defaultSchema + 本文件扩展合并成净化器最终用的 attributes（工厂与列表导出共用这一份派生） */
const mergedAttributes = (defaultSchema) => ({
  ...defaultSchema?.attributes,
  '*': [...(defaultSchema?.attributes?.['*'] ?? []), 'className'],
  ...MD_EXTRA_ATTRIBUTES,
})

const flattenAttrNames = (definitions) => [
  ...new Set(
    (definitions ?? [])
      .map((entry) => (typeof entry === 'string' ? entry : Array.isArray(entry) ? entry[0] : null))
      .filter(Boolean)
      .map(camelToHtmlAttr),
  ),
]

/**
 * @param defaultSchema 调用方从自己的 rehype-sanitize 依赖里取到的默认白名单
 */
export const buildMdSanitizeSchema = (defaultSchema) => ({
  ...defaultSchema,
  tagNames: [...(defaultSchema?.tagNames ?? []), ...MD_EXTRA_TAGS],
  attributes: mergedAttributes(defaultSchema),
  protocols: {
    ...defaultSchema?.protocols,
    ...MD_EXTRA_PROTOCOLS,
  },
  // iframe 统一注入最小 sandbox：只给 allow-scripts（不给 allow-same-origin，
  // 二者同开等于 sandbox 失效；仓库现存嵌入均为公开播放器、不依赖同域存储），
  // 再配 referrerpolicy=no-referrer 防止来源泄漏。required 仅在属性缺失时补默认值。
  required: {
    ...defaultSchema?.required,
    iframe: { sandbox: 'allow-scripts', referrerpolicy: 'no-referrer' },
  },
})

/**
 * 客户端兜底净化的纯数据白名单视图（Astro 构建期把 JSON 注入前台脚本）。
 * 与 buildMdSanitizeSchema 从同一份定义派生，避免两份白名单漂移。
 */
export const getMdSanitizeLists = (defaultSchema) => {
  const attributes = mergedAttributes(defaultSchema)
  return {
    tags: [...new Set([...(defaultSchema?.tagNames ?? []), ...MD_EXTRA_TAGS])],
    attributes: Object.fromEntries(
      Object.entries(attributes).map(([tag, defs]) => [camelToHtmlAttr(tag), flattenAttrNames(defs)]),
    ),
    urlAttributes: MD_URL_ATTRIBUTES,
    protocols: {
      ...defaultSchema?.protocols,
      ...MD_EXTRA_PROTOCOLS,
    },
    iframeHosts: MD_IFRAME_HOSTS,
    iframeSrcPattern: MD_IFRAME_SRC_PATTERN.source,
  }
}

/**
 * hast 树级 iframe 守卫：白名单之外的 iframe（含 src 已被剥掉的）整节点丢弃。
 * 纯函数、零依赖（直接遍历 hast 普通对象），供 app 侧作为 rehype 插件挂在
 * rehypeSanitize 之后；blog-render 侧未挂插件时，schema 的属性级正则仍会剥 src。
 */
/**
 * style 属性净化守卫：rehype-sanitize 只按属性名白名单放行，不解析 CSS 值，
 * 因此 `style="background:url(javascript:...)"` 这类向量会原样穿过。
 *
 * 本插件删除含危险构造的 style 属性（url(javascript:) / expression() / @import /
 * behavior: / -moz-binding / javascript: /IECSS 滤镜），其余 style 保留（文章正文的
 * 图片尺寸等会用到）。纯函数，挂在 rehypeSanitize 之后。
 */
const DANGEROUS_CSS = /javascript\s*:|expression\s*\(|@import|behavior\s*:|-moz-binding|vbscript\s*:/i

export const mdStyleGuard = () => (tree) => {
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'element' && node.properties && typeof node.properties.style === 'string') {
      if (DANGEROUS_CSS.test(node.properties.style)) delete node.properties.style
    }
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(tree)
}

export const mdIframeHostGuard = () => (tree) => {
  const cleanChildren = (node) => {
    if (!node || !Array.isArray(node.children)) return
    node.children = node.children.filter(
      (child) =>
        !(
          child.type === 'element' &&
          child.tagName === 'iframe' &&
          !(typeof child.properties?.src === 'string' && MD_IFRAME_SRC_PATTERN.test(child.properties.src))
        ),
    )
    for (const child of node.children) cleanChildren(child)
  }
  cleanChildren(tree)
}
