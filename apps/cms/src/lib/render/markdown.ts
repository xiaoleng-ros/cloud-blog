/**
 * Markdown 渲染（与 Astro 构建管线一致：插件顺序 + shiki 高亮）
 *
 * 渲染层按页面拆分的子模块之一；输出必须与拆分前逐字相同
 * （对照脚本：apps/cms/scripts/verify-render-parity.mjs）。
 */

import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createOnigurumaEngine } from 'shiki/engine/oniguruma'
import remarkLegacyShortcodes from 'cloud-blog/shared/remark-legacy-shortcodes.mjs'
import rehypeLegacyShortcodes from 'cloud-blog/shared/rehype-legacy-shortcodes.mjs'
import { createRehypeImgAttrs } from 'cloud-blog/shared/rehype-img-attrs.mjs'
import { buildMdSanitizeSchema, mdIframeHostGuard, mdStyleGuard } from 'cloud-blog/shared/md-sanitize-schema.mjs'

export const mdSanitizeSchema = buildMdSanitizeSchema(defaultSchema)

// 文章元数据/分类标签/日期处理：与前台博客共用同一份实现（消除两侧重复逻辑）

// 站点默认值（后台 SiteSettings 缺失时兜底）。原 site.config.json 已移除，统一在此维护。

export const SHIKI_LANGS = [
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'html',
  'css',
  'scss',
  'json',
  'bash',
  'sh',
  'shell',
  'python',
  'sql',
  'markdown',
  'yaml',
  'xml',
  'diff',
  'go',
  'rust',
  'java',
  'c',
  'cpp',
  'dockerfile',
  'makefile',
  'graphql',
  'plaintext',
]

/**
 * 按需加载的语言模块：只打包上面 SHIKI_LANGS 用到的语法，而不是 `shiki` 默认
 * bundled 入口会把 @shikijs/langs 全部 361 种语言（8.2MiB）都追踪进 SSR 函数包。
 * bash / sh / shell 是 shellscript 的别名；plaintext 是 shiki 内置特殊语言，无需加载。
 */
const SHIKI_LANG_LOADERS: Record<string, () => Promise<any>> = {
  javascript: () => import('@shikijs/langs/javascript'),
  typescript: () => import('@shikijs/langs/typescript'),
  jsx: () => import('@shikijs/langs/jsx'),
  tsx: () => import('@shikijs/langs/tsx'),
  html: () => import('@shikijs/langs/html'),
  css: () => import('@shikijs/langs/css'),
  scss: () => import('@shikijs/langs/scss'),
  json: () => import('@shikijs/langs/json'),
  shellscript: () => import('@shikijs/langs/shellscript'),
  python: () => import('@shikijs/langs/python'),
  sql: () => import('@shikijs/langs/sql'),
  markdown: () => import('@shikijs/langs/markdown'),
  yaml: () => import('@shikijs/langs/yaml'),
  xml: () => import('@shikijs/langs/xml'),
  diff: () => import('@shikijs/langs/diff'),
  go: () => import('@shikijs/langs/go'),
  rust: () => import('@shikijs/langs/rust'),
  java: () => import('@shikijs/langs/java'),
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  dockerfile: () => import('@shikijs/langs/dockerfile'),
  makefile: () => import('@shikijs/langs/makefile'),
  graphql: () => import('@shikijs/langs/graphql'),
}

const SHIKI_LANG_ALIASES: Record<string, string> = {
  bash: 'shellscript',
  sh: 'shellscript',
  shell: 'shellscript',
}

export let highlighterPromise: Promise<HighlighterCore> | null = null

export function getHighlighter() {
  if (!highlighterPromise) {
    const langs = Array.from(
      new Set(
        SHIKI_LANGS.map((lang) => SHIKI_LANG_ALIASES[lang] ?? lang).filter((lang) => SHIKI_LANG_LOADERS[lang]),
      ),
    )
    highlighterPromise = createHighlighterCore({
      themes: [import('@shikijs/themes/github-dark')],
      langs: langs.map((lang) => SHIKI_LANG_LOADERS[lang]()),
      engine: createOnigurumaEngine(import('shiki/wasm')),
    }).catch((err) => {
      highlighterPromise = null
      throw err
    })
  }
  return highlighterPromise
}

/** 反转 HTML 实体（用于把转义后的代码块文本还原为源码给 shiki） */

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

/** 用 shiki 高亮代码块，输出与 Astro 构建一致的 astro-code 结构 */

