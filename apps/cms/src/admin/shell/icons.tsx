import type React from 'react'

import type { ShellIconKey } from './nav-config'

/**
 * 壳子层图标：统一 24×24 线性图标，stroke 走 currentColor，
 * 因此侧边栏、标签条、命令面板与顶栏的图标颜色都跟着文字色变。
 */

type Props = {
  className?: string
  name: IconName
  size?: number
  /** 线宽，默认 1.5；按钮里的小图标常需要更粗（2~2.6） */
  strokeWidth?: number
}

const paths: Record<string, React.ReactNode> = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
    </>
  ),
  write: (
    <>
      <path d="M4 20h4l10-10-4-4L4 16v4z" />
      <path d="M14.5 5.5l4 4" />
    </>
  ),
  note: (
    <>
      <path d="M5 4h14v16H5z" />
      <path d="M8.5 9h7M8.5 13h5" />
    </>
  ),
  drafts: (
    <>
      <path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5" />
      <path d="M5 4.5h14l1.5 9v5.5h-17V13.5z" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6.5h16" />
      <path d="M9 6.5V4h6v2.5" />
      <path d="M6 6.5l1 14h10l1-14" />
      <path d="M10 10v7M14 10v7" />
    </>
  ),
  posts: (
    <>
      <path d="M4 5h16M4 10h16M4 15h11M4 20h7" />
    </>
  ),
  notes: (
    <>
      <path d="M6 4.5h12v15H6z" />
      <path d="M9 9h6M9 13h4" />
    </>
  ),
  categories: (
    <>
      <path d="M3.5 6.5h6l2 2.5h9V19.5h-17z" />
      <path d="M3.5 6.5V4.5h5l1.5 2" />
    </>
  ),
  tags: (
    <>
      <path d="M4 4.5h8l7.5 7.5-8 8L4 12.5z" />
      <circle cx="8.5" cy="9" r="1.4" />
    </>
  ),
  friends: (
    <>
      <path d="M9.6 14.4l4.8-4.8" />
      <path d="M8.2 11.6l-2 2a3.6 3.6 0 105.1 5.1l2-2" />
      <path d="M15.8 12.4l2-2a3.6 3.6 0 10-5.1-5.1l-2 2" />
    </>
  ),
  media: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10.5" r="1.6" />
      <path d="M4.5 17.5l5-4.5 4 3.5 3-2.5 3.5 3" />
    </>
  ),
  comments: (
    <>
      <path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z" />
      <path d="M7.5 9.5h9M7.5 12.5h6" />
    </>
  ),
  navigation: (
    <>
      <path d="M4 6.5h16M4 12h16M4 17.5h10" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18" />
    </>
  ),
  account: (
    <>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4S18.3 16.4 19.5 20" />
    </>
  ),
  ai: (
    <>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="M15 15l4 4" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.4 5.4l1.5 1.5M17.1 17.1l1.5 1.5M18.6 5.4l-1.5 1.5M6.9 17.1l-1.5 1.5" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  logout: (
    <>
      <path d="M14 4.5H6.5v15H14" />
      <path d="M11 12h9M17 8.5l3 3.5-3 3.5" />
    </>
  ),
  command: (
    <>
      <path d="M8 4.5h8M4.5 8v8M19.5 8v8M8 19.5h8" />
      <rect x="8" y="8" width="8" height="8" rx="1.5" />
    </>
  ),
  external: (
    <>
      <path d="M14 4.5h5.5V10" />
      <path d="M19.5 4.5L11 13" />
      <path d="M18 14v5.5H4.5V6H10" />
    </>
  ),
  // 更新日志：逆时针回环箭头 + 时钟指针，表示「历史 / 变更记录」
  changelog: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v4.2h-4.2" />
      <path d="M12 8.2V12l2.6 1.7" />
    </>
  ),
  // 工作台：一张简洁的桌子（面板 + 双腿），暗示「待办桌面」
  workbench: (
    <>
      <path d="M3 10h18M3 10v8M21 10v8M7 10V6h10v4" />
    </>
  ),
  // 统计分析：柱状趋势图
  analytics: (
    <>
      <path d="M4 19V10M10 19V5M16 19v-7M22 19H2" />
    </>
  ),
  // ---- 通用操作图标（各视图按钮/弹窗共用，避免每处手写 <svg>） ----
  check: <path d="M20 6 9 17l-5-5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  alert: <path d="M12 7v6M12 17.2h.01" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4M12 16h.01" />
    </>
  ),
  loader: <path d="M21 12a9 9 0 1 1-6.219-8.56" />,
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
  trash2: (
    <>
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 2l1.9 5.6L20 9.5l-6.1 1.9L12 17l-1.9-5.6L4 9.5l6.1-1.9L12 2z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16.8 18l2.2-.8.8-2.2z" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />,
  tag: (
    <>
      <path d="M20.6 13.4 12 22l-9-9V4a1 1 0 0 1 1-1h8.9l7.7 7.7a2 2 0 0 1 0 2.8Z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
  layers: (
    <>
      <path d="M12 2 2 7l10 5 10-5-10-5Z" />
      <path d="m2 17 10 5 10-5" />
      <path d="m2 12 10 5 10-5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="2" />
      <path d="M3 9.5h18M8 3v4M16 3v4" />
    </>
  ),
  send: (
    <>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </>
  ),
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.4 4.4" />
    </>
  ),
}

export type IconName =
  | ShellIconKey
  | 'search'
  | 'sun'
  | 'moon'
  | 'close'
  | 'chevronDown'
  | 'logout'
  | 'command'
  | 'external'
  | 'check'
  | 'plus'
  | 'alert'
  | 'info'
  | 'loader'
  | 'edit'
  | 'trash2'
  | 'sparkles'
  | 'folder'
  | 'tag'
  | 'layers'
  | 'calendar'
  | 'send'
  | 'chat'
  | 'eye'
  | 'eyeOff'

export const ShellIcon = ({ name, className, size = 18, strokeWidth = 1.5 }: Props) => (
  <svg
    aria-hidden="true"
    className={`shell-icon${className ? ` ${className}` : ''}`}
    fill="none"
    height={size}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={strokeWidth}
    stroke="currentColor"
    viewBox="0 0 24 24"
    width={size}
  >
    {paths[name]}
  </svg>
)
