import type { CollectionConfig } from 'payload'
import { sanitizeSlug, sanitizeTerm } from 'cloud-blog/shared/post-utils'
import { publishedOnlyForAnonymous } from '../lib/access'
import { syncInvalidateHook } from '../lib/sync-cache'

/** 博客文章集合：字段与前台 markdown frontmatter 对齐，正文用 Markdown 源码 + 实时预览 */
export const Posts: CollectionConfig = {
  slug: 'posts',
  // 软删除：删除仅打 deletedAt 标记进回收站，所有默认查询（前台同步/列表/草稿箱）自动排除
  trash: true,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'status', 'updatedAt'],
    // URL 由「分类标识 / 文章 ID」拼接：/posts/{categorySlug}/{postId}
    // categorySlug 来自 categories 关系的 slug 字段；未填 slug 时回退分类名
    // （与前台 getPostCategorySegment 同一口径，见 shared/post-utils）
    preview: (doc) => {
      const cat = (
        doc as unknown as {
          categories?: { name?: string; slug?: string } | { name?: string; slug?: string }[]
        }
      ).categories
      const ref = Array.isArray(cat) ? cat[0] : cat
      // 与前台 getPostCategorySegment 同口径：slug 优先（做 URL 段清洗），空则回退分类名
      const segment = sanitizeSlug(ref?.slug ?? '') || sanitizeTerm(ref?.name ?? '') || 'uncategorized'
      return `/posts/${encodeURIComponent(segment)}/${doc.id}`
    },
    components: {
      // 定制管理列表：搜索/分类/标签/日期筛选 + 导出/导入 + 批量移入回收站
      views: {
        list: {
          Component: '/src/admin/views/manage/ManageListView.tsx#ManageListView',
        },
      },
    },
  },
  labels: {
    singular: '文章',
    plural: '文章',
  },
  access: {
    // 草稿不可匿名读取（见 lib/access）
    read: publishedOnlyForAnonymous({ trash: true }),
  },
  hooks: {
    afterChange: [syncInvalidateHook],
    afterDelete: [syncInvalidateHook],
  },
  fields: [
    { name: 'title', type: 'text', required: true, label: '标题' },
    {
      name: 'slug',
      type: 'text',
      label: 'URL 标识（英文）',
      index: true,
      admin: {
        position: 'sidebar',
        description:
          '文章链接末段，如 hello-world → /posts/daily/hello-world。只能用英文字母、数字、连字符。留空则回退用数字 ID。发布后改动会让旧链接失效（会自动 301 到新地址）。',
      },
      hooks: {
        // 统一清洗成 URL 安全形态：小写、空白/下划线转连字符、去掉非 ASCII 与危险字符。
        // 在后台手填了中文或空格也不会产出非法 URL。
        beforeValidate: [
          ({ value }) => {
            if (typeof value !== 'string') return value
            const cleaned = value
              .trim()
              .toLowerCase()
              .replace(/[\s_]+/g, '-')
              // 只保留 a-z0-9-（中文等非 ASCII 一律剔除，避免编码成 %E4%B8%AD 这种难读路径）
              .replace(/[^a-z0-9-]+/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-|-$/g, '')
            return cleaned || null
          },
        ],
      },
    },
    { name: 'description', type: 'textarea', label: '摘要' },
    {
      name: 'descriptionModel',
      type: 'text',
      label: '摘要生成模型',
      admin: {
        description: '点星星一键生成摘要时自动记录所用模型，前台摘要卡片右下角展示。手写摘要时留空。',
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'cover',
      type: 'text',
      label: '封面图',
      admin: {
        description: '支持外链 URL 或本地上传图片',
        components: {
          Field: '/src/admin/components/CoverField.tsx#CoverField',
        },
      },
    },
    // 文章分类：单选必填。URL 由「分类标识 / 文章 ID」拼接（分类未填标识时回退分类名），不手填 slug
    {
      name: 'categories',
      type: 'relationship',
      relationTo: 'categories',
      required: true,
      label: '文章分类',
      admin: {
        position: 'sidebar',
        description: '仅能选择系统里已有的分类。URL 由「分类标识 + 文章 ID」自动拼接（分类未填标识时回退分类名）',
        components: {
          Field: '/src/admin/components/PostCategoryField.tsx#PostCategoryField',
        },
      },
    },
    {
      name: 'tags',
      type: 'relationship',
      relationTo: 'tags',
      hasMany: true,
      label: '标签',
    },
    {
      name: 'keywords',
      type: 'textarea',
      label: '关键词',
      admin: { description: '每行一个' },
    },
    {
      name: 'ai',
      type: 'textarea',
      label: 'AI 摘要',
      admin: { description: '每行一个，第一行作为列表页摘要兜底' },
    },
    {
      name: 'sticky',
      type: 'number',
      label: '置顶权重',
      admin: { position: 'sidebar', description: '大于 0 进入首页精选' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [
        { label: '草稿', value: 'draft' },
        { label: '已发布', value: 'published' },
      ],
      admin: { position: 'sidebar' },
      label: '状态',
    },
    {
      name: 'content',
      type: 'textarea',
      label: '正文内容（Markdown）',
      admin: {
        description: 'Markdown 源码，右侧实时预览',
        components: {
          Field: '/src/editor/MarkdownEditor.tsx#MarkdownEditorField',
        },
      },
    },
  ],
}
