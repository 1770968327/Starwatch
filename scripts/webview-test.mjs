import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { randomBytes } from 'node:crypto'
import { portable, version } from './versions.mjs'
const id = randomBytes(16).toString('hex')
export const profile = path.join(os.tmpdir(), 'Starwatch-QA-' + id)
export async function session(args = ['--twitter']) {
  const exe = path.resolve(
    process.argv.slice(2).find((a) => /\.exe$/i.test(a)) || path.join('release', portable(version()).appName)
  )
  const app = spawn(exe, args, {
    env: {
      ...process.env,
      STARWATCH_OFFLINE_CHECK: '1',
      STARWATCH_TEST_ID: id,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        '--remote-debugging-port=0 --disable-background-networking --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows'
    },
    windowsHide: true,
    stdio: 'ignore'
  })
  const dir = profile
  let page, browser
  const stop = async () => {
    if (app.exitCode !== null) return
    if (page) await page.evaluate(() => window.tide.control('quit')).catch(() => {})
    for (let i = 0; i < 70 && app.exitCode === null; i++) await delay(80)
    if (app.exitCode === null) {
      app.kill()
      throw Error('未在限定时间内退出')
    }
    if (app.exitCode) throw Error('退出码 ' + app.exitCode)
  }
  try {
    for (let i = 0; i < 180; i++) {
      if (app.exitCode !== null) throw Error('应用提前退出 ' + app.exitCode)
      const file = path.join(dir, 'web', 'EBWebView', 'DevToolsActivePort')
      if (fs.existsSync(file)) {
        const port = fs.readFileSync(file, 'utf-8').split('\n')[0].trim()
        if (/^\d+$/.test(port)) {
          try {
            browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 2000 })
            break
          } catch {}
        }
      }
      await delay(160)
    }
    if (!browser) throw Error('WebView2 未启动 ' + dir)
    for (let i = 0; i < 100; i++) {
      page = browser
        .contexts()[0]
        ?.pages()
        .find((p) => p.url().startsWith('http://tauri.localhost'))
      if (page) break
      await delay(100)
    }
    if (!page)
      throw Error(
        '未载入本地页面 ' +
          browser
            .contexts()[0]
            ?.pages()
            .map((p) => p.url())
      )
    page.setDefaultTimeout(10000)
    return { app, page, stop, dir }
  } catch (e) {
    app.kill()
    throw e
  }
}

export async function resize(page, width, height) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 })
  await page.waitForTimeout(250)
}
