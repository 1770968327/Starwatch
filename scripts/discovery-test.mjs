import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bundled } from './lib.mjs'

const {
  ProjectLibrary,
  candidate,
  defaultsFor,
  projectGroups,
  projectTypes,
  categories,
  growthRate,
  projectCatalog
} = await bundled(
  ['domain/projects', 'domain/ranking', 'shared/projects', 'shared/discovery', 'ui/project-catalog']
    .map((file) => "export * from './src/" + file + "'")
    .join('\n'),
  'discovery-test'
)
const today = '2026-12-16'
const at = Date.parse(today + 'T12:00:00Z')
const query = (fields = {}) => ({ ...defaultsFor('discover'), ...fields })
const meta = (fields = {}) => ({
  full_name: 'Demo/Atlas',
  description: 'Generative engine optimization tool for tracking brand citations',
  language: 'TypeScript',
  topics: ['generative-engine-optimization', 'mcp'],
  license: { spdx_id: 'MIT' },
  stargazers_count: 12,
  created_at: '2026-09-17T01:00:00Z',
  pushed_at: '2026-12-02T01:00:00Z',
  fork: false,
  archived: false,
  ...fields
})
const response = (items, total_count = items.length) =>
  JSON.stringify({ items, total_count, incomplete_results: false })
const offline = () => assert.fail('offline browsing must never send a query')
test('项目页连续打开共用同一次读取，首次失败后可以重试', async () => {
  const catalog = projectCatalog()
  await assert.rejects(
    catalog.load(async () => {
      throw Error('未连接')
    }),
    /未连接/
  )
  const book = new ProjectLibrary(store(), offline).current()
  const first = catalog.load(async () => book)
  const next = catalog.load(offline)
  assert.equal(first, next)
  assert.equal(await first, book)
  assert.equal(await catalog.load(offline), book)
  assert.equal(catalog.get(), book)
})
test('离开项目页后完成的刷新和收藏仍然生效，旧读取与临时提示不覆盖最新数据', async () => {
  const catalog = projectCatalog()
  const book = new ProjectLibrary(store(), offline).current()
  const first = catalog.load(async () => book)
  const notices = []
  const off = catalog.subscribe(() => notices.push(catalog.get()))
  const recent = { ...book, updated: at, notice: '上次同步提示' }
  catalog.refresh(recent)
  assert.equal(await first, recent)
  off()
  catalog.merge({ ...recent, notice: '本次查询提示', search: { page: 3 }, updated: at + 1 })
  catalog.bookmarks([book.projects[0]])
  assert.equal(notices.length, 1)
  const result = await catalog.load(offline)
  assert.equal(result.updated, at + 1)
  assert.equal(result.notice, recent.notice)
  assert.equal(result.search, undefined)
  assert.equal(result.saved[0], book.projects[0])
})
function store() {
  const records = new Map()
  return {
    records,
    get: (k, fallback) => (records.has(k) ? structuredClone(records.get(k)) : fallback),
    set: (k, value) => records.set(k, structuredClone(value))
  }
}

test('offline catalog includes multiple pages for every category, GEO purposes, potential projects and zero stars', () => {
  const db = store()
  const library = new ProjectLibrary(db, offline)
  const { discover, potential, classic, rising } = projectGroups(library.current(), today)
  assert.equal(new Set(discover.map((p) => p.repo.toLowerCase())).size, discover.length)
  assert.ok(classic.length >= 70 && rising.length >= 40)
  assert.ok(potential.length > 20)
  assert.ok(discover.some((p) => p.stars === 0 && p.gain === undefined))
  assert.ok(discover.some((p) => p.license === '未标注'))
  for (const type of projectTypes)
    assert.ok(
      discover.some((p) => p.types?.includes(type)),
      type
    )
  for (const cat of Object.keys(categories)) {
    const filtered = discover.filter((p) => p.cat.includes(cat))
    assert.ok(filtered.length > 20, cat)
    assert.ok(
      filtered.every((p) => p.tasks?.[cat]?.length),
      cat
    )
  }
  const geo = discover.filter((p) => p.cat.includes('GEO'))
  assert.deepEqual(
    new Set(geo.flatMap((p) => p.tasks.GEO)),
    new Set(['AI 提及与引用', '站点诊断', '内容优化', '研究与指南', '其他工具'])
  )
  assert.equal(library.save(geo[0].repo, true).length, 1)
  assert.equal(new ProjectLibrary(db, offline).current().saved[0].repo, geo[0].repo)
  assert.deepEqual([...db.records.keys()], ['projects.bookmarks.v1'])
})

