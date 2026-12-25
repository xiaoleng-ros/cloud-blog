import type { GlobalConfig } from 'payload'
import { invalidateAnalyticsCache } from '../lib/analytics-cache'

/**
 * 统计分析配置（单例）：第三方流量统计平台卡片数组。
 *
 * items 用 json 字段落 analytics.items jsonb 列，由自定义页面 /admin/analytics 整块读写；
 * 所有字段均为最终会出现在公开网页上的统计 ID / 代码，不含私钥。
 */
export const Analytics: GlobalConfig = {
  slug: 'analytics',
  label: '统计分析',
  access: {
    read: () => true,
    update: ({ req }) => Boolean(req.user),
  },
  hooks: {
    afterChange: [
      () => {
        invalidateAnalyticsCache()
      },
    ],
  },
  admin: {
    description: '维护第三方流量统计平台代码，启用后自动注入博客前台 <head>。',
  },
  fields: [
    {
      name: 'items',
      type: 'json',
      label: '统计平台列表',
      defaultValue: [],
      admin: { description: '由「统计分析」页面维护，一般不用手动改' },
    },
    {
      name: 'thirdParty',
      type: 'json',
      label: '第三方服务配置',
      defaultValue: {},
      admin: { description: '由「统计分析」页面维护：百度统计、SMTP、文件存储与 hCaptcha' },
    },
  ],
}

export default Analytics
