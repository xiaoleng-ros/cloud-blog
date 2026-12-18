/**
 * shared/md-sanitize-schema.mjs 单元测试
 *
 * 这个文件是全站 XSS 净化的唯一白名单来源（Astro 构建链 + CMS blog-render 共用），
 * 它的注释里明确要求「改动必须同步回归测试：javascript:、实体伪装、属性注入三类样例」，
 * 但此前仓库里没有任何测试文件。这里补齐。
 *
 * 运行：npm test（node --test --experimental-strip-types）
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import {
  buildMdSanitizeSchema,
  getMdSanitizeLists,
  mdIframeHostGuard,
  mdStyleGuard,
  MD_IFRAME_HOSTS,
  MD_IFRAME_SRC_PATTERN,
  MD_EXTRA_TAGS,
} from 'cloud-blog/shared/md-sanitize-schema.mjs'

/** 跑一遍与生产一致的净化管道：raw HTML → 白名单净化 → host 守卫 */
const render = (html) =>
  String(
    unified()
      .use(remarkParse)
      .use(remarkRehype, { allowDangerousHtml: true })
      .use(rehypeRaw)
      .use(rehypeSanitize, buildMdSanitizeSchema(defaultSchema))
      .use(mdIframeHostGuard)
      .use(mdStyleGuard)
      .use(rehypeStringify)
      .processSync(html),
  ).trim()

describe('buildMdSanitizeSchema：结构', () => {
  test('保留 defaultSchema 全部标签并追加扩展标签', () => {
    const schema = buildMdSanitizeSchema(defaultSchema)
    for (const tag of defaultSchema.tagNames)
      assert.ok(schema.tagNames.includes(tag), `defaultSchema 的 <${tag}> 不应丢失`)
    for (const tag of MD_EXTRA_TAGS) assert.ok(schema.tagNames.includes(tag), `扩展标签 <${tag}> 应存在`)
  })

  test('扩展标签不含任何可执行内容的容器之外的危险标签', () => {
    assert.ok(!MD_EXTRA_TAGS.includes('script'))
    assert.ok(!MD_EXTRA_TAGS.includes('object'))
    assert.ok(!MD_EXTRA_TAGS.includes('embed'))
    assert.ok(!MD_EXTRA_TAGS.includes('form'))
    assert.ok(!MD_EXTRA_TAGS.includes('input'))
  })

  test('iframe 被强制注入最小 sandbox', () => {
    const schema = buildMdSanitizeSchema(defaultSchema)
    assert.deepEqual(schema.required.iframe, { sandbox: 'allow-scripts', referrerpolicy: 'no-referrer' })
    const out = render('<iframe src="https://music.163.com/x"></iframe>')
    assert.match(out, /sandbox="allow-scripts"/)
    assert.match(out, /referrerpolicy="no-referrer"/)
    // 不允许 allow-same-origin 与 allow-scripts 同开（等于 sandbox 失效）
    assert.doesNotMatch(out, /allow-same-origin/)
  })
})

