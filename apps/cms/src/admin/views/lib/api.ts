/** 后台管理视图的 REST 辅助函数
 *
 * 说明：
 * 1. 全部走同源相对路径 /api/*，登录后由 cookie 会话认证
 * 2. 失败时抛出带错误信息的 ApiError，便于视图层根据 status 做差异化提示
 */
import type { CategoryDoc, ListResponse, TermOption } from './types'
// 重新导出类型，供各视图统一从 api 模块引入
export type { ListResponse, TermOption, AdminPost, AdminNote, CategoryDoc } from './types'

/**
 * 带 HTTP 状态码的错误对象
 *
 * 目的：让视图层（如 saveDraft）能识别 401/403 等认证/授权类失败，
 *      给出「登录已过期，请重新登录」这类明确文案，避免用户误以为内容丢失。
 *
 * @param message 展示给用户的错误信息（已尽量从后端 json.errors[0].message 提取）
 * @param status  HTTP 状态码（200 之外才是错误路径）
 * @param isRetryable 调用方可否安全重试（网络抖动类为 true；401/403/4xx 为 false）
 */
export class ApiError extends Error {
  status: number
  isRetryable: boolean

  constructor(message: string, status: number, isRetryable: boolean) {
    // Error 原型链需手动设置，`instanceof ApiError` 才能生效
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.isRetryable = isRetryable
    Object.setPrototypeOf(this, ApiError.prototype)
  }
}

/** 把 ApiError 映射成给用户看的中文提示。
 *  401/403 必须给「重新登录/授权」类明确文案，避免用户误以为数据丢失；
 *  408/5xx 与网络抖动统一提示可重试，不回显原始状态码。
 */
export const describeApiError = (error: unknown): string => {
  if (error instanceof ApiError) {
    if (error.status === 401) return '登录已过期，请重新登录后再操作'
    if (error.status === 403) return '无操作权限，请确认当前账号是否已授权'
    if (error.status === 408) return '操作超时：后台响应过慢。文章可能已被删除，请刷新列表确认真实状态'
    if (error.status === 429) return '操作过于频繁，请稍后重试'
    if (error.status >= 500) return '操作失败，请稍后重试'
    // 其余 4xx（含后端 APIError 抛出的中文业务提示）保留展示
    return error.message
  }
  return '操作失败，请稍后重试'
}

/**
 * 后台管理视图请求的总超时：Supabase 免费档 pooler 抖动时服务端响应可能超过 1 分钟，
 * 浏览器 fetch 默认无超时 —— 删除/保存操作会「停住、什么也干不了」（UI busy 态永久挂起）。
 * 35s 内没响应就按可重试失败处理，让按钮回到可点状态并给出明确提示；
 * 操作是否已在服务端生效未知，刷新列表即可确认真实状态。
 */
export const REQUEST_TIMEOUT_MS = 35_000

/** 基础 JSON 请求（支持 GET/POST/PATCH/PUT/DELETE；带 35s 超时兜底） */
async function request<T>(method: string, url: string, body?: unknown, options?: { cache?: RequestCache }): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: options?.cache,
      signal: controller.signal,
    })
  } catch (error) {
    // AbortError 单独归类为「超时」；其余网络错误（断网/服务重启）也视为可重试
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('请求超时：后台响应过慢，请刷新列表后重试', 408, true)
    }
    throw new ApiError('网络异常，请检查后台服务是否可访问', 0, true)
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const json = (await res.json()) as { errors?: Array<{ message?: string }>; error?: string }
      if (json.errors?.length && json.errors[0]?.message) message = json.errors[0].message
      // 部分后台自建路由（如 /api/admin/third-party）用 { error: string } 返回业务错误
      else if (typeof json.error === 'string' && json.error) message = json.error
    } catch {
      // 忽略响应体解析失败，保留 HTTP 状态码
    }
    // 网络/服务端错误（5xx）视为可重试；4xx（业务/权限）不可重试
    const isRetryable = res.status >= 500
    throw new ApiError(message, res.status, isRetryable)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/**
 * 通用 JSON 请求（视图层所有 JSON 接口统一走这里）
 *
 * 复用统一的 35s 超时、`ApiError` 包装、错误文案提取（`errors[0].message` / `error`）。
 * 文件上传（FormData）、流式返回等特殊请求不走这里，仍由调用方直接用 fetch。
 *
 * @param method HTTP 方法
 * @param url    同源接口路径（如 /api/posts?limit=1）
 * @param body   可选 JSON 请求体（自动序列化并带 Content-Type）
 * @returns 解析后的响应 JSON（204 返回 undefined）
 */
