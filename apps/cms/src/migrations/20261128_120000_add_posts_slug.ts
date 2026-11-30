import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * 文章（posts）新增「URL 标识」slug 字段。
 *
 * 背景：文章路径末段原来只能用数字 ID（/posts/daily/46），不可读也不利于 SEO。
 * 改为 /posts/{分类标识}/{英文 slug}，slug 由作者显式填写（或 AI 辅助生成英文短语），
 * 留空时前台仍回退数字 ID，保证老文章不会因为缺元信息而 404。
 *
 * 纯加列 + 普通索引，不动既有数据；历史行 slug 为 NULL，前台按「用 ID」处理。
 * 唯一性由应用层保证（同分类下不重复），这里不加唯一约束：
 * 不同分类允许同名 slug，且留空的多行都会是 NULL，唯一索引会互相冲突。
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "slug" varchar;`)
  await db.execute(sql`
   CREATE INDEX IF NOT EXISTS "posts_slug_idx" ON "posts" USING btree ("slug");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "posts_slug_idx";`)
  await db.execute(sql`
   ALTER TABLE "posts" DROP COLUMN IF EXISTS "slug";`)
}