test('GEO understands Chinese and English intent and excludes geographic tools', () => {
  for (const [description, purpose] of [
    ['生成式引擎优化，分析品牌提及与引用数据', 'AI 提及与引用'],
    ['Track citations in ChatGPT and Gemini', 'AI 提及与引用'],
    ['Audit your llms.txt and robots.txt', '站点诊断'],
    ['Answer engine optimization for content writers', '内容优化'],
    ['GEO 和 SEO 研究指南', '研究与指南'],
    ['generative-engine-optimization', '其他工具']
  ]) {
    const p = candidate(meta({ description, topics: [] }), at)
    assert.ok(p.tasks.GEO?.includes(purpose), description)
  }
  for (const description of [
    'Geospatial data visualisation',
    'geo IP lookup',
    '地理坐标与经纬度解析',
    'LLM for GIS mapping',
    'SEO sitemap'
  ]) {
    const p = candidate(meta({ description, topics: ['geo'] }), at)
    assert.ok(!p.cat.includes('GEO'), description)
  }
})

test('paper citations, map coordinates and incidental GEO keywords stay out of the visibility collection', () => {
  const catalog = new ProjectLibrary(store(), offline).current().discovery
  for (const fields of [
    {
      full_name: 'poco-ai/agentero-dsh-plugin',
      description: '给 DeepSeek 用的科研文献库插件，搜索并引用论文',
      topics: ['academic', 'ai-agents', 'citations', 'llm', 'literature-review']
    },
    {
      full_name: 'manuelro/thesis-cli',
      description: 'Local CLI for PDF questions with page-aware citations (RAG) using Ollama',
      topics: ['document-ai', 'llm', 'rag', 'pdf']
    },
    {
      full_name: 'map-tools/geo-tracker',
      description: 'Track geographic coordinates and brand locations on a map',
      topics: ['geo', 'ai', 'coordinates']
    }
  ]) {
    assert.ok(!candidate(meta(fields), at).cat.includes('GEO'), fields.full_name)
    assert.ok(!catalog.find((p) => p.repo === fields.full_name)?.cat.includes('GEO'), fields.full_name)
  }
  const item = meta({ description: 'A video downloader with basic SEO/GEO', topics: ['geo', 'seo'] })
  const notes = { ...item, seedCategory: ['FN'], seedTasks: [] }
  assert.ok(!candidate(item, at, notes).cat.includes('GEO'))
  assert.ok(candidate({ ...item, topics: ['ai-visibility'] }, at, notes).cat.includes('GEO'))
})

test('public candidates may have no licence, no summary or no stars, but never invent measurements', () => {
  for (const license of [null, { spdx_id: 'NOASSERTION' }]) {
    const p = candidate(meta({ license, stargazers_count: 0, description: null }), at)
    assert.equal(p.license, '未标注')
    assert.equal(p.stars, 0)
    assert.ok(p.summary && p.types.includes('MCP'))
    assert.deepEqual([p.gain, p.trend, p.basis], [undefined, undefined, undefined])
  }
  for (const fields of [
    { fork: true },
    { archived: true },
    { private: true },
    { disabled: true },
    { visibility: 'internal' },
    { full_name: 'bad/..' },
    { stargazers_count: -1 },
    { pushed_at: null },
    { created_at: 'invalid' },
    { language: {} },
    { description: '限时优惠 加群免付费' }
  ])
    assert.equal(candidate(meta(fields), at), undefined, JSON.stringify(fields))
  const clean = candidate(
    meta({ description: 'UI \u202e components https://invalid.example/a', topics: ['ui', null, 'a/b'] }),
    at
  )
  assert.equal(clean.description, 'UI components')
  assert.deepEqual(clean.topics, ['ui'])
})

test('creation timestamps define growth up to the exact 14-day boundary, including zero stars', () => {
  const lib = new ProjectLibrary(store(), offline)
  const seed = lib.current().discovery.filter((p) => p.basis === 'new')
  assert.ok(seed.length)
  for (const p of seed) {
    assert.equal(p.gain, p.stars)
    assert.equal(p.measured, today)
    assert.equal(growthRate(p), undefined)
    assert.ok(p.created.slice(0, 10) >= '2026-12-02' && p.created.slice(0, 10) <= today)
  }
  for (const stars of [0, 1, 2000]) {
    const p = candidate(meta({ created_at: '2026-12-02T12:00:00Z', stargazers_count: stars }), at)
    assert.equal(p.gain, stars)
    assert.equal(p.basis, 'new')
    assert.equal(p.trend, undefined)
    assert.equal(growthRate(p), undefined)
  }
  for (const created_at of ['2026-12-02T11:59:59.999Z', '2026-12-16T12:00:00.001Z', '2026-12-15']) {
    const p = candidate(meta({ created_at }), at)
    assert.equal(p.gain, undefined)
    assert.equal(p.basis, undefined)
  }
})

