import { matchesProject } from '../shared/discovery'
import {
  categories,
  projectTypes,
  shiftDay,
  utcDate,
  validRepo,
  type Category,
  type Project,
  type ProjectBook,
  type ProjectSearch
} from '../shared/projects'
import type { NewsStore } from './store'
import { candidate, keyOf, withTypes, type Meta, type SeedMeta } from './ranking'
import seed from './discovery-seed.json'
import potentialSeed from './potential-seed.json'

const storage = 'projects.discovery.v1'
const pageSize = 100
const keep = 2500
const minute = 60_000
// Collection date for this release. Some discovery records only have day precision.
const observed = Date.parse('2026-12-16T03:30:00Z')
const builtIn = new Map<string, Project>()
for (const meta of [...potentialSeed, ...seed] as SeedMeta[]) {
  const p = candidate(meta, observed, meta)
  if (!p) continue
  const key = keyOf(p.repo)
  const previous = builtIn.get(key)
  builtIn.set(key, previous ? combine(p, previous) : p)
}

const topics: Record<Category, string> = {
  UI: 'ui',
  FN: 'editor',
  SEO: 'seo',
  GEO: 'generative-engine-optimization',
  DEV: 'developer-tools',
  AI: 'ai',
  BE: 'backend',
  DESK: 'desktop-app'
}
const typeTopics = {
  完整应用: 'app',
  组件库: 'components',
  工具: 'cli',
  插件: 'plugin',
  MCP: 'mcp',
  Skills: 'agent-skills',
  教程: 'tutorial'
}

