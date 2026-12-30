'use client'

/**
 * 后台通用确认弹窗（删除 / 批量删除 / 彻底删除等危险操作统一用这一份）
 *
 * 复用既有 `.drafts__confirm*` 样式（遮罩 + 卡片 + 取消/危险按钮），
 * 各视图不再各自手写一套遮罩与按钮组。
 *
 * 用法：
 *   <ConfirmDialog
 *     open={!!confirmDel}
 *     title="确认删除"
 *     busy={busy}
 *     onConfirm={() => void handleDelete()}
 *     onCancel={() => setConfirmDel(null)}
 *   >
 *     确定删除「xxx」吗？
 *   </ConfirmDialog>
 */
import type { ReactNode } from 'react'

export type ConfirmDialogProps = {
  /** 是否显示（false 时什么都不渲染） */
  open: boolean
  /** 标题，默认「确认删除」 */
  title?: string
  /** 正文文案（支持 ReactNode，便于拼接名称/数量等动态内容） */
  children?: ReactNode
  /** 确认按钮文案，默认「删除」 */
  confirmLabel?: string
  /** 取消按钮文案，默认「取消」 */
  cancelLabel?: string
  /** 危险操作：确认按钮用红色危险样式，默认 true */
  danger?: boolean
  /** 操作进行中：禁用两个按钮，且点遮罩不会关闭弹窗 */
  busy?: boolean
  /** 批量操作进度：有值时在正文下方显示「{progressLabel} x / y…」 */
  progress?: { current: number; total: number } | null
  /** 进度文案前缀，默认「删除中」 */
  progressLabel?: string
  /** 点击确认按钮 */
  onConfirm: () => void
  /** 点击取消按钮 / 遮罩（busy 时不触发） */
  onCancel: () => void
}

/**
 * 渲染确认弹窗
 * @param props 见 ConfirmDialogProps
 * @returns 弹窗 JSX；open 为 false 时返回 null
 */
export function ConfirmDialog({
  open,
  title = '确认删除',
  children,
  confirmLabel = '删除',
  cancelLabel = '取消',
  danger = true,
  busy = false,
  progress = null,
  progressLabel = '删除中',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null
  return (
    <div
      className="drafts__confirm-mask"
      onClick={() => {
        // 操作进行中不允许点遮罩关闭，避免误关后看不到进度
        if (!busy) onCancel()
      }}
    >
      <div aria-modal="true" className="drafts__confirm" onClick={(e) => e.stopPropagation()} role="dialog">
        <h3>{title}</h3>
        {children !== undefined && <p>{children}</p>}
        {progress && (
          <p className="manage__delete-progress">
            {progressLabel} {progress.current} / {progress.total}…
          </p>
        )}
        <div className="drafts__confirm-actions">
          <button disabled={busy} onClick={onCancel} type="button" className="drafts__op">
            {cancelLabel}
          </button>
          <button
            disabled={busy}
            onClick={onConfirm}
            type="button"
            className={danger ? 'drafts__op drafts__op--danger' : 'drafts__op'}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