test('fresh search replaces stale new-project measurements without promoting projects to the ranking', async () => {
  const db = store()
  let stars = 6
  const library = new ProjectLibrary(db, async () =>
    response([meta({ created_at: '2026-12-02T12:01:00Z', stargazers_count: stars })])
  )
  const first = await library.search(query(), false, at)
  assert.equal(first.discovery.find((p) => p.repo === 'Demo/Atlas').gain, 6)
  stars = 11
  const second = await library.search(query({ min: 10 }), false, at + 5 * 60_000)
  assert.equal(second.search.added, 0)
  assert.deepEqual(second.search.repos, ['Demo/Atlas'])
  const updated = new ProjectLibrary(db, offline).current().discovery.find((p) => p.repo === 'Demo/Atlas')
  assert.equal(updated.stars, 11)
  assert.equal(updated.basis, undefined)
  assert.equal(updated.gain, undefined)
  assert.deepEqual(first.projects, second.projects)
})

test('every category can expand on demand without hard star thresholds', async () => {
  const calls = []
  const lib = new ProjectLibrary(store(), async (url) => {
    const u = new URL(url)
    calls.push(u)
    const terms = u.searchParams.get('q')
    const topic = terms.match(/topic:([^ ]+)/)?.[1]
    return response([
      meta({
        full_name: 'demo/result-' + calls.length,
        description: null,
        topics: [topic],
        stargazers_count: 0
      })
    ])
  })
  assert.equal(calls.length, 0)
  for (const cat of Object.keys(categories)) {
    const res = await lib.search(query({ cat }), false, at)
    assert.equal(res.search?.added, 1, cat)
    const u = calls.at(-1)
    assert.equal(u.origin + u.pathname, 'https://api.github.com/search/repositories')
    const terms = u.searchParams.get('q')
    for (const term of ['is:public', 'fork:false', 'archived:false', 'stars:>=0'])
      assert.ok(terms.includes(term))
    if (cat === 'GEO') assert.match(terms, /topic:generative-engine-optimization/)
    assert.equal(u.searchParams.get('per_page'), '100')
    assert.equal(u.searchParams.get('page'), '1')
  }
})

test('potential constraints, category, type, keywords and licensing are applied before saving results', async () => {
  const db = store()
  let url
  const rows = [
    meta(),
    meta({ full_name: 'DEMO/atlas' }),
    ...[
      { stargazers_count: 4 },
      { stargazers_count: 501 },
      { created_at: '2026-09-16T23:59:59Z' },
      { pushed_at: '2026-12-01T23:59:59Z' },
      { language: 'Python' },
      { license: null },
      { topics: [] },
      { description: 'A generic program with no matching words' },
      { description: 'brand citations', topics: ['mcp'] },
      { archived: true },
      { private: true }
    ].map((fields, i) => meta({ ...fields, full_name: 'demo/omit-' + i }))
  ]
  const library = new ProjectLibrary(db, async (address) => {
    url = new URL(address)
    return response(rows)
  })
  const result = await library.search(
    {
      ...defaultsFor('potential'),
      query: ' brand   citations ',
      cat: 'GEO',
      languages: ['TypeScript'],
      kind: 'MCP',
      license: 'MIT',
      sort: 'asc'
    },
    false,
    at
  )
  const terms = url.searchParams.get('q')
  for (const term of [
    'brand citations',
    'stars:5..500',
    'created:>=2026-09-17',
    'pushed:>=2026-12-02',
    'language:TypeScript',
    'license:mit'
  ])
    assert.ok(terms.includes(term), term)
  assert.equal(url.searchParams.get('order'), 'asc')
  assert.deepEqual(result.search, {
    added: 1,
    received: rows.length,
    total: rows.length,
    page: 1,
    hasMore: false,
    repos: ['Demo/Atlas']
  })
  assert.equal(library.url('demo/atlas'), 'https://github.com/Demo/Atlas')
  assert.throws(() => library.url('demo/omit-0'))
  assert.equal(library.save('demo/atlas', true).length, 1)
  assert.equal(library.save('DEMO/ATLAS', true).length, 1)
  const restarted = new ProjectLibrary(db, offline)
  assert.ok(restarted.current().discovery.some((p) => p.repo === 'Demo/Atlas'))
  assert.equal(restarted.current().saved[0].repo, 'Demo/Atlas')
  assert.equal(restarted.save('demo/atlas', false).length, 0)
})