export function apiJson<T = unknown>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  body?: unknown,
  options?: { cache?: RequestCache },
): Promise<T> {
  return request<T>(method, url, body, options)
}

/**
 * 从捕获到的异常里取「给用户看的文案」
 *
 * apiJson 抛出的 ApiError 优先用服务端返回的业务提示（errors[0].message / error）；
 * 只有裸 HTTP 状态码（无业务提示）或非 ApiError 时回落到调用方给的兜底文案。
 *
 * @param error     catch 到的异常
 * @param fallback  没有业务提示时的兜底文案
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && !/^HTTP \d+$/.test(error.message)) return error.message
  return fallback
}

/** 分页拉取列表（带 where 过滤与排序；depth=1 展开关联；trash=true 时结果包含回收站文档） */
export async function listDocs<T>(
  collection: 'posts' | 'notes',
  where: Record<string, unknown>,
  page = 1,
  size = 10,
  sort = '-updatedAt',
  trash = false,
): Promise<ListResponse<T>> {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(size),
    sort,
    depth: '1',
    where: JSON.stringify(where),
  })
  if (trash) query.set('trash', 'true')
  return request<ListResponse<T>>('GET', `/api/${collection}?${query.toString()}`)
}

/** 拉取单个文档（depth=1 展开关联） */
export async function getDoc<T>(collection: 'posts' | 'notes', id: number | string): Promise<T> {
  return request<T>('GET', `/api/${collection}/${id}?depth=1`)
}

/** 新建文档（响应含新文档与 id） */
export async function createDoc<T>(collection: 'posts' | 'notes', data: Record<string, unknown>): Promise<T> {
  return request<T>('POST', `/api/${collection}`, data)
}

/** 更新文档 */
export async function updateDoc<T>(
  collection: 'posts' | 'notes',
  id: number | string,
  data: Record<string, unknown>,
): Promise<T> {
  return request<T>('PATCH', `/api/${collection}/${id}`, data)
}

/** 删除文档 */
export async function deleteDoc(collection: 'posts' | 'notes', id: number | string): Promise<void> {
  await request<unknown>('DELETE', `/api/${collection}/${id}`)
}

/**
 * 移入回收站（软删除）
 *
 * Payload trash 机制：PATCH deletedAt 即标记删除；权限按 delete 校验。
 * 标记后该文档对所有默认查询（前台同步、列表、草稿箱）不可见。
 */
export async function trashDoc(collection: 'posts' | 'notes', id: number | string): Promise<void> {
  await request<unknown>('PATCH', `/api/${collection}/${id}`, { deletedAt: new Date().toISOString() })
}

/** 从回收站恢复：清空 deletedAt。必须带 ?trash=true，否则后端查询排除已删文档导致 404 */
export async function restoreDoc(collection: 'posts' | 'notes', id: number | string): Promise<void> {
  await request<unknown>('PATCH', `/api/${collection}/${id}?trash=true`, { deletedAt: null })
}

/** 彻底删除回收站中的文档（硬删）。同样需要 ?trash=true 定位已删文档 */
export async function deleteTrashedDoc(collection: 'posts' | 'notes', id: number | string): Promise<void> {
  await request<unknown>('DELETE', `/api/${collection}/${id}?trash=true`)
}

/** 拉取分类 / 标签全量列表（用于下拉选择） */
export async function fetchTerms(collection: 'categories' | 'tags'): Promise<TermOption[]> {
  const res = await request<ListResponse<TermOption>>('GET', `/api/${collection}?limit=0&depth=0&sort=createdAt`)
  return res.docs
}

/** 新建分类 / 标签（导入时按名称匹配不到标签则自动补建） */
export async function createTerm(collection: 'categories' | 'tags', name: string): Promise<TermOption> {
  return request<TermOption>('POST', `/api/${collection}`, { name })
}

/** 「可选分类」下拉专用：只列前台可见的节点，按权重排序 */
export async function fetchSelectableCategories(): Promise<TermOption[]> {
  const where = { visible: { not_equals: false } }
  const res = await request<ListResponse<TermOption>>(
    'GET',
    `/api/categories?limit=0&depth=0&sort=sort&where=${encodeURIComponent(JSON.stringify(where))}`,
  )
  return res.docs
}

