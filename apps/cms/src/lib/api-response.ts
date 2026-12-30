/**
 * 后台 API 路由的统一 JSON 响应工具（全站唯一实现）
 *
 * 三种形态，按接口契约选用：
 *  - json(data, status?)     通用成功响应（附带 Cache-Control: no-store，后台数据一律实时）
 *  - err(message, status?)   业务错误 { error: message }（自建的后台/前台接口，前端 api.ts 会读 error 字段）
 *  - errorJson(message, st)  Payload 风格错误 { errors: [{ message }] }（兼容 Payload REST 客户端）
 *
 * 以前每个 route 各自 `const json = ...` / `const errorJson = ...`，行为（尤其 no-store 头）不一致；
 * 统一收口到这里，新路由直接引用即可。
 */
import { NextResponse } from 'next/server'

/** 后台接口统一禁用缓存 */
const NO_STORE = { 'Cache-Control': 'no-store' } as const

/**
 * 通用 JSON 响应
 * @param data   响应体（自动 JSON 序列化）
 * @param status HTTP 状态码，默认 200
 */
export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: NO_STORE })

/**
 * 业务错误响应（{ error: message } 形态）
 * @param message 给用户看的错误文案
 * @param status  HTTP 状态码，默认 400
 */
export const err = (message: string, status = 400) => json({ error: message }, status)

/**
 * Payload 风格错误响应（{ errors: [{ message }] } 形态）
 * @param message 给用户看的错误文案
 * @param status  HTTP 状态码
 */
export const errorJson = (message: string, status: number) =>
  NextResponse.json({ errors: [{ message }] }, { status, headers: NO_STORE })