export async function highlightCodeBlocks(html: string): Promise<string> {
  const highlighter = await getHighlighter()
  if (!highlighter) return html
  const pattern = /<pre><code class="language-([^"]+)">([\s\S]*?)<\/code><\/pre>/g
  let match
  let out = ''
  let lastIndex = 0
  while ((match = pattern.exec(html)) !== null) {
    out += html.slice(lastIndex, match.index)
    const lang = match[1]
    const text = decodeHtmlEntities(match[2])
    const loaded = highlighter.getLoadedLanguages() as string[]
    const actualLang = loaded.includes(lang) ? lang : 'plaintext'
    const highlighted = highlighter.codeToHtml(text, {
      lang: actualLang,
      theme: 'github-dark',
    })
    out += highlighted.replace(
      /^<pre[^>]*>/,
      `<pre class="astro-code github-dark" style="background-color:#24292e;color:#e1e4e8; overflow-x: auto;" tabindex="0" data-language="${actualLang}">`,
    )
    lastIndex = match.index + match[0].length
  }
  out += html.slice(lastIndex)
  return out
}

/** github-slugger 兼容的标题 slug（与 Astro 构建时的锚点 id 一致） */

export function createSlugger() {
  const seen = new Map<string, number>()
  return (text: string) => {
    let slug = String(text).toLowerCase().trim()
    // 去掉常见标点（保留中文、字母、数字、连字符）
    slug = slug.replace(/[`~!@#$%^&*()_|+\-=?;:'",.<>{}[\]\\/]/g, '')
    slug = slug.replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    if (!slug) slug = 'heading'
    const count = seen.get(slug) ?? 0
    seen.set(slug, count + 1)
    return count > 0 ? `${slug}-${count}` : slug
  }
}

export interface Heading {
  depth: number
  text: string
  slug: string
}

/**
 * 渲染 markdown 为 HTML，返回正文与标题列表（用于目录）。
 * @param md 原始 markdown 文本
 * @param altMap 图片 url → alt 文本映射，用于给正文里的 `![](url)` 补齐 alt（SEO/无障碍）
 */

export async function renderMarkdown(
  md: string,
  altMap: Map<string, string>,
): Promise<{ html: string; headings: Heading[] }> {
  const headings: Heading[] = []
  const slugger = createSlugger()

  const collectHeadings = (tree: any) => {
    const visit = (node: any) => {
      if (node?.type === 'element' && /^h[23]$/.test(node.tagName)) {
        const text = node.children?.map((c: any) => (c?.type === 'text' ? c.value : '')).join('') ?? ''
        const slug = slugger(text)
        node.properties = node.properties ?? {}
        node.properties.id = slug
        headings.push({ depth: Number(node.tagName[1]), text, slug })
      }
      if (Array.isArray(node?.children)) node.children.forEach(visit)
    }
    visit(tree)
  }

  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkLegacyShortcodes)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeLegacyShortcodes)
    .use(rehypeRaw)
    .use(rehypeSanitize, mdSanitizeSchema)
    // 与 Astro 构建链对齐：schema 只剥掉非白名单 iframe 的 src，节点本身会留下一个
    // 空的 <iframe sandbox ...>；mdIframeHostGuard 负责把整个节点删掉。
    // shared/md-sanitize-schema.mjs 的注释明确要求两侧行为一致，此前这边漏挂。
    .use(mdIframeHostGuard)
    // rehype-sanitize 只按属性名放行 style，不解析 CSS 值；mdStyleGuard 删掉
    // url(javascript:) / expression() / @import 等危险构造。与 Astro 构建链对齐。
    .use(mdStyleGuard)
    // createRehypeImgAttrs(map) 返回的是 **transformer**（tree => void），不是 plugin。
    // unified 的 .use() 会把参数当 plugin 调用一次（此时没有 tree 参数），
    // 直接把 transformer 传进去等于什么都没挂 —— 表现为正文图片既没有
    // loading/decoding/referrerpolicy，也没有用 Media.alt 回填空 alt。
    // 必须包一层惰性工厂，让 unified 在正确的时机拿到 transformer。
    .use(() => createRehypeImgAttrs(altMap))
    .use(() => collectHeadings)
    .use(rehypeStringify)
    .process(md)

  const html = await highlightCodeBlocks(String(file))
  return { html, headings }
}

// ---------------------------------------------------------------------------
// 区块渲染（与各 .astro 模板结构一一对应）
// ---------------------------------------------------------------------------

/** PostSummary.astro */
