import * as migration_20260910_061332_init from './20260910_061332_init';
import * as migration_20260910_062703_footer_about_fields from './20260910_062703_footer_about_fields';
import * as migration_20260913_000000_projects_collection from './20260913_000000_projects_collection';
import * as migration_20260926_000000_remove_posts_slug_add_categories from './20260926_000000_remove_posts_slug_add_categories';
import * as migration_20260929_000000_add_users_feishu_binding from './20260929_000000_add_users_feishu_binding';
import * as migration_20260930_000000_add_posts_notes_trash from './20260930_000000_add_posts_notes_trash';
import * as migration_20261001_000000_add_categories_tree_fields from './20261001_000000_add_categories_tree_fields';
import * as migration_20261002_000000_add_users_feishu_open_id_unique from './20261002_000000_add_users_feishu_open_id_unique';
import * as migration_20261004_000000_add_site_config_fields from './20261004_000000_add_site_config_fields';
import * as migration_20261005_000000_drop_waline_url from './20261005_000000_drop_waline_url';
import * as migration_20261009_000000_add_page_copy_fields from './20261009_000000_add_page_copy_fields';
import * as migration_20261010_000000_drop_home_copy_fields from './20261010_000000_drop_home_copy_fields';
import * as migration_20261010_010000_drop_post_notes_archive_copy_fields from './20261010_010000_drop_post_notes_archive_copy_fields';
import * as migration_20261010_020000_drop_tags_stats_search_notfound_copy_fields from './20261010_020000_drop_tags_stats_search_notfound_copy_fields';
import * as migration_20261010_030000_drop_hero_button_footer_credit_fields from './20261010_030000_drop_hero_button_footer_credit_fields';
import * as migration_20261010_040000_drop_about_fields from './20261010_040000_drop_about_fields';
import * as migration_20261018_000000_add_payload391_core_columns from './20261018_000000_add_payload391_core_columns';
import * as migration_20261101_000000_add_friends_collection from './20261101_000000_add_friends_collection';
import * as migration_20261102_000000_add_site_url_field from './20261102_000000_add_site_url_field';
import * as migration_20261108_000000_drop_categories_node_type from './20261108_000000_drop_categories_node_type';
import * as migration_20261108_000001_navigation_array_fields from './20261108_000001_navigation_array_fields';
import * as migration_20261118_000000_add_ai_models_global from './20261118_000000_add_ai_models_global';
import * as migration_20261119_000000_add_notes_description from './20261119_000000_add_notes_description';
import * as migration_20261128_000000_add_description_model from './20261128_000000_add_description_model';
import * as migration_20261128_120000_add_posts_slug from './20261128_120000_add_posts_slug';
import * as migration_20261218_000000_navigation_hierarchy from './20261218_000000_navigation_hierarchy';
import * as migration_20261224_000000_add_analytics_global from './20261224_000000_add_analytics_global';
import * as migration_20261225_000000_add_third_party_to_analytics from './20261225_000000_add_third_party_to_analytics';