test('search keeps independent page cursors, coalesces requests, and restores bookmarks after cache eviction', async () => {
  const db = store()
  const pages = []
  const lib = new ProjectLibrary(db, async (url) => {
    const u = new URL(url)
    const page = Number(u.searchParams.get('page'))
    pages.push(page)
    const items = Array.from({ length: page === 1 ? 100 : 2 }, (_, i) =>
      meta({ full_name: 'atlas/item' + (i + (page - 1) * 99) })
    )
    return response(items, 102)
  })
  const first = lib.search(query(), false, at)
  assert.equal(first, lib.search(query(), false, at + 1))
  assert.equal((await first).search.added, 100)
  assert.equal((await lib.search(query(), false, at + 2000)).search.added, 0)
  await lib.search(query({ min: 1 }), true, at + 2500)
  const second = await lib.search(query(), true, at + 3000)
  assert.equal(second.search.page, 2)
  assert.equal(second.search.hasMore, false)
  assert.equal(second.search.added, 1)
  await lib.search(query(), true, at + 4000)
  assert.deepEqual(pages, [1, 1, 2])
  assert.equal(second.discovery.filter((p) => p.repo.startsWith('atlas/item')).length, 101)
  lib.save('atlas/item100', true)
  db.set('projects.discovery.v1', [])
  const restored = new ProjectLibrary(db, offline)
  assert.equal(restored.url('atlas/item100'), 'https://github.com/atlas/item100')
  restored.save('atlas/item100', false)
  assert.throws(() => restored.url('atlas/item100'))
})

test('search refreshes seed data while preserving human notes and ranking measurements', async () => {
  const db = store()
  const library = new ProjectLibrary(db, async () =>
    response([
      meta({ full_name: original.repo, stargazers_count: 0 }),
      meta({ full_name: curated.repo, stargazers_count: 0 })
    ])
  )
  const before = library.current()
  const original = before.discovery.find(
    (p) => p.cat.includes('GEO') && p.stars > 0 && /[\u4e00-\u9fff]/.test(p.summary)
  )
  const curated = before.projects.find((p) => p.trend)
  const after = await library.search(query(), false, at)
  assert.equal(after.search.added, 0)
  const current = after.discovery.find((p) => p.repo === original.repo)
  assert.equal(current.summary, original.summary)
  assert.equal(current.stars, 0)
  assert.equal(current.measured, today)
  assert.equal(
    after.discovery.some((p) => p.repo === curated.repo),
    false
  )
  const ranked = after.projects.find((p) => p.repo === curated.repo)
  for (const key of ['summary', 'stars', 'gain', 'trend']) assert.deepEqual(ranked[key], curated[key])
})

test('corrupt cache rows are isolated, multiple languages and unknown licences are filtered locally', async () => {
  const db = store()
  db.set('projects.discovery.v1', [null, { repo: 'demo/bad', cat: [], summary: 'bad', stars: 1 }])
  const library = new ProjectLibrary(db, async () =>
    response([
      meta({ license: null }),
      meta({ full_name: 'demo/py', language: 'Python', license: { spdx_id: 'NOASSERTION' } }),
      meta({ full_name: 'demo/c', language: 'C', license: null }),
      meta({ full_name: 'demo/mit' })
    ])
  )
  assert.throws(() => library.url('demo/bad'))
  const result = await library.search(
    query({ license: 'unknown', languages: ['TypeScript', 'Python'] }),
    false,
    at
  )
  assert.deepEqual(result.search.repos, ['Demo/Atlas', 'demo/py'])
  const saved = db.get('projects.discovery.v1')
  assert.equal(saved.length, 2)
  assert.ok(saved.every((p) => p.license === '未标注'))
})

test('malformed IPC input never leaves the device', async () => {
  let calls = 0
  const lib = new ProjectLibrary(store(), async () => {
    calls++
    return response([])
  })
  for (const change of [
    { query: 'topic:seo' },
    { query: 'abc OR xyz' },
    { query: 'x'.repeat(101) },
    { min: -1 },
    { max: 5, min: 7 },
    { pushed: NaN },
    { created: 0.1 },
    { cat: '__proto__' },
    { kind: 'none' },
    { sort: 'bad' },
    { languages: [''] },
    { languages: [1] },
    { license: 'MIT is:private' }
  ]) {
    const result = await lib.search(query(change), false, at)
    assert.ok(result.notice && !result.search)
  }
  assert.equal(calls, 0)
})