// Validate at the IPC boundary. Only user-entered search terms and known
// filters are sent to the fixed public endpoint, never GitHub query operators.
function validate(q: ProjectSearch): ProjectSearch {
  const count = (n: number | undefined, limit: number) =>
    n === undefined || (Number.isSafeInteger(n) && n >= 0 && n <= limit)
  if (
    !q ||
    typeof q.query !== 'string' ||
    q.query.length > 100 ||
    /[:"\u0000-\u001f]|\b(?:NOT|AND|OR)\b/.test(q.query) ||
    typeof q.cat !== 'string' ||
    (q.cat !== '' && !Object.hasOwn(categories, q.cat)) ||
    !count(q.min, 999999999) ||
    !count(q.max, 999999999) ||
    (q.max !== undefined && q.min !== undefined && q.min > q.max) ||
    !count(q.created, 36500) ||
    !count(q.pushed, 36500) ||
    !Array.isArray(q.languages) ||
    q.languages.length > 100 ||
    q.languages.some((v) => typeof v !== 'string' || !v || v.length > 30) ||
    typeof q.license !== 'string' ||
    !/^[a-z0-9.+-]{0,55}$/i.test(q.license) ||
    (q.kind !== '' && !projectTypes.includes(q.kind)) ||
    !['relevance', 'stars', 'updated', 'new', 'asc', 'gain', 'rate', 'curated'].includes(q.sort)
  )
    throw Error('请检查星数、时间范围和关键词，搜索词请用空格分隔，最多 100 字。')
  return {
    query: q.query.trim().replace(/\s+/g, ' '),
    cat: q.cat,
    kind: q.kind,
    sort: q.sort,
    min: q.min,
    max: q.max,
    created: q.created,
    pushed: q.pushed,
    languages: [...new Set(q.languages)].sort(),
    license: q.license
  }
}

function searchUrl(q: ProjectSearch, page: number, today: string) {
  const terms = ['is:public', 'fork:false', 'archived:false']
  if (q.query) terms.unshift(q.query)
  else if (q.cat) terms.unshift('topic:' + topics[q.cat])
  else if (q.kind) terms.unshift('topic:' + typeTopics[q.kind])
  if (q.min !== undefined && q.max !== undefined) terms.push('stars:' + q.min + '..' + q.max)
  else if (q.max !== undefined) terms.push('stars:<=' + q.max)
  else terms.push('stars:>=' + (q.min ?? 0))
  if (q.created) terms.push('created:>=' + shiftDay(today, -q.created))
  if (q.pushed) terms.push('pushed:>=' + shiftDay(today, -q.pushed))
  if (q.languages.length === 1 && /^[a-z0-9+#. -]+$/i.test(q.languages[0])) {
    const language = q.languages[0]
    terms.push('language:' + (language.includes(' ') ? '"' + language + '"' : language))
  }
  if (q.license && !['known', 'unknown'].includes(q.license)) terms.push('license:' + q.license.toLowerCase())
  if (terms.join(' ').length > 256) throw Error('请缩短关键词或减少筛选条件。')
  const url = new URL('https://api.github.com/search/repositories')
  url.searchParams.set('q', terms.join(' '))
  url.searchParams.set('per_page', String(pageSize))
  url.searchParams.set('page', String(page))
  if (q.sort !== 'relevance' || !q.query) {
    url.searchParams.set('sort', ['updated', 'new'].includes(q.sort) ? 'updated' : 'stars')
    url.searchParams.set('order', q.sort === 'asc' ? 'asc' : 'desc')
  }
  return url.href
}

// Keep human-written summaries, categories and verified measurements when a
// repository also appears in search. Live discovery updates seed metadata.
function combine(p: Project, extra: Project): Project {
  return {
    ...p,
    cat: [...new Set([...p.cat, ...extra.cat])],
    tasks: { ...extra.tasks, ...p.tasks },
    types: [...new Set([...(p.types || []), ...(extra.types || [])])],
    topics: p.topics || extra.topics,
    description: p.description || extra.description
  }
}
type Result = NonNullable<ProjectBook['search']>
type Page = { at: number; result: Result }

export class ProjectDiscovery {
  private requests: number[] = []
  private blockedUntil = 0
  private pages = new Map<string, Page>()
  private pending = new Map<string, Promise<ProjectBook>>()
  constructor(
    private db: Pick<NewsStore, 'get' | 'set'>,
    private fetch: (url: string) => Promise<string>
  ) {}

  // Both the ranking updater and manual searches spend the public search budget.
  async request(url: string, at: number) {
    this.requests = this.requests.filter((t) => t > at - minute)
    if (at < this.blockedUntil || this.requests.length >= 9) throw Error('GitHub 限流')
    this.requests.push(at)
    try {
      return await this.fetch(url)
    } catch (e) {
      if (/\b(403|429)\b/.test(String(e))) {
        this.blockedUntil = at + minute
        throw Error('GitHub 限流')
      }
      throw e
    }
  }

  private stored() {
    const rows = this.db.get<Project[]>(storage, [])
    return Array.isArray(rows)
      ? rows
          .slice(0, keep)
          .filter(
            (p) =>
              validRepo(p?.repo) &&
              Array.isArray(p.cat) &&
              p.cat.every((c) => Object.hasOwn(categories, c) && Array.isArray(p.tasks?.[c])) &&
              Array.isArray(p.types) &&
              p.types.every((t) => projectTypes.includes(t)) &&
              Array.isArray(p.topics) &&
              p.topics.every((t) => typeof t === 'string') &&
              [p.created, p.pushed, p.measured].every(
                (d) => typeof d === 'string' && Number.isFinite(Date.parse(d))
              ) &&
              typeof p.language === 'string' &&
              typeof p.license === 'string' &&
              typeof p.summary === 'string' &&
              Number.isSafeInteger(p.stars) &&
              p.stars >= 0
          )
      : []
  }

  catalog(curated: Project[]) {
    const extra = new Map(builtIn)
    for (const p of this.stored()) {
      const key = keyOf(p.repo)
      const base = builtIn.get(key)
      if (!base || p.measured >= base.measured) extra.set(key, p)
    }
    const projects = curated.map((p) => {
      const key = keyOf(p.repo)
      const match = extra.get(key)
      if (!match) return withTypes(p)
      extra.delete(key)
      return combine(withTypes(p), match)
    })
    return { projects, discovery: [...extra.values()] }
  }

  search(input: ProjectSearch, more: boolean, current: () => ProjectBook, at: number): Promise<ProjectBook> {
    const q = validate(input)
    const day = utcDate(at)
    const signature = JSON.stringify([day, q])
    const previous = this.pages.get(signature)
    const page = more && previous ? previous.result.page + 1 : 1
    if (
      previous &&
      ((more && !previous.result.hasMore) ||
        (!more && previous.result.page === 1 && at - previous.at < 5 * minute))
    ) {
      return Promise.resolve({
        ...current(),
        search: { ...previous.result, added: 0 },
        notice: more ? '已查到本次搜索的最后一页。' : '正在使用最近 5 分钟的搜索结果。'
      })
    }
    const url = searchUrl(q, page, day)
    const pending = this.pending.get(signature)
    if (pending) return pending
    const work = this.request(url, at)
      .then((text) => {
        const { items, total_count, incomplete_results } = JSON.parse(text)
        if (
          !Array.isArray(items) ||
          items.length > pageSize ||
          incomplete_results ||
          !Number.isSafeInteger(total_count) ||
          total_count < 0
        )
          throw Error('GitHub 数据不完整')
        const before = current()
        const ranked = new Map(before.projects.map((p) => [keyOf(p.repo), p]))
        const known = new Set((before.discovery || []).map((p) => keyOf(p.repo)))
        const incoming = new Map<string, Project>()
        let added = 0
        for (const m of items as Meta[]) {
          if (!validRepo(m?.full_name)) continue
          const key = keyOf(m.full_name)
          if (incoming.has(key)) continue
          const base = builtIn.get(key)
          const p = candidate(
            m,
            at,
            base && {
              seedSummary: base.summary,
              seedCategory: base.cat,
              seedTasks: base.tasks?.GEO
            }
          )
          if (!p) continue
          // Only the curated ranking keeps its independent snapshot date.
          // A previous discovery page's "new" flag must not shadow fresh data.
          const prior = ranked.get(key)
          if (!matchesProject(prior ? combine(prior, p) : p, q, day)) continue
          if (!prior && !known.has(key)) added++
          incoming.set(key, p)
        }
        if (incoming.size)
          this.db.set(
            storage,
            [...incoming.values(), ...this.stored().filter((p) => !incoming.has(keyOf(p.repo)))].slice(
              0,
              keep
            )
          )
        const result: Result = {
          added,
          received: items.length,
          total: total_count,
          page,
          hasMore: items.length > 0 && page * pageSize < Math.min(total_count, 1000),
          repos: [...incoming.values()].map((p) => p.repo)
        }
        this.pages.delete(signature)
        if (this.pages.size >= 20) this.pages.delete(this.pages.keys().next().value!)
        this.pages.set(signature, { at, result })
        return { ...current(), search: result, notice: '' }
      })
      .catch((e) => ({
        ...current(),
        notice: String(e).includes('限流')
          ? 'GitHub 请求过于频繁，已保留本地项目，请一分钟后重试。'
          : '暂时无法从 GitHub 获取完整搜索结果，已保留本地项目。'
      }))
      .finally(() => this.pending.delete(signature))
    this.pending.set(signature, work)
    return work
  }
}
