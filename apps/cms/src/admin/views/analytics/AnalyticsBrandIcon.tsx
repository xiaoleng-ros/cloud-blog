/**
 * 统计平台品牌图标：纯内联 SVG，无外部图片请求（内网/断网也能秒开）。
 */
export function AnalyticsBrandIcon({ id, size = 22 }: { id: string; size?: number }) {
  if (id === 'baidu') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <ellipse cx="12" cy="14.6" rx="5.4" ry="4.5" fill="#2932e1" transform="rotate(-8 12 14.6)" />
        <ellipse cx="4.6" cy="11.5" rx="1.75" ry="2.25" fill="#2932e1" transform="rotate(-24 4.6 11.5)" />
        <ellipse cx="8.3" cy="6.4" rx="1.8" ry="2.4" fill="#2932e1" transform="rotate(-10 8.3 6.4)" />
        <ellipse cx="13.8" cy="5.8" rx="1.8" ry="2.4" fill="#2932e1" transform="rotate(10 13.8 5.8)" />
        <ellipse cx="19.2" cy="9.7" rx="1.75" ry="2.25" fill="#2932e1" transform="rotate(24 19.2 9.7)" />
      </svg>
    )
  }
  if (id === 'ga4') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2.5" y="13" width="4.4" height="8" rx="2" fill="#ea4335" />
        <rect x="9.8" y="8" width="4.4" height="13" rx="2" fill="#f9ab00" />
        <rect x="17.1" y="3" width="4.4" height="18" rx="2.2" fill="#f9ab00" />
        <circle cx="4.7" cy="5.5" r="2.3" fill="#4285f4" />
      </svg>
    )
  }
  if (id === 'umami') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect width="24" height="24" rx="6" fill="#111827" />
        <path
          d="M6.8 7h2.5v6.1c0 2.2 1.05 3.3 2.7 3.3s2.7-1.1 2.7-3.3V7h2.5v6.2c0 3.7-2.05 5.6-5.2 5.6s-5.2-1.9-5.2-5.6V7z"
          fill="#fff"
        />
      </svg>
    )
  }
  if (id === 'clarity') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#0364ff" />
        <path d="M15.8 8.4a5 5 0 1 0 0 7.2l-2-1.5a2.4 2.4 0 1 1 0-4.2l2-1.5z" fill="#fff" />
        <circle cx="16.6" cy="12" r="1.7" fill="#7cc0ff" />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#f1f5f9" stroke="none" />
      <path d="M9.5 8.5L6 12l3.5 3.5M14.5 8.5L18 12l-3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
