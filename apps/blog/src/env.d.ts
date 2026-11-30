/// <reference types="astro/client" />

/**
 * @waline/client 的 style / meta 子路径导出的是纯 CSS 文件（无类型声明），
 * TS 的 moduleResolution=bundler 对这类副作用导入会报 ts(2882)。
 * 构建本身没问题（Vite 直接处理 CSS），这里补声明让 astro check 不再误报。
 */
declare module '@waline/client/style' {
  const content: string
  export default content
}
declare module '@waline/client/meta' {
  const content: string
  export default content
}
