import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * 新增统计分析配置 global（analytics）。
 * 单例表存放 items 数组（统计平台 / 站点 ID / 自定义代码 / 开关），列类型为 jsonb。
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "analytics" (
      "id" serial PRIMARY KEY NOT NULL,
      "items" jsonb DEFAULT '[]'::jsonb,
      "updated_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone
    );`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS "analytics" CASCADE;`)
}
