/**
 * 音乐播放器的纯逻辑层（零 DOM 依赖），由 MusicPlayer.astro 的客户端脚本调用。
 *
 * 抽出来的理由：原来 1100 行脚本整体 `@ts-nocheck`，其中 LRC 解析、制作信息行识别、
 * 歌单归一化这些是最容易出错、也最值得单测的部分，却和 DOM 绑在一起没法测。
 * 这里全部带类型，tests/music-player-core.test.ts 直接覆盖。
 */

/** Meting 接口归一化后的一首歌 */
export interface Track {
  title: string
  artist: string
  cover: string
  url: string
  /** 歌曲 id：换端点重建音频/歌词地址全靠它 */
  id: string
  /** Meting 的 lrc 字段：不是歌词正文，而是「再请求一次拿歌词」的地址 */
  lyricUrl: string
}

/** LRC 解析后的一行 */
export interface LyricLine {
  /** 秒 */
  time: number
  text: string
}

/** localStorage 里持久化的播放器状态 */
export interface SavedState {
  index?: unknown
  volume?: unknown
  muted?: unknown
  shuffle?: unknown
  repeatOne?: unknown
  favorites?: unknown
}

/** 秒 → "m:ss"；非法值返回 "0:00" */
export const formatTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

/**
 * 只接受 http(s) 绝对地址；页面是 https 时把 http 升级为 https（避免混合内容被拦）。
 * 解析失败或非 http(s) 一律返回空串。
 */
export const safeUrl = (value: unknown, base: string): string => {
  if (!value) return ''
  try {
    const parsed = new URL(String(value), base)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    if (base.startsWith('https:') && parsed.protocol === 'http:') {
      parsed.protocol = 'https:'
    }
    return parsed.toString()
  } catch {
    return ''
  }
}

/** 压缩空白并截断到 180 字；空值回退 fallback */
export const cleanText = (value: unknown, fallback: string): string => {
  const text = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  return (text || fallback).slice(0, 180)
}

/** 收藏用的曲目唯一键（标题 + 歌手 + 地址） */
export const getTrackKey = (track: Pick<Track, 'title' | 'artist' | 'url'>): string =>
  `${track.title}\u0000${track.artist}\u0000${track.url}`

/** 相对/绝对地址 → 以 baseUrl 为基准的绝对地址；失败返回空串 */
export const resolveTrackUrl = (raw: unknown, baseUrl: string): string => {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  try {
    return new URL(value, baseUrl).href
  } catch {
    return ''
  }
}

/**
 * 从 Meting 返回的 item 里挖歌曲 id。
 * 各镜像都不直接给 `id` 字段，但 type=url&id=xxx 这个形式里一定带着歌曲 id。
 */
export const extractTrackId = (
  item: { id?: unknown; url?: unknown; src?: unknown; lrc?: unknown } | null | undefined,
  base: string,
): string => {
  const direct = String(item?.id ?? '').trim()
  if (direct) return direct
  for (const raw of [item?.url, item?.src, item?.lrc]) {
    const value = String(raw ?? '').trim()
    if (!value) continue
    try {
      const found = new URL(value, base).searchParams.get('id')
      if (found && /^\d+$/.test(found)) return found
    } catch {
      // 不是合法 URL，跳过
    }
  }
  return ''
}

/**
 * Meting 歌单响应 → 归一化曲目列表（最多 250 首）。
 * 有 url 直接用；只有 id 也能播（loadCurrentAudio 会按 id 重建地址），两者都没有才丢掉。
 */
