import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

// Exercise the real app and its event listener in an isolated Edge profile.
// Use a synthetic Tauri host so we can control out-of-order responses without
// touching subscriptions, starting the scheduler or enabling WebView2 debugging.
const options = {
  bundle: true,
  write: false,
  minify: true,
  jsx: 'automatic',
  target: 'chrome115',
  external: ['*.webp'],
  define: { 'process.env.NODE_ENV': '"production"' }
}
const mock = await build({
  ...options,
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { mockIPC } from '@tauri-apps/api/mocks'
      import { emit } from '@tauri-apps/api/event'
      import { defaults } from './src/shared/model'
      window.__initial = 'brief'
      const state = {
        entries: [], sources: [], deliveries: [], secrets: {}, version: 'test',
        lastAttempt: 0, lastSync: 0, offlineSeed: 0, prefs: { ...defaults, motion: false }
      }
      const send = signal => emit('tide-event', signal)
      const sync = done => send({kind: 'sync', progress: {done, total: 74, added: 0, failed: 0}})
      const qa = window.qa = { reads: 0, sync, send, gestures: [] }
      mockIPC(async (_, {op, args}) => {
        if (op === 'drag' || (op === 'control' && args[0] === 'max')) qa.gestures.push(op === 'drag' ? 'drag' : 'max')
        if (op === 'snapshot') {
          if (++qa.reads === 1) return new Promise((_, reject) => {qa.failOld = () => reject('stale read')})
          return {...state}
        }
        if (op === 'refresh') {
          await sync(0)
          return new Promise(resolve => {
            qa.finish = async () => {
              state.lastSync = state.lastAttempt = Date.now()
              await send({kind: 'change'})
              resolve({done:74,total:74,added:0,failed:0})
            }
          })
        }
        return false
      }, {shouldMockEvents:true})
    `
  }
})
const app = await build({ ...options, entryPoints: ['src/ui/app.tsx'], outfile: 'app.js' })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' })
      : route.abort()
  )
  await page.goto('http://tauri.localhost/')
  await page.addStyleTag({ content: app.outputFiles.find((f) => f.path.endsWith('.css')).text })
  await page.addScriptTag({ content: mock.outputFiles[0].text })
  await page.addScriptTag({ content: app.outputFiles.find((f) => f.path.endsWith('.js')).text })
  // Complete sync before the first snapshot resolves, then fail the old request.
  await page.waitForFunction(() => !!window.qa.failOld)
  await page.evaluate(() => window.qa.send({ kind: 'change' }))
  const button = page.locator('.titlebar .refresh')
  await button.waitFor()
  await page.evaluate(() => window.qa.failOld())
  await button.click()
  const bar = page.getByRole('progressbar', { name: '同步进度' })
  // At 0/74 the bar is present but has zero width.
  await bar.waitFor({ state: 'attached' })
  assert(await button.isDisabled())
  assert(await button.evaluate((element) => element === document.activeElement))
  const title = page.locator('.titlebar')
  for (const detail of [1, 2]) await title.dispatchEvent('mousedown', { button: 0, detail })
  assert.deepEqual(await page.evaluate(() => window.qa.gestures), ['drag', 'max'])
  for (const done of [1, 17, 43, 74]) {
    await page.evaluate((i) => window.qa.sync(i), done)
    await page.waitForFunction(
      (i) => document.querySelector('.progress')?.getAttribute('aria-valuenow') === String(i),
      done
    )
    assert.equal(await button.textContent(), '同步 ' + done + '/74')
    assert(await bar.isVisible())
    assert.equal(
      await page
        .locator('.titlebar')
        .evaluate(
          (el) =>
            el.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === Infinity)
              .length
        ),
      0
    )
  }
  await page.evaluate(() => window.qa.finish())
  await bar.waitFor({ state: 'detached' })
  assert(await button.isEnabled())
  assert.equal(await page.evaluate(() => window.qa.reads), 3)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '关于', exact: true }).click()
  await page.getByText('Windows 11 同步兼容性', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS startup race, 74-source progress, single final reload and update log')
} finally {
  await browser.close()
}
