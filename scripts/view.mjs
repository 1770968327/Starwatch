import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const executablePath = require('electron')
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
fs.mkdirSync('.cache/views', { recursive: true })
const archiveMode = process.argv.includes('--archive')
const start = archiveMode ? path.resolve('release/win-unpacked/resources/app.asar') : '.'
const cwd = archiveMode ? path.resolve('.cache/archive-run') : process.cwd()
const views = archiveMode ? '.cache/archive-views' : '.cache/views'
fs.mkdirSync(views, { recursive: true })
fs.mkdirSync(cwd, { recursive: true })
export async function open() {
  const app = await electron.launch({
    executablePath,
    args: [start, '--tide-qa', '--tray'],
    env,
    cwd,
    timeout: 20000
  })
  const errors = []
  const page = await app.firstWindow({ timeout: 18000 })
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.webContents.setBackgroundThrottling(false)
    w.setPosition(-6000, 0)
    w.setSkipTaskbar(true)
    w.showInactive()
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('pageerror', e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text().slice(0, 160))
      console.log('console', m.text().slice(0, 200))
    }
  })
  page.setDefaultTimeout(7000)
  const pause = (ms) => page.waitForTimeout(ms)
  const shot = async (name) => {
    await pause(400)
    await page.screenshot({ path: views + '/' + name + '.png', animations: 'disabled' })
  }
  const resize = async (w, h) => {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => {
        const win = BrowserWindow.getAllWindows()[0]
        if (win.isMaximized()) win.unmaximize()
        win.setSize(w, h)
        win.setPosition(-6000, 0)
      },
      [w, h]
    )
    await pause(450)
  }
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const click = async (name) => {
    await button(name).click()
    await pause(300)
  }
  const stable = async () => {
    await page.locator('.workspace').waitFor({ state: 'visible' })
    for (let n = 0; n < 150; n++) {
      const s = await page.evaluate(async () => {
        const x = await window.tide.snapshot()
        return x.sync?.total || 0
      })
      if (!s) break
      await pause(500)
    }
    await pause(700)
  }
  return { app, page, errors, shot, resize, click, button, pause, stable, cwd, archiveMode }
}
if (process.argv[1].endsWith('view.mjs')) {
  const { app, page, shot, resize, pause, stable } = await open()
  try {
    await pause(1000)
    console.log('Launch', (await page.locator('body').innerText()).slice(0, 320))
    await shot('start')
    await stable()
    const data = await page.evaluate(async () => {
      const d = await window.tide.snapshot()
      return {
        sources: d.sources.length,
        items: d.entries.length,
        ok: d.sources.filter((s) => s.lastSuccess).length,
        errors: d.sources.filter((s) => s.error).map((s) => [s.name, s.error]),
        sync: d.lastSync
      }
    })
    console.log(data)
    await pause(1400)
    for (const [w, h] of [
      [1392, 890],
      [1100, 720],
      [940, 610],
      [1600, 940]
    ]) {
      await resize(w, h)
      await shot('home-' + w)
      console.log(
        w,
        await page.evaluate(() =>
          Array.from(
            document.querySelectorAll('.hero-text,.frame,.sidebar,.live-panel,.stream,.side-scroll,.titlebar')
          ).map((el) => [el.className, el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight])
        )
      )
    }
    await resize(1392, 890)
  } finally {
    await app.close().catch(() => {})
  }
}
