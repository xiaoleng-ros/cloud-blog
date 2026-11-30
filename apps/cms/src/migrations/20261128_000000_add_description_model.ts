import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * 文章（posts）与随笔（notes）新增「摘要生成模型」(description_model) 字段。
 *
 * 背景：发布/存草稿弹窗的星星按钮会调模型一键生成标题与摘要，此前后端只把摘要文本
 * 写回表单，完全没有记录「用了哪个模型」。前台摘要卡片要在右下角展示该署名，
 * 必须把模型名随摘要一起落库。
 *
 * 纯加列，不动既有数据；历史行该列为 NULL，前台按「无署名」处理（手写摘要也不署名）。
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "description_model" varchar;`)
  await db.execute(sql`
   ALTER TABLE "notes" ADD COLUMN IF NOT EXISTS "description_model" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "posts" DROP COLUMN IF EXISTS "description_model";`)
  await db.execute(sql`
   ALTER TABLE "notes" DROP COLUMN IF EXISTS "description_model";`)
}
