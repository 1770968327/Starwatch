import {
  categories,
  shiftDay,
  utcDate,
  growing,
  projectTypes,
  type Project,
  type ProjectBook,
  type ProjectSearch,
  type Category,
  type ProjectSort
} from './projects'

export const modes = ['discover', 'potential', 'rising', 'classic', 'saved'] as const
export type Mode = (typeof modes)[number]
export type Filters = ProjectSearch & { task: string; gain?: number; rate?: number }
export type Preset = { name: string; mode: Mode; filters: Filters }
export const potential = { min: 5, max: 500, created: 90, pushed: 14 }
export const sortNames = {
  relevance: '综合排序',
  stars: '累计星数',
  asc: '星数从低到高',
  updated: '代码更新',
  new: '最近创建',
  gain: '新增星数',
  rate: '涨幅比例',
  curated: '精选顺序'
} satisfies Record<ProjectSort, string>

export function defaultsFor(mode: Mode): Filters {
  return {
    cat: '',
    task: '',
    query: '',
    languages: [],
    license: '',
    kind: '',
    sort: mode === 'rising' ? 'gain' : mode === 'saved' || mode === 'classic' ? 'curated' : 'relevance',
    ...(mode === 'potential' ? potential : {})
  }
}

// A zero or unknown baseline never implies a percentage.
export function growthRate(p: Project) {
  if (p.gain === undefined || p.basis === 'new' || p.stars <= p.gain) return undefined
  return (p.gain * 100) / (p.stars - p.gain)
}

