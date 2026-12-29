import { DAY, HOUR, rank, type Cluster, type Story, type Preferences } from './model'
import { officialProduct, officialX } from './official'

const social = (s: Story) => s.source.startsWith('x-')
const members = (s: Cluster): Story[] => {
  const { related, ...headline } = s
  return [headline, ...related]
}

// Only link two distinct publication channels from the same product. Independent
// X statuses keep their own IDs in the account feed, read history and alert journal.
function sameUpdate(post: Story, page: Story) {
  if (Math.abs(post.published - page.published) > 3 * DAY) return false
  const a = post.title.toLowerCase(),
    b = page.title.toLowerCase()
  if (a === b && a.length >= 18) return true
  if (
    /\b(?:rumou?r|correction|comparison|benchmark|not|vs|review|retiring|ending)\b|澄清|回应|辟谣|对比|测评/.test(
      a + ' ' + b
    )
  )
    return false
  const versions = (s: string) => s.match(/\d+\.\d+(?:\.\d+)*/g)?.join(' ') || ''
  if (versions(a) !== versions(b)) return false
  const words = (text: string) =>
    new Set(
      (text.match(/[a-z0-9]{3,}/g) || [])
        .map((t) => (t.length > 5 ? t.replace(/s$/, '') : t))
        .filter(
          (t) =>
            !/^(?:the|and|you|your|our|for|with|into|now|can|from|are|has|this|that|have|more|how|here|all|today|just|make|get|own|using|introducing|announcing|meet|new|release|update|available|gemini|claude|codex|openai|chatgpt|google|deepseek|app|model|apps|feature|launch|first)$/.test(
              t
            )
        )
    )
  const left = words(a),
    right = words(b)
  const shared = [...left].filter((t) => right.has(t))
  if (shared.length >= 3 && shared.length >= Math.min(left.size, right.size) * 0.6) return true
  const namedLaunch = (t: string) =>
    t.match(
      /^(?:introducing|meet|announcing) (?:the )?new ((?:gemini|claude|codex|deepseek) [a-z0-9-]+(?: [a-z0-9-]+)?)(?:[,:!.]|$)/
    )?.[1]
  if (namedLaunch(a) && namedLaunch(a) === namedLaunch(b)) return true
  // A short product title can be a proper name. Require supporting context in the body.
  if (
    shared.some(
      (t) =>
        t.length >= 6 && /[A-Z]/.test(post.title.match(new RegExp('\\b' + t + 's?\\b', 'i'))?.[0][0] || '')
    ) &&
    right.size <= 3
  ) {
    const other = words(page.summary.toLowerCase())
    return (
      [...words(post.summary.toLowerCase())].filter((t) => other.has(t) && !shared.includes(t)).length >= 2
    )
  }
  return false
}

const firmNews = (s: Cluster) =>
  !social(s) && (officialProduct(s) || s.related.some((m) => officialProduct(m)))
export function linkOfficialUpdates(items: Cluster[], now: number): Cluster[] {
  const news = items.filter((s) => s.published > now - 10 * DAY && firmNews(s))
  return items.map((post) => {
    const product = officialX(post.source)
    if (!product || post.coverage || post.published < now - 7 * DAY) return post
    const match = news.find((s) =>
      [s, ...s.related].some((m) => officialProduct(m) === product && sameUpdate(post, m))
    )
    return match ? { ...post, coverage: match.event } : post
  })
}

// Lift the first-party story even when the normal language preference selects
// a local headline. Preserve every other story as a selectable alternative.
function lead(s: Cluster) {
  if (!firmNews(s) || officialProduct(s)) return s
  const all = members(s)
  const official = all.find((m) => !!officialProduct(m))!
  return {
    ...official,
    readAt: s.readAt,
    savedAt: s.savedAt,
    openedAt: s.openedAt,
    score: s.score,
    tags: s.tags,
    related: all.filter((m) => m.id !== official.id)
  }
}
export function overviewItems(items: Cluster[], now: number) {
  const joined = new Map<string, Cluster>()
  for (const item of linkOfficialUpdates(items, now)) {
    const entry = lead(item)
    const key = entry.coverage || entry.event
    const previous = joined.get(key)
    if (!previous) {
      joined.set(key, entry)
      continue
    }
    const [top, other] =
      officialX(entry.source) && (!officialX(previous.source) || entry.published > previous.published)
        ? [entry, previous]
        : [previous, entry]
    joined.set(key, {
      ...top,
      related: [...top.related, ...members(other)],
      score: Math.max(top.score, other.score),
      savedAt: Math.max(top.savedAt, other.savedAt),
      readAt: Math.max(top.readAt, other.readAt),
      tags: [...new Set([...top.tags, ...other.tags])].slice(0, 7)
    })
  }
  return [...joined.values()]
}

type Lane = 'officialPost' | 'product' | 'person' | 'news'
function lane(s: Cluster, now: number): Lane {
  if (s.published < now - 3 * DAY || s.precision === 'unknown') return 'news'
  if (social(s)) {
    if (/^这条帖文包含|^https?:\/\/\S+$/.test(s.title) || (s.summary || s.title).trim().length < 15)
      return 'news'
    if (officialX(s.source)) return 'officialPost'
    return 'person'
  }
  return officialProduct(s) ? 'product' : 'news'
}

export function recommend(
  items: Cluster[],
  limit: number,
  now: number,
  prefs: Preferences,
  cover = false
): Cluster[] {
  const order: Lane[] = cover
    ? ['officialPost', 'product', 'officialPost']
    : ['officialPost', 'product', 'person', 'officialPost', 'news', 'product', 'person', 'news']
  const used = new Map<string, number>()
  const topics = new Map<string, number>()
  const result: Cluster[] = []
  const pool = items
    .filter((s) => s.published <= now + 60000)
    .map((s) => {
      const age = Math.max(0, (now - s.published) / HOUR)
      const kind = lane(s, now)
      const key = officialProduct(s) || s.source
      const quality = rank(s, now, prefs) + (!s.readAt ? 6 : 0) - (kind === 'news' ? 0 : age * 0.6)
      return { s, kind, key, quality, age }
    })
  const value = (item: (typeof pool)[number], slot: Lane) => {
    const { s, kind, key, quality, age } = item
    const count = used.get(key) || 0
    const tooOld = age > 36 ? 34 : 0
    return (
      quality +
      (kind === slot ? 75 : 0) +
      (kind === 'news' ? 0 : kind === 'officialPost' ? 46 : kind === 'product' ? 37 : 28) -
      (cover && count ? 120 : count * 19) -
      3 * (topics.get(s.topic) || 0) -
      tooOld -
      (kind === 'news' && social(s) ? 65 : 0)
    )
  }
  while (pool.length && result.length < limit) {
    const slot = order[result.length % order.length]
    let best = 0
    let bestValue = value(pool[0], slot)
    for (let j = 1; j < pool.length; j++) {
      const score = value(pool[j], slot)
      if (score > bestValue || (score === bestValue && pool[j].s.published > pool[best].s.published)) {
        best = j
        bestValue = score
      }
    }
    const { s, key } = pool.splice(best, 1)[0]
    result.push(s)
    used.set(key, (used.get(key) || 0) + 1)
    topics.set(s.topic, (topics.get(s.topic) || 0) + 1)
  }
  return result
}
