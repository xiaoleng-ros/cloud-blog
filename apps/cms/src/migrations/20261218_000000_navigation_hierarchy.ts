import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * 迁移：导航管理从旧的 topNav / morePanel 两套平铺数组，升级为统一的一/二级
 * navItems 层级数组（key + parentKey 表达父子关系）。
 *
 * 结构变化（与 payload-generated-schema.ts 对齐）：
 * 1. 新增 enum_navigation_nav_items_level / enum_navigation_nav_items_node_type
 * 2. 新建 navigation_nav_items 子表（含 _order / _parent_id / 外键 / 索引）
 * 3. 把旧 navigation_top_nav 迁为一级直链、旧 navigation_more_panel 迁为「更多」
 *    一级分组下的二级子项；过滤已下线的 /stats 入口；旧数据为空时保持为空
 *    （不自动灌默认值 —— 离线默认兜底在前台渲染层，后台清空仍应保持为空）。
 * 4. 删除旧子表与可能残留的旧列。
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_navigation_nav_items_level" AS ENUM('primary', 'secondary');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE "public"."enum_navigation_nav_items_node_type" AS ENUM('page', 'external', 'group');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS "navigation_nav_items" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "key" varchar NOT NULL,
      "label" varchar NOT NULL,
      "level" "enum_navigation_nav_items_level" DEFAULT 'primary' NOT NULL,
      "node_type" "enum_navigation_nav_items_node_type" DEFAULT 'page' NOT NULL,
      "href" varchar,
      "parent_key" varchar,
      "icon" varchar,
      "sort" numeric DEFAULT 0,
      "visible" boolean DEFAULT true
    );

    DO $$ BEGIN
      ALTER TABLE "navigation_nav_items"
        ADD CONSTRAINT "navigation_nav_items_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "navigation_nav_items_order_idx"
      ON "navigation_nav_items" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "navigation_nav_items_parent_id_idx"
      ON "navigation_nav_items" USING btree ("_parent_id");

    -- 迁移旧数据：仅当新表为空且旧表存在时执行（防止开发环境 push 后重复灌入）。
    DO $$
    DECLARE
      v_empty boolean;
    BEGIN
      SELECT NOT EXISTS (SELECT 1 FROM "navigation_nav_items") INTO v_empty;

      IF v_empty AND to_regclass('public.navigation_top_nav') IS NOT NULL THEN
        INSERT INTO "navigation_nav_items" (
          "_order", "_parent_id", "id", "key", "label", "level", "node_type",
          "href", "parent_key", "icon", "sort", "visible"
        )
        SELECT
          (row_number() OVER (PARTITION BY t."_parent_id" ORDER BY t."_order", t."id") - 1)::int,
          t."_parent_id",
          md5('legacy-top-' || t."_parent_id"::text || '-' || COALESCE(t."id", '') || '-' || COALESCE(t."_order"::text, ''))::varchar,
          'legacy-top-' || t."_parent_id"::text || '-' || row_number() OVER (PARTITION BY t."_parent_id" ORDER BY t."_order", t."id")::text,
          t."label",
          'primary',
          CASE
            WHEN t."href" ~* '^[a-z][a-z0-9+.-]*:' OR t."href" LIKE '//%' THEN 'external'
            ELSE 'page'
          END::"enum_navigation_nav_items_node_type",
          t."href",
          NULL,
          NULL,
          COALESCE(t."sort", 0),
          COALESCE(t."visible", true)
        FROM "navigation_top_nav" t
        JOIN "navigation" n ON n."id" = t."_parent_id"
        WHERE t."label" IS NOT NULL AND btrim(t."label") <> ''
          AND t."href" IS NOT NULL AND btrim(t."href") <> ''
          AND btrim(t."href") !~* '^/stats/?$';
      END IF;

      IF v_empty AND to_regclass('public.navigation_more_panel') IS NOT NULL THEN
        -- 旧「更多」面板没有父分组概念，统一升为一级分组「更多」。
        INSERT INTO "navigation_nav_items" (
          "_order", "_parent_id", "id", "key", "label", "level", "node_type",
          "href", "parent_key", "icon", "sort", "visible"
        )
        SELECT
          (COALESCE((
            SELECT MAX(mi."_order") FROM "navigation_nav_items" mi
            WHERE mi."_parent_id" = n."id"
          ), -1) + 1)::int,
          n."id",
          md5('legacy-more-group-' || n."id"::text)::varchar,
          'legacy-more-' || n."id"::text,
          '更多',
          'primary',
          'group',
          NULL,
          NULL,
          'compass',
          COALESCE((
            SELECT MAX(mi."sort") FROM "navigation_nav_items" mi
            WHERE mi."_parent_id" = n."id" AND mi."level" = 'primary'
          ), -1) + 1,
          true
        FROM "navigation" n
        WHERE EXISTS (
          SELECT 1 FROM "navigation_more_panel" mp
          WHERE mp."_parent_id" = n."id"
            AND mp."label" IS NOT NULL AND btrim(mp."label") <> ''
            AND mp."href" IS NOT NULL AND btrim(mp."href") <> ''
            AND btrim(mp."href") !~* '^/stats/?$'
        )
        AND NOT EXISTS (
          SELECT 1 FROM "navigation_nav_items" x
          WHERE x."_parent_id" = n."id" AND x."key" = 'legacy-more-' || n."id"::text
        );

        INSERT INTO "navigation_nav_items" (
          "_order", "_parent_id", "id", "key", "label", "level", "node_type",
          "href", "parent_key", "icon", "sort", "visible"
        )
        SELECT
          (COALESCE((
            SELECT MAX(mi."_order") FROM "navigation_nav_items" mi
            WHERE mi."_parent_id" = mp."_parent_id"
          ), -1) + row_number() OVER (PARTITION BY mp."_parent_id" ORDER BY mp."_order", mp."id"))::int,
          mp."_parent_id",
          md5('legacy-more-' || mp."_parent_id"::text || '-' || COALESCE(mp."id", '') || '-' || COALESCE(mp."_order"::text, ''))::varchar,
          'legacy-more-' || mp."_parent_id"::text || '-' || row_number() OVER (PARTITION BY mp."_parent_id" ORDER BY mp."_order", mp."id")::text,
          mp."label",
          'secondary',
          CASE
            WHEN COALESCE(mp."external", false)
              OR mp."href" ~* '^[a-z][a-z0-9+.-]*:'
              OR mp."href" LIKE '//%' THEN 'external'
            ELSE 'page'
          END::"enum_navigation_nav_items_node_type",
          mp."href",
          'legacy-more-' || mp."_parent_id"::text,
          mp."icon",
          COALESCE(mp."sort", 0),
          COALESCE(mp."visible", true)
        FROM "navigation_more_panel" mp
        WHERE mp."label" IS NOT NULL AND btrim(mp."label") <> ''
          AND mp."href" IS NOT NULL AND btrim(mp."href") <> ''
          AND btrim(mp."href") !~* '^/stats/?$';
      END IF;
    END $$;

    DROP TABLE IF EXISTS "navigation_top_nav" CASCADE;
    DROP TABLE IF EXISTS "navigation_more_panel" CASCADE;
    ALTER TABLE "navigation" DROP COLUMN IF EXISTS "nav_items";
    ALTER TABLE "navigation" DROP COLUMN IF EXISTS "top_nav";
    ALTER TABLE "navigation" DROP COLUMN IF EXISTS "more_panel";
  `)
}

/**
 * 回滚：恢复旧 topNav / morePanel 两张子表并尽力把新层级数据搬回
 * （一级分组无旧字段可承载，丢弃；一级直链回 top_nav，二级子项回 more_panel）。
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "navigation_top_nav" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label" varchar NOT NULL,
      "href" varchar NOT NULL,
      "sort" numeric DEFAULT 0,
      "visible" boolean DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS "navigation_more_panel" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label" varchar NOT NULL,
      "href" varchar NOT NULL,
      "icon" varchar,
      "external" boolean DEFAULT false,
      "sort" numeric DEFAULT 0,
      "visible" boolean DEFAULT true
    );

    DO $$ BEGIN
      ALTER TABLE "navigation_top_nav"
        ADD CONSTRAINT "navigation_top_nav_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      ALTER TABLE "navigation_more_panel"
        ADD CONSTRAINT "navigation_more_panel_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE INDEX IF NOT EXISTS "navigation_top_nav_order_idx"
      ON "navigation_top_nav" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "navigation_top_nav_parent_id_idx"
      ON "navigation_top_nav" USING btree ("_parent_id");
    CREATE INDEX IF NOT EXISTS "navigation_more_panel_order_idx"
      ON "navigation_more_panel" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "navigation_more_panel_parent_id_idx"
      ON "navigation_more_panel" USING btree ("_parent_id");

    DO $$
    BEGIN
      IF to_regclass('public.navigation_nav_items') IS NOT NULL THEN
        INSERT INTO "navigation_top_nav" (
          "_order", "_parent_id", "id", "label", "href", "sort", "visible"
        )
        SELECT
          (row_number() OVER (PARTITION BY ni."_parent_id" ORDER BY ni."_order") - 1)::int,
          ni."_parent_id",
          md5('down-top-' || ni."id")::varchar,
          ni."label",
          ni."href",
          COALESCE(ni."sort", 0),
          COALESCE(ni."visible", true)
        FROM "navigation_nav_items" ni
        WHERE ni."level" = 'primary'
          AND ni."node_type" <> 'group'
          AND ni."label" IS NOT NULL AND btrim(ni."label") <> ''
          AND ni."href" IS NOT NULL AND btrim(ni."href") <> ''
        ON CONFLICT ("id") DO NOTHING;

        INSERT INTO "navigation_more_panel" (
          "_order", "_parent_id", "id", "label", "href", "icon",
          "external", "sort", "visible"
        )
        SELECT
          (row_number() OVER (PARTITION BY ni."_parent_id" ORDER BY ni."_order") - 1)::int,
          ni."_parent_id",
          md5('down-more-' || ni."id")::varchar,
          ni."label",
          ni."href",
          ni."icon",
          (ni."node_type" = 'external'),
          COALESCE(ni."sort", 0),
          COALESCE(ni."visible", true)
        FROM "navigation_nav_items" ni
        WHERE ni."level" = 'secondary'
          AND ni."label" IS NOT NULL AND btrim(ni."label") <> ''
          AND ni."href" IS NOT NULL AND btrim(ni."href") <> ''
        ON CONFLICT ("id") DO NOTHING;
      END IF;
    END $$;

    DROP TABLE IF EXISTS "navigation_nav_items" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_navigation_nav_items_level";
    DROP TYPE IF EXISTS "public"."enum_navigation_nav_items_node_type";
  `)
}
