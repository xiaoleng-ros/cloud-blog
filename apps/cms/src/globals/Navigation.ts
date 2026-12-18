import { APIError, type GlobalConfig } from 'payload'
import { hasIcon } from 'cloud-blog/shared/icon-paths'
import { isValidExternalHref } from 'cloud-blog/shared/site-pages'
import { syncInvalidateHook } from '../lib/sync-cache'

/**
 * 导航管理（单例）：配置前台顶部导航菜单。
 *
 * 采用统一的一级/二级层级（扁平数组 + key/parentKey 表达父子关系）：
 * - 一级：直接展示在顶栏，可为「站内页面 / 外部链接 / 分组容器（group）」
 * - 二级：挂在某个一级分组下，可为「站内页面 / 外部链接」，前台渲染为下拉/折叠子项
 *
 * 站内页面与外部链接显式区分（nodeType），外链由前台渲染为 target="_blank"。
 * 旧的 topNav / morePanel 两套平铺数组已由迁移并入 navItems。
 */
export const Navigation: GlobalConfig = {
  slug: 'navigation',
  label: '导航管理',
  access: {
    read: () => true,
    // 仅登录用户可修改导航配置，防止未授权篡改
    update: ({ req }) => Boolean(req.user),
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        const items = Array.isArray(data?.navItems) ? data.navItems : []
        const primaryKeys = new Map<string, string>()
        const groupKeys = new Set<string>()

        for (const item of items) {
          const key = String(item?.key ?? '').trim()
          const label = String(item?.label ?? '').trim()
          const level = item?.level === 'secondary' ? 'secondary' : 'primary'
          const nodeType =
            item?.nodeType === 'group'
              ? 'group'
              : item?.nodeType === 'external'
                ? 'external'
                : 'page'
          const href = String(item?.href ?? '').trim()
          const parentKey = String(item?.parentKey ?? '').trim()
          const icon = String(item?.icon ?? '').trim()

          if (!key) throw new APIError('导航节点缺少稳定标识（key）。', 400)
          if (primaryKeys.has(key)) throw new APIError(`导航节点标识重复：${key}`, 400)
          primaryKeys.set(key, label)
          if (!label) throw new APIError('请填写导航文字。', 400)
          if (icon && !hasIcon(icon)) throw new APIError(`图标名「${icon}」不存在，请从图标面板重新选择。`, 400)

          if (nodeType === 'group') {
            if (level !== 'primary') throw new APIError('只有一级导航可以设为分组容器。', 400)
            groupKeys.add(key)
            continue
          }

          if (!href) throw new APIError(`导航项「${label}」缺少链接地址。`, 400)
          if (nodeType === 'external') {
            if (!isValidExternalHref(href)) {
              throw new APIError(`外部链接「${label}」需以 http://、https://、mailto: 或 tel: 开头。`, 400)
            }
          }
          if (level === 'secondary') {
            if (!parentKey) throw new APIError(`二级导航「${label}」必须选择所属一级分组。`, 400)
          } else if (parentKey) {
            throw new APIError(`一级导航「${label}」不能指定父级。`, 400)
          }
        }

        for (const item of items) {
          if (item?.level !== 'secondary') continue
          const parentKey = String(item?.parentKey ?? '').trim()
          if (!parentKey || !groupKeys.has(parentKey)) {
            throw new APIError(`二级导航「${String(item?.label ?? '').trim()}」的父级必须是一个一级分组。`, 400)
          }
        }
        return data
      },
    ],
    afterChange: [syncInvalidateHook],
  },
  admin: {
    description: '按一级/二级层级配置前台顶部导航，支持站内页面、外部链接与分组容器。',
    components: {
      views: {
        edit: {
          // root：整页替换内置编辑视图，与分类管理共用「列表 + 弹窗」版式
          root: {
            Component: '/src/admin/views/navigation/NavigationEditView.tsx#NavigationEditView',
          },
        },
      },
    },
  },
  fields: [
    {
      name: 'navItems',
      type: 'array',
      label: '导航项',
      labels: { singular: '导航节点', plural: '导航节点' },
      fields: [
        {
          name: 'key',
          type: 'text',
          required: true,
          label: '稳定标识',
          admin: { description: '内部用于二级挂载父级，保存时保持不变' },
        },
        { name: 'label', type: 'text', required: true, label: '导航文字' },
        {
          name: 'level',
          type: 'select',
          required: true,
          defaultValue: 'primary',
          label: '层级',
          options: [
            { label: '一级导航', value: 'primary' },
            { label: '二级导航', value: 'secondary' },
          ],
        },
        {
          name: 'nodeType',
          type: 'select',
          required: true,
          defaultValue: 'page',
          label: '节点类型',
          options: [
            { label: '站内页面', value: 'page' },
            { label: '外部链接', value: 'external' },
            { label: '分组容器', value: 'group' },
          ],
        },
        {
          name: 'href',
          type: 'text',
          label: '链接',
          admin: { description: '站内路径如 /archive，或外链如 https://...；分组容器留空' },
        },
        {
          name: 'parentKey',
          type: 'text',
          label: '父级标识',
          admin: { description: '二级导航所属一级分组的 key' },
        },
        {
          name: 'icon',
          type: 'text',
          label: '图标',
          admin: { description: '图标名，与前台 Icon 组件一致，如 layers / compass / tag' },
        },
        { name: 'sort', type: 'number', defaultValue: 0, label: '排序权重', admin: { description: '数字越小越靠前' } },
        { name: 'visible', type: 'checkbox', defaultValue: true, label: '前台可见' },
      ],
    },
  ],
}
