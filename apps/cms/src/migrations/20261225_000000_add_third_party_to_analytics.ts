import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * 给统计分析配置表 analytics 增加 third_party jsonb 列：
 * 存放百度统计 OpenAPI 凭据、SMTP、文件存储覆盖参数与 hCaptcha 配置。
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "analytics" ADD COLUMN IF NOT EXISTS "third_party" jsonb DEFAULT '{}'::jsonb;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "analytics" DROP COLUMN IF EXISTS "third_party";`)
}
