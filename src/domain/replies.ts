import { load } from 'cheerio/slim'
import { DAY, HOUR, teaser, isChinese, matches, type Story, type Source } from '../shared/model'
import { officialX, xIndex, isExpertX, isCompanyX } from '../shared/official'
import { classify, clean, hash } from './parse'
import { pool, type request } from '../rules/http'
import type { NewsStore } from './store'

const spam =
  /giveaway|airdrop|crypto|DM me|follow me|whatsapp|t\.me\/|免费领|加[群微]|返佣|私信我|邀请码|抽奖|互关|推广|代充|充值优惠/i
const signal =
  /额度|限额|用量|翻倍|重置|价格|定价|免费|收费|订阅|灰度|发布|推出|上线|开放|升级|更新|回滚|修复|解决|故障|暂时|永久|生效|下线|停用|支持|实测|性能|上下文|降速|开源|配额|补偿|泄露|confirmed|permanent|roll(?:ing|ed)?\s?out|deploy|shipp?ing|shipped|releas|launch|available|availability|pricing|prices?|cheaper|free tier|credits?|quotas?|limits?|reset|tokens?|context window|models?|refund|latency|benchmarks?|faster|slower|bug|fix(?:ed|ing)?|issue|broken|outage|deprecat|support(?:s|ed|ing)?|next week|tomorrow|subscription|pricing tier|rate.limit|free plan|staged rollout|available now|beta access|invite.only|capacity|usage caps?|\bMCP\b|agent skills?|model context protocol|\b\d+(?:[.,]\d+)?\s*(?:%|x|倍|元|小时|天|USD|hours?|days?)\b/i
const topic =
  /codex|chatgpt|\bgpt|openai|deepseek|gemini|claude|anthropic|kimi|\bAI\b|\bAPI\b|模型|编程|推理|智能体|生成|额度|套餐|订阅/i
export function importantReply(text: string, question = '', community = false) {
  const body = clean(text)
    .replace(/^(?:@\w+\s*)+/, '')
    .trim()
  if (
    !body ||
    /^(?:also )?(?:available|read more|more details) (?:on|at|here|in) (?:our |the )?(?:website|blog|link|docs|thread)[\s:!.]*$/i.test(
      body
    ) ||
    (/(?:years old|birthday|his family|her family|childhood|holiday party)/i.test(body) &&
      !topic.test(question) &&
      !topic.test(body)) ||
    spam.test(body) ||
    /^(?:nice|great|cool|awesome|love this|great job|wow|thanks?)(?: new)? (?:model|update|release|feature)[! .]*$/i.test(
      body
    ) ||
    /^(?:thanks?|thank you|great|good|nice|cool|lol|ok|wow|谢谢|哈哈+|好的|支持)[\s!.！。]*$/i.test(body)
  )
    return false
  if (community)
    return (
      body.length >= 24 &&
      signal.test(body) &&
      topic.test(body) &&
      /(?:\d+(?:[.%×x倍元小时]|[ ,]?(?:credits|tokens|ms|hours))|confirmed|reproduc|resolved|fixed|workaround|复现|实测|已修复|解决方案)/i.test(
        body
      ) &&
      !/[？?]$/.test(body)
    )
  if (
    signal.test(body) &&
    !(/^(?:who|what|when|where|how|why|will|can|could|is|are)\b.*\?$/i.test(body) && !/[.!]\s/.test(body)) &&
    (body.length >= 7 ||
      signal.test(question) ||
      /已修复|已解决|永久有效|已上线|已发布|已重置|已开放|fixed/i.test(body))
  )
    return true
  return (
    signal.test(question) &&
    /^(?:yes|no|correct|exactly|indeed|we will|是的|不会|会的|确认|对的|是|不)[.!,，。！\s]*$/i.test(body)
  )
}
const numeric = (id: unknown): id is string => typeof id === 'string' && /^\d{10,20}$/.test(id)
const username = (n: unknown): n is string => typeof n === 'string' && /^[a-zA-Z0-9_]{1,15}$/.test(n)
const handleOf = (s: Source) => s.id.slice(2).toLowerCase()
export function replyEntry(
  source: Source,
  id: string,
  text: string,
  published: number,
  reply: NonNullable<Story['xReply']>,
  image?: string
): Story | undefined {
  const summary = clean(text.replace(/^(?:@\w+\s+)+/, '')).slice(0, 4800)
  const user = handleOf(source)
  if (!username(user) || !numeric(id) || !importantReply(summary, reply.context)) return
  const url = 'https://x.com/' + user + '/status/' + id
  const title = teaser(summary.length < 18 && reply.context ? summary + ' · ' + reply.context : summary, 92)
  const base = classify(title, summary, source)
  const product = officialX(source.id)
  return {
    ...base,
    id: hash(url),
    event: 'x:' + id,
    source: source.id,
    sourceName: source.name,
    url,
    published,
    image,
    xReply: reply,
    lang: isChinese(summary) ? 'zh' : 'en',
    title,
    summary,
    score: product ? 99 : isExpertX(source.id) || isCompanyX(source.id) ? 97 : Math.max(base.score, 89),
    tags: [...new Set(['@' + user, '重要回复', ...(product ? [product] : []), ...base.tags])].slice(0, 6),
    reasons: ['关注账号本人回复', '包含产品变动或使用信息', ...base.reasons],
    readAt: 0,
    savedAt: 0
  }
}

