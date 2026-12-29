import { load } from 'cheerio/slim'
import { DAY, clip, isChinese, norm, type Source, type Story, type Article } from '../shared/model'
import { classify, clean, eventKey, hash, parseFeed } from './parse'
import { publicError, type request } from '../rules/http'

type Fetch = typeof request
const hn = 'https://news.ycombinator.com/item?id='
const api = 'https://hacker-news.firebaseio.com/v0/item/'
const search = 'https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=50'
const short = { timeout: 8000, cap: 1500000, redirects: 0 }

function entry(
  s: Source,
  url: string,
  title: string,
  summary: string,
  published: number,
  publisher: string
): Story {
  return {
    source: s.id,
    sourceName: s.name,
    id: hash(s.searchTerm ? 'radar:' + s.id + ':' + url : url),
    url,
    title,
    summary,
    publisher,
    lang: isChinese(title) ? 'zh' : 'en',
    event: eventKey(title),
    published,
    readAt: 0,
    savedAt: 0,
    ...classify(title, summary, s)
  }
}
function plain(html: unknown) {
  if (typeof html !== 'string') return ''
  const $ = load(html.slice(0, 12000))
  $('script,style').remove()
  return clip(clean($.root().text()), 520)
}
export async function hnStories(s: Source, fetch: Fetch, now: number) {
  const term = s.searchTerm
  const address = search + (term ? '&query=' + encodeURIComponent(term) : '&numericFilters=points%3E30')
  const hits = JSON.parse((await fetch(address, short)).data.toString('utf8'))?.hits
  if (!Array.isArray(hits)) throw Error('HN 搜索返回格式异常')
  const rows: Story[] = []
  for (const hit of hits.slice(0, 50)) {
    if (!/^\d{1,14}$/.test(hit?.objectID) || typeof hit.title !== 'string') continue
    const title = clip(clean(hit.title), 230)
    const time = Date.parse(hit.created_at)
    if (!Number.isFinite(time) || time < now - 7 * DAY || time > now + 60000 || title.length < 2) continue
    if (
      term
        ? !norm(title).includes(norm(term))
        : !/\b(ai|llm|gpu|llama|agent[s]?|codex|claude|gemini|gpt|openai|anthropic|deepseek|mcp)\b/i.test(
            title
          )
    )
      continue
    const stats = [
      Number.isSafeInteger(hit.points) ? hit.points + ' 分' : '',
      Number.isSafeInteger(hit.num_comments) ? hit.num_comments + ' 条评论' : ''
    ].filter(Boolean)
    rows.push(entry(s, hn + hit.objectID, title, stats.join(' · '), time, 'Hacker News'))
  }
  return rows.slice(0, 15)
}

