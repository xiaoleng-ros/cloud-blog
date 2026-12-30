/**
 * 管理员身份判定的唯一口径（全后台共用）
 *
 * 管理员 = 邮箱命中环境变量 `CMS_ADMIN_EMAILS`（逗号分隔，忽略大小写与首尾空白）。
 * 本博客是单人后台，不引入额外角色表，环境变量即最小可用的管理员判定。
 *
 * 调用方：
 *  - collections/Users.ts：账号集合的 read/update/delete access 控制
 *  - lib/comments-admin-guard.ts：评论写操作（审核/删除/回复）的权限闸门
 * 两处必须共用这一份实现，避免「改了一处漏另一处」导致权限口径漂移。
 */

/** 解析管理员邮箱白名单（模块加载时算一次，与原先两处各自在模块顶层解析的行为一致） */
const CMS_ADMINS: readonly string[] = (process.env.CMS_ADMIN_EMAILS ?? '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean)

/** 管理员邮箱白名单（只读）。用于需要判断「白名单是否为空」的调用方（如评论侧单账号兜底） */
export const adminEmails = CMS_ADMINS

/**
 * 判断邮箱是否为管理员
 * @param email 用户邮箱（可为空）
 * @returns 命中白名单返回 true
 */
export const isCmsAdminEmail = (email?: string | null): boolean => !!email && CMS_ADMINS.includes(email.toLowerCase())
