import { bundled } from './lib.mjs'
import fs from 'node:fs'
const { builtins, parseFeed, request, pool, visibleEntries, cluster, defaults, selectTop } = await bundled(
  "export * from './src/domain/sources'; export * from './src/domain/parse'; export * from './src/rules/http'; export * from './src/shared/model';",
  'seed'
)
const entries = [],
  now = Date.now(),
  live = process.argv.includes('--live')
fs.mkdirSync('.cache/probes', { recursive: true })
await pool(
  builtins.filter((src) => src.group !== 'twitter'),
  6,
  async (src) => {
    try {
      const file = '.cache/probes/' + src.url.replace(/[^a-z0-9.]/gi, '-') + '.txt'
      let content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
      if (live || !content) {
        const res = await request(src.url, src.id === 'codex' ? { cap: 10 * 1024 * 1024 } : {})
        content = res.data.toString()
        fs.writeFileSync(file, content)
      }
      const news = parseFeed(content, src, now)
      console.log(
        src.name,
        news.length,
        'with photos',
        news.filter((n) => n.image).length,
        news[0]?.title.slice(0, 50)
      )
      entries.push(...news)
    } catch (e) {
      console.log(src.name, 'Failed', e.message)
    }
  }
)
if (entries.length < 35) throw new Error('Insufficient sources')
const all = cluster(visibleEntries(entries, defaults, builtins))
const top = selectTop(
  all.filter((s) => s.published > now - 3 * 86400000),
  10,
  now,
  defaults
)
console.log('Total', entries.length, all.length, 'selected')
console.log(
  top
    .map((s) => [s.sourceName, s.score, s.title, s.related.length, s.image?.slice(0, 54)].join(' '))
    .join('\n')
)
fs.writeFileSync('.cache/all.json', JSON.stringify(entries, null, 2))
const seed = entries
  .filter((n) => n.precision !== 'unknown' && now - n.published < 7 * 86400000)
  .map(({ feedText, ...n }) => ({ ...n, summary: '', image: undefined }))
  .sort((a, b) => b.published - a.published)
if (seed.length < 41) throw Error('Insufficient current headlines')
fs.writeFileSync('assets/seed.json', JSON.stringify({ at: now, entries: seed }))
