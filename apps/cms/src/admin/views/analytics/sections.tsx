/**
 * 统计分析（第三方配置）页的分区定义：左菜单 5 个分区的 key / 标题 / 说明 / 图标
 * 从 AnalyticsViewInner 拆出，主组件只负责状态与表单渲染。
 */
import type { ReactNode } from 'react'

export type SectionKey = 'baidu-stats' | 'baidu-key' | 'smtp' | 'storage' | 'hcaptcha'

export interface SectionDef {
  key: SectionKey
  title: string
  desc: string
  icon: ReactNode
}

export const BAIDU_TUTORIAL_URL =
  'https://tongji.baidu.com/holmes/Tongji/%E4%BD%BF%E7%94%A8%E5%85%A5%E9%97%A8/%E5%A6%82%E4%BD%95%E5%AE%89%E8%A3%85%E4%BB%A3%E7%A0%81/'

/** 统一线性图标生成器 */
const icon = (children: ReactNode) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
)

export const SECTIONS: SectionDef[] = [
  {
    key: 'baidu-stats',
    title: '百度统计',
    desc: '网站访问量与用户行为分析',
    icon: icon(
      <>
        <path d="M5 20v-7M11 20V5M17 20v-10" />
        <path d="M3 20h18" opacity="0.4" />
      </>,
    ),
  },
  {
    key: 'baidu-key',
    title: '百度统计 Key',
    desc: '前端页面嵌入统计脚本',
    icon: icon(
      <>
        <path d="M4 19V5" />
        <path d="m8 15 3-4 3 2 5-6" />
      </>,
    ),
  },
  {
    key: 'smtp',
    title: '邮件发送',
    desc: '留言、友链、评论的邮件通知',
    icon: icon(
      <>
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="m3.5 6 8.5 6.5L20.5 6" />
      </>,
    ),
  },
  {
    key: 'storage',
    title: '文件存储',
    desc: '本地存储或 S3 对象存储的参数配置',
    icon: icon(
      <>
        <rect x="4" y="4" width="16" height="6" rx="2" />
        <rect x="4" y="14" width="16" height="6" rx="2" />
        <path d="M8 7h.01M8 17h.01" />
      </>,
    ),
  },
  {
    key: 'hcaptcha',
    title: 'hCaptcha',
    desc: '拦截机器人与恶意请求验证',
    icon: icon(
      <>
        <path d="M12 3l8 3v6c0 4.6-3.4 7.8-8 9-4.6-1.2-8-4.4-8-9V6z" />
        <path d="m9 12 2 2 4-4" />
      </>,
    ),
  },
]
