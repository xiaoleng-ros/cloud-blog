#!/usr/bin/env node
/**
 * 一键启动完整开发环境：先 CMS，等它真正能返回数据，再起 blog。
 *
 *   npm run dev:all
 *
 * 为什么需要这个顺序（实测多次踩坑）：
 *   1) `next dev` 打印 "Ready" 之后，Payload 还要初始化 + Turbopack 冷编译，
 *      首个 `/api/posts` 请求可能要等 1~2 分钟；
 *   2) blog 的 loader 在 dev 启动后 20s 内的请求超时被压到 5s（见 payload-api.ts 的
 *      DEV_FIRST_PAINT_MS），抢跑必然超时 → 回退「0 篇」假数据；
 *   3) 虽然 loader 有 5s 轮询会在后台恢复后切回真实数据，但首屏那段时间是空白的，
 *      而且轮询遇到连续失败还会退避 15s，体感就是「数据没了」。
 *   本脚本把「CMS 能返回数据」变成 blog 启动的前置条件，避免这个空窗。
 *
 * 退出/Ctrl+C 时连同两个子进程树一起收干净（Windows 上杀 npm 包装不会带上 next/astro）。
 */
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const IS_WIN = process.platform === 'win32'
const CMS_BASE = (process.env.PUBLIC_PAYLOAD_URL ?? 'http://127.0.0.1:9527').replace(/localhost/gi, '127.0.0.1')
const CMS_READY_TIMEOUT_MS = 240_000

const children = []
let exiting = false

/** 收掉整棵子进程树：Windows 上 taskkill /T 才能带上孙进程 */
const killTree = (child) => {
  if (!child || child.exitCode !== null) return
  try {
    if (IS_WIN) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGTERM')
  } catch {
    // 忽略：进程可能已退出
  }
}

const killAll = () => {
  if (exiting) return
  exiting = true
  for (const child of children) killTree(child)
}

process.on('SIGINT', () => {
  killAll()
  process.exit(130)
})
process.on('SIGTERM', () => {
  killAll()
  process.exit(143)
})

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** 纯 TCP 探测端口是否开始监听（不发 HTTP 请求，避免 Next 未就绪时堆积无效请求） */
import net from 'node:net'
function isPortOpen(url) {
  return new Promise((resolve) => {
    const u = new URL(url)
    const s = net.connect({ host: u.hostname, port: Number(u.port || 80) }, () => {
      s.destroy()
      resolve(true)
    })
    const done = () => {
      s.removeAllListeners('error')
      s.destroy()
      resolve(false)
    }
    s.on('error', done)
    s.setTimeout(1500, done)
  })
}

/** 等 CMS 不只「端口通」，而是「/api/posts 真能返回 JSON」 */
async function waitCmsReady() {
  const deadline = Date.now() + CMS_READY_TIMEOUT_MS
  const startedAt = Date.now()
  let attempt = 0
  let portReported = false
  while (Date.now() < deadline) {
    if (exiting) return false
    if (!portReported) {
      if (await isPortOpen(CMS_BASE)) {
        portReported = true
        console.log(`\n[dev-all] 9527 端口已开始监听（${Math.round((Date.now() - startedAt) / 1000)}s），等待 Payload 初始化与路由编译…\n`)
      } else {
        await wait(500)
        continue
      }
    }
    attempt += 1
    try {
      const res = await fetch(`${CMS_BASE}/api/posts?depth=0&limit=1`, {
        // 单次探测超时收紧到 20s：长超时请求在 Next 路由编译期间堆积，反而拖慢首次就绪
        signal: AbortSignal.timeout(20_000),
      })
      if (res.ok) {
        const data = await res.json()
        if (typeof data?.totalDocs === 'number') {
          console.log(
            `\n[dev-all] 后台已就绪（/api/posts 返回 ${data.totalDocs} 篇，共耗时 ${Math.round((Date.now() - startedAt) / 1000)}s），开始启动 blog…\n`,
          )
          return true
        }
      }
    } catch {
      // 端口未就绪 / Payload 仍在初始化：继续等
    }
    if (attempt % 5 === 0) {
      console.log(`[dev-all] 仍在等待后台就绪（已等 ${Math.round((Date.now() - startedAt) / 1000)}s）…`)
    }
    await wait(1500)
  }
  return false
}

// 1) 先起 CMS
console.log('[dev-all] 启动 CMS（apps/cms）…')
const cms = spawn('npm', ['run', 'dev:cms'], { cwd: ROOT, stdio: 'inherit', shell: IS_WIN })
children.push(cms)
cms.on('exit', (code) => {
  if (!exiting) {
    console.log(`\n[dev-all] CMS 退出（code=${code}），一并停止 blog。`)
    killAll()
    process.exit(code ?? 1)
  }
})

// 2) 等 CMS 真能返回数据，再起 blog
void (async () => {
  const ready = await waitCmsReady()
  if (!ready) {
    console.log('\n[dev-all] 等待后台就绪超时。blog 仍会启动，但首屏可能拿不到数据；')
    console.log('[dev-all] 后台恢复后 loader 的轮询会自动补上，也可稍后手动刷新页面。\n')
  }
  if (exiting) return

  console.log('[dev-all] 启动 blog（apps/blog）…')
  const blog = spawn('npm', ['run', 'dev:blog'], { cwd: ROOT, stdio: 'inherit', shell: IS_WIN })
  children.push(blog)
  blog.on('exit', (code) => {
    if (!exiting) {
      console.log(`\n[dev-all] blog 退出（code=${code}），一并停止 CMS。`)
      killAll()
      process.exit(code ?? 1)
    }
  })
})()
