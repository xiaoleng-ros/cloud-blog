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

/** 等 CMS 不只「端口通」，而是「/api/posts 真能返回 JSON」 */
async function waitCmsReady() {
  const deadline = Date.now() + CMS_READY_TIMEOUT_MS
  let attempt = 0
  while (Date.now() < deadline) {
    if (exiting) return false
    attempt += 1
    try {
      const res = await fetch(`${CMS_BASE}/api/posts?depth=0&limit=1`, {
        signal: AbortSignal.timeout(30_000),
      })
      if (res.ok) {
        const data = await res.json()
        if (typeof data?.totalDocs === 'number') {
          console.log(`\n[dev-all] 后台已就绪（/api/posts 返回 ${data.totalDocs} 篇），开始启动 blog…\n`)
          return true
        }
      }
    } catch {
      // 端口未就绪 / Payload 仍在初始化：继续等
    }
    if (attempt % 5 === 0) {
      console.log(
        `[dev-all] 仍在等待后台就绪（已等 ${Math.round((Date.now() - (deadline - CMS_READY_TIMEOUT_MS)) / 1000)}s）…`,
      )
    }
    await wait(2000)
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
