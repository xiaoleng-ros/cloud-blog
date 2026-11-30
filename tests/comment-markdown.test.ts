/**
 * apps/cms/src/lib/comment-markdown.ts 单元测试
 *
 * 评论是完全不可信的第三方输入，这个模块是把它塞进 innerHTML 前的最后一道防线。
 * 重点验证三件事：危险内容被剥、合法排版被留、渲染异常不会把评论列表打挂。
 *
 * 通过 scripts/render-parity/loader.mjs 解析 `cloud-blog/shared/*` 与无扩展名相对导入。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { renderCommentMarkdown, commentToPlainText } from '../apps/cms/src/lib/comment-markdown.ts'

describe('renderCommentMarkdown：危险内容', () => {
  test('script / iframe / 事件属性一律剥掉', () => {
    const out = renderCommentMarkdown(
      '<script>alert(1)</script><iframe src="https://music.163.com/x"></iframe><b onclick="alert(1)">x</b>',
    )
    assert.doesNotMatch(out, /<script/i)
    assert.doesNotMatch(out, /<iframe/i)
    assert.doesNotMatch(out, /onclick/i)
    assert.match(out, /<b>x<\/b>/)
  })

  test('评论白名单比正文更紧：video / audio / details 不允许', () => {
    const out = renderCommentMarkdown(
      '<video src="https://a.com/v.mp4"></video><audio src="https://a.com/a.mp3"></audio><details><summary>s</summary>c</details>',
    )
    assert.doesNotMatch(out, /<video/i)
    assert.doesNotMatch(out, /<audio/i)
    assert.doesNotMatch(out, /<details/i)
    // 内容本身保留（unwrap），summary 文字不丢
    assert.match(out, /s/)
  })

  test('评论不允许 style 属性（白名单不含 style）', () => {
    const out = renderCommentMarkdown('<span style="position:fixed;top:0" class="wl-emoji">x</span>')
    assert.doesNotMatch(out, /style=/i)
    assert.match(out, /class="wl-emoji"/)
  })

  test('javascript: 链接被剥掉', () => {
    const out = renderCommentMarkdown('[x](javascript:alert(1))')
    assert.doesNotMatch(out, /javascript:/i)
  })

  test('Waline 客户端预转的表情 img 存活并带 class', () => {
    const out = renderCommentMarkdown('<img class="wl-emoji" src="/waline-emojis/weibo/xx.png" alt="xx">')
    assert.match(out, /<img[^>]*class="wl-emoji"/)
    assert.match(out, /src="\/waline-emojis\/weibo\/xx\.png"/)
  })
})

describe('renderCommentMarkdown：链接与图片增强', () => {
  test('所有 a 标签被强制 target=_blank + ugc/nofollow', () => {
    const out = renderCommentMarkdown('[x](https://example.com)')
    assert.match(out, /<a[^>]*target="_blank"/)
    assert.match(out, /rel="ugc nofollow noreferrer noopener"/)
  })

  test('img 被强制 lazy + no-referrer', () => {
    const out = renderCommentMarkdown('![alt](https://a.com/x.png)')
    assert.match(out, /loading="lazy"/)
    assert.match(out, /decoding="async"/)
    assert.match(out, /referrerpolicy="no-referrer"/)
  })
})

describe('renderCommentMarkdown：排版', () => {
  test('GFM：任务列表、表格、删除线', () => {
    const out = renderCommentMarkdown('- [x] done\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n~~gone~~')
    // input 不在评论白名单，checkbox 被 unwrap；列表结构 class 与文本保留
    assert.match(out, /contains-task-list/)
    assert.match(out, /<table>/)
    assert.match(out, /<del>gone<\/del>/)
  })

  test('单个换行转 <br>（与 Waline breaks:true 一致）', () => {
    const out = renderCommentMarkdown('line1\nline2')
    assert.match(out, /line1/)
    assert.match(out, /<br ?\/?>/)
    assert.match(out, /line2/)
  })

  test('代码块里的换行不转 <br>', () => {
    const out = renderCommentMarkdown('```\na\nb\n```')
    assert.doesNotMatch(out, /<br/)
    assert.match(out, /a\nb/)
  })

  test('代码块与行内代码的内容被转义', () => {
    const out = renderCommentMarkdown('`<script>`')
    assert.doesNotMatch(out, /<script/)
  })
})

describe('renderCommentMarkdown：边界与健壮性', () => {
  test('空字符串 / 空白 / null 返回空串', () => {
    assert.equal(renderCommentMarkdown(''), '')
    assert.equal(renderCommentMarkdown('   \n  '), '')
    assert.equal(renderCommentMarkdown(null), '')
    assert.equal(renderCommentMarkdown(undefined), '')
  })

  test('代码高亮（shiki）不是必需的，纯代码块也能渲染', () => {
    const out = renderCommentMarkdown('```js\nconst x = 1\n```')
    assert.match(out, /<pre/)
    assert.match(out, /<code/)
    assert.match(out, /const x = 1/)
  })
})

describe('commentToPlainText', () => {
  test('去掉标签并合并空白', () => {
    assert.equal(commentToPlainText('# hi\n\n- a\n- b  '), 'hi a b')
  })

  test('HTML 实体被解码', () => {
    assert.equal(commentToPlainText('a &amp; b &lt;c&gt;'), 'a & b <c>')
  })

  test('空输入返回空串', () => {
    assert.equal(commentToPlainText(''), '')
  })
})