/** 分类管理树视图：全量拉取（depth=0，parent 为裸 id） */
export async function listCategoryDocs(): Promise<CategoryDoc[]> {
  const res = await request<ListResponse<CategoryDoc>>('GET', '/api/categories?limit=0&depth=0&sort=sort')
  return res.docs
}

/** 新建分类（弹窗提交，字段见 Collections/Categories.ts） */
export async function createCategory(data: Record<string, unknown>): Promise<CategoryDoc> {
  return request<CategoryDoc>('POST', '/api/categories', data)
}

/** 更新分类 */
export async function updateCategory(id: number, data: Record<string, unknown>): Promise<CategoryDoc> {
  return request<CategoryDoc>('PATCH', `/api/categories/${id}`, data)
}

/** 删除分类（被引用 / 有子分类时后端 beforeDelete 会抛可读错误） */
export async function deleteCategory(id: number): Promise<void> {
  await request<unknown>('DELETE', `/api/categories/${id}`)
}

/** 更新标签（标签管理页改名） */
export async function updateTag(id: number, data: Record<string, unknown>): Promise<TermOption> {
  return request<TermOption>('PATCH', `/api/tags/${id}`, data)
}

/** 删除标签。hasMany 关联存在中间表（ON DELETE cascade），删除后自动从文章/随笔上移除 */
export async function deleteTag(id: number): Promise<void> {
  await request<unknown>('DELETE', `/api/tags/${id}`)
}

/** 统计每个标签被多少文章/随笔引用（标签管理「关联文章」列） */
export async function fetchTagUsage(): Promise<Record<number, number>> {
  const [posts, notes] = await Promise.all([
    request<ListResponse<{ tags?: Array<{ id: number } | number> | { id: number } | number | null }>>(
      'GET',
      '/api/posts?limit=0&depth=0&select[tags]=1',
    ),
    request<ListResponse<{ tags?: Array<{ id: number } | number> | { id: number } | number | null }>>(
      'GET',
      '/api/notes?limit=0&depth=0&select[tags]=1',
    ),
  ])
  const usage: Record<number, number> = {}
  for (const docs of [posts.docs, notes.docs]) {
    for (const d of docs) {
      for (const id of idsOf(d.tags)) usage[id] = (usage[id] ?? 0) + 1
    }
  }
  return usage
}

/**
 * 规范化关系字段为 id 数组
 *
 * 兼容三种形态：
 *   1. 数组（hasMany 关系，含展开对象或裸 id）
 *   2. 单个对象 `{ id, name }`（单选关系 depth=1）
 *   3. 裸 id（单选关系 depth=0）
 */
export function idsOf(refs?: Array<{ id: number } | number> | { id: number } | number | null): number[] {
  if (!refs) return []
  if (Array.isArray(refs)) {
    return refs.map((r) => (typeof r === 'object' ? Number(r.id) : Number(r)))
  }
  if (typeof refs === 'object') return [Number(refs.id)]
  return [Number(refs)]
}
/** 读取全局配置单例（globals 的 REST 前缀是 /api/globals，与集合不同） */
export async function fetchGlobal<T>(slug: string): Promise<T> {
  return request<T>('GET', `/api/globals/${slug}`)
}

/**
 * 保存全局配置单例
 * 注意：Payload 3 的 globals REST 更新端点是 POST /（见 payload/dist/globals/endpoints/index.js），
 * 不存在 PATCH/PUT 路由，发 PATCH 会被 handleEndpoints 返回 404 Route not found。
 * 且该端点把文档包在 { message, result } 里返回（与 GET 直接返回文档不同），
 * 这里统一解包成文档本体，避免调用方拿不到 updatedAt 而误判并发冲突。
 */
export async function updateGlobal<T>(slug: string, data: Record<string, unknown>): Promise<T> {
  const res = await request<{ message?: string; result?: T } | T>('POST', `/api/globals/${slug}`, data)
  if (res && typeof res === 'object' && 'result' in res) return (res as { result: T }).result
  return res as T
}

/* ---------------- 评论管理（转调进程内 Waline，见 src/app/api/comments） ---------------- */

/** 后台评论状态筛选：待审 / 已通过 / 垃圾 / 全部 */
export type CommentFilter = 'waiting' | 'approved' | 'spam' | 'all'