export const normalizePlaylist = (payload: unknown[], activeApiBase: string, pageBase: string): Track[] => {
  if (!Array.isArray(payload)) return []
  const baseUrl = new URL(activeApiBase, pageBase).href
  return payload
    .slice(0, 250)
    .map((item) => {
      const raw = (item ?? {}) as Record<string, unknown>
      return {
        title: cleanText(raw.title ?? raw.name, '未知歌曲'),
        artist: cleanText(raw.author ?? raw.artist, '未知歌手'),
        cover: safeUrl(raw.pic ?? raw.cover ?? raw.image, pageBase),
        url: resolveTrackUrl(raw.url ?? raw.src, baseUrl),
        id: extractTrackId(raw, pageBase),
        lyricUrl: resolveTrackUrl(raw.lrc, baseUrl),
      }
    })
    .filter((track) => track.url || track.id)
}

/** 按歌曲 id 在某个端点上重建音频地址（server=netease&type=url&id=xxx） */
export const resolveAudioUrl = (track: Pick<Track, 'id'>, base: string, pageBase: string): string => {
  if (!track.id) return ''
  const url = new URL(base, pageBase)
  url.searchParams.set('server', 'netease')
  url.searchParams.set('type', 'url')
  url.searchParams.set('id', String(track.id))
  return url.href
}

/**
 * 随机播放时随机挑一首不同的歌；非随机或不足两首时按方向顺移。
 * 入参是当前下标，返回值不做取模（调用方 showTrack 会处理）。
 */
export const getAdjacentIndex = (currentIndex: number, direction: -1 | 1, length: number, shuffle: boolean): number => {
  if (!shuffle || length < 2) return currentIndex + direction
  let candidate = currentIndex
  for (let attempts = 0; attempts < length * 2 && candidate === currentIndex; attempts += 1) {
    candidate = Math.floor(Math.random() * length)
  }
  return candidate === currentIndex ? currentIndex + direction : candidate
}

// ---------- LRC 歌词 ----------

const LRC_TIME = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

/**
 * 制作信息行：不是歌词，只是唱片信息（"作词 : 赵雷"、"演唱：陈一豪"）。
 * 不滤掉的话前奏几十秒全在滚「作词 / 作曲 / 编曲」。
 *
 * 三层规则：
 *   1. 枚举中文制作名目；
 *   2. 英文制作字段（含中英混写「弦乐监制 Strings Directed by：胡静成」）；
 *   3. 结构规则：冒号前是短名目、冒号后是无句读的机构名（整行 ≤ 40 字），
 *      且冒号前不以人称代词结尾（歌词的冒号几乎都在「我/你/他…」之后）。
 */
const CREDIT_WORD =
  /^\s*(作词|作曲|编曲|制作人|出品|发行|录音|混音|母带|监制|和声|吉他|贝斯|鼓|弦乐|演唱|歌手|音乐团队|企划|统筹|封面|词|曲|特别鸣谢|营销|推广|吉他手|贝斯手|鼓手|键盘|钢琴|弦乐编写|弦乐监制|配唱制作人|主唱|低音|和音|人声|录音师|录音室|混音师|混音室|第一小提琴|第二小提琴|小提琴|大提琴|中提琴|长笛|萨克斯|打击乐|电吉他|木吉他|原声吉他|管弦乐|人声录制|录音棚|混音棚|母带棚|合音)\s*[:：]/i
const CREDIT_EN =
  /^\s*(electric\s+)?(guitar|piano|bass|drum|vocal|voice|string|strings|cello|violin|viola|flute|sax|percussion|keyboards?|program|pgm|choir|orchestra|mixing|master|arrang|record|engineer|producer|production|written|writer|compos|perform)(?:\w*|[^\x00-\x7F]{0,6})\s*[:：]/i
const CREDIT_EN_WORD =
  /\b(produced|producer|composed|composer|arranged|arrangement|recorded|mixing|mastered|engineer|directed|vocal|choir|strings|performer|lyrics?|written|mixed|session|master)\b/i