async function newsStories(s: Source, fetch: Fetch, now: number) {
  const term = s.searchTerm!
  const region = isChinese(term) ? '&hl=zh-CN&gl=CN&ceid=CN:zh-Hans' : '&hl=en-US&gl=US&ceid=US:en'
  const url =
    'https://news.google.com/rss/search?q=' +
    encodeURIComponent('"' + term.replace(/"/g, ' ') + '" when:7d') +
    region
  const xml = (await fetch(url, short)).data.toString('utf8')
  if (/<rss\b/i.test(xml) && /<channel\b/i.test(xml) && !/<item\b/i.test(xml)) return []
  return parseFeed(xml, { ...s, lang: 'en' }, now)
    .filter(
      (r) =>
        /^https:\/\/news\.google\.com\/rss\/articles\/[\w-]+(?:\?oc=\d+)?$/.test(r.url) &&
        !r.precision &&
        r.published >= now - 7 * DAY &&
        norm(r.title).includes(norm(term))
    )
    .slice(0, 20)
    .map((r) => {
      const split = r.title.lastIndexOf(' - ')
      const title = split > 1 ? r.title.slice(0, split) : r.title
      const publisher = split > 1 ? r.title.slice(split + 3, split + 83) : 'Google 新闻'
      return {
        ...r,
        id: hash('radar:' + s.id + ':' + r.url),
        title,
        publisher,
        summary: '',
        event: eventKey(title)
      }
    })
}

export async function activeSearch(s: Source, fetch: Fetch, now: number) {
  const channels = ['Google 新闻', 'HN']
  const answers = await Promise.allSettled([newsStories(s, fetch, now), hnStories(s, fetch, now)])
  const rows: Story[] = [],
    errors: string[] = [],
    ok: string[] = []
  answers.forEach((a, i) => {
    if (a.status === 'fulfilled') {
      ok.push(channels[i])
      rows.push(...a.value)
    } else errors.push(channels[i] + ' · ' + publicError(a.reason))
  })
  if (!ok.length) throw Error(errors.join(' / '))
  // Never let a search result replace an original subscription, even for identical URLs.
  return {
    items: [...new Map(rows.map((r) => [r.url, r])).values()],
    route: ok.join(' + '),
    partial: errors.join(' / ')
  }
}

export async function redditStories(s: Source, community: string, fetch: Fetch, now: number) {
  const json = await fetch('https://www.reddit.com/r/' + community + '/new.json?limit=30&raw_json=1', {
    ...short,
    timeout: 5000
  })
  const children = JSON.parse(json.data.toString('utf8'))?.data?.children
  if (!Array.isArray(children)) throw Error('Reddit 格式异常')
  const items: Story[] = []
  for (const child of children.slice(0, 30)) {
    const p = child?.data
    if (
      child?.kind !== 't3' ||
      p?.subreddit?.toLowerCase() !== community.toLowerCase() ||
      p.over_18 ||
      p.stickied ||
      p.promoted ||
      typeof p.title !== 'string'
    )
      continue
    const path = /^\/r\/(\w+)\/comments\/([a-z0-9]+)\/(?:[\w-]+\/)?$/i.exec(p.permalink)
    const time = p.created_utc * 1000
    if (
      !path ||
      path[1].toLowerCase() !== community.toLowerCase() ||
      path[2] !== p.id ||
      !Number.isFinite(time) ||
      time > now + 60000 ||
      time < now - 7 * DAY
    )
      continue
    items.push(
      entry(
        s,
        'https://www.reddit.com' + p.permalink,
        clip(clean(p.title), 230),
        typeof p.selftext === 'string' ? clip(clean(p.selftext), 500) : '',
        time,
        'Reddit · ' + community
      )
    )
  }
  if (!items.length) throw Error('Reddit 没有近期可读取的条目')
  return items
}

export async function hnDiscussion(story: Story, fetch: Fetch): Promise<Article | undefined> {
  const id = /^https:\/\/news\.ycombinator\.com\/item\?id=(\d{1,14})$/.exec(story.url)?.[1]
  if (!id) return
  const read = async (n: number) =>
    JSON.parse(
      (await fetch(api + n + '.json', { ...short, timeout: 4500, cap: 350000 })).data.toString('utf8')
    )
  const root = await read(Number(id))
  if (
    root?.id !== Number(id) ||
    root.type !== 'story' ||
    root.deleted ||
    root.dead ||
    !Array.isArray(root.kids)
  )
    return
  const comments = await Promise.all(
    root.kids.slice(0, 4).map(async (n: number) => {
      if (!Number.isSafeInteger(n) || n <= 0) return
      const c = await read(n).catch(() => null)
      if (c?.id !== n || c.parent !== root.id || c.type !== 'comment' || c.deleted || c.dead) return
      const text = plain(c.text)
      if (text)
        return {
          type: 'quote' as const,
          text: '社区评论 · ' + clean(String(c.by || 'HN')).slice(0, 40) + '\n' + text
        }
    })
  )
  const replies = comments.filter((v): v is NonNullable<typeof v> => !!v)
  if (!replies.length) return
  return {
    kind: 'partial',
    blocks: [{ type: 'p', text: plain(root.text) || story.title }, ...replies],
    note: 'Hacker News · ' + (Number(root.score) || 0) + ' 分 · 部分公开评论，观点未经核实。'
  }
}
