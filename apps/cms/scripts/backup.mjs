#!/usr/bin/env node
/**
 * 全量备份：Supabase Postgres（public schema 全部表）+ 对象存储里的媒体文件，
 * 打成一个 JSON 包（gzip），可选用 BACKUP_PASSPHRASE 做 AES-256-GCM 加密。
 *
 * 为什么需要它：
 *   项目所有内容（文章、评论、站点设置、AI 模型配置…）只在东京 Supabase 一份，
 *   Supabase 免费层没有 PITR / 自动备份；媒体文件也只在 Supabase Storage 一份。
 *   误删、误改、账号异常都不可逆。这个脚本是唯一的"保险"。
 *
 * 用法（仓库根目录或 apps/cms 下均可）：
 *   node apps/cms/scripts/backup.mjs                     # 本地导出到 apps/cms/.backup/（明文，已 gitignore）
 *   node apps/cms/scripts/backup.mjs --encrypt           # 用 BACKUP_PASSPHRASE 加密（CI 必须）
 *   node apps/cms/scripts/backup.mjs --no-media          # 只要数据库，不拉媒体文件
 *   node apps/cms/scripts/backup.mjs --out <dir>         # 指定输出目录
 *   node apps/cms/scripts/backup.mjs --decrypt <file>    # 解密（输出同名 .json 到同目录或 --out）
 *
 * 环境变量解析顺序：真实进程环境 > apps/cms/.env.local > apps/cms/.env。
 *   CI 里全部由 GitHub Secrets 注入；本机直接跑会自动读 .env / .env.local（与 dev 同库）。
 *
 * ⚠️ 明文包含用户密码哈希、评论 IP 等敏感数据：本地跑完记得删，或始终加 --encrypt。
 * 仓库是公开的 —— GitHub Actions 的 artifact 对所有人可见，所以 CI 里**必须**加密。
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'

const here = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(here, '..')

// ── 1. 环境变量：进程环境优先，其次 .env，最后 .env.local（覆盖前者） ──────────
const PROVIDED_BY_PROCESS = new Set(Object.keys(process.env))

function loadEnvFile(file) {
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!m) continue
    const key = m[1]
    if (PROVIDED_BY_PROCESS.has(key)) continue
    let value = m[2].trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    process.env[key] = value
  }
}
loadEnvFile(path.join(APP_ROOT, '.env'))
loadEnvFile(path.join(APP_ROOT, '.env.local'))

// ── 2. 参数解析 ───────────────────────────────────────────────────────────────
const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const option = (name) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
const decryptTarget = option('--decrypt')
const outDir = path.resolve(option('--out') || path.join(APP_ROOT, '.backup'))
const encrypt = flag('--encrypt') || Boolean(process.env.BACKUP_REQUIRE_ENCRYPT)
const withMedia = !flag('--no-media')

const MAGIC = Buffer.from('CBBACKUP1\n', 'ascii')
const SCRYPT_OPTS = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

function encryptBuffer(plain, passphrase) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scryptSync(passphrase, salt, 32, SCRYPT_OPTS)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body])
}

function decryptBuffer(packed, passphrase) {
  if (!packed.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('不是本脚本生成的加密备份（文件头不匹配）')
  }
  const salt = packed.subarray(MAGIC.length, MAGIC.length + 16)
  const iv = packed.subarray(MAGIC.length + 16, MAGIC.length + 28)
  const tag = packed.subarray(MAGIC.length + 28, MAGIC.length + 44)
  const body = packed.subarray(MAGIC.length + 44)
  const key = scryptSync(passphrase, salt, 32, SCRYPT_OPTS)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()])
}

// ── 3. 解密模式 ───────────────────────────────────────────────────────────────
if (decryptTarget) {
  const passphrase = process.env.BACKUP_PASSPHRASE
  if (!passphrase) throw new Error('解密需要 BACKUP_PASSPHRASE 环境变量')
  const inputPath = path.resolve(decryptTarget)
  let plain
  try {
    plain = gunzipSync(decryptBuffer(readFileSync(inputPath), passphrase))
  } catch (err) {
    throw new Error(`解密失败：口令错误或备份文件损坏（${err?.message || err}）`)
  }
  const targetDir = option('--out') ? outDir : path.dirname(inputPath)
  // cloud-blog-backup-<时间>.json.gz.enc → cloud-blog-backup-<时间>.json
  const base = path
    .basename(inputPath)
    .replace(/\.enc$/, '')
    .replace(/\.json\.gz$/, '')
  if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true })
  const target = path.join(targetDir, `${base}.json`)
  writeFileSync(target, plain)
  console.log(`[decrypt] 已解密 → ${target}（${(plain.length / 1024 / 1024).toFixed(2)} MB）`)
  process.exit(0)
}

// ── 4. TLS：与 src/lib/pg-tls.ts 同一套规则（连接串剔除 ssl 参数 + 显式 ca） ──
//     这里为了保持备份脚本零构建依赖，没有直接 import TS 模块；改 pg-tls 规则时需同步这里。
function cleanConnectionString(raw) {
  const url = new URL(raw)
  for (const key of [...url.searchParams.keys()]) {
    if (/^ssl/i.test(key) || key === 'uselibpqcompat') url.searchParams.delete(key)
  }
  return url.toString()
}

function buildSsl(rawUrl) {
  if (process.env.PG_SSL_INSECURE === '1') return { rejectUnauthorized: false }
  const host = new URL(rawUrl).hostname
  if (host === '127.0.0.1' || host === 'localhost' || host === '::1') return false
  const caFile = process.env.SUPABASE_CA_FILE || path.join(APP_ROOT, 'certs', 'supabase-ca.pem')
  const ca = existsSync(caFile) ? readFileSync(caFile, 'utf8') : null
  return ca
    ? { rejectUnauthorized: true, ca: [...tls.rootCertificates, ca] }
    : { rejectUnauthorized: true, ca: tls.rootCertificates }
}

// ── 5. 数据库全量导出 ─────────────────────────────────────────────────────────
async function dumpDatabase() {
  const rawUrl = process.env.POSTGRES_URL
  if (!rawUrl) throw new Error('缺少 POSTGRES_URL（GitHub Secrets 或 apps/cms/.env.local）')
  const pg = (await import('pg')).default
  const client = new pg.Client({
    connectionString: cleanConnectionString(rawUrl),
    ssl: buildSsl(rawUrl),
    connectionTimeoutMillis: 20_000,
  })
  await client.connect()
  try {
    const { rows: tableRows } = await client.query(
      `select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
        order by table_name`,
    )
    const tables = {}
    for (const { table_name: name } of tableRows) {
      const identifier = `"public"."${String(name).replace(/"/g, '""')}"`
      const { rows } = await client.query(`select * from ${identifier}`)
      tables[name] = rows
    }
    return tables
  } finally {
    await client.end().catch(() => {})
  }
}

// ── 6. 对象存储媒体（Supabase Storage 的 S3 接口） ─────────────────────────────
async function dumpMedia() {
  const accessKeyId = process.env.SUPABASE_S3_ACCESS_KEY_ID
  const secretAccessKey = process.env.SUPABASE_S3_SECRET_ACCESS_KEY
  const bucket = process.env.SUPABASE_BUCKET
  const ref = process.env.SUPABASE_PROJECT_REF || ''
  const endpoint = process.env.SUPABASE_S3_ENDPOINT || (ref ? `https://${ref}.supabase.co/storage/v1/s3` : '')
  if (!accessKeyId || !secretAccessKey || !bucket || !endpoint) {
    return { skipped: true, reason: 'SUPABASE_S3_* / SUPABASE_BUCKET 未配齐', objects: [], failures: [] }
  }
  const { S3Client, ListObjectsV2Command, GetObjectCommand } = await import('@aws-sdk/client-s3')
  const s3 = new S3Client({
    endpoint,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  })
  const listed = []
  let token
  for (let page = 0; page < 200; page++) {
    const res = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token, MaxKeys: 1000 }))
    for (const o of res.Contents || [])
      listed.push({ key: o.Key, size: o.Size ?? 0, etag: o.ETag, lastModified: o.LastModified })
    token = res.IsTruncated ? res.NextContinuationToken : undefined
    if (!token) break
  }
  const objects = []
  const failures = []
  for (const item of listed) {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: item.key }))
      const bytes = Buffer.from(await res.Body.transformToByteArray())
      objects.push({
        key: item.key,
        size: bytes.length,
        etag: item.etag,
        lastModified: item.lastModified ? new Date(item.lastModified).toISOString() : null,
        base64: bytes.toString('base64'),
      })
    } catch (err) {
      failures.push({ key: item.key, error: err?.message || String(err) })
    }
  }
  return { bucket, totalListed: listed.length, objects, failures }
}

// ── 7. 主流程 ─────────────────────────────────────────────────────────────────
const startedAt = Date.now()
console.log('[backup] 读取数据库…')
const tables = await dumpDatabase()
const tableCounts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]))
console.log(
  `[backup] 数据库：${Object.keys(tables).length} 张表，共 ${Object.values(tableCounts).reduce((a, b) => a + b, 0)} 行`,
)

let media = { skipped: true, reason: '--no-media', objects: [], failures: [] }
if (withMedia) {
  console.log('[backup] 读取对象存储媒体…')
  media = await dumpMedia()
  if (media.skipped) {
    console.warn(`[backup] 跳过媒体：${media.reason}`)
  } else {
    console.log(
      `[backup] 媒体：${media.objects.length}/${media.totalListed} 个对象，` +
        `${(media.objects.reduce((a, o) => a + o.size, 0) / 1024 / 1024).toFixed(2)} MB` +
        (media.failures.length ? `，失败 ${media.failures.length} 个` : ''),
    )
  }
}

const createdAt = new Date().toISOString()
const bundle = {
  meta: {
    format: 'cloud-blog-backup',
    version: 1,
    createdAt,
    tableCounts,
    media: media.skipped
      ? { skipped: true, reason: media.reason }
      : {
          bucket: media.bucket,
          listed: media.totalListed,
          saved: media.objects.length,
          failures: media.failures.length,
        },
  },
  tables,
  media: media.objects,
}

const json = Buffer.from(JSON.stringify(bundle), 'utf8')
const gz = gzipSync(json, { level: 9 })
const stamp = createdAt.replace(/[-:T]/g, '').slice(0, 14) // YYYYMMDDHHmmss（第 15 位是毫秒前的小数点）
let fileName = `cloud-blog-backup-${stamp}.json.gz`
let payload = gz

if (encrypt) {
  const passphrase = process.env.BACKUP_PASSPHRASE
  if (!passphrase || passphrase.length < 12) {
    throw new Error('--encrypt 需要 BACKUP_PASSPHRASE（至少 12 位）；CI 请先在 GitHub Secrets 配置')
  }
  payload = encryptBuffer(gz, passphrase)
  fileName += '.enc'
}

if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })
const target = path.join(outDir, fileName)
writeFileSync(target, payload)

console.log(
  `[backup] 完成 → ${target}（${(payload.length / 1024 / 1024).toFixed(2)} MB` +
    `${encrypt ? '，已 AES-256-GCM 加密' : '，⚠️ 明文，含敏感数据请妥善处理'}），耗时 ${((Date.now() - startedAt) / 1000).toFixed(1)}s`,
)
console.log(`[backup] 表行数：${JSON.stringify(tableCounts)}`)
