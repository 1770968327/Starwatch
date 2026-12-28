// Run after generating the manual. Temporary browser context, no network or system clipboard writes.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { file } from './git-local.mjs'
import fs from 'node:fs'
const target = pathToFileURL(file('docs', '版本管理教程.html')).href
const browser = await chromium
  .launch({ channel: 'msedge', headless: true })
  .catch(() => chromium.launch({ channel: 'chrome', headless: true }))
const failures = []
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text().slice(0, 100))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) failures.push('network request')
  })
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (s) => {
          window.testCopy = s
        }
      }
    })
  )
  await page.goto(target)
  await page.waitForSelector('#toc a')
  assert.ok((await page.title()).startsWith('速览'))
  assert.equal(await page.locator('#toc a').count(), 8)
  assert.equal(await page.locator('article:visible').count(), 1)
  assert.equal(
    await page
      .locator('a[href^="#"]')
      .evaluateAll((nodes) => nodes.filter((a) => !document.getElementById(a.hash.slice(1))).length),
    0
  )
  const dir = file('.cache', 'guide-qa')
  fs.mkdirSync(dir, { recursive: true })
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 936],
    [390, 844]
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: file('.cache', 'guide-qa', width + '.png') })
    const menu = page.locator('#toc-btn')
    if (await menu.isVisible()) await menu.click()
    await page.locator('#toc a[href="#guide-4"]').click()
    await page.waitForFunction(() => location.hash === '#guide-4')
    const rect = await page.locator('#guide-4').boundingBox()
    assert.ok(rect.y > 60 && rect.y < 230, 'anchor at ' + rect.y + ' for ' + width)
    await page.locator('.brand').click()
    await page.waitForFunction(() => location.hash === '#guide')
    for (const id of ['privacy', 'changes', 'home', 'usage', 'dev', 'github', 'guide']) {
      await page.locator('#tabs a[href="#' + id + '"]').click()
      await page.waitForFunction((s) => !document.getElementById(s).hidden, id)
      const clipped = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      assert.ok(!clipped, 'Unexpected horizontal scroll in ' + id + ' at ' + width)
    }
    console.log('通过 · 所有页面布局与目录 ' + width)
  }
  await page.setViewportSize({ width: 1360, height: 840 })
  await page.keyboard.press('Control+k')
  await page.locator('#query').fill('撤销')
  await page.locator('#results a').filter({ hasText: '用命令查看和撤销' }).first().click()
  await page.waitForFunction(() => location.hash === '#guide-5')
  const sample = page.locator('#guide-5 + h3, #guide-5 ~ .snippet').first()
  await sample.waitFor()
  await page.locator('#guide-5 ~ .snippet .copy').first().click()
  assert.match(await page.evaluate(() => window.testCopy), /^git status --short --branch/)
  await page.locator('#find').click()
  await page.locator('#query').fill('不存在的章节名称')
  assert.equal(await page.locator('#results a').count(), 0)
  await page.keyboard.press('Escape')
  await page.locator('#tabs a[href="#home"]').click()
  await page.waitForFunction(() => !document.getElementById('home').hidden)
  await page.locator('#home details').evaluateAll((ns) => ns.forEach((n) => (n.open = true)))
  await page.locator('#home img').evaluateAll(async (ns) =>
    Promise.all(
      ns.map((i) => {
        i.loading = 'eager'
        return i.decode()
      })
    )
  )
  assert.equal(await page.locator('#home img').count(), 6)
  await page.locator('#home a[href="#home-license"]').first().click()
  await page.locator('#home-license[open] pre').waitFor()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator('.brand').click()
  await page.waitForFunction(() => location.hash === '#guide')
  await page.screenshot({ path: file('.cache', 'guide-qa', 'night.png') })
  await page.emulateMedia({ media: 'print' })
  assert.equal(await page.locator('header:visible,aside:visible,button:visible').count(), 0)
  assert.deepEqual(failures, [])
  console.log('通过 · 离线加载、内部链接、六张示例图、搜索、复制、深色模式和打印样式')
} finally {
  await browser.close()
}
