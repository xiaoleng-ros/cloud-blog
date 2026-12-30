/**
 * AI 模型管理页的纯展示零件：空状态插画、统计卡图标、页面样式字符串
 * 从 AiModelsViewInner 拆出，减少主视图体积。
 */

/** 精致的空状态插画：悬浮的 AI 核心 + 轨道卫星 */
export function EmptyIllustration() {
  return (
    <svg width="120" height="120" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ai-core-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4f93f5" />
          <stop offset="100%" stopColor="#6aa8ff" />
        </linearGradient>
        <radialGradient id="ai-core-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#4f93f5" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#4f93f5" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="50" fill="url(#ai-core-glow)" />
      <ellipse
        cx="60"
        cy="60"
        rx="48"
        ry="18"
        stroke="#4f93f5"
        strokeOpacity="0.2"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <ellipse
        cx="60"
        cy="60"
        rx="48"
        ry="18"
        stroke="#4f93f5"
        strokeOpacity="0.15"
        strokeWidth="1.5"
        transform="rotate(60 60 60)"
        strokeDasharray="4 4"
      />
      <ellipse
        cx="60"
        cy="60"
        rx="48"
        ry="18"
        stroke="#4f93f5"
        strokeOpacity="0.1"
        strokeWidth="1.5"
        transform="rotate(120 60 60)"
        strokeDasharray="4 4"
      />
      <circle cx="60" cy="60" r="22" fill="url(#ai-core-grad)" />
      <path d="M60 44l3.2 8.8L72 56l-8.8 3.2L60 68l-3.2-8.8L48 56l8.8-3.2L60 44z" fill="white" fillOpacity="0.9" />
      <circle cx="108" cy="60" r="3.5" fill="#4f93f5" />
      <circle cx="36" cy="30" r="3" fill="#4f93f5" fillOpacity="0.6" />
      <circle cx="36" cy="90" r="2.5" fill="#4f93f5" fillOpacity="0.4" />
    </svg>
  )
}

/** 统计数字小图标 */
export function StatIcon({ type }: { type: 'platform' | 'model' | 'active' }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  if (type === 'platform')
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <path d="M9 3v18M3 9h6" />
      </svg>
    )
  if (type === 'model')
    return (
      <svg {...common}>
        <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" />
      </svg>
    )
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12l3 3 5-6" />
    </svg>
  )
}

