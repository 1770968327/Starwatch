import assert from 'node:assert/strict'
import { session } from './webview-test.mjs'
import { version } from './versions.mjs'
const errors = []
const { page, stop } = await session()
try {
  page.on('pageerror', (e) => errors.push(e.message))
  await page.locator('.workspace .sidebar').waitFor()
  assert.equal(await page.title(), '速览')
  assert.equal(await page.locator('.brand-word b').textContent(), 'BLINK')
  assert.equal(
    await page.locator('.brand-word').evaluate((element) => element.firstChild.textContent.trim()),
    '速览'
  )
  const result = await page.evaluate(async () => {
    const api = window.tide
    await document.fonts.ready
    const assets = await Promise.all(
      [
        ['500 14px "Nunito"', 'BLINK'],
        ['400 14px "LXGW 975 Yuan SC"', '速览'],
        ['650 16px "LXGW 975 Yuan SC"', '阅读']
      ].map(([family, text]) => document.fonts.load(family, text).then((v) => v.length))
    )
    const before = await api.snapshot()
    const s = before.entries[0]
    if (s) {
      await api.save([s.id], true)
      await api.read([s.id], true, s.id)
      const doc = (await api.snapshot()).entries.find((row) => row.id === s.id)
      if (!doc.readAt || !doc.savedAt || !doc.openedAt) throw Error('收藏或阅读状态未写入')
      await api.save([s.id], false)
      await api.clearHistory()
    }
    const usage = await api.usageReport({ range: 'today', page: 1 })
    const ledger = await api.usageToday()
    const q = await api.control('status')
    const twitter = before.sources.filter((s) => s.group === 'twitter')
    return {
      version: before.version,
      assets,
      initial: api.initialView,
      accounts: twitter.length,
      sources: before.sources.length,
      interval: before.prefs.interval,
      fonts: (await window.queryLocalFonts()).length,
      delivered: before.deliveries.length,
      ledger: !!ledger && !!usage,
      status: typeof q,
      isolated:
        typeof window.require === 'undefined' &&
        typeof window.__sync === 'undefined' &&
        typeof window.process === 'undefined'
    }
  })
  assert.equal('v' + result.version, version())
  assert.equal(result.initial, 'twitter')
  assert.ok(result.assets.every((n) => n > 0))
  assert.equal(result.interval, 0)
  assert.equal(result.status, 'boolean')
  assert.ok(
    result.sources >= 30 && result.accounts >= 6 && result.fonts > 1 && result.ledger && result.isolated
  )
  assert.equal(result.delivered, 0)
  assert.deepEqual(errors, [])
  console.log('WebView2 EXE verified', result)
  await page.keyboard.press('Control+q').catch(() => {})
} finally {
  await stop()
}