const CREDIT_SHAPE = /^[^:：]{1,14}[:：][^,，。.？?！!]{1,24}$/
const LYRIC_COLON_TAIL = /[我你他她它咱谁啥哪哦啊呢吧了吗呀嘛的说问答叫喊笑哭走来回想看]$/
const CREDIT_FOREIGN = /^[A-Za-z][A-Za-z\s.'&/-]{2,40}[:：][^\x00-\x7F]{1,8}$/

export const isCreditLine = (text: string): boolean => {
  if (CREDIT_WORD.test(text) || CREDIT_EN.test(text) || CREDIT_FOREIGN.test(text)) return true
  const head = text.split(/[:：]/)[0]
  if (CREDIT_EN_WORD.test(head)) return true
  if (text.length > 40 || !CREDIT_SHAPE.test(text)) return false
  return !LYRIC_COLON_TAIL.test(head.trim())
}

/**
 * 解析 LRC：返回按时间升序的 [{ time, text }]。
 *
 * 有一类歌的 lrc 是纯文本、一个时间戳都没有（外文歌、老歌很常见）。
 * 这时按歌曲时长把歌词行均分成时间轴；没有时长就按 4 秒一句走。
 */
export const parseLrc = (raw: string, duration = 0): LyricLine[] => {
  // 非字符串输入（如接口返回 null）不能走 String(raw)：那会把 "null"/"undefined"
  // 当成一行歌词，表现是切到某首歌时第一行永远显示 "null"。
  if (typeof raw !== 'string') return []
  const lines: LyricLine[] = []
  const plain: string[] = []
  let stamped = 0
  for (const line of raw.split(/\r?\n/)) {
    // 一行可能有多个时间戳（副歌重复段），逐个收集
    const stamps: number[] = []
    let match: RegExpExecArray | null
    LRC_TIME.lastIndex = 0
    while ((match = LRC_TIME.exec(line)) !== null) {
      const [, mm, ss, frac] = match
      // 三段式 [mm:ss.xxx] 的毫秒：".5" 是 500ms，要补零成 "500"
      const millis = frac ? Number(frac.padEnd(3, '0')) : 0
      stamps.push(Number(mm) * 60 + Number(ss) + millis / 1000)
    }
    const text = line.replace(LRC_TIME, '').trim()
    if (!text || isCreditLine(text)) continue
    if (!stamps.length) {
      plain.push(text)
      continue
    }
    stamped += 1
    for (const time of stamps) lines.push({ time, text })
  }
  if (!stamped && plain.length) {
    const total = Number.isFinite(duration) && duration > plain.length * 2 ? duration : 0
    const step = total ? total / plain.length : 4
    plain.forEach((text, index) => lines.push({ time: index * step, text }))
  }
  lines.sort((a, b) => a.time - b.time)
  return lines
}

/**
 * 按当前播放时间找到该高亮的行下标；位于首句之前返回 -1。
 * 容差 0.15s：LRC 时间戳精度到 0.1s，timeupdate 约 250ms 一跳。
 */
export const findLyricIndex = (lyricLines: LyricLine[], time: number): number => {
  let next = -1
  for (let i = 0; i < lyricLines.length; i += 1) {
    if (lyricLines[i].time <= time + 0.15) next = i
    else break
  }
  return next
}

/** 把 localStorage 读出来的任意值收敄成合法的 SavedState（favorites 只留字符串、最多 250 个） */
export const coerceSavedState = (
  raw: unknown,
): { index: number; volume: number; muted: boolean; shuffle: boolean; repeatOne: boolean; favorites: Set<string> } => {
  const saved = (raw && typeof raw === 'object' ? raw : {}) as SavedState
  const favorites = new Set<string>(
    Array.isArray(saved.favorites)
      ? saved.favorites.filter((v): v is string => typeof v === 'string').slice(0, 250)
      : [],
  )
  return {
    index: Number.isInteger(saved.index) ? (saved.index as number) : 0,
    volume: Number.isFinite(saved.volume) ? Math.min(1, Math.max(0, saved.volume as number)) : 0.72,
    muted: Boolean(saved.muted),
    shuffle: Boolean(saved.shuffle),
    repeatOne: Boolean(saved.repeatOne),
    favorites,
  }
}