// A public status page can show a subset of the conversation. Never attribute a
// quoted author or a third-party comment to the owner of the root post.
export function threadReplies(html: string, root: Story, sources: Source[], now: number) {
  const $ = load(html)
  $(
    'script,style,svg,noscript,iframe,button,[data-slot="embedded-tweet-frame"],article article,[data-testid="quoteTweet"]'
  ).remove()
  const own = new Map(sources.map((s) => [handleOf(s), s]))
  const replies: Story[] = [],
    comments: NonNullable<Story['xComments']> = []
  const parentId = root.url.split('/').pop()!
  const seen = new Set<string>()
  let foundRoot = false
  const articles = $('article').slice(0, 60).toArray()
  for (const node of articles) {
    const article = $(node)
    if (/reposted|retweeted|转发|转帖/i.test(article.find('[data-testid="socialContext"]').text())) continue
    const ref = article
      .find('a[href*="/status/"]')
      .filter((_, a) => $(a).find('time').length > 0)
      .first()
    const url = ref.attr('href') || article.find('a[href*="/status/"]').first().attr('href') || ''
    const match =
      /^(?:https:\/\/(?:www\.)?(?:twitter|x)\.com)?\/([a-z0-9_]{1,15})\/status\/(\d{10,20})\/?(?:\?[^#]*)?$/i.exec(
        url
      )
    if (!match) continue
    const [, handle, id] = match
    if (seen.has(id) || !numeric(parentId)) continue
    const author = article
      .find('[data-testid="User-Name"] a[href^="/"],a[href^="/"]')
      .filter((_, a) => /^\/\w{1,15}$/.test($(a).attr('href') || ''))
      .first()
      .attr('href')
      ?.slice(1)
    if (author && author.toLowerCase() !== handle.toLowerCase()) continue
    if (id === parentId && handle.toLowerCase() === root.source.slice(2).toLowerCase()) {
      foundRoot = true
      continue
    }
    if (!foundRoot || BigInt(id) <= BigInt(parentId)) continue
    seen.add(id)
    const published =
      Date.parse(ref.find('time').attr('datetime') || '') || Number(BigInt(id) >> 22n) + 1288834974657
    if (published < root.published || published > now + 60000) continue
    const body = article.find('[data-testid="tweetText"],div[lang],p[lang]').first()
    body.find('br').replaceWith('\n')
    const text = clean(body.text())
    const owner = own.get(handle.toLowerCase())
    if (owner) {
      const item = replyEntry(
        owner,
        id,
        text,
        published,
        { to: root.source.slice(2), parentId, context: teaser(root.summary, 300) },
        article.find('img[src^="https://pbs.twimg.com/media/"]').first().attr('src')
      )
      if (item) replies.push(item)
    } else if (comments.length < 3 && importantReply(text, '', true))
      comments.push({ handle, text: teaser(text, 430), id })
  }
  return { comments, replies, available: foundRoot }
}

type ApiUser = { id: string; username: string }
type ApiPost = {
  id: string
  author_id: string
  text: string
  created_at: string
  referenced_tweets?: { type: string; id: string }[]
  note_tweet?: { text: string }
  attachments?: { media_keys?: string[] }
}
type ReplyPage = {
  data?: ApiPost[]
  includes?: { tweets?: ApiPost[]; users?: ApiUser[]; media?: { media_key: string; url?: string }[] }
  meta?: { newest_id?: string; next_token?: string; result_count: number }
  errors?: unknown[]
}
export function apiReplies(data: ReplyPage, sources: Source[], now: number) {
  const accounts = new Map(sources.map((s) => [handleOf(s), s]))
  const users = new Map((data.includes?.users || []).map((u) => [u.id, u.username]))
  const parents = new Map((data.includes?.tweets || []).map((p) => [p.id, p]))
  const media = new Map((data.includes?.media || []).map((m) => [m.media_key, m.url]))
  const replies: Story[] = []
  for (const post of data.data || []) {
    const handle = users.get(post.author_id)
    const account = handle && accounts.get(handle.toLowerCase())
    const parentId = post.referenced_tweets?.find((r) => r.type === 'replied_to')?.id
    const t = Date.parse(post.created_at)
    if (
      !account ||
      !numeric(parentId) ||
      !Number.isFinite(t) ||
      t > now + 60000 ||
      t < now - 7 * DAY ||
      post.referenced_tweets?.some((r) => r.type === 'retweeted')
    )
      continue
    const parent = parents.get(parentId)
    const to = parent && users.get(parent.author_id)
    const context = parent && teaser(clean(parent.note_tweet?.text || parent.text || ''), 300)
    const image = media.get(post.attachments?.media_keys?.[0] || '')
    const reply = replyEntry(
      account,
      post.id,
      post.note_tweet?.text || post.text,
      t,
      { to: username(to) ? to : undefined, parentId, context },
      image?.startsWith('https://pbs.twimg.com/media/') ? image : undefined
    )
    if (reply) replies.push(reply)
  }
  return replies
}

export async function collectReplies(
  store: NewsStore,
  fetch: typeof request,
  sources: Source[],
  roots: Story[],
  now: number
) {
  const prefs = store.prefs()
  const candidates = roots
    .filter((s) => !s.xReply && s.published >= now - 36 * HOUR && !matches(s, prefs.blocked))
    .sort((a, b) => b.published - a.published)
  const seen = new Map<string, Story>()
  const previous = store.get<Record<string, number>>('x.threads', {})
  const checked = Object.fromEntries(Object.entries(previous).filter(([, at]) => now - at < 2 * DAY))
  const counts = new Map<string, number>()
  const priority = (s: Story) =>
    isExpertX(s.source) || officialX(s.source) ? 0 : isCompanyX(s.source) ? 1 : 2
  const order = new Map<string, number>()
  const targets = candidates
    .filter((s) => {
      if ((counts.get(s.source) || 0) >= 2 || now - (checked[s.id] || 0) < 30 * 60000) return false
      order.set(s.id, counts.get(s.source) || 0)
      counts.set(s.source, (counts.get(s.source) || 0) + 1)
      return true
    })
    .sort(
      (a, b) =>
        Number(!!checked[a.id]) - Number(!!checked[b.id]) ||
        order.get(a.id)! - order.get(b.id)! ||
        priority(a) - priority(b) ||
        (checked[a.id] || 0) - (checked[b.id] || 0)
    )
    .slice(0, 32)
  let pages = 0,
    limited = false
  const results: Story[] = []
  await pool(targets, 4, async (root) => {
    if (limited) return
    checked[root.id] = now
    try {
      // X may redirect a lowercase status URL to the account's canonical capitalization.
      const handle = xIndex.get(root.source)?.handle
      const url = handle ? root.url.replace('/' + handle.toLowerCase() + '/', '/' + handle + '/') : root.url
      const result = await fetch(url, { timeout: 6700, redirects: 1 })
      const { comments, replies, available } = threadReplies(result.data.toString('utf8'), root, sources, now)
      if (!available) return
      pages++
      for (const item of replies) seen.set(item.id, item)
      const filtered = comments.filter(
        (c) => !matches({ ...root, title: c.handle, summary: c.text }, prefs.blocked)
      )
      if (filtered.length) results.push({ ...root, xComments: filtered })
    } catch (e) {
      if (String(e).includes('429')) limited = true
    }
  })
  store.set('x.threads', checked)
  let report = targets.length ? '公开讨论 ' + pages + '/' + targets.length + ' 条帖文可读' : ''
  const token = store.secret('x')
  const cursor = store.get<{ at: number; since?: string; list?: string; report?: string }>('x.cursor', {
    at: 0
  })
  const names = sources.map(handleOf).filter(username).sort()
  const list = names.join(',')
  if (token && names.length && (cursor.list !== list || now - cursor.at >= 30 * 60000)) {
    let label = ''
    const saved = cursor.list === list ? store.get<Record<string, string>>('x.batchSince', {}) : {}
    const next: Record<string, string> = {}
    try {
      // Restrict scope, pages and frequency. No cookies, no redirects, no API response text in errors.
      let partial = false
      const batches: string[][] = []
      for (let i = 0; i < names.length; i += 18) batches.push(names.slice(i, i + 18))
      for (const handles of batches) {
        const query = new URLSearchParams({
          query: '(' + handles.map((n) => 'from:' + n).join(' OR ') + ') is:reply -is:retweet',
          'tweet.fields': 'created_at,author_id,referenced_tweets,note_tweet,attachments',
          expansions: 'author_id,referenced_tweets.id,referenced_tweets.id.author_id,attachments.media_keys',
          'media.fields': 'url',
          'user.fields': 'username',
          max_results: '100'
        })
        if (token !== store.secret('x')) return [...results, ...seen.values()]
        const group = handles.join(',')
        const since =
          saved[group] || (batches.length === 1 && cursor.list === list ? cursor.since : undefined)
        if (numeric(since) && now - (Number(BigInt(since) >> 22n) + 1288834974657) < 6 * DAY)
          query.set('since_id', since)
        else query.set('start_time', new Date(now - DAY).toISOString())
        const res = await fetch('https://api.x.com/2/tweets/search/recent?' + query.toString(), {
          headers: { Authorization: 'Bearer ' + token },
          timeout: 10500,
          redirects: 0
        })
        const page = JSON.parse(res.data.toString('utf8')) as ReplyPage
        if (!page.meta) throw Error()
        for (const item of apiReplies(page, sources, now)) seen.set(item.id, item)
        const first = page.meta.newest_id
        if (numeric(first)) next[group] = first
        else if (numeric(since)) next[group] = since
        if (page.meta.next_token || page.errors?.length) partial = true
      }
      label = partial ? 'X API 部分可读，结果可能不完整' : 'X API 已查询本人回复'
    } catch (e) {
      Object.assign(next, saved)
      label = /429/.test(String(e)) ? 'X API 已限流' : 'X API 查询失败，请检查令牌、读取权限和余额'
    }
    if (token === store.secret('x')) {
      store.set('x.cursor', { at: now, list, report: label })
      store.set('x.batchSince', next)
    }
    report = [report, label].filter(Boolean).join(' · ')
  } else if (token && report && cursor.report) report += ' · ' + cursor.report
  if (report) store.set('x.report', { time: now, text: report })
  return [...results, ...seen.values()]
}
