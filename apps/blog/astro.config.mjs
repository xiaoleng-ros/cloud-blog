import { defineConfig } from 'astro/config'
import path from 'node:path'
import http from 'node:http'
import { existsSync, mkdirSync, cpSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
// Markdown 插件经 cloud-blog 包名导入（该包 file: 指向仓库根，与 CMS 共用同一份实现）
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeImgAttrs from 'cloud-blog/shared/rehype-img-attrs.mjs'
import rehypeLegacyShortcodes from 'cloud-blog/shared/rehype-legacy-shortcodes.mjs'
import remarkLegacyShortcodes from 'cloud-blog/shared/remark-legacy-shortcodes.mjs'
import { buildMdSanitizeSchema, mdIframeHostGuard, mdStyleGuard } from 'cloud-blog/shared/md-sanitize-schema.mjs'
// Astro 7 的 markdown.processor：astro 自身的可选 peer 依赖，显式声明在 dependencies 里
import { unified } from '@astrojs/markdown-remark'

/**
 * Payload 后台数据 hot-reload：
 * dev 模式下 loader 检测到后台数据变化后会 touch .astro/payload-sync-touch，
 * 这里监听该文件变化并向所有已打开的前台页面广播整页刷新，
 * 实现「后台改任何数据 → 前台自动更新显示」。build / preview 模式不生效。
 */
function payloadHotReload() {
  return {
    name: 'payload-hot-reload',
    hooks: {
      'astro:server:setup'({ server, logger }) {
        // Vite 8 里 server.config.root 是普通字符串（不是 URL 对象），?.pathname 恒 undefined；
        // Windows 下 watcher 回调路径是正斜杠、path.join 产出反斜杠，两侧先归一再比较。
        const rootRaw =
          typeof server.config.root === 'string' ? server.config.root : fileURLToPath(new URL('./', import.meta.url))
        const toPosix = (p) => String(p).replace(/\\/g, '/')
        const marker = toPosix(path.join(rootRaw, '.astro', 'payload-sync-touch'))

        logger.info('payload-hot-reload: 已启用「后台数据变化 → 前台自动刷新」')
        // loader 首次创建 marker 是 add 事件，只监听 change 会漏掉第一轮刷新
        server.watcher.on('all', (event, file) => {
          if (event !== 'change' && event !== 'add') return
          const p = typeof file === 'string' ? file : file?.path
          if (p && toPosix(p) === marker && existsSync(p)) {
            server.ws.send({ type: 'full-reload' })
          }
        })
      },
    },
  }
}

/**
 * SITE_URL 解析（唯一来源）：
 *   astro.config 里用 loadEnv 读取 .env / .env.production，拿到与 feed 端一致的值。
 *   process.env 在配置求值时读不到 .env，所以必须走 loadEnv。
 * 缺失时不给 example.com：dev 打印醒目告警并回退本地地址；build 直接抛错阻断，
 *   避免 example.com 混进 sitemap / RSS / canonical。
 */
// Astro 在加载配置前已按命令设置 NODE_ENV（dev→development，build/preview→production）；
// 未显式为 development 时一律按 production 处理，确保云端 `astro build` 能读到 .env.production。
const MODE = process.env.NODE_ENV === 'development' ? 'development' : 'production'
const LOCAL_ENV = loadEnv(MODE, process.cwd(), '')
const SITE_URL = (LOCAL_ENV.SITE_URL || process.env.SITE_URL || '').trim()
/** 运行时站点根地址：build 保证非空（否则下面集成抛错），dev 兜底本地避免 undefined */
const SITE = SITE_URL || 'http://localhost:4321'

function siteUrlGuard() {
  return {
    name: 'site-url-guard',
    hooks: {
      'astro:config:setup'({ command, logger }) {
        if (SITE_URL) return
        if (command === 'build') {
          throw new Error(
            '[astro.config] SITE_URL 未设置：build 会拒绝执行，避免占位域名 https://example.com 进入 sitemap / RSS / canonical。' +
              '请在 .env.production 或环境变量中配置真实站点根地址（不要带结尾斜杠）。',
          )
        }
        logger.warn(
          '[astro.config] SITE_URL 未设置，dev 回退 ' +
            SITE +
            '（仅本地生效，不会污染构建产物）；正式构建必须配置真实域名。',
        )
      },
    },
  }
}

/**
 * 空站守卫：构建产物里一条文章详情页都没有时的处理。
 *
 * 为什么放这里而不是 loader 里抛错：loader 在 dev / astro check 里同样会跑，
 * 那两种场景下「后台没起来」是正常状态（dev 靠轮询自愈、check 不关心数据），
 * 只有 build 才需要拦住空站；astro:build:done 只在构建时触发，天然区分。
 *
 * 严格拦的是「PUBLIC_PAYLOAD_URL 指错域名 → 静默回退本地 markdown」这类事故，
 * 它会照常打印 Complete!，随后被 build:all 带上线。
 *
 * 「后台正常但库里 0 篇已发布文章」不再中止：空站是合法状态（用户还没发布第一篇
 * 正式内容时就是这样），中止反而会让上线流程卡死。这里只告警放行。
 *
 * 唯一例外：后台本身不可用（网络错误 / 5xx）时只告警放行。否则会形成死循环——
 * 环境变量只对「新部署」生效，而新部署的构建期要拉「旧部署」的 API；旧部署一旦 500
 * （如数据库被 Supabase 休眠暂停 → Payload 起不来），空站守卫就永远中止构建，
 * 新部署永远上不了线（2026-10-12 实际发生）。放行空外壳后，运行时 catch-all 会在
 * 后台恢复时注入实时数据；后台恢复后**再构建一次**即补齐 /posts/* 详情页。
 */
function emptySiteGuard() {
  const strictError = () =>
    new Error(
      '[astro.config] 构建产物里没有任何文章详情页（/posts/*），已中止。' +
        '通常是 PUBLIC_PAYLOAD_URL 指错了域名导致静默回退本地 markdown（src/content/posts 为空）：' +
        '确认 PUBLIC_PAYLOAD_URL 指向的后台有已发布文章；本地刷新前台外壳请用 npm run sync:blog。',
    )
  return {
    name: 'empty-site-guard',
    hooks: {
      'astro:build:done': async ({ pages, logger }) => {
        // pathname 不带前导斜杠（如 404/、posts/AI纪元/2/）；列表页是 posts/ 或 posts，
        // 详情页在 posts/ 之后还有内容
        const detailPages = pages.filter((page) => /^\/?posts\/.+/.test(page.pathname ?? ''))
        if (detailPages.length > 0) return
        // process.env 在配置求值时读不到 .env 文件，必须走 loadEnv（见上方 LOCAL_ENV 注释）
        const base = (LOCAL_ENV.PUBLIC_PAYLOAD_URL || process.env.PUBLIC_PAYLOAD_URL || '').trim()
        if (!base) throw strictError()
        let backendDown = false
        try {
          const res = await fetch(`${base}/api/blog-sync?digest=1`, {
            signal: AbortSignal.timeout(8000),
          })
          backendDown = res.status >= 500
        } catch {
          backendDown = true
        }
        if (backendDown) {
          logger?.error?.(
            '[empty-site-guard] ⚠️ 后台不可用（网络错误或 5xx）：本次放行空外壳部署，' +
              '避免「构建期依赖旧部署」死循环。后台恢复后请再触发一次构建，补齐 /posts/* 详情页。',
          )
          return
        }
        // 后台可达但 0 篇已发布文章：空站是合法状态（尚未发布正式内容），只告警不中止。
        logger?.warn?.(
          '[empty-site-guard] ⚠️ 后台可达但没有已发布文章：本次放行空站部署。' +
            '若这不是预期状态，请检查后台文章是否已发布（status=published）。',
        )
      },
    },
  }
}

/**
 * Waline 表情图包本地化：官方默认从 unpkg CDN 拉 weibo 表情，
 * 这里在 dev/build 启动时把 npm 依赖里的图包拷进 public/，运行时零外链。
 */
function walineEmojiVendor() {
  // npm workspace 把依赖提升到仓库根 node_modules，但非 workspace 安装（或独立部署
  // apps/blog）时它仍在 app 自己的 node_modules 下。两处都找，兼容两种布局。
  const candidateDirs = [
    path.join(process.cwd(), 'node_modules', '@waline', 'emojis', 'weibo'),
    path.resolve(process.cwd(), '..', '..', 'node_modules', '@waline', 'emojis', 'weibo'),
  ]
  const src = candidateDirs.find((dir) => existsSync(dir)) ?? candidateDirs[0]
  const dest = path.join(process.cwd(), 'public', 'waline-emojis', 'weibo')
  const sync = (logger) => {
    if (!existsSync(src)) {
      throw new Error(`[astro.config] 缺少 @waline/emojis（${src}），先 npm install；评论区表情依赖本地图包。`)
    }
    if (!existsSync(dest) || Date.now() - statSync(dest).mtimeMs > 60_000) {
      mkdirSync(dest, { recursive: true })
      cpSync(src, dest, { recursive: true })
      logger?.info?.('waline-emoji-vendor: weibo 表情已落盘 public/waline-emojis/')
    }
  }
  return {
    name: 'waline-emoji-vendor',
    hooks: {
      'astro:server:setup'({ logger }) {
        sync(logger)
      },
      'astro:build:start'({ logger }) {
        sync(logger)
      },
    },
  }
}

export default defineConfig({
  site: SITE,
  base: '/',
  redirects: {
    '/projects': '/about',
  },
  markdown: {
    // Astro 7 起顶层的 remarkPlugins / rehypePlugins 已废弃，必须挂到 unified() 处理器上；
    // Astro 对旧写法的内部自动接管（validate.js coerceLegacyMarkdownPlugins）与本写法等价。
    processor: unified({
      remarkPlugins: [remarkLegacyShortcodes],
      // 顺序与 CMS blog-render 完全一致：短代码展开 → raw 解析 → 白名单净化 → 图片属性补齐，
      // 保证构建期与运行期(/api/blog-sync)两条链产出相同的净化结果。
      rehypePlugins: [
        rehypeLegacyShortcodes,
        rehypeRaw,
        [rehypeSanitize, buildMdSanitizeSchema(defaultSchema)],
        mdIframeHostGuard,
        mdStyleGuard,
        rehypeImgAttrs,
      ],
    }),
  },
  integrations: [payloadHotReload(), siteUrlGuard(), emptySiteGuard(), walineEmojiVendor()],
  // 把唯一来源的 SITE 注入 import.meta.env.SITE_URL：
  // payload-api.ts / site-defaults.ts（→ rss/sitemap/robots 的 absoluteUrl）全部读同一个值，
  // 彻底消除「astro.config 用 process.env、feed 用 import.meta.env」的双源分歧。
  vite: {
    define: {
      'import.meta.env.SITE_URL': JSON.stringify(SITE),
    },
    resolve: {
      alias: {
        // picomatch 是 CJS 包，Vite 8 ModuleRunner 内联它会触发
        // "require is not defined"，把 dev server app 创建搞挂、所有请求挂起。
        // 用 createRequire 包装的 ESM shim 替换原包导入（见 src/lib/picomatch-shim.mjs）。
        picomatch: path.resolve(process.cwd(), 'src/lib/picomatch-shim.mjs'),
      },
    },
    plugins: [
      // Vite 8 ModuleRunner 会把非 external 的 node_modules 依赖内联到 ESM 沙箱执行，
      // CJS 入口里的 require 直接报 "require is not defined"（先 picomatch 后 yaml …）。
      // 这里通过 configEnvironment 把已知 CJS 包追加到 resolve.external，让 Node 原生加载。
      {
        name: 'cjs-externalize',
        configEnvironment(name, options) {
          if (name === 'client') return
          const cjsPkgs = [
            'yaml',
            'gray-matter',
            'js-yaml',
            'argparse',
            'entities',
            'mdast-util-to-string',
            'micromark',
            'decode-named-character-reference',
          ]
          const external = Array.isArray(options.resolve?.external) ? options.resolve.external : []
          const noExternal = options.resolve?.noExternal
          // 只追加那些没被 noExternal 明确包含的 CJS 包
          const filtered = cjsPkgs.filter((p) => {
            if (Array.isArray(noExternal))
              return !noExternal.some((n) => typeof n === 'string' && (n === p || n.includes('*')))
            return noExternal !== true
          })
          return { resolve: { external: [...external, ...filtered] } }
        },
      },
      // dev 期把 /api/* 转发到后台（Payload CMS）：
      //
      // 生产是前后台同域（EdgeOne 一体化），/api/* 就是本站的；但 dev 是前台 3000、
      // 后台 9527 两个进程，相对路径 /api/xxx 会打到前台 → 404。
      //
      // 之前访客卡靠「浏览器跨域直连 9527 绝对地址」绕过了这个问题，但那样会**丢掉
      // X-Forwarded-For**：跨域 fetch 不带自定义头，后台拿不到访客 IP → 属地/距离全空。
      // 这里在 dev server 内部转发，请求头原样带过去，链路与生产一致。
      {
        name: 'dev-api-proxy-to-cms',
        configureServer(server) {
          const cmsBase = (LOCAL_ENV.PUBLIC_PAYLOAD_URL || process.env.PUBLIC_PAYLOAD_URL || '')
            .trim()
            .replace(/\/+$/, '')
            .replace(/localhost/gi, '127.0.0.1')
          if (!cmsBase) return

          // ⚠️ 不能用 server.middlewares.use('/api', ...) 那种带前缀的写法：
          // connect 的路由匹配会把前缀从 req.url 里剥掉，req.url 变成 '/visitor-info'，
          // 拼出来的目标地址就少了 '/api'。这里用不带前缀的注册 + 自行判断路径。
          server.middlewares.use((req, res, next) => {
            if (!req.url || !req.url.startsWith('/api/')) return next()
            const target = `${cmsBase}${req.url}`
            const proxyReq = http.request(
              target,
              { method: req.method, headers: { ...req.headers, host: new URL(cmsBase).host } },
              (proxyRes) => {
                res.writeHead(proxyRes.statusCode || 200, proxyRes.headers)
                proxyRes.pipe(res)
              },
            )
            proxyReq.on('error', (err) => {
              res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
              res.end(`[dev-api-proxy] 转发到 CMS 失败: ${err.message}`)
            })
            req.pipe(proxyReq)
          })
        },
      },
      // 沙箱环境下，浏览器断开 HTTP / WebSocket 连接时 Node socket 会发出未处理的
      // 'error' 事件（ECONNRESET），导致整个 Astro dev server 进程崩溃退出。
      // 给 dev server 的每个 socket 绑一个 noop error listener，把连接重置降级为静默丢弃。
      {
        name: 'socket-error-swallower',
        configureServer(server) {
          const httpServer = server.httpServer
          if (!httpServer) return
          httpServer.on('connection', (socket) => {
            socket.on('error', () => {
              // 连接被对端重置（浏览器关闭/刷新/网络中断），忽略即可，不要让进程崩溃
            })
          })
          // Vite HMR WebSocket 服务器的 socket 也要兜底
          if (server.ws && server.ws.wsServer) {
            server.ws.wsServer.on('connection', (ws, req) => {
              const socket = req.socket
              if (socket) socket.on('error', () => {})
            })
          }
        },
      },
    ],
  },
})
