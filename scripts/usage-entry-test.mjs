// Regression for invisible, input-blocking dialogs on Windows with reduced motion.
// A bounding box or a successful click alone doesn't prove that a user can see a dialog.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { _electron as electron } from 'playwright-core'
import { bundled } from './lib.mjs'

const require = createRequire(import.meta.url)
const { NewsStore, UsageLedger, defaults } = await bundled(
  "export * from './src/main/store';export * from './src/main/usage';export * from './src/shared/model'",
  'usage-entry'
)
const archive = process.argv.includes('--archive')
const source = path.resolve(
  process.env.TIDE_TEST_ARCHIVE || (archive ? 'release/win-unpacked/resources/app.asar' : '.')
)
const dir = path.resolve(archive ? '.cache/usage-entry-release' : '.cache/usage-entry-dev')
fs.mkdirSync(dir, { recursive: true })
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const base = fs.mkdtempSync(path.join(dir, 'run-'))
// No CLI discovery in this test. The panel must also work when Codex is unavailable.
for (const key of ['Path', 'PATH', 'APPDATA', 'USERPROFILE', 'LOCALAPPDATA', 'CODEX_HOME']) delete env[key]
Object.assign(env, {
  PATH: path.join(process.env.SystemRoot, 'System32'),
  APPDATA: base,
  USERPROFILE: base,
  LOCALAPPDATA: base,
  CODEX_HOME: base
})
const model = 'gpt-6.3-astra'
let opens = 0
async function run({ records, motion, small, first }) {
  const cwd = path.join(base, records ? 'existing' : 'new')
  const profile = path.join(cwd, '.cache', 'qa-profile')
  fs.mkdirSync(profile, { recursive: true })
  const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
  db.set('prefs', {
    ...defaults,
    aiProvider: records ? 'codex' : 'local',
    codexModel: model,
    motion,
    theme: small ? 'dark' : 'light',
    interval: 0,
    channels: { desktop: false, wecom: false, server: false }
  })
  if (first && records) {
    const ledger = new UsageLedger(db, () => {})
    for (const purpose of ['probe', 'body']) {
      const t = await ledger.begin({ purpose, model, signal: new AbortController().signal, login: 'chatgpt' })
      ledger.finish(t, 'ok', { input: 1400, cached: 600, cacheWrite: 0, output: 150, reasoning: 50 })
    }
    ledger.stop()
  }
  db.close()
  const app = await electron.launch({
    executablePath: require('electron'),
    cwd,
    env,
    args: [source, '--tide-qa', '--tray', ...(small ? ['--force-device-scale-factor=1.25'] : [])],
    timeout: 18000
  })
  let page
  try {
    page = await app.firstWindow({ timeout: 14000 })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const launched = await app.evaluate(({ app, BrowserWindow }, small) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.webContents.setBackgroundThrottling(false)
      win.setSize(...(small ? [940, 610] : [1392, 890]))
      win.setPosition(-5000, 60)
      win.setSkipTaskbar(true)
      win.showInactive()
      return [app.getPath('userData'), app.getAppPath(), app.getVersion()]
    }, small)
    assert.equal(launched[0], profile)
    assert.equal(path.resolve(launched[1]), source)
    console.log('version', launched[2], { records, motion, small, first })
    const btn = (name) => page.getByRole('button', { name, exact: true }).first()
    const box = page.locator('.usage-modal')
    const guard = page.locator('.usage-guard-link')
    const link = page.locator('.usage-link')
    const shot = async (name) => page.screenshot({ path: path.join(dir, name + '.png'), animations: 'allow' })
    async function visible(loc) {
      // Check ancestors, actual opacity, clipping and pointer reachability. Never
      // finish an animation via screenshot() before making these assertions.
      await loc.waitFor()
      const state = await loc.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const mask = el.previousElementSibling?.matches('[data-slot=dialog-overlay]')
          ? el.previousElementSibling
          : document.querySelector('[data-slot=dialog-overlay]')
        const visible = (node) =>
          !!node?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
          +getComputedStyle(node).opacity === 1
        return {
          panel: visible(el),
          mask: visible(mask),
          within: r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1,
          clickable: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        }
      })
      assert.deepEqual(state, { panel: true, mask: true, within: true, clickable: true })
    }
    async function open(which, target, key) {
      if (key) {
        await target.focus()
        await page.keyboard.press(key)
      } else await target.click({ delay: 65 })
      await box.locator(which === '额度保护' ? '#cap-calls' : '.usage-summary').waitFor()
      await page.waitForTimeout(360)
      await visible(box)
      assert.equal(await box.locator('.usage-tabs button[aria-pressed=true]').innerText(), which)
      opens++
    }
    async function close(method) {
      if (method === 'mask') await page.mouse.click(14, 220)
      else if (method === 'x') await box.locator('[data-slot=dialog-close]').click()
      else await page.keyboard.press('Escape')
      await page.locator('.sw-dialog,[data-slot=dialog-overlay]').first().waitFor({ state: 'hidden' })
      await guard.click({ trial: true })
    }
    await btn('设置').click()
    await btn('AI 翻译与摘要').click()
    await guard.waitFor()
    assert.equal(await page.evaluate(async () => (await window.tide.usageToday()).totals.calls), records)
    assert.equal(
      await page.evaluate(async () => (await window.tide.usageToday()).limits.calls),
      first ? 0 : 5
    )
    if (small) assert.equal(await page.evaluate(() => devicePixelRatio), 1.25)
    for (const reducedMotion of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion })
      assert.equal(
        await page.evaluate(() => matchMedia('(prefers-reduced-motion:reduce)').matches),
        reducedMotion === 'reduce'
      )
      const sample = first && records && reducedMotion === 'reduce'
      if (sample) await shot('entry')
      await open('用量概览', link)
      assert.equal(await box.locator('.usage-summary strong').first().innerText(), String(records))
      if (!records) await box.getByText('这段时间还没有调用').waitFor()
      if (sample) await shot('overview')
      await box.getByText('调用明细', { exact: true }).click()
      assert.equal(await box.locator('.usage-rows tbody tr').count(), records)
      await close('x')
      await open('额度保护', guard)
      if (sample) {
        await shot('guard')
        const cap = box.locator('#cap-calls')
        await cap.fill('5')
        await page.keyboard.press('Escape')
        const confirm = page.locator('.confirm-dialog')
        await confirm.waitFor()
        await page.waitForTimeout(360)
        await visible(confirm)
        await btn('继续编辑').click()
        await confirm.waitFor({ state: 'hidden' })
        assert.equal(await cap.inputValue(), '5')
        await btn('保存上限').click()
        await page.waitForFunction(async () => (await window.tide.usageToday()).limits.calls === 5)
        await page.waitForFunction(
          () => document.querySelector('.usage-actions button[type=submit]')?.disabled
        )
      }
      if (!first) assert.equal(await box.locator('#cap-calls').inputValue(), '5')
      await close('escape')
      await open('用量概览', link.locator('b').first())
      await close('mask')
      await open('额度保护', guard, 'Enter')
      await close('x')
      await open('用量概览', link, 'Space')
      await close('escape')
      if (first && records) {
        // Check the settings dialog as well as the nested confirmation.
        await btn('配置模型').click()
        const config = page.locator('.sw-dialog:has(.v-fields)')
        await config.waitFor()
        await page.waitForTimeout(400)
        await visible(config)
        await config.getByText('取消', { exact: true }).click()
        await config.waitFor({ state: 'hidden' })
      }
      assert.equal(await page.evaluate(async () => (await window.tide.usageToday()).totals.calls), records)
      console.log('PASS', reducedMotion, 'mouse, figures, keyboard, Escape, mask, close, repeat')
    }
    assert.deepEqual(errors, [])
  } catch (e) {
    if (page && !page.isClosed())
      await page.screenshot({ path: path.join(dir, 'failure.png') }).catch(() => {})
    throw e
  } finally {
    await app.close().catch(() => {})
  }
}
await run({ records: 2, motion: true, small: false, first: true })
await run({ records: 2, motion: false, small: true, first: false })
await run({ records: 0, motion: true, small: true, first: true })
console.log('PASS', opens, 'visible dialog openings; new & existing usage, persisted caps, no model tasks')
