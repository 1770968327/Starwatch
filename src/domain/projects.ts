import type { NewsStore } from './store'
import { request } from '../rules/http'
import seed from './project-seed.json'
import { ProjectDiscovery } from './discovery'
import {
  measure,
  parseRanking,
  discover,
  eligible,
  keyOf,
  makeProject,
  withTypes,
  type Ranking,
  type Meta
} from './ranking'
import {
  DAYS,
  DAY_MS,
  MIN_GAIN,
  growing,
  projectUrl,
  shiftDay,
  utcDate,
  validRepo,
  type Catalog,
  type Project,
  type ProjectBook,
  type ProjectSearch
} from '../shared/projects'

const initial: Catalog = { asOf: seed.asOf, updated: seed.updated, projects: seed.projects as Project[] }
const shelf = 'projects.catalog.v1'
const starred = 'projects.bookmarks.v1'
const snapshotUrl = (day: string) =>
  'https://raw.githubusercontent.com/EvanLi/Github-Ranking/master/Data/github-ranking-' + day + '.csv'
const lookupUrl = (query: string) =>
  'https://api.github.com/search/repositories?sort=stars&order=desc&per_page=80&q=' +
  encodeURIComponent(query)
const fetchPublic = async (url: string) => {
  const result = await request(url, { cap: 3500000, timeout: 10000, redirects: 0 })
  return result.data.toString('utf8')
}
function decodeMeta(text: string): Meta[] {
  const data = JSON.parse(text)
  if (!Array.isArray(data.items) || data.incomplete_results || data.items.length > 80)
    throw Error('仓库资料不完整')
  return data.items.filter((m: Meta) => validRepo(m?.full_name))
}
const index = (rows: Project[]) => new Map(rows.map((row) => [keyOf(row.repo), row]))
function batches(repos: string[], limit: number) {
  const groups: string[][] = []
  for (const name of repos) {
    if (!validRepo(name)) continue
    const item = 'repo:' + name
    const group = groups.at(-1)
    if (group && group.join(' ').length + item.length < 240 && group.length < 12) group.push(item)
    else if (groups.length < limit) groups.push([item])
    else break
  }
  return groups.map((g) => g.join(' '))
}
type FetchText = (url: string) => Promise<string>
export class ProjectLibrary {
  private readonly discovery: ProjectDiscovery
  private work?: Promise<ProjectBook>
  private lastTry = 0
  private notice = ''
  constructor(
    private db: Pick<NewsStore, 'get' | 'set'>,
    private fetch: FetchText = fetchPublic
  ) {
    this.discovery = new ProjectDiscovery(db, fetch)
  }
  private catalog() {
    const c = this.db.get<Catalog>(shelf, initial)
    return c && Array.isArray(c.projects) && c.asOf >= initial.asOf ? c : initial
  }
  current(): ProjectBook {
    const c = this.catalog()
    const { projects, discovery } = this.discovery.catalog(c.projects)
    const data = index([...projects, ...discovery])
    const saved = this.db
      .get<Project[]>(starred, [])
      .filter((p) => validRepo(p?.repo))
      .map((p) => data.get(keyOf(p.repo)) || withTypes(p))
    return { ...c, projects, discovery, saved, notice: this.notice }
  }
  search(input: ProjectSearch, more = false, at = Date.now()): Promise<ProjectBook> {
    try {
      return this.discovery.search(input, more, () => this.current(), at)
    } catch (e) {
      return Promise.resolve({ ...this.current(), notice: (e as Error).message })
    }
  }
  trending() {
    return this.discovery.trending(() => this.current())
  }
  private item(repo: string) {
    if (!validRepo(repo)) throw Error('项目地址无效')
    const c = this.current()
    const item = [...c.projects, ...(c.discovery || []), ...c.saved].find(
      (p) => keyOf(p.repo) === keyOf(repo)
    )
    if (!item) throw Error('请从项目库选择仓库')
    return item
  }
  url(repo: string) {
    return projectUrl(this.item(repo).repo)
  }
  save(repo: string, value: boolean) {
    const item = this.item(repo)
    const list = this.current().saved.filter((p) => keyOf(p.repo) !== keyOf(repo))
    if (value) list.unshift(item)
    this.db.set(starred, list)
    return list
  }
  refresh(at = Date.now()): Promise<ProjectBook> {
    if (this.work) return this.work
    if (at - this.lastTry < 60000)
      return Promise.resolve({
        ...this.current(),
        notice: this.notice || '一分钟内已检查过项目，请稍后再试。'
      })
    this.lastTry = at
    this.work = this.update(at)
      .catch(() => {
        this.notice = '暂时无法获取完整的星数快照，已保留上次的项目和统计日期。'
        return this.current()
      })
      .finally(() => {
        this.work = undefined
      })
    return this.work
  }
  private async update(at: number) {
    const current = this.catalog()
    let end = utcDate(at)
    const data = new Map<string, Ranking>()
    const day = async (date: string) => {
      data.set(date, parseRanking(await this.fetch(snapshotUrl(date))))
    }
    try {
      await day(end)
    } catch (e) {
      if (!String(e).includes('404') || current.asOf >= end) throw e
      end = shiftDay(end, -1)
      await day(end)
    }
    if (end < current.asOf) throw Error('已缓存更新的快照')
    const start = shiftDay(end, -DAYS)
    await day(start)
    const first = data.get(start)!,
      last = data.get(end)!
    if ([...first.keys()].filter((name) => last.has(name)).length < Math.min(first.size, last.size) * 0.6)
      throw Error('快照覆盖不足')
    // Reuse the measured daily points of the previous window, and fill short gaps without interpolation.
    const gap = (Date.parse(end) - Date.parse(current.asOf)) / DAY_MS
    const missing =
      gap > 4
        ? [3, 6, 9, 12].map((i) => shiftDay(end, -i))
        : Array.from({ length: Math.max(0, gap - 1) }, (_, i) => shiftDay(end, -i - 1))
    await Promise.allSettled(missing.map(day))
    const base = index([...initial.projects, ...current.projects])
    const statics = index(initial.projects)
    const known = new Set([...base.keys(), ...seed.reviewed])
    const candidates = [...last]
      .map(([name, v]) => ({ name, delta: v - (first.get(name) ?? v) }))
      .filter((r) => r.delta >= MIN_GAIN && !known.has(r.name))
      .sort((a, b) => b.delta - a.delta)
    const metadata = new Map<string, Meta>()
    const query = async (q: string) => {
      const records = decodeMeta(await this.discovery.request(lookupUrl(q), at))
      for (const m of records) metadata.set(keyOf(m.full_name), m)
      return records
    }
    const problems: string[] = []
    const fresh =
      'created:>=' + utcDate(at - DAYS * DAY_MS) + ' stars:>=' + MIN_GAIN + ' archived:false fork:false'
    let recentOk = true
    try {
      await query(fresh)
    } catch {
      recentOk = false
      problems.push('新建仓库暂时无法核对')
    }
    // Limit public search calls. Rotate through classic projects that lack public daily snapshots first.
    const old = [...base.values()]
      .filter((p) => p.classic || (growing(p) && p.basis === 'snapshot'))
      .sort(
        (a, b) =>
          Number(last.has(keyOf(a.repo))) - Number(last.has(keyOf(b.repo))) ||
          a.measured.localeCompare(b.measured)
      )
      .map((p) => p.repo)
    const extra = [
      ...batches(
        candidates.map((r) => r.name),
        2
      ),
      ...batches(old, 4)
    ]
    if (recentOk)
      for (const q of extra) {
        try {
          await query(q)
        } catch {
          problems.push('部分仓库资料保留上次记录')
          break
        }
      }
    const projects: Project[] = []
    for (const [key, p] of base) {
      const m = metadata.get(key)
      if (m && !eligible(m)) continue
      let result: Project | undefined
      const curated = statics.get(key)
      if (!curated && m) result = discover(m, end, data, at)
      else {
        const copy = m ? { ...makeProject(m, curated || p, at), trend: p.trend, basis: p.basis } : p
        // The historical tiny chart belongs to the previous snapshot date, even when the API was queried today.
        if (copy.basis === 'snapshot' && first.has(key) && last.has(key)) copy.measured = p.measured
        result = measure(copy, end, data, at, !!m)
        if (
          !recentOk &&
          p.basis === 'new' &&
          p.measured === utcDate(at) &&
          Date.parse(p.created) >= at - DAYS * DAY_MS
        )
          result = p
      }
      if (result && (result.classic || growing(result))) projects.push(result)
    }
    for (const [key, m] of metadata) {
      if (known.has(key)) continue
      const p = discover(m, end, data, at)
      if (p) projects.push(p)
    }
    if (!projects.some((p) => p.classic) || !projects.some(growing)) throw Error('未得到有效的项目库')
    if (end < utcDate(at)) problems.push('今天的星数快照尚未发布')
    // Preserve editorial order for classic projects. Rising order is computed from each new window.
    this.db.set(shelf, { asOf: end, updated: at, projects })
    this.notice = problems.length ? problems.join('，') + '。' : ''
    return this.current()
  }
}
