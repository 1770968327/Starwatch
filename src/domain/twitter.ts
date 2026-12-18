import { replyEntry } from './replies'
import { load } from 'cheerio/slim'
import { DAY, isChinese, teaser, type Source, type Story } from '../shared/model'
import { classify, clean, hash, eventKey } from './parse'
import { officialX, isCompanyX, isExpertX, xIndex } from '../shared/official'
import type { request } from '../rules/http'

export function accountOf(input: string) {
  const match =
    /^(?:(?:https:\/\/)?(?:www\.|mobile\.)?(?:twitter|x)\.com\/|@)?([a-z0-9_]{1,15})(?:\/)?(?:\?[^#\s]*)?$/i.exec(
      input.trim()
    )
  const name = match?.[1]?.toLowerCase()
  if (
    !name ||
    /^(?:i|home|login|messages|settings|search|notifications|intent|privacy|explore|tos|share|compose|hashtag)$/.test(
      name
    )
  )
    throw Error('请输入 X 用户名或账号主页链接')
  return name
}

function profile(url: string) {
  const name = /^https:\/\/x\.com\/([a-zA-Z0-9_]{1,15})\/?$/i.exec(url)?.[1].toLowerCase()
  if (!name) throw Error('请输入有效的 X 账号主页地址')
  return name
}

function status(href: string) {
  return /^(?:https:\/\/(?:www\.)?(?:twitter|x)\.com)?\/([a-z0-9_]{1,15})\/status\/(\d{10,20})\/?(?:\?[^#]*)?$/i.exec(
    href
  )
}

// X's public desktop profile can omit <time>. Modern post IDs contain the
// millisecond timestamp above the 22 low bits. Never use the sync time as a date.
function postTime(id: string, datetime?: string) {
  const explicit = Date.parse(datetime || '')
  return Number.isFinite(explicit) ? explicit : Number(BigInt(id) >> 22n) + 1288834974657
}

export function twitterPosts(html: string, source: Source, now = Date.now()): Story[] {
  const account = profile(source.url)
  const $ = load(html)
  $('script,style,svg,noscript,iframe,button,[data-slot="embedded-tweet-frame"],article article').remove()
  const posts = new Map<string, Story>()
  let valid = 0
  for (const article of $('article').slice(0, 60).toArray()) {
    const row = $(article)
    if (
      row
        .find('[data-testid="socialContext"]')
        .text()
        .match(/\breposted\b|\bretweeted\b|转帖|转发/i)
    )
      continue
    const indicator = row.find('[data-testid="replyIndicator"]')
    const link = row.find('a[href*="/status/"]').first()
    const match = status(link.attr('href') || '')
    if (!match || match[1].toLowerCase() !== account) continue
    const id = match[2]
    if (posts.has(id)) continue
    const message = row.find('[data-testid="tweetText"],div[lang],p[lang]').first()
    row.find('br').replaceWith('\n')
    message.find('img[alt]').each((_, img) => {
      $(img).replaceWith($('<span>').text($(img).attr('alt') || ''))
    })
    // Public X Articles use a separate linked preview with a headline and excerpt.
    const card = !message.length
      ? row
          .find('a[href*="/status/"]')
          .filter((_, n) => {
            const ref = status($(n).attr('href') || '')
            return (
              ref?.[1].toLowerCase() === account &&
              ref[2] === id &&
              !!$(n).find('img[alt="Article cover image"], [data-testid="twitterArticleRichTextView"]').length
            )
          })
          .first()
      : undefined
    const preview =
      card
        ?.find('div[dir="auto"]')
        .map((_, n) => clean($(n).text()))
        .get()
        .filter(Boolean) || []
    const body = preview.length
      ? preview.join('\n')
      : message.text().split(/\n+/).map(clean).filter(Boolean).join('\n')
    const addressed = /^(?:@([A-Za-z0-9_]{1,15})\b)/.exec(body)
    const response = /(?:replying to|回复|回覆)\s*@(\w{1,15})\b/i.exec(row.text().slice(0, 180))
    const mention =
      addressed &&
      addressed[1].toLowerCase() !== account &&
      !/^@\w+\s+(?:\+|&|and\b|is\b|was\b|has\b|just\b|started\b)/i.test(body)
    const replying = !!(indicator.length || mention || response)
    const image = row.find('img[src^="https://pbs.twimg.com/media/"]').first().attr('src')
    const video = row.find('video,[data-testid="videoPlayer"]').length > 0
    if (!body && !image && !video) continue
    valid++
    const published = postTime(id, link.find('time').attr('datetime'))
    if (published > now + 60000 || published < now - 45 * DAY) continue
    if (replying) {
      const reply = replyEntry(source, id, body, published, { to: response?.[1] || addressed?.[1] }, image)
      if (reply) posts.set(id, reply)
      continue
    }
    const url = 'https://x.com/' + account + '/status/' + id
    const summary = body || (video ? '这条帖文包含视频，可在 X 查看。' : '这条帖文包含图片。')
    const title = teaser(summary.split('\n')[0], 92)
    const extra = classify(title, summary, source)
    const product = officialX(source.id)
    // Keep the status ID even if an official launch also has a newsroom version.
    const release = product
      ? eventKey(title.replace(/\bis here\b|\bis our new flagship\b/i, 'is now available'))
      : ''
    if (product) {
      extra.score = 99
      extra.reasons.unshift('官方 X 原创帖 · 最高优先级')
    }
    if (!product && (isCompanyX(source.id) || isExpertX(source.id))) {
      extra.score = Math.max(extra.score, isCompanyX(source.id) ? 86 : 82)
      extra.reasons.unshift(isCompanyX(source.id) ? '官方账号动态' : '核心人物发言')
    }
    posts.set(id, {
      ...extra,
      id: hash(url),
      event: 'x:' + id,
      ...(release.startsWith('release:') ? { coverage: release } : {}),
      ...(preview.length ? { xArticle: true } : {}),
      source: source.id,
      sourceName: source.name,
      url,
      published,
      lang: isChinese(summary) ? 'zh' : 'en',
      title,
      summary,
      image,
      tags: [...new Set(['@' + account, 'X 动态', ...(product ? [product] : []), ...extra.tags])].slice(0, 6),
      reasons: ['关注的 X 账号', ...extra.reasons],
      readAt: 0,
      savedAt: 0
    })
  }
  if (!valid) throw Error('X 未提供可读取的公开原创帖文')
  if (!posts.size) throw Error('X 公开主页暂未显示近 45 天的原创帖文')
  return [...posts.values()].sort((a, b) => b.published - a.published)
}

export async function twitterFeed(source: Source, fetch: typeof request, now = Date.now()): Promise<Story[]> {
  const account = profile(source.url)
  const result = await fetch('https://x.com/' + (xIndex.get(source.id)?.handle || account), {
    timeout: 11000,
    redirects: 0
  })
  return twitterPosts(result.data.toString('utf8'), source, now)
}
