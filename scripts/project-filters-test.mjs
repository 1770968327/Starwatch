import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'
const { defaultsFor, projectResults, projectGroups, matchesProject, fitsPotential, loadPresets, growthRate } =
  await bundled("export * from './src/shared/discovery'", 'project-filters')
const day = '2026-12-16'
const q = defaultsFor('discover')
const sample = {
  repo: 'example/tool',
  language: 'TypeScript',
  license: 'MIT',
  stars: 5,
  created: '2026-09-17T00:00:00Z',
  pushed: '2026-12-02',
  measured: day,
  classic: false,
  cat: ['SEO', 'GEO'],
  tasks: { GEO: ['站点诊断'] },
  topics: ['ai-visibility'],
  description: 'Monitor AI citations',
  types: ['插件', 'MCP'],
  summary: '站点检查',
  tip: ''
}
const project = (fields = {}) => ({ ...sample, ...fields })
const select = (items, changes, hits) => projectResults(items, { ...q, ...changes }, day, hits).visible

test('potential includes both edges and rolls over without changing the stored dates', () => {
  const candidates = [
    project(),
    project({ stars: 500 }),
    project({ stars: 501 }),
    project({ stars: 4 }),
    project({ created: '2026-09-16' }),
    project({ pushed: '2026-12-01' }),
    project({ pushed: '2026-12-17' })
  ]
  const book = { projects: [], discovery: candidates, saved: [] }
  assert.deepEqual(projectGroups(book, day).potential, candidates.slice(0, 2))
  assert.equal(projectGroups(book, '2026-12-17').potential.length, 0)
  assert.ok(fitsPotential({ ...defaultsFor('potential'), created: 30, min: 100 }))
  assert.ok(!fitsPotential({ ...defaultsFor('potential'), min: 0 }))
})
test('0 is a bound, empty bounds are open and reversed ranges yield no records', () => {
  const candidates = [project({ stars: 0 }), project({ stars: 1 }), project({ stars: 50000 })]
  assert.equal(select(candidates, {}).length, 3)
  assert.deepEqual(select(candidates, { max: 0 }), candidates.slice(0, 1))
  assert.equal(select(candidates, { min: 10, max: 9 }).length, 0)
  assert.deepEqual(select(candidates, { sort: 'asc' }), candidates)
  assert.deepEqual(select(candidates, { sort: 'stars' }), [...candidates].reverse())
})
test('taxonomy, tasks, multilingual terms, license, project type and language intersection', () => {
  const a = project(),
    b = project({ license: '未标注', language: 'JavaScript', cat: ['SEO'] })
  const filters = {
    ...q,
    query: '生成式引擎优化 站点 vISibility CITations',
    kind: 'MCP',
    license: 'known',
    languages: ['JavaScript', 'TypeScript']
  }
  assert.ok(matchesProject(a, filters, day))
  assert.ok(!matchesProject(b, filters, day))
  assert.ok(!matchesProject(a, { ...filters, kind: '教程' }, day))
  assert.deepEqual(select([a, b], { license: 'unknown' }), [b])
  assert.deepEqual(select([a, b], { cat: 'GEO', task: '站点诊断' }), [a])
  const { counts } = projectResults([a, b], { ...q, cat: 'GEO' }, day)
  assert.equal(counts.all, 2)
  assert.equal(counts.SEO, 2)
  assert.equal(counts.GEO, 1)
})
test('gain and percentage use observed bases, including zero growth but excluding unknown or zero baselines', () => {
  const a = project({ basis: 'snapshot', stars: 125, gain: 25 }),
    b = project({ basis: 'snapshot', stars: 10, gain: 0 }),
    c = project({ basis: 'new', stars: 3, gain: 3 }),
    d = project({ basis: 'snapshot', stars: 2, gain: -2 }),
    e = project()
  const items = [e, c, d, b, a]
  assert.equal(growthRate(a), 25)
  assert.equal(growthRate(d), -50)
  assert.equal(growthRate(c), undefined)
  assert.deepEqual(select(items, { sort: 'gain', gain: 0 }), [a, c, b])
  assert.deepEqual(select(items, { sort: 'rate', rate: 0 }), [a, b])
  assert.deepEqual(select(items, { sort: 'rate' }).slice(0, 3), [a, b, d])
  assert.deepEqual(select(items, { rate: 25, gain: 25 }), [a])
})
test('discover surfaces small projects, never duplicates results, preserves explicit sorts and online hits', () => {
  const items = Array.from({ length: 85 }, (_, i) =>
    project({ repo: 'a/' + i, stars: i < 80 ? 100000 - i : i })
  )
  const results = select(items, {})
  assert.equal(new Set(results).size, items.length)
  assert.ok(results[1].stars <= 500)
  assert.equal(select(items, {}, ['A/83'])[0].repo, 'a/83')
  assert.deepEqual(select(items, { sort: 'curated' }), items)
  assert.equal(items[1].repo, 'a/1')
})
test('stored filters survive restart and ignore malformed values', () => {
  const preset = {
    mode: 'potential',
    filters: { ...defaultsFor('potential'), languages: ['Rust'], cat: 'GEO', rate: 0 },
    name: '测试'
  }
  const invalid = [
    null,
    {},
    { ...preset, filters: { ...preset.filters, min: -1 } },
    { ...preset, filters: { ...preset.filters, languages: 'Rust' } },
    { ...preset, filters: { ...preset.filters, sort: 'constructor' } }
  ]
  assert.deepEqual(loadPresets(JSON.stringify([preset, ...invalid])), [preset])
  assert.deepEqual(loadPresets('bad-json'), [])
})
