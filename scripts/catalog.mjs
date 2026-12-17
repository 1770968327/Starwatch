// Build an offline catalog from recorded GitHub search results and 15 public daily snapshots.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'
const { keyOf, parseRanking, makeProject, measure, shiftDay, utcDate, DAYS, DAY_MS, categories, growing } =
  await bundled("export * from './src/domain/ranking'; export * from './src/shared/projects'", 'catalog-build')
const dir = process.argv[2] || '.cache/repositories'
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8')
const json = (f) => JSON.parse(read(f))
const files = fs.readdirSync(dir)
const recent = 'recent.json'
const at = Date.parse(process.argv[3] || fs.statSync(path.join(dir, recent)).mtime.toISOString())
const asOf = utcDate(at)
const data = new Map()
for (let i = 0; i <= DAYS; i++) {
  const date = shiftDay(asOf, -i)
  data.set(date, parseRanking(read(date + '.csv')))
}
const results = [...files.filter((f) => /^meta-\d+\.json$/.test(f)), recent].flatMap((f) => json(f).items)
const meta = new Map(results.map((r) => [keyOf(r.full_name), r]))
const notes = JSON.parse(fs.readFileSync('assets/project-notes.json', 'utf8'))
const projects = notes.map((note) => {
  const m = meta.get(keyOf(note.repo))
  assert(m, note.repo)
  assert(
    note.summary &&
      note.tip &&
      note.cat.length &&
      note.cat.every((c) => categories[c] && note.tasks[c].length),
    note.repo
  )
  const p = measure(makeProject(m, note, at), asOf, data, at, true)
  assert(p.classic ? Date.parse(p.created) <= at - 180 * DAY_MS : growing(p), p.repo)
  return p
})
assert.equal(new Set(projects.map((p) => keyOf(p.repo))).size, projects.length)
const included = new Set(projects.map((p) => keyOf(p.repo)))
const first = data.get(shiftDay(asOf, -DAYS))
const reviewed = [
  ...new Set([
    ...[...data.get(asOf)].filter(([k, v]) => v - first.get(k) >= 2000).map(([k]) => k),
    ...json(recent).items.map((m) => keyOf(m.full_name))
  ])
].filter((name) => !included.has(name))
const catalog = { asOf, updated: at, projects, reviewed }
fs.writeFileSync('src/domain/project-seed.json', JSON.stringify(catalog) + '\n')
console.log(
  asOf,
  projects.length,
  'projects',
  projects.filter(growing).length,
  'rising',
  projects.filter((p) => p.classic).length,
  'classic',
  projects.filter((p) => p.basis === 'new').length,
  'new'
)
for (const c of Object.keys(categories)) {
  const group = projects.filter((p) => p.cat.includes(c))
  console.log(categories[c], group.length, group.filter(growing).length, 'rising')
}