describe('净化：javascript: 与协议伪装', () => {
  test('href 的 javascript: 被剥掉', () => {
    const out = render('[x](javascript:alert(1))')
    assert.doesNotMatch(out, /javascript:/i)
  })

  test('raw HTML 的 onclick / onerror 事件属性被剥掉', () => {
    const out = render(
      '<a href="https://a.com" onclick="alert(1)">x</a><img src="https://a.com/x.png" onerror="alert(1)">',
    )
    assert.doesNotMatch(out, /onclick/i)
    assert.doesNotMatch(out, /onerror/i)
  })

  test('script 标签整段丢弃', () => {
    const out = render('<script>alert(1)</script><p>ok</p>')
    assert.doesNotMatch(out, /<script/i)
    assert.doesNotMatch(out, /alert\(1\)/)
    assert.match(out, /<p>ok<\/p>/)
  })

  test('实体伪装的 javascript: 被剥掉', () => {
    // &#106;avascript: = javascript:
    const out = render('<a href="&#106;avascript:alert(1)">x</a>')
    assert.doesNotMatch(out, /javascript:/i)
    assert.doesNotMatch(out, /&#106;avascript/i)
  })

  test('大小写与空白混写的 javascript: 被剥掉', () => {
    const out = render('<a href="JaVaScRiPt:alert(1)">x</a><a href="  javascript:alert(1)">y</a>')
    assert.doesNotMatch(out, /javascript:/i)
  })

  test('vbscript: / data: 协议被剥掉', () => {
    const out = render('<a href="vbscript:msgbox(1)">x</a><a href="data:text/html,<script>alert(1)</script>">y</a>')
    assert.doesNotMatch(out, /vbscript:/i)
    assert.doesNotMatch(out, /data:text\/html/i)
  })

  test('src 上的 data:image 是 rehype-sanitize 默认允许的（图片内联），但 data:text/html 不允许', () => {
    const out = render('<img src="data:text/html;base64,PHNjcmlwdD4=">')
    assert.doesNotMatch(out, /data:text\/html/i)
  })

  test('导航分组按钮与移动端折叠项保留 button / details 及 aria / --i 语义', () => {
    const out = render(
      '<button type="button" class="nav-link" aria-haspopup="true" aria-expanded="false"><span>整理</span></button>' +
        '<details class="mobile-nav-group" style="--i:2"><summary class="mobile-nav-group-trigger"><i class="fa-solid" aria-hidden="true"></i><span>整理</span></summary></details>',
    )
    assert.match(out, /<button[^>]*type="button"/)
    assert.match(out, /aria-haspopup="true"/)
    assert.match(out, /aria-expanded="false"/)
    assert.match(out, /<details[^>]*style="--i:2"/)
    assert.match(out, /<i[^>]*aria-hidden="true"/)
  })

  test('style 属性里的危险 CSS 值被 mdStyleGuard 剥掉', () => {
    const out = render(
      '<img src="https://a.com/x.png" style="background:url(javascript:alert(1));width:expression(alert(1))">',
    )
    assert.doesNotMatch(out, /javascript:/i)
    assert.doesNotMatch(out, /expression\(/i)
  })
})

describe('净化：iframe host 白名单', () => {
  test('白名单 host 的 iframe 存活', () => {
    for (const host of ['music.163.com', 'player.bilibili.com', 'www.youtube.com']) {
      const out = render(`<iframe src="https://${host}/embed/x"></iframe>`)
      assert.match(out, /<iframe/, `${host} 的 iframe 不应被整节点丢弃`)
      assert.match(out, new RegExp(`src="https://${host.replace(/\./g, '\\.')}/embed/x"`))
    }
  })

  test('非白名单 host 的 iframe 整节点丢弃', () => {
    const out = render('<iframe src="https://evil.example.com/x"></iframe><p>after</p>')
    assert.doesNotMatch(out, /<iframe/)
    assert.doesNotMatch(out, /evil\.example\.com/)
    assert.match(out, /<p>after<\/p>/)
  })

  test('白名单 host 的子域不在白名单内（精确匹配，不含子域）', () => {
    const out = render('<iframe src="https://sub.music.163.com/x"></iframe>')
    assert.doesNotMatch(out, /<iframe/)
  })

  test('白名单 host 的 scheme 必须是 http(s)', () => {
    const out = render('<iframe src="javascript:alert(1)"></iframe>')
    assert.doesNotMatch(out, /<iframe/)
  })

  test('MD_IFRAME_SRC_PATTERN 与 host 列表一致', () => {
    for (const host of MD_IFRAME_HOSTS) {
      assert.match(`https://${host}/path`, MD_IFRAME_SRC_PATTERN)
      assert.match(`http://${host}`, MD_IFRAME_SRC_PATTERN)
    }
    assert.doesNotMatch('https://evil.example.com/', MD_IFRAME_SRC_PATTERN)
    assert.doesNotMatch('https://music.163.com.evil.com/', MD_IFRAME_SRC_PATTERN)
  })
})

describe('getMdSanitizeLists：与 buildMdSanitizeSchema 同源', () => {
  test('返回结构完整且 tag 列表去重', () => {
    const lists = getMdSanitizeLists(defaultSchema)
    assert.ok(Array.isArray(lists.tags))
    assert.ok(Array.isArray(lists.attributes.a))
    assert.deepEqual(lists.iframeHosts, MD_IFRAME_HOSTS)
    assert.ok(lists.iframeSrcPattern.length > 0)
    // 去重：扩展标签与 defaultSchema 重叠时不出现重复项
    assert.equal(new Set(lists.tags).size, lists.tags.length)
  })

  test('hast 驼峰属性名被转成 DOM 小写名', () => {
    const lists = getMdSanitizeLists(defaultSchema)
    // className → class；colSpan → colspan；referrerpolicy 保持小写
    assert.ok(lists.attributes['*'].includes('class'))
    assert.ok(lists.attributes.td.includes('colspan'))
    assert.ok(lists.attributes.iframe.includes('referrerpolicy'))
    // 导航客户端同步净化依赖这些语义属性存活
    assert.ok(lists.attributes.a.includes('aria-current'))
    assert.ok(lists.attributes.button.includes('aria-haspopup'))
    assert.ok(lists.attributes.button.includes('aria-expanded'))
    assert.ok(lists.attributes.i.includes('aria-hidden'))
    assert.ok(lists.attributes.li.includes('aria-hidden'))
    assert.ok(lists.attributes.details.includes('style'))
  })
})

describe('mdIframeHostGuard：纯函数行为', () => {
  test('递归清理嵌套在 blockquote / figure 里的非法 iframe', () => {
    const tree = {
      type: 'root',
      children: [
        {
          type: 'blockquote',
          children: [
            { type: 'element', tagName: 'iframe', properties: { src: 'https://evil.com/' }, children: [] },
            { type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value: 'keep' }] },
          ],
        },
      ],
    }
    mdIframeHostGuard()(tree)
    const bq = tree.children[0]
    assert.equal(bq.children.length, 1)
    assert.equal(bq.children[0].tagName, 'p')
  })

  test('src 已被 sanitize 剥掉的 iframe 也整节点丢弃', () => {
    const tree = {
      type: 'root',
      children: [{ type: 'element', tagName: 'iframe', properties: {}, children: [] }],
    }
    mdIframeHostGuard()(tree)
    assert.equal(tree.children.length, 0)
  })

  test('空树 / 非法输入不抛错', () => {
    assert.doesNotThrow(() => mdIframeHostGuard()({ type: 'root', children: [] }))
    assert.doesNotThrow(() => mdIframeHostGuard()({}))
    assert.doesNotThrow(() => mdIframeHostGuard()(null))
  })
})
