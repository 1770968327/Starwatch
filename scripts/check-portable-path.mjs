import { _electron as electron } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const executablePath = require('electron')
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'Tide-test-'))
const archive = path.join(temp, 'resources', 'app.asar')
fs.mkdirSync(path.dirname(archive))
fs.copyFileSync('release/win-unpacked/resources/app.asar', archive)
const cwd = path.resolve('.cache/test-portable-url')
fs.mkdirSync(cwd, { recursive: true })
let app
const launch = () =>
  electron.launch({ executablePath, args: [archive, '--tide-qa', '--tray'], cwd, env, timeout: 15000 })
try {
  app = await launch()
  const page = await app.firstWindow({ timeout: 15000 })
  await page.waitForSelector('.workspace,.boot button', { timeout: 8000 })
  const report = await app.evaluate(({ app, BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents
    return {
      root: app.getAppPath(),
      url: wc.mainFrame.url,
      packaged: app.isPackaged,
      profile: app.getPath('userData')
    }
  })
  assert.equal(report.profile, path.resolve(cwd, '.cache/qa-profile'))
  console.log('Temp path', archive)
  console.log('Expanded path', fs.realpathSync.native(archive))
  console.log(report)
  console.log('UI', (await page.locator('body').innerText()).slice(0, 135))
  const check = await page.evaluate(async () => {
    try {
      const data = await window.tide.snapshot()
      return { version: data.version, items: data.entries.length, ok: true }
    } catch (e) {
      return { ok: false, message: e.message }
    }
  })
  console.log('IPC', check)
  await page.screenshot({ path: '.cache/test-portable-url/capture.png', animations: 'disabled' })
  assert.ok(check.ok)
  await page.locator('.workspace').waitFor({ state: 'visible', timeout: 5000 })
  await page.evaluate(async () => {
    const { prefs } = await window.tide.snapshot()
    await window.tide.configure({
      prefs: { ...prefs, tray: true, interval: 0, channels: { desktop: false, wecom: false, server: false } }
    })
  })
  // Exercise a genuine failure at the IPC boundary, even with close-to-tray turned on.
  await app.evaluate(({ ipcMain }) => {
    for (const name of ['tide:control', 'tide:snapshot']) {
      ipcMain.removeHandler(name)
      ipcMain.handle(name, () => ({ ok: false, error: '已拒绝非本地页面请求' }))
    }
  })
  await page.reload()
  await page.locator('.boot').getByText('已拒绝非本地页面请求').waitFor({ state: 'visible', timeout: 5000 })
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.events = []
    const wc = BrowserWindow.getAllWindows()[0].webContents
    for (const name of ['will-navigate', 'did-start-loading', 'did-finish-load'])
      wc.on(name, () => globalThis.events.push(name))
  })
  await Promise.all([
    page.waitForEvent('load', { timeout: 6000 }),
    page.getByRole('button', { name: '重新读取' }).click({ noWaitAfter: true, timeout: 3000 })
  ])
  await page.locator('.boot').getByText('已拒绝非本地页面请求').waitFor({ state: 'visible', timeout: 5000 })
  const events = await app.evaluate(() => globalThis.events)
  console.log('Retry events', events)
  await Promise.all([
    app.waitForEvent('close', { timeout: 6000 }),
    page
      .getByRole('button', { name: '退出' })
      .click()
      .catch((e) => {
        if (!page.isClosed()) throw e
      })
  ])
  console.log('Exit verified')
  assert.ok(events.includes('did-finish-load'))
  console.log('OK actual failure-page retry and full exit with IPC denied and tray enabled')
  app = undefined
  for (const mode of ['close', 'keyboard', 'native-close']) {
    app = await launch()
    const next = await app.firstWindow({ timeout: 12000 })
    await next.locator('.workspace').waitFor({ timeout: 5000 })
    const dataDir = await app.evaluate(({ app }) => app.getPath('userData'))
    assert.equal(dataDir, report.profile)
    await next.evaluate(async (tray) => {
      const { prefs } = await window.tide.snapshot()
      if (prefs.tray !== tray) await window.tide.configure({ prefs: { ...prefs, tray } })
    }, mode !== 'close')
    const button = next.getByRole('button', { name: '关闭窗口' })
    await next.waitForSelector(
      mode === 'close' ? 'button[title="退出程序"]' : 'button[title="关闭到系统托盘"]',
      { timeout: 3000 }
    )
    const keyboardTest = async () => {
      // A CDP keyboard event skips Electron's main-process before-input-event.
      // Exercise the native shortcut handler, including when close-to-tray is on.
      await app.evaluate(({ BrowserWindow }) => {
        const wc = BrowserWindow.getAllWindows()[0].webContents
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Q', modifiers: ['control'] })
        if (!wc.isDestroyed()) wc.sendInputEvent({ type: 'keyUp', keyCode: 'Q', modifiers: ['control'] })
      })
    }
    const action =
      mode === 'close'
        ? () => button.click({ timeout: 3500 })
        : mode === 'native-close'
          ? () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
          : keyboardTest
    await Promise.all([
      app.waitForEvent('close', { timeout: 6000 }),
      action().catch((e) => {
        if (!next.isClosed()) throw e
      })
    ])
    console.log('OK reopened and quit', mode)
    app = undefined
  }
} finally {
  if (app) await app.close().catch(() => {})
  if (
    path.dirname(temp) === os.tmpdir() &&
    path.basename(temp).startsWith('Tide-test-') &&
    fs.realpathSync.native(archive) ===
      path.join(fs.realpathSync.native(os.tmpdir()), path.basename(temp), 'resources', 'app.asar')
  ) {
    fs.unlinkSync(archive)
    fs.rmdirSync(path.dirname(archive))
    fs.rmdirSync(temp)
  }
}