test('partial GitHub results keep valid matches, retain the next page and allow a fresh first page', async () => {
  const pages = []
  const lib = new ProjectLibrary(store(), async (url) => {
    const page = Number(new URL(url).searchParams.get('page'))
    pages.push(page)
    const items = Array.from({ length: 100 }, (_, i) => meta({ full_name: 'demo/page' + page + '-' + i }))
    items[1] = meta({ private: true })
    items[2] = items[0]
    return JSON.stringify({ items, total_count: 97000000, incomplete_results: pages.length <= 2 })
  })
  const first = await lib.search(query(), false, at)
  assert.match(first.notice, /仅返回部分/)
  assert.equal(first.search.received, 100)
  assert.equal(first.search.added, 98)
  assert.equal(first.search.repos.length, 98)
  assert.ok(first.search.hasMore)
  assert.equal((await lib.search(query(), false, at + 1)).search.added, 0)
  const next = await lib.search(query(), true, at + 2)
  assert.equal(next.search.page, 2)
  assert.equal(next.search.added, 98)
  assert.equal(next.notice, '')
  await lib.search(query(), false, at + 3)
  assert.match((await lib.search(query(), false, at + 4)).notice, /5 分钟/)
  assert.deepEqual(pages, [1, 1, 2, 1])
})

test('empty partial response does not advance the cursor and errors are distinguished', async () => {
  const pages = []
  const lib = new ProjectLibrary(store(), async (url) => {
    pages.push(Number(new URL(url).searchParams.get('page')))
    switch (pages.length) {
      case 2:
        return '{"items":[],"total_count":0,"incomplete_results":true}'
      case 3:
        throw Error('请求超时')
      case 4:
        return '{"items":[],"total_count":11,"incomplete_results":"false"}'
      case 5:
        throw Error('HTTP 422')
      default:
        return response([meta()], 200)
    }
  })
  await lib.search(query(), false, at)
  for (const message of [/搜索未完成/, /网络/, /无法读取/, /搜索条件/]) {
    const failed = await lib.search(query(), true, at + 1)
    assert.match(failed.notice, message)
    assert.equal(failed.search, undefined)
    assert.ok(failed.discovery.some((p) => p.repo === 'Demo/Atlas'))
  }
  assert.equal((await lib.search(query(), true, at + 2)).search.page, 2)
  assert.deepEqual(pages, [1, 2, 2, 2, 2, 2])
})

test('offline, incomplete and throttled searches preserve stale projects and allow retry', async () => {
  let calls = 0
  const lib = new ProjectLibrary(store(), async () => {
    switch (++calls) {
      case 1:
        return response([meta()])
      case 2:
        throw Error('network down')
      case 3:
        return '{"incomplete_results":true,"items":[],"total_count":0}'
      case 4:
        throw Error('HTTP 429')
      default:
        return response([meta({ stargazers_count: 9 })])
    }
  })
  await lib.search(query(), false, at)
  for (let i = 0; i < 4; i++) {
    const failed = await lib.search(query(), false, at + 310000 + i)
    assert.match(failed.notice, i < 2 ? /已保留/ : /一分钟/)
    assert.equal(failed.search, undefined)
    assert.equal(failed.discovery.find((p) => p.repo === 'Demo/Atlas').stars, 12)
  }
  assert.equal(calls, 4)
  const fresh = await lib.search(query(), false, at + 380000)
  assert.equal(fresh.search.added, 0)
  assert.equal(fresh.discovery.find((p) => p.repo === 'Demo/Atlas').stars, 9)
})

test('limit repeated requests, then cap pagination at the first thousand public matches', async () => {
  let calls = 0
  const lib = new ProjectLibrary(store(), async () => {
    calls++
    return response([meta()], 20000)
  })
  for (let page = 1; page <= 9; page++) {
    const r = await lib.search(query(), page > 1, at)
    assert.equal(r.search.page, page)
    assert.ok(r.search.hasMore)
  }
  assert.match((await lib.search(query(), true, at + 50000)).notice, /一分钟/)
  assert.equal(calls, 9)
  assert.equal((await lib.search(query(), true, at + 61000)).search.hasMore, false)
  await lib.search(query(), true, at + 62000)
  assert.equal(calls, 10)
})