/** 主页样式：ai- 前缀，全部走后台主题变量 */
export const AI_CSS = `
/* AI 模型管理主页 · 走后台主题变量 */
/* 不限制最大宽度：左右边缘与上方标签栏、站点设置页内容区严格对齐 */
.ai-page{padding:0 0 1.5rem;width:100%;max-width:none;display:flex;flex-direction:column;gap:1rem}

/* 统一卡片基色：不透明白卡（暗色为深卡面）+ 清晰描边 + 柔和外投影，整区都是看得见的独立卡片 */
.ai-card-surface{background:var(--card-solid-bg,#ffffff);border:1px solid var(--theme-elevation-200);border-radius:var(--card-radius,14px);box-shadow:var(--card-block-shadow,0 4px 16px -10px rgb(20 27 38 / .12))}

/* 顶部 Hero 卡片：用更强的浮起阴影，让它悬在标签栏与下方统计卡之间 */
.ai-hero{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 1.4rem;box-shadow:var(--card-float-shadow,0 12px 28px -12px rgb(20 27 38 / .2))}
.ai-hero__left{display:flex;align-items:center;gap:.9rem;min-width:0}
.ai-top__icon{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--accent),var(--accent-hover));color:#fff;flex-shrink:0;box-shadow:0 4px 12px -2px rgb(79 147 245 / .4)}
html[data-theme='dark'] .ai-top__icon{box-shadow:0 4px 14px -2px rgb(79 147 245 / .5)}
.ai-top__title{font-size:1.25rem;font-weight:700;margin:0;line-height:1.3;color:var(--theme-elevation-900)}
html[data-theme='dark'] .ai-top__title{color:var(--theme-elevation-100)}
.ai-top__desc{font-size:.83rem;color:var(--theme-elevation-500);margin:.2rem 0 0;line-height:1.5}
.ai-save-state{display:inline-flex;align-items:center;gap:.45rem;flex-shrink:0;font-size:.78rem;font-weight:600;color:var(--accent-text);background:var(--accent-soft);border-radius:20px;padding:.4rem .8rem}

/* 统计卡片 */
.ai-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}
.ai-stat{padding:.9rem 1.1rem;display:flex;align-items:center;gap:.8rem;transition:border-color 160ms ease,box-shadow 160ms ease}
.ai-stat:hover{border-color:var(--theme-elevation-250);box-shadow:0 4px 12px -6px rgb(20 27 38 / .12)}
.ai-stat__icon{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.ai-stat__icon--1{background:var(--accent-soft);color:var(--accent-text)}
.ai-stat__icon--2{background:#fef3e7;color:#e08a2e}
html[data-theme='dark'] .ai-stat__icon--2{background:#2a1f10;color:#f0b46e}
.ai-stat__icon--3{background:#e6f7ee;color:#0a7a44}
html[data-theme='dark'] .ai-stat__icon--3{background:#123328;color:#5fd39a}
.ai-stat__body{display:flex;flex-direction:column;gap:.05rem;min-width:0}
.ai-stat__num{font-size:1.45rem;font-weight:700;color:var(--theme-elevation-900);line-height:1.2}
html[data-theme='dark'] .ai-stat__num{color:var(--theme-elevation-100)}
.ai-stat__label{font-size:.76rem;color:var(--theme-elevation-500)}

/* 按钮 */
.ai-btn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;border:1px solid var(--theme-elevation-250);border-radius:9px;padding:.55rem 1rem;font-size:.85rem;font-weight:600;cursor:pointer;background:var(--card-solid-bg,var(--theme-elevation-0));color:var(--theme-text);font-family:inherit;transition:all 160ms ease;white-space:nowrap}
.ai-btn:hover{border-color:var(--accent);color:var(--accent-text);background:var(--accent-soft)}
.ai-btn:active{transform:translateY(1px)}
.ai-btn:focus-visible{outline:none;box-shadow:var(--ring);border-color:var(--accent)}
.ai-btn:disabled{opacity:.5;cursor:not-allowed}
.ai-btn--primary{background:var(--accent);border-color:var(--accent);color:#fff}
.ai-btn--primary:hover{background:var(--accent-hover);border-color:var(--accent-hover);color:#fff}
.ai-btn--ghost{background:transparent}
.ai-btn--sm{padding:.4rem .75rem;font-size:.8rem}
.ai-btn--block{width:100%;padding:.65rem 1rem;font-size:.88rem}

/* 布局：同一排卡片必须底边拉齐（stretch），短内容卡自动向下延伸填满，绝不在下方留出背景空缺 */
.ai-layout{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(320px,1fr);gap:1.15rem;align-items:stretch}
@media(max-width:1000px){.ai-layout{grid-template-columns:1fr}}
.ai-section{overflow:hidden;display:flex;flex-direction:column}
/* 卡头跟外层卡共用不透明白底（不能用接近页面底色的 elevation-50，否则卡头像直接写在背景上） */
.ai-card-head{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 1.35rem;border-bottom:1px solid var(--theme-elevation-200);background:var(--card-solid-bg,#ffffff)}
.ai-section-title{font-size:1rem;font-weight:650;margin:0;color:var(--theme-elevation-900)}
html[data-theme='dark'] .ai-section-title{color:var(--theme-elevation-100)}
.ai-section-sub{font-size:.78rem;color:var(--theme-elevation-500);margin:.2rem 0 0}
.ai-card-body{padding:1.25rem 1.35rem;flex:1}

/* 空状态 */
.ai-empty{padding:3rem 1.5rem;text-align:center;display:flex;flex-direction:column;align-items:center;gap:.6rem}
.ai-empty__illustration{margin-bottom:.6rem;animation:ai-float 4s ease-in-out infinite}
@keyframes ai-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.ai-empty__title{font-size:1.1rem;font-weight:700;margin:0;color:var(--theme-elevation-900)}
html[data-theme='dark'] .ai-empty__title{color:var(--theme-elevation-100)}
.ai-empty__desc{font-size:.85rem;color:var(--theme-elevation-500);margin:0 0 1rem;max-width:380px;line-height:1.6}

/* 平台卡片（嵌在白色外卡里的浅底子公司卡：外白内浅灰，内外层次一眼能看清） */
.ai-card{position:relative;border:1px solid var(--theme-elevation-200);border-radius:12px;padding:1.1rem 1.2rem;margin-bottom:1rem;background:var(--theme-elevation-50);box-shadow:0 1px 3px rgb(20 27 38 / .04);transition:border-color 160ms ease,box-shadow 160ms ease;overflow:hidden}
.ai-card:last-child{margin-bottom:0}
.ai-card:hover{border-color:var(--theme-elevation-300);box-shadow:0 6px 16px -8px rgb(20 27 38 / .14)}
.ai-card:focus-within{border-color:var(--accent);box-shadow:var(--ring)}
.ai-card--off{opacity:.75;background:var(--theme-elevation-100)}
.ai-card__glow{position:absolute;left:0;top:0;bottom:0;width:4px;background:linear-gradient(180deg,var(--brand,var(--accent)),transparent);opacity:.9}
.ai-card__top{display:flex;align-items:center;gap:.8rem;margin-bottom:.9rem}
.ai-brand{width:44px;height:44px;flex-shrink:0;border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:var(--card-solid-bg,#fff);border:1px solid var(--theme-elevation-200)}
.ai-brand img,.ai-brand svg{width:100%;height:100%;object-fit:contain;display:block}
.ai-card__meta{flex:1;min-width:0}
.ai-card__name{font-size:.96rem;font-weight:650;margin:0 0 .2rem;display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;color:var(--theme-elevation-900)}
html[data-theme='dark'] .ai-card__name{color:var(--theme-elevation-100)}
.ai-card__url{font-size:.74rem;color:var(--theme-elevation-500);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ai-badge{display:inline-flex;align-items:center;font-size:.68rem;font-weight:600;padding:.15rem .55rem;border-radius:20px;line-height:1.6}
.ai-badge--on{background:var(--accent-soft);color:var(--accent-text)}
.ai-badge--off{background:var(--theme-elevation-150);color:var(--theme-elevation-500)}
.ai-badge--front{background:#e6f7ee;color:#0a7a44}
html[data-theme='dark'] .ai-badge--front{background:#123328;color:#5fd39a}
.ai-card__ops{display:flex;gap:.25rem}
.ai-icon{border:none;background:transparent;color:var(--theme-elevation-400);cursor:pointer;padding:.4rem;border-radius:8px;display:flex;transition:background 140ms ease,color 140ms ease}
.ai-icon:hover{background:var(--accent-soft);color:var(--accent-text)}
.ai-icon--danger:hover{background:var(--danger-soft);color:var(--danger)}
.ai-icon:focus-visible{outline:none;box-shadow:var(--ring)}

/* 模型区 */
.ai-card__section{margin-bottom:.9rem}
.ai-section-label{font-size:.76rem;font-weight:650;color:var(--theme-elevation-500);margin:0 0 .55rem;display:flex;align-items:center;justify-content:space-between;gap:.5rem}
.ai-link{font-size:.75rem;color:var(--accent-text);text-decoration:none}
.ai-link:hover{text-decoration:underline}
.ai-chips{display:flex;flex-wrap:wrap;gap:.4rem}
.ai-chip{display:inline-flex;align-items:center;gap:.4rem;font-size:.76rem;padding:.32rem .65rem;border-radius:18px;border:1px solid var(--theme-elevation-250);background:var(--card-solid-bg,#fff);color:var(--theme-elevation-600);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;max-width:100%;cursor:pointer;transition:all 140ms ease}
.ai-chip:hover{border-color:var(--theme-elevation-350);background:var(--theme-elevation-100)}
html[data-theme='dark'] .ai-chip{color:var(--theme-elevation-300)}
.ai-chip--current{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text);font-weight:600}
.ai-chip--current:hover{background:var(--accent-soft);border-color:var(--accent)}
.ai-chip__dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex-shrink:0;opacity:.6}
.ai-chip--current .ai-chip__dot{opacity:1}

/* 卡片底部 */
.ai-card__foot{display:flex;align-items:center;gap:1.2rem;margin-top:.2rem;padding-top:.85rem;border-top:1px dashed var(--theme-elevation-200);flex-wrap:wrap}
.ai-switch{display:inline-flex;align-items:center;gap:.5rem;font-size:.8rem;color:var(--theme-elevation-600);cursor:pointer;user-select:none}
html[data-theme='dark'] .ai-switch{color:var(--theme-elevation-300)}
.ai-switch input{position:absolute;opacity:0;width:0;height:0}
.ai-track{width:36px;height:20px;border-radius:20px;background:var(--theme-elevation-250);position:relative;transition:background 160ms ease;flex-shrink:0}
.ai-track::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgb(0 0 0 / .2);transition:transform 160ms ease}
.ai-switch input:checked+.ai-track{background:var(--accent)}
.ai-switch input:checked+.ai-track::after{transform:translateX(16px)}
.ai-switch input:focus-visible+.ai-track{box-shadow:var(--ring)}
.ai-switch__label{white-space:nowrap}
.ai-current{display:flex;align-items:center;gap:.5rem;font-size:.8rem;margin-left:auto}
.ai-current__label{color:var(--theme-elevation-500);white-space:nowrap}
.ai-select{border:1px solid var(--theme-elevation-250);border-radius:8px;padding:.4rem .6rem;font-size:.8rem;background:var(--card-solid-bg,var(--theme-input-bg));color:var(--theme-text);font-family:inherit;max-width:230px;cursor:pointer}
.ai-select:focus{outline:none;border-color:var(--accent);box-shadow:var(--ring)}

/* 测试面板 */
.ai-test-empty{padding:2rem 1rem;text-align:center;display:flex;flex-direction:column;align-items:center;gap:.5rem}
.ai-test-empty__icon{width:48px;height:48px;border-radius:14px;display:flex;align-items:center;justify-content:center;background:var(--theme-elevation-100);color:var(--theme-elevation-400);margin-bottom:.3rem}
.ai-test-empty__title{font-size:.92rem;font-weight:600;margin:0;color:var(--theme-elevation-700)}
html[data-theme='dark'] .ai-test-empty__title{color:var(--theme-elevation-300)}
.ai-test-empty__desc{font-size:.8rem;color:var(--theme-elevation-500);margin:0;max-width:280px;line-height:1.55}

.ai-test__flow{display:flex;flex-direction:column;gap:.85rem}
.ai-tip{display:flex;gap:.55rem;padding:.7rem .85rem;border-radius:10px;background:var(--accent-soft);color:var(--accent-text);font-size:.78rem;line-height:1.55}
.ai-tip svg{flex-shrink:0;margin-top:.05rem}
.ai-field{display:flex;flex-direction:column;gap:.4rem}
.ai-label{font-size:.78rem;font-weight:620;color:var(--theme-elevation-700)}
html[data-theme='dark'] .ai-label{color:var(--theme-elevation-300)}
.ai-input,.ai-test-select{width:100%;box-sizing:border-box;border:1px solid var(--theme-elevation-250);border-radius:9px;padding:.55rem .7rem;font-size:.85rem;background:var(--card-solid-bg,var(--theme-input-bg));color:var(--theme-text);font-family:inherit;transition:border-color 140ms ease,box-shadow 140ms ease}
.ai-input::placeholder{color:var(--theme-elevation-400)}
.ai-input:focus,.ai-test-select:focus{outline:none;border-color:var(--accent);box-shadow:var(--ring)}
.ai-spin{animation:ai-spin .8s linear infinite}
@keyframes ai-spin{to{transform:rotate(360deg)}}

.ai-result{margin-top:.2rem;border:1px solid var(--theme-elevation-200);border-radius:11px;overflow:hidden;background:var(--theme-elevation-50)}
.ai-result__head{display:flex;align-items:center;gap:.45rem;padding:.55rem .8rem;background:var(--theme-elevation-100);font-size:.74rem;color:var(--theme-elevation-600);border-bottom:1px solid var(--theme-elevation-200)}
html[data-theme='dark'] .ai-result__head{color:var(--theme-elevation-300)}
.ai-result__latency{opacity:.7;margin-left:.1rem}
.ai-result__body{padding:.85rem .9rem;font-size:.86rem;line-height:1.65;white-space:pre-wrap;word-break:break-word;max-height:300px;overflow:auto;margin:0}
.ai-result--err{border-color:var(--danger)}
.ai-result--err .ai-result__head{background:var(--danger-soft);color:var(--danger);border-color:var(--danger)}
@media(prefers-reduced-motion:reduce){.ai-btn,.ai-card,.ai-track,.ai-track::after,.ai-empty__icon-ring,.ai-spin{transition:none;animation:none}}
`