/** 评论行（服务端已归一化，text 是原始文本非 HTML）；根评论带回复树 */
export interface CommentRow {
  id: number
  nick: string
  mail: string
  link: string
  url: string
  text: string
  /** 评论里的配图地址（服务端从 HTML / markdown 提取，只含 http(s) 与站内路径） */
  images: string[]
  status: string
  like: number
  createdAt: string | null
  addr: string
  browser: string
  os: string
  avatar: string
  parentId: number | null
  rootId: number | null
  replies: CommentRow[]
  /** 后代总数（不是本页条数） */
  replyCount: number
}

export interface CommentListResult {
  rows: CommentRow[]
  page: number
  totalPages: number
  pageSize: number
  /** 命中线程数（分页单位是线程） */
  total: number
  waitingCount: number
  spamCount: number
  /** 评论挂靠的 url → 文章标题；缺失时前端回退显示裸路径 */
  posts: Record<string, string>
}

export interface CommentListQuery {
  filter: CommentFilter
  page: number
  pageSize: number
  keyword?: string
  /** YYYY-MM-DD，两端都可留空 */
  from?: string
  to?: string
}

/** 拉取评论列表（仅文章评论；分页 + 状态筛选 + 关键词 + 日期范围） */
export async function listComments(query: CommentListQuery): Promise<CommentListResult> {
  const params = new URLSearchParams({
    status: query.filter,
    page: String(query.page),
    pageSize: String(query.pageSize),
  })
  if (query.keyword) params.set('keyword', query.keyword)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  return request<CommentListResult>('GET', `/api/comments?${params.toString()}`)
}

/** 单条改状态：approved 上线 / spam 收进垃圾 / waiting 退回待审 */
export async function setCommentStatus(id: number, status: 'approved' | 'spam' | 'waiting'): Promise<void> {
  await request<unknown>('PUT', `/api/comments/${id}`, { status })
}

/** 单条彻底删除 */
export async function deleteComment(id: number): Promise<void> {
  await request<unknown>('DELETE', `/api/comments/${id}`)
}

/**
 * 以站长身份回复一条评论（署名取站点设置的「作者」）。
 *
 * url 必须是这条评论原有的 url，原样传回：Waline 靠它把回复挂到同一篇文章上，
 * 传错就等于回复挂到了不存在的页面。
 */
export async function replyComment(id: number, content: string, url: string): Promise<{ id: number; status: string }> {
  return request<{ ok: boolean; id: number; status: string }>('POST', `/api/comments/${id}/reply`, { content, url })
}

/* ---------------- 图片管理（Media 集合） ---------------- */

/** 图片文档（归一化后的视图层结构） */
export interface MediaDoc {
  id: number
  filename?: string | null
  url?: string | null
  thumbnailURL?: string | null
  mimeType?: string | null
  filesize?: number | null
  width?: number | null
  height?: number | null
  alt?: string | null
  createdAt: string
  updatedAt: string
}

/** 图片列表分页结果 */
export interface MediaListResult {
  docs: MediaDoc[]
  totalDocs: number
  totalPages: number
  page: number
  limit: number
}

/** 分页拉取图片列表 */
export async function listMedia(page = 1, size = 20, sort = '-createdAt', keyword?: string): Promise<MediaListResult> {
  const and: Record<string, unknown>[] = []
  if (keyword) and.push({ filename: { like: keyword } })
  const query = new URLSearchParams({
    page: String(page),
    limit: String(size),
    sort,
    depth: '0',
    where: and.length ? JSON.stringify({ and }) : JSON.stringify({}),
  })
  return request<MediaListResult>('GET', `/api/media?${query.toString()}`)
}

/** 更新图片 alt 文本 */
export async function updateMedia(id: number, data: Record<string, unknown>): Promise<MediaDoc> {
  return request<MediaDoc>('PATCH', `/api/media/${id}`, data)
}

/** 删除图片 */
export async function deleteMedia(id: number): Promise<void> {
  await request<unknown>('DELETE', `/api/media/${id}`)
}

/** 批量删除图片（逐个串行删除，避免压垮后端） */
export async function deleteMediaBatch(
  ids: number[],
  onProgress?: (current: number, total: number) => void,
): Promise<{ ok: number; fail: number }> {
  let ok = 0
  let fail = 0
  for (let i = 0; i < ids.length; i++) {
    onProgress?.(i + 1, ids.length)
    try {
      await deleteMedia(ids[i])
      ok++
    } catch {
      fail++
    }
  }
  return { ok, fail }
}
