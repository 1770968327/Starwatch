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
const spawnTime = Date.now()
const { page, stop } = await session([])
try {
  // The default entry point is the morning brief. Measure first render and
  // navigation to the live feed separately, then check all 3,202 records.
  const cover = '.view-brief .paper-cover'
  // Older builds opened the feed directly. Keep their data checks comparable.
  await page
    .locator(cover + ', .news-list .story-body')
    .first()
    .waitFor({ state: 'attached', timeout: 20000 })
  const launch = Math.round(performance.now() - start)
  await page.evaluate(() => document.fonts.ready)
  if (process.argv.includes('--paint')) {
    // Input ends LCP observation. Capture the cover in a separate launch,
    // before clicking anything and independently of CDP attachment time.
    const paint = await page.evaluate(
      async ({ cover, spawnTime }) => {
        if (!PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint'))
          throw Error('WebView2 does not expose largest-contentful-paint')
        const navigation = performance.timeOrigin - spawnTime
        const entry = await new Promise((resolve, reject) => {
          const observer = new PerformanceObserver((list) => {
            const item = list.getEntries().find((e) => e.element?.matches(cover))
            if (!item) return
            clearTimeout(timeout)
            observer.disconnect()
            resolve(item)
          })
          const timeout = setTimeout(() => {
            observer.disconnect()
            reject(Error('No paint event for the morning cover'))
          }, 8000)
          observer.observe({ type: 'largest-contentful-paint', buffered: true })
        })
        return {
          navigationMs: Math.round(navigation),
          coverMs: Math.round(entry.startTime),
          launchToCoverMs: Math.round(navigation + entry.startTime)
        }
      },
      { cover, spawnTime }
    )
    console.log(JSON.stringify({ entries: expected.length, launchObservedMs: launch, ...paint }))
  } else if (process.argv.includes('--routes')) {
    await page.waitForTimeout(600)
    const routes = await page.evaluate(measureRoutes)
    console.log(JSON.stringify({ entries: expected.length, routes }))
  } else {
    await measureData(cover, launch)
  }
} finally {
  await stop()
  if (!fs.lstatSync(profile).isSymbolicLink() && fs.realpathSync.native(profile) === target)
    // WebView2's cache worker can outlive the window for a few seconds on Windows.
    await fs.promises.rm(target, { recursive: true, maxRetries: 8, retryDelay: 200 })
}

async function measureData(cover, launch) {
  // Measure in the renderer. Stop at the first frame with the new layout or
  // palette, independent of the time spent finishing the transition.
  const rendering = await page.evaluate(async (cover) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const click = async (selector, ready) => {
      const button = document.querySelector(selector)
      if (!button) throw Error('Missing control ' + selector)
      await frame()
      const start = performance.now()
      button.click()
      do {
        await frame()
        if (ready()) return Math.round(performance.now() - start)
      } while (performance.now() - start < 5000)
      throw Error('No response to ' + selector)
    }
    const timing = {
      windowLoadMs: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
      firstContentfulPaintMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime
    }
    if (!document.querySelector(cover)) return timing
    const navigate = (name, target) =>
      click(
        'button.nav-item[aria-label="' + name + '"]',
        () => document.querySelector(target)?.getBoundingClientRect().height
      )
    timing.timelineObservedMs = await navigate('实时快讯', '.view-timeline .news-list .story-body')
    await new Promise((resolve) => setTimeout(resolve, 450))
    timing.briefReturnMs = await navigate('新闻简报', cover)
    await new Promise((resolve) => setTimeout(resolve, 450))
    const root = document.documentElement
    const initial = root.dataset.theme
    timing.themeAppliedMs = await click(
      'button[aria-label="切换至深色"], button[aria-label="切换至浅色"]',
      () => root.dataset.theme !== initial
    )
    await new Promise((resolve) => setTimeout(resolve, 700))
    return timing
  }, cover)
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
      ...rendering,
      entries: expected.length,
      allRowsMatch: true,
      ...stats
    })
  )
}

// Run in one WebView invocation. Do not include automation round trips between
// the click and the frame containing the requested layout. A slow frame can
// also occur *after* the first layout, during compositing or data hydration.
async function measureRoutes() {
  const steps = [
    ['实时快讯', '.view-timeline .story-body'],
    ['今日速览', '.view-home .hero'],
    ['新闻简报', '.view-brief .paper-cover'],
    ['X 关注', '.view-twitter'],
    ['GitHub 项目', '.view-github .project-row'],
    ['我的关注', '.view-following'],
    ['我的收藏', '.view-saved'],
    ['阅读历史', '.view-history'],
    ['订阅源', '.view-sources'],
    ['推送设置', '.view-settings nav .chosen'],
    ['设置', '.view-settings nav .chosen']
  ]
  const feed = '.view-timeline .news-list'
  const actions = [
    ...steps,
    ...[1, 0, 2, 4, 8, 0].map((i) => steps[i]),
    ['文章', '.reader-scroll', feed + ' .story-body'],
    ['返回', feed, '.reader-back'],
    ['收藏', feed + ' .save[aria-pressed="true"]', feed + ' .save'],
    steps[1],
    steps[2]
  ]
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())))
  const results = []
  for (const [name, target, button] of actions) {
    const trigger = document.querySelector(button || '.nav-item[aria-label="' + name + '"]')
    if (!trigger || trigger.disabled) throw Error('Missing action ' + name)
    const start = await frame()
    trigger.click()
    let last = start,
      first = 0,
      peak = 0,
      slowFrames = 0
    do {
      await frame()
      if (!first) {
        const el = document.querySelector(target)
        const ready =
          name === '返回'
            ? !document.querySelector('.reading-layer')
            : name === '设置'
              ? el?.textContent.includes('阅读与同步')
              : name === '推送设置'
                ? el?.textContent.includes('推送与提醒')
                : true
        if (ready && el?.getBoundingClientRect().height) first = performance.now() - start
      }
      const now = performance.now()
      const gap = now - last
      peak = Math.max(peak, gap)
      if (gap >= 50) slowFrames++
      last = now
      if (now - start > 5000 && !first) throw Error('Missing layout ' + name + ' ' + target)
    } while (!first || last - start < (name === 'GitHub 项目' ? 820 : 460))
    results.push({ name, firstMs: Math.round(first), peakMs: Math.round(peak), slowFrames })
  }
  return results
}