function recent(value: string, days: number | undefined, today: string) {
  if (!days) return true
  const day = value.slice(0, 10)
  return day <= today && day >= shiftDay(today, -days)
}
export function matchesProject(p: Project, q: ProjectSearch, today = utcDate(Date.now())): boolean {
  if (q.cat && !p.cat.includes(q.cat)) return false
  if ((q.min !== undefined && p.stars < q.min) || (q.max !== undefined && p.stars > q.max)) return false
  if (!recent(p.created, q.created, today) || !recent(p.pushed, q.pushed, today)) return false
  if (q.languages.length && !q.languages.includes(p.language)) return false
  if (q.kind && !p.types?.includes(q.kind)) return false
  if (q.license) {
    const unknown = !p.license || p.license === '未标注' || p.license === 'NOASSERTION'
    if (q.license === 'known' ? unknown : q.license === 'unknown' ? !unknown : q.license !== p.license)
      return false
  }
  if (!q.query.trim()) return true
  const text = [
    p.repo,
    p.description,
    p.summary,
    p.tip,
    p.language,
    p.license,
    ...(p.topics || []),
    ...(p.types || []),
    ...Object.values(p.tasks || {}).flat(),
    ...p.cat.map((c) => categories[c]),
    p.cat.includes('GEO') ? '生成式引擎优化' : ''
  ]
    .join(' ')
    .toLowerCase()
  return q.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

export const categoriesList = Object.keys(categories) as Category[]
export function projectGroups(book: ProjectBook, today: string) {
  const discover = [...book.projects, ...(book.discovery || [])]
  return {
    discover,
    potential: discover.filter((p) => matchesProject(p, potentialQuery, today)),
    rising: book.projects.filter(growing),
    classic: book.projects.filter((p) => p.classic),
    saved: book.saved
  }
}
const potentialQuery = defaultsFor('potential')
export function fitsPotential(q: Filters) {
  return (
    q.min !== undefined &&
    q.min >= potential.min &&
    q.max !== undefined &&
    q.max <= potential.max &&
    !!q.created &&
    q.created <= potential.created &&
    !!q.pushed &&
    q.pushed <= potential.pushed
  )
}
function descending(a?: number, b?: number) {
  return a === undefined ? Number(b !== undefined) : b === undefined ? -1 : b - a
}
export function projectResults(items: Project[], filters: Filters, today: string, hits?: string[]) {
  const { cat, task, gain, rate, sort } = filters
  const query = { ...filters, cat: '' as const }
  const pool = items.filter(
    (p) =>
      (gain === undefined || (p.gain !== undefined && p.gain >= gain)) &&
      (rate === undefined || (growthRate(p) ?? -Infinity) >= rate) &&
      matchesProject(p, query, today)
  )
  const counts = Object.fromEntries(
    categoriesList.map((c) => [c, pool.filter((p) => p.cat.includes(c)).length])
  )
  const visible = cat
    ? pool.filter((p) => p.cat.includes(cat) && (!task || p.tasks?.[cat]?.includes(task)))
    : pool
  const hitOrder = new Map(hits?.map((r, i) => [r.toLowerCase(), i]))
  // Rank recent work alongside established repos, while leaving explicit sorts untouched.
  const pushedAfter = shiftDay(today, -14)
  const createdAfter = shiftDay(today, -90)
  const score = (p: Project) =>
    Math.log2(p.stars + 2) * 0.55 +
    (p.pushed.slice(0, 10) >= pushedAfter ? 3 : 0) +
    (p.created.slice(0, 10) >= createdAfter ? 3 : 0) +
    (p.license !== '未标注' ? 1 : 0) +
    (/[\u4e00-\u9fff]/.test(p.summary) ? 1 : 0)
  const scores = new Map<Project, number>()
  if (sort === 'relevance') {
    for (const p of visible) scores.set(p, score(p))
  }
  if (sort !== 'curated')
    visible.sort((a, b) => {
      const stars = b.stars - a.stars
      switch (sort) {
        case 'gain':
          return descending(a.gain, b.gain) || stars
        case 'rate':
          return descending(growthRate(a), growthRate(b)) || stars
        case 'stars':
          return stars
        case 'asc':
          return -stars
        case 'new':
          return b.created.localeCompare(a.created) || stars
        case 'updated':
          return b.pushed.localeCompare(a.pushed) || stars
        case 'relevance':
          return (
            (hitOrder.get(a.repo.toLowerCase()) ?? Infinity) -
              (hitOrder.get(b.repo.toLowerCase()) ?? Infinity) ||
            scores.get(b)! - scores.get(a)! ||
            stars
          )
      }
    })
  // On broad local searches reserve every third spot for a smaller project.
  // All matching records stay accessible, even when either group is exhausted.
  if (sort === 'relevance' && !hits?.length && !filters.query.trim()) {
    const small = visible.filter((p) => p.stars <= potential.max)
    const large = visible.filter((p) => p.stars > potential.max)
    let s = 0,
      l = 0
    for (let i = 0; i < visible.length; i++) {
      visible[i] = l === large.length || (i % 3 === 1 && s < small.length) ? small[s++] : large[l++]
    }
  }
  return { visible, counts: { ...counts, all: pool.length } as Record<Category | 'all', number> }
}

export function loadPresets(raw: string | null): Preset[] {
  try {
    const entries = JSON.parse(raw || '[]')
    if (!Array.isArray(entries)) return []
    return entries.filter((p: Preset) => {
      const q = p?.filters
      return (
        q &&
        modes.includes(p.mode) &&
        typeof p.name === 'string' &&
        p.name.trim() &&
        p.name.length <= 32 &&
        typeof q.query === 'string' &&
        typeof q.task === 'string' &&
        typeof q.license === 'string' &&
        Array.isArray(q.languages) &&
        q.languages.every((v) => typeof v === 'string') &&
        (q.kind === '' || projectTypes.includes(q.kind)) &&
        (q.cat === '' || categoriesList.includes(q.cat)) &&
        Object.hasOwn(sortNames, q.sort) &&
        (p.mode !== 'potential' || fitsPotential(q)) &&
        [q.min, q.max, q.pushed, q.created, q.gain, q.rate].every(
          (v) => v === undefined || (Number.isFinite(v) && v >= 0)
        )
      )
    })
  } catch {
    return []
  }
}
