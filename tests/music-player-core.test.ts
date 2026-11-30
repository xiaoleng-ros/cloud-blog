/**
 * apps/blog/src/lib/music-player-core.ts 单元测试
 *
 * 覆盖从 MusicPlayer.astro 抽出来的纯逻辑：LRC 解析、制作信息行识别、
 * 歌单归一化、地址安全化。这些原来和 DOM 绑在一起没法测。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  coerceSavedState,
  cleanText,
  extractTrackId,
  findLyricIndex,
  formatTime,
  getAdjacentIndex,
  getTrackKey,
  isCreditLine,
  normalizePlaylist,
  parseLrc,
  resolveAudioUrl,
  resolveTrackUrl,
  safeUrl,
} from '../apps/blog/src/lib/music-player-core.ts'

const PAGE = 'https://blog.example.com/posts/x'

describe('formatTime', () => {
  test('常规秒数 → m:ss', () => {
    assert.equal(formatTime(0), '0:00')
    assert.equal(formatTime(9), '0:09')
    assert.equal(formatTime(61), '1:01')
    assert.equal(formatTime(3661), '61:01')
  })
  test('非法值一律 0:00', () => {
    assert.equal(formatTime(-1), '0:00')
    assert.equal(formatTime(NaN), '0:00')
    assert.equal(formatTime(Infinity), '0:00')
  })
})

describe('safeUrl', () => {
  test('http(s) 绝对地址原样通过', () => {
    assert.equal(safeUrl('https://a.com/x.png', PAGE), 'https://a.com/x.png')
    assert.equal(safeUrl('http://a.com/x.png', 'http://blog.example.com/'), 'http://a.com/x.png')
  })
  test('https 页面下的 http 图片升级为 https（避免混合内容）', () => {
    assert.equal(safeUrl('http://a.com/x.png', PAGE), 'https://a.com/x.png')
  })
  test('相对地址按页面基址补全', () => {
    assert.equal(safeUrl('/img/x.png', PAGE), 'https://blog.example.com/img/x.png')
  })
  test('非 http(s) 协议与空值返回空串', () => {
    assert.equal(safeUrl('javascript:alert(1)', PAGE), '')
    assert.equal(safeUrl('data:image/png;base64,xxx', PAGE), '')
    assert.equal(safeUrl('', PAGE), '')
    assert.equal(safeUrl(null, PAGE), '')
    assert.equal(safeUrl(undefined, PAGE), '')
  })
  test('无法解析的字符串返回空串', () => {
    assert.equal(safeUrl('http://[invalid', PAGE), '')
  })
})

describe('cleanText', () => {
  test('压缩空白并截断到 180 字', () => {
    assert.equal(cleanText('  a   b \n c ', 'x'), 'a b c')
    assert.equal(cleanText('x'.repeat(500), 'x').length, 180)
  })
  test('空值回退 fallback', () => {
    assert.equal(cleanText('', '未知'), '未知')
    assert.equal(cleanText('   ', '未知'), '未知')
    assert.equal(cleanText(null, '未知'), '未知')
    assert.equal(cleanText(undefined, '未知'), '未知')
  })
})

describe('getTrackKey / resolveTrackUrl / resolveAudioUrl', () => {
  test('getTrackKey 用不可见分隔符拼接三段', () => {
    assert.equal(getTrackKey({ title: 'a', artist: 'b', url: 'c' }), 'a\u0000b\u0000c')
  })
  test('resolveTrackUrl 相对地址以 apiBase 为基准', () => {
    assert.equal(
      resolveTrackUrl('?type=url&id=1', 'https://m.example.com/api'),
      'https://m.example.com/api?type=url&id=1',
    )
    assert.equal(resolveTrackUrl('https://x.com/a.mp3', 'https://m.example.com/api'), 'https://x.com/a.mp3')
    assert.equal(resolveTrackUrl('', 'https://m.example.com/api'), '')
    assert.equal(resolveTrackUrl(null, 'https://m.example.com/api'), '')
  })
  test('resolveAudioUrl 拼出 netease url 查询', () => {
    const out = resolveAudioUrl({ id: '123' }, 'https://m.example.com/api', PAGE)
    const u = new URL(out)
    assert.equal(u.origin + u.pathname, 'https://m.example.com/api')
    assert.equal(u.searchParams.get('server'), 'netease')
    assert.equal(u.searchParams.get('type'), 'url')
    assert.equal(u.searchParams.get('id'), '123')
  })
  test('resolveAudioUrl 无 id 返回空串', () => {
    assert.equal(resolveAudioUrl({ id: '' }, 'https://m.example.com/api', PAGE), '')
  })
})

describe('extractTrackId', () => {
  test('优先取显式 id 字段', () => {
    assert.equal(extractTrackId({ id: ' 42 ', url: 'x?id=1' }, PAGE), '42')
  })
  test('从 url / src / lrc 的 ?id= 里挖', () => {
    assert.equal(extractTrackId({ url: 'https://m/api?server=netease&type=url&id=777' }, PAGE), '777')
    assert.equal(extractTrackId({ src: '?id=88' }, PAGE), '88')
    assert.equal(extractTrackId({ lrc: 'https://m/api?type=lrc&id=99' }, PAGE), '99')
  })
  test('非数字 id 不采信', () => {
    assert.equal(extractTrackId({ url: '?id=abc' }, PAGE), '')
  })
  test('什么都没有返回空串', () => {
    assert.equal(extractTrackId({}, PAGE), '')
    assert.equal(extractTrackId(null, PAGE), '')
  })
})

describe('normalizePlaylist', () => {
  const api = 'https://m.example.com/api'
  test('mikus 形态（title/author/pic/url/lrc）归一化', () => {
    const out = normalizePlaylist(
      [
        {
          title: ' 歌  名 ',
          author: '歌手',
          pic: 'https://p.example.com/1.jpg',
          url: 'https://m.example.com/api?server=netease&type=url&id=1',
          lrc: 'https://m.example.com/api?server=netease&type=lrc&id=1',
        },
      ],
      api,
      PAGE,
    )
    assert.equal(out.length, 1)
    assert.equal(out[0].title, '歌 名')
    assert.equal(out[0].artist, '歌手')
    assert.equal(out[0].cover, 'https://p.example.com/1.jpg')
    assert.equal(out[0].id, '1')
    assert.match(out[0].lyricUrl, /type=lrc&id=1/)
  })
  test('injahow 形态（name/artist/url/pic）同样支持', () => {
    const out = normalizePlaylist([{ name: 'N', artist: 'A', url: '?type=url&id=5' }], api, PAGE)
    assert.equal(out[0].title, 'N')
    assert.equal(out[0].id, '5')
  })
  test('相对 url 以命中端点为基准补全', () => {
    const out = normalizePlaylist([{ name: 'x', url: '?type=url&id=3' }], api, PAGE)
    assert.equal(out[0].url, 'https://m.example.com/api?type=url&id=3')
  })
  test('url 与 id 都没有的条目被丢弃', () => {
    const out = normalizePlaylist(
      [
        { name: 'nope', artist: 'a' },
        { name: 'ok', url: '?id=1' },
      ],
      api,
      PAGE,
    )
    assert.equal(out.length, 1)
    assert.equal(out[0].title, 'ok')
  })
  test('缺字段回退默认文案', () => {
    const out = normalizePlaylist([{ url: '?id=1' }], api, PAGE)
    assert.equal(out[0].title, '未知歌曲')
    assert.equal(out[0].artist, '未知歌手')
    assert.equal(out[0].cover, '')
  })
  test('非数组返回空列表', () => {
    assert.deepEqual(normalizePlaylist('nope' as unknown[], api, PAGE), [])
  })
})

describe('getAdjacentIndex', () => {
  test('非随机时按方向顺移（不取模）', () => {
    assert.equal(getAdjacentIndex(2, 1, 10, false), 3)
    assert.equal(getAdjacentIndex(2, -1, 10, false), 1)
    assert.equal(getAdjacentIndex(9, 1, 10, false), 10)
  })
  test('不足两首时不随机', () => {
    assert.equal(getAdjacentIndex(0, 1, 1, true), 1)
  })
  test('随机时一定不返回当前下标', () => {
    for (let i = 0; i < 50; i++) {
      const next = getAdjacentIndex(3, 1, 10, true)
      assert.notEqual(next, 3)
      assert.ok(next >= 0 && next < 10)
    }
  })
})

describe('isCreditLine', () => {
  test('中文制作名目', () => {
    for (const s of ['作词 : 赵雷', '作曲：某人', '编曲 : 团队', '演唱：陈一豪', '制作人：X']) {
      assert.ok(isCreditLine(s), `应识别为制作行：${s}`)
    }
  })
  test('英文与中英混写制作字段', () => {
    for (const s of [
      'Composed by：Vincent',
      'Electric guitar : 谷粟',
      '弦乐监制 Strings Directed by：胡静成',
      'PGM吉他：王传统',
    ]) {
      assert.ok(isCreditLine(s), `应识别为制作行：${s}`)
    }
  })
  test('外文机构名 + 短中文说明', () => {
    assert.ok(isCreditLine('Orchestra dei Misantropi：管弦乐'))
  })
  test('真歌词不能被误判', () => {
    for (const s of [
      '你望着我：用一只散漫的眼角',
      '我望着我：用一只散漫的眼角',
      '这里是北京，欢迎你',
      'la la la',
      '一句话没有冒号的歌词',
      '他说：这条路很长，要走一辈子',
    ]) {
      assert.ok(!isCreditLine(s), `不应识别为制作行：${s}`)
    }
  })
  test('枚举到的中文制作名目优先于长度规则', () => {
    // CREDIT_WORD 先命中直接返回 true，长度规则是「结构兜底」的约束，不推翻枚举结果
    assert.ok(isCreditLine(`作词：${'很'.repeat(50)}`))
  })
})

describe('parseLrc', () => {
  test('标准时间戳解析并按时间升序', () => {
    const lrc = '[00:10.50]second\n[00:05.00]first\n[01:00]third'
    const out = parseLrc(lrc)
    assert.deepEqual(
      out.map((l) => l.text),
      ['first', 'second', 'third'],
    )
    assert.equal(out[0].time, 5)
    assert.equal(out[1].time, 10.5)
    assert.equal(out[2].time, 60)
  })
  test('一行多个时间戳（副歌重复段）展开成多行', () => {
    const out = parseLrc('[00:10][01:30]副歌')
    assert.equal(out.length, 2)
    assert.equal(out[0].time, 10)
    assert.equal(out[1].time, 90)
    assert.equal(out[1].text, '副歌')
  })
  test('三段式毫秒：.5 → 500ms，.25 → 250ms', () => {
    assert.equal(parseLrc('[00:01.5]a')[0].time, 1.5)
    assert.equal(parseLrc('[00:01.25]a')[0].time, 1.25)
    assert.equal(parseLrc('[00:01.025]a')[0].time, 1.025)
  })
  test('制作信息行被滤掉', () => {
    const out = parseLrc('[00:00.00] 作词 : 赵雷\n[00:01.00] 真歌词')
    assert.deepEqual(
      out.map((l) => l.text),
      ['真歌词'],
    )
  })
  test('纯文本无时间戳：按 4 秒一句等距铺开', () => {
    const out = parseLrc('第一句\n第二句\n第三句')
    assert.deepEqual(
      out.map((l) => l.time),
      [0, 4, 8],
    )
  })
  test('纯文本 + 时长：铺满整首歌', () => {
    const out = parseLrc('a\nb\nc\nd', 40)
    assert.deepEqual(
      out.map((l) => l.time),
      [0, 10, 20, 30],
    )
  })
  test('有时长但行数太多（< 2 倍）退化为 4 秒一句', () => {
    const out = parseLrc('a\nb\nc', 5)
    assert.deepEqual(
      out.map((l) => l.time),
      [0, 4, 8],
    )
  })
  test('空字符串 / 空行 / 非字符串返回空数组', () => {
    assert.deepEqual(parseLrc(''), [])
    assert.deepEqual(parseLrc('\n\n  \n'), [])
    assert.deepEqual(parseLrc(null as unknown as string), [])
  })
  test('CRLF 换行兼容', () => {
    assert.deepEqual(
      parseLrc('[00:01]a\r\n[00:02]b').map((l) => l.text),
      ['a', 'b'],
    )
  })
})

describe('findLyricIndex', () => {
  const lines = [
    { time: 0, text: 'a' },
    { time: 10, text: 'b' },
    { time: 20, text: 'c' },
  ]
  test('位于首句之前返回 -1', () => {
    assert.equal(findLyricIndex([{ time: 5, text: 'x' }], 0), -1)
  })
  test('容差 0.15s：时间戳前 0.15s 内提前高亮', () => {
    // 9.9 + 0.15 = 10.05 >= 第二句时间戳 10，所以提前高亮第二句（设计如此）
    assert.equal(findLyricIndex(lines, 9.9), 1)
    assert.equal(findLyricIndex(lines, 10.1), 1)
    assert.equal(findLyricIndex(lines, 19.9), 2)
    assert.equal(findLyricIndex(lines, 20.0), 2)
  })
  test('空列表返回 -1', () => {
    assert.equal(findLyricIndex([], 10), -1)
  })
})

describe('coerceSavedState', () => {
  test('合法状态原样恢复', () => {
    const s = coerceSavedState({
      index: 3,
      volume: 0.5,
      muted: true,
      shuffle: true,
      repeatOne: false,
      favorites: ['a', 'b'],
    })
    assert.equal(s.index, 3)
    assert.equal(s.volume, 0.5)
    assert.equal(s.muted, true)
    assert.equal(s.shuffle, true)
    assert.equal(s.repeatOne, false)
    assert.deepEqual([...s.favorites], ['a', 'b'])
  })
  test('非法字段回退默认值', () => {
    const s = coerceSavedState({ index: 'x', volume: 99, muted: 'yes', favorites: 'nope' })
    assert.equal(s.index, 0)
    assert.equal(s.volume, 1)
    assert.equal(s.muted, true)
    assert.equal(s.favorites.size, 0)
  })
  test('favorites 只留字符串并截断到 250', () => {
    const favs = Array.from({ length: 300 }, (_, i) => String(i))
    const s = coerceSavedState({ favorites: favs })
    assert.equal(s.favorites.size, 250)
    assert.ok([...s.favorites].every((v) => typeof v === 'string'))
  })
  test('null / 非对象输入', () => {
    const s = coerceSavedState(null)
    assert.equal(s.volume, 0.72)
    assert.equal(s.index, 0)
    assert.equal(coerceSavedState('junk').shuffle, false)
  })
})