export const migrations = [
  {
    up: migration_20260910_061332_init.up,
    down: migration_20260910_061332_init.down,
    name: '20260910_061332_init',
  },
  {
    up: migration_20260910_062703_footer_about_fields.up,
    down: migration_20260910_062703_footer_about_fields.down,
    name: '20260910_062703_footer_about_fields'
  },
  {
    up: migration_20260913_000000_projects_collection.up,
    down: migration_20260913_000000_projects_collection.down,
    name: '20260913_000000_projects_collection'
  },
  {
    up: migration_20260926_000000_remove_posts_slug_add_categories.up,
    down: migration_20260926_000000_remove_posts_slug_add_categories.down,
    name: '20260926_000000_remove_posts_slug_add_categories'
  },
  {
    up: migration_20260929_000000_add_users_feishu_binding.up,
    down: migration_20260929_000000_add_users_feishu_binding.down,
    name: '20260929_000000_add_users_feishu_binding'
  },
  {
    up: migration_20260930_000000_add_posts_notes_trash.up,
    down: migration_20260930_000000_add_posts_notes_trash.down,
    name: '20260930_000000_add_posts_notes_trash'
  },
  {
    up: migration_20261001_000000_add_categories_tree_fields.up,
    down: migration_20261001_000000_add_categories_tree_fields.down,
    name: '20261001_000000_add_categories_tree_fields'
  },
  {
    up: migration_20261002_000000_add_users_feishu_open_id_unique.up,
    down: migration_20261002_000000_add_users_feishu_open_id_unique.down,
    name: '20261002_000000_add_users_feishu_open_id_unique'
  },
  {
    up: migration_20261004_000000_add_site_config_fields.up,
    down: migration_20261004_000000_add_site_config_fields.down,
    name: '20261004_000000_add_site_config_fields'
  },
  {
    up: migration_20261005_000000_drop_waline_url.up,
    down: migration_20261005_000000_drop_waline_url.down,
    name: '20261005_000000_drop_waline_url'
  },
  {
    up: migration_20261009_000000_add_page_copy_fields.up,
    down: migration_20261009_000000_add_page_copy_fields.down,
    name: '20261009_000000_add_page_copy_fields'
  },
  {
    up: migration_20261010_000000_drop_home_copy_fields.up,
    down: migration_20261010_000000_drop_home_copy_fields.down,
    name: '20261010_000000_drop_home_copy_fields'
  },
  {
    up: migration_20261010_010000_drop_post_notes_archive_copy_fields.up,
    down: migration_20261010_010000_drop_post_notes_archive_copy_fields.down,
    name: '20261010_010000_drop_post_notes_archive_copy_fields'
  },
  {
    up: migration_20261010_020000_drop_tags_stats_search_notfound_copy_fields.up,
    down: migration_20261010_020000_drop_tags_stats_search_notfound_copy_fields.down,
    name: '20261010_020000_drop_tags_stats_search_notfound_copy_fields'
  },
  {
    up: migration_20261010_030000_drop_hero_button_footer_credit_fields.up,
    down: migration_20261010_030000_drop_hero_button_footer_credit_fields.down,
    name: '20261010_030000_drop_hero_button_footer_credit_fields'
  },
  {
    up: migration_20261010_040000_drop_about_fields.up,
    down: migration_20261010_040000_drop_about_fields.down,
    name: '20261010_040000_drop_about_fields'
  },
  {
    up: migration_20261018_000000_add_payload391_core_columns.up,
    down: migration_20261018_000000_add_payload391_core_columns.down,
    name: '20261018_000000_add_payload391_core_columns'
  },
  {
    up: migration_20261101_000000_add_friends_collection.up,
    down: migration_20261101_000000_add_friends_collection.down,
    name: '20261101_000000_add_friends_collection'
  },
  {
    up: migration_20261102_000000_add_site_url_field.up,
    down: migration_20261102_000000_add_site_url_field.down,
    name: '20261102_000000_add_site_url_field'
  },
  {
    up: migration_20261108_000000_drop_categories_node_type.up,
    down: migration_20261108_000000_drop_categories_node_type.down,
    name: '20261108_000000_drop_categories_node_type'
  },
  {
    up: migration_20261108_000001_navigation_array_fields.up,
    down: migration_20261108_000001_navigation_array_fields.down,
    name: '20261108_000001_navigation_array_fields'
  },
  {
    up: migration_20261118_000000_add_ai_models_global.up,
    down: migration_20261118_000000_add_ai_models_global.down,
    name: '20261118_000000_add_ai_models_global'
  },
  {
    up: migration_20261119_000000_add_notes_description.up,
    down: migration_20261119_000000_add_notes_description.down,
    name: '20261119_000000_add_notes_description'
  },
  {
    up: migration_20261128_000000_add_description_model.up,
    down: migration_20261128_000000_add_description_model.down,
    name: '20261128_000000_add_description_model'
  },
  {
    up: migration_20261128_120000_add_posts_slug.up,
    down: migration_20261128_120000_add_posts_slug.down,
    name: '20261128_120000_add_posts_slug'
  },
  {
    up: migration_20261218_000000_navigation_hierarchy.up,
    down: migration_20261218_000000_navigation_hierarchy.down,
    name: '20261218_000000_navigation_hierarchy'
  },
  {
    up: migration_20261224_000000_add_analytics_global.up,
    down: migration_20261224_000000_add_analytics_global.down,
    name: '20261224_000000_add_analytics_global'
  },
  {
    up: migration_20261225_000000_add_third_party_to_analytics.up,
    down: migration_20261225_000000_add_third_party_to_analytics.down,
    name: '20261225_000000_add_third_party_to_analytics'
  },
];
