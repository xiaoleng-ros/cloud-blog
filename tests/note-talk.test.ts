/**
 * packages/shared/note-talk.ts 单元测试
 *
 * 首页「说说」轮播条的文案提取由前台 Astro 模板与 CMS 渲染层共用，
 * 这里锁住三件事：
 * 1. Markdown 压成一行纯文本（剥语法、留内容、合并空白）；
 * 2. 排序稳定（日期倒序，同日按 id 升序），无内容条目被过滤；
 * 3. 正文为空时依次回退到摘要、标题；超长按字符数截断并加省略号。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  NOTE_TALK_PLACEHOLDER,
  markdownToInlineText,
  noteTalkLines,
  type NoteTalkSource,
} from '../packages/shared/note-talk.ts'

const note = (
  id: string | number,
  date: string,
  body: string,
  extra: Record<string, unknown> = {},
): NoteTalkSource => ({
  id,
  data: { date, ...extra },
  body,
})

describe('markdownToInlineText：Markdown → 单行纯文本', () => {
  test('剥掉标题/加粗/行内代码/删除线等语法，保留可读内容', () => {
    const md = '## 今天的记录\n\n**重点**是看完了 `book`，~~删掉~~这一句。'
    assert.equal(markdownToInlineText(md), '今天的记录 重点是看完了 book，删掉这一句。')
  })

  test('代码块整段跳过，链接留文字、图片与 HTML 标签去掉', () => {
    const md = [
      '先看日志',
      '',
      '```bash',
      'netstat -ano | grep :9527',
      '```',
      '',
      '[博客](https://example.com) ![图](./a.png) <span>高亮</span>',
    ].join('\n')
    assert.equal(markdownToInlineText(md), '先看日志 博客 高亮')
  })

  test('引用与列表去掉行首标记，行内空白合并为单个空格', () => {
    const md = '> 引用第一行\n\n- 第一条\n- 第二条  多了   空格'
    assert.equal(markdownToInlineText(md), '引用第一行 第一条 第二条 多了 空格')
  })

  test('空串 / 非字符串 / 纯空白返回空串', () => {
    assert.equal(markdownToInlineText(''), '')
    assert.equal(markdownToInlineText('   \n\n '), '')
    assert.equal(markdownToInlineText(null), '')
    assert.equal(markdownToInlineText(undefined), '')
    assert.equal(markdownToInlineText(123), '')
  })
})

describe('noteTalkLines：轮播文案数组', () => {
  test('没有随笔时返回空数组（由调用方用 NOTE_TALK_PLACEHOLDER 兜底）', () => {
    assert.deepEqual(noteTalkLines([]), [])
    assert.equal(NOTE_TALK_PLACEHOLDER, '记录生活与思考的碎片…')
  })

  test('按日期倒序排列；同一天按 id 升序做稳定兜底', () => {
    const lines = noteTalkLines([
      note('b', '2026-01-02', '第二天的'),
      note('2', '2026-01-03T08:00:00Z', '同一天的后一个 id'),
      note('1', '2026-01-03T09:00:00Z', '同一天的前一个 id'),
      note('a', '2025-12-31', '最早的一条'),
    ])
    assert.deepEqual(lines, ['同一天的前一个 id', '同一天的后一个 id', '第二天的', '最早的一条'])
  })

  test('正文为空时依次回退到摘要、标题；都没有则跳过该条', () => {
    const lines = noteTalkLines([
      note('1', '2026-01-03', ''),
      note('2', '2026-01-02', '', { description: '**摘要**文案' }),
      note('3', '2026-01-01', '', { title: '只有标题' }),
      note('4', '2025-12-31', '   '),
    ])
    assert.deepEqual(lines, ['摘要文案', '只有标题'])
  })

  test('超过 maxChars 按 Unicode 码点截断并追加省略号（emoji 不被截半）', () => {
    const long = '一二三四五六七八九十😀'.repeat(10)
    const [line] = noteTalkLines([note('1', '2026-01-01', long)], 12)
    assert.equal(Array.from(line).length, 13) // 12 个字符 + 省略号
    assert.ok(line.endsWith('…'))
    assert.ok(!line.includes('\uFFFD'))
  })

  test('未超长时不截断、不加省略号', () => {
    const [line] = noteTalkLines([note('1', '2026-01-01', '短短一句话')], 80)
    assert.equal(line, '短短一句话')
  })
})
