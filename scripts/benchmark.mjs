// Measure the real WebView2 -> engine -> WebView2 round trip. No personal DB, network or notifications.
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { performance } from 'node:perf_hooks'
import { session, profile } from './webview-test.mjs'
import { bundled } from './lib.mjs'
const { NewsStore } = await bundled("export {NewsStore} from './src/domain/store'", 'profile-list')
const seed = JSON.parse(fs.readFileSync('assets/seed.json', 'utf8')).entries
// This run owns only the new random directory. Never reuse an existing profile.
const target = path.join(fs.realpathSync.native(os.tmpdir()), path.basename(profile))
assert.match(path.basename(target), /^Starwatch-QA-[0-9a-f]{32}$/)
fs.mkdirSync(profile)
assert.equal(fs.realpathSync.native(profile), target)
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
const add = db.db.prepare(
  'INSERT INTO items(id,source,event,published,firstSeen,payload,readAt,savedAt,openedAt,language) VALUES(?,?,?,?,?,?,?,?,?,?)'
)
const now = Date.now()
db.transaction(() => {
  for (let i = 0; i < 3203; i++) {
    const id = 'bench-' + i,
      published = now - 1000 * i
    const s = { ...seed[i % seed.length], id, event: 'bench:' + i, published }
    s.title += ' ' + i
    add.run(
      id,
      s.source,
      s.event,
      published,
      now,
      JSON.stringify(s),
      i % 5 === 0 ? now : 0,
      i === 3201 ? now : 0,
      i === 3202 ? now : 0,
      i % 13 === 0
        ? JSON.stringify({ translated: '测试 ' + i, synopsis: '中文摘要 ' + i, translationKind: 'local' })
        : null
    )
  }
})
const expected = db.entries()
assert.equal(expected.length, 3202)
db.close()
const start = performance.now()
const { page, stop } = await session([])
try {
  await page.waitForSelector('.news-list .story-body', { state: 'attached', timeout: 20000 })
  const launch = Math.round(performance.now() - start)
  await page.evaluate(() => document.fonts.ready)
  const before = await page.evaluate(() => window.tide.snapshot())
  assert.deepStrictEqual(before.entries, expected)
  const stats = await page.evaluate(async () => {
    const api = window.tide
    const runs = async (change) => {
      const samples = []
      for (let i = 0; i < 20; i++) {
        const saved = i % 2 === 0
        if (change) await api.save(['bench-4'], saved)
        const t = performance.now()
        const s = await api.snapshot()
        const ms = performance.now() - t
        if (
          s.entries.length !== 3202 ||
          (change && Boolean(s.entries.find((x) => x.id === 'bench-4')?.savedAt) !== saved)
        )
          throw Error('stale entries')
        if (i >= 3) samples.push(ms)
      }
      samples.sort((a, b) => a - b)
      return { medianMs: +samples[8].toFixed(2), p90Ms: +samples[15].toFixed(2), samples: samples.length }
    }
    const unchanged = await runs(false)
    const afterChange = await runs(true)
    await api.read(['bench-2'], true, 'bench-2')
    const seen = (await api.snapshot()).entries.find((s) => s.id === 'bench-2')
    if (!seen?.readAt || !seen.openedAt) throw Error('stale read state')
    await api.clearHistory()
    const final = await api.snapshot()
    if (
      final.entries.length !== 3201 ||
      final.entries.some((s) => s.openedAt) ||
      !final.entries.some((s) => s.id === 'bench-3201' && s.savedAt)
    )
      throw Error('history or bookmark mismatch')
    return { unchanged, afterChange }
  })
  console.log(
    JSON.stringify({
      version: before.version,
      launchObservedMs: launch,
      entries: expected.length,
      allRowsMatch: true,
      ...stats
    })
  )
} finally {
  await stop()
  if (!fs.lstatSync(profile).isSymbolicLink() && fs.realpathSync.native(profile) === target)
    // WebView2's cache worker can outlive the window for a few seconds on Windows.
    await fs.promises.rm(target, { recursive: true, maxRetries: 8, retryDelay: 200 })
}
