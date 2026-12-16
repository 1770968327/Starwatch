import assert from 'node:assert/strict'
import path from 'node:path'

export async function readerWindow({ app, page, profile, archive, dir }) {
  page.setDefaultTimeout(11000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const active = await app.evaluate(({ BrowserWindow, app }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.webContents.setBackgroundThrottling(false)
    w.setSize(1392, 890)
    w.setPosition(-6000, 34)
    w.setSkipTaskbar(true)
    w.showInactive()
    globalThis.windowChanges = []
    for (const action of [
      'enter-full-screen',
      'leave-full-screen',
      'maximize',
      'unmaximize',
      'minimize',
      'hide'
    ])
      w.on(action, () => globalThis.windowChanges.push(action))
    return app.getPath('userData')
  })
  assert.equal(active, profile)
  const snap = () => page.evaluate(() => window.tide.snapshot())
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const text = (t) => page.getByText(t, { exact: true }).first()
  const pause = (ms) => page.waitForTimeout(ms)
  const screen = () =>
    app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]
      return {
        full: w.isFullScreen(),
        max: w.isMaximized(),
        bounds: w.getBounds(),
        visible: w.isVisible(),
        transitions: globalThis.windowChanges
      }
    })
  async function verifyWindow(before, inside = true) {
    assert.deepEqual(await screen(), before)
    assert.equal(before.full, false)
    assert.deepEqual(before.transitions, [])
    if (!inside) return
    const layout = await page.locator('.reader').evaluate((el) => {
      const r = el.getBoundingClientRect()
      const bar = el.querySelector('.reader-top')
      const close = el.querySelector('.win-buttons button:last-child').getBoundingClientRect()
      const main = el.querySelector('.reader-scroll')
      return {
        fillsWindow:
          Math.abs(r.x) < 1 &&
          Math.abs(r.y) < 1 &&
          Math.abs(r.width - innerWidth) < 1 &&
          Math.abs(r.height - innerHeight) < 1,
        controlVisible: Math.abs(close.right - innerWidth) < 1 && close.width >= 35 && close.height >= 40,
        overflow: bar.scrollWidth > bar.clientWidth + 1 || main.scrollWidth > main.clientWidth + 1,
        systemFullscreen: !!document.fullscreenElement
      }
    })
    assert.deepEqual(layout, {
      fillsWindow: true,
      controlVisible: true,
      overflow: false,
      systemFullscreen: false
    })
    assert.equal(await page.locator('.reader-top .win-buttons button').count(), 3)
    assert.equal(await page.locator('.reader-top [aria-label*="全屏"]').count(), 0)
    assert.equal(await page.locator('.reader-top [aria-label="返回列表"]').count(), 1)
  }
  const shot = async (name) => {
    await pause(480)
    await page.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled' })
    if (await page.locator('.reader:visible').count()) {
      const opacity = await page
        .locator('.reading-layer .ant-drawer-content-wrapper')
        .evaluate((el) => getComputedStyle(el).opacity)
      assert.equal(opacity, '1')
    }
  }
  const click = async (el) => {
    await el.click()
    await pause(370)
  }
  await page.locator('.view-twitter .story').first().waitFor()
  if (archive)
    assert.equal(
      await app.evaluate(({ app }) => app.getAppPath()),
      path.resolve('release/win-unpacked/resources/app.asar')
    )
  return { screen, verifyWindow, button, text, pause, click, shot, errors, snap }
}
