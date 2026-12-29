import assert from 'node:assert/strict'
import { session, profile } from './webview-test.mjs'
import path from 'node:path'
import fs from 'node:fs'
import { bundled } from './lib.mjs'

const { NewsStore, defaults, parseFeed, builtins, fontDefaults } = await bundled(
  ['domain/store', 'domain/parse', 'domain/sources', 'shared/model', 'shared/typography']
    .map((m) => "export * from './src/" + m + "'")
    .join(';'),
  'test-fonts'
)
const dir = path.resolve('.cache/native-tests')
fs.mkdirSync(dir, { recursive: true })
fs.mkdirSync(profile, { recursive: true })
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
db.set('prefs', {
  ...defaults,
  interval: 0,
  images: false,
  newsFilter: 'all',
  morning: false,
  weekly: false,
  breaking: false,
  autoTranslate: false,
  codexAutoTranslate: false,
  channels: { desktop: false, wecom: false, server: false }
})
const news = [
  '用 Codex 开发 AI 应用，探索界面设计',
  '开源模型 DeepSeek 技术报告',
  'Claude 模型更新与编程能力'
].map((title, i) => {
  const entry = parseFeed(
    '<rss><channel><item><title>' +
      title +
      '</title><link>https://www.aibase.com/news/' +
      (90601 + i) +
      '</link><pubDate>' +
      new Date(Date.now() - i * 3600000 - 60000).toUTCString() +
      '</pubDate><description>对照中英文排版，检查标题和摘要的字号与间距。</description></item></channel></rss>',
    { ...builtins.find((src) => src.id === 'aibase'), id: 'test-feed' }
  )[0]
  return { ...entry, source: 'aibase', topic: '大模型' }
})
db.ingest(news)
db.close()
const errors = []
let app, page, cdp
async function start() {
  const loaded = await session([])
  app = { close: loaded.stop }
  page = loaded.page
  page.on('pageerror', (e) => errors.push(e.message))
  cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  await page.locator('.workspace').waitFor()
  assert.equal(await page.title(), '速览')
}
async function faces(selector) {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
  assert.ok(nodeId, 'Missing ' + selector)
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  return fonts.filter((f) => f.glyphCount > 0)
}
async function size(w, h) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: w,
    height: h,
    deviceScaleFactor: 1,
    mobile: false
  })
  await page.waitForTimeout(300)
}
async function shot(name) {
  await page.waitForTimeout(320)
  await page.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled' })
  const clipped = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.frame,.workspace,.nav-item,.sheet,.type-preview,.size-field,.story-body,.sidebar,.page-title,.titlebar,.font-controls,.option-group,.option,.news-list,.feed-heading'
      )
    ]
      .filter((x) => x.clientWidth && x.scrollWidth > x.clientWidth + 3)
      .map((x) => [
        x.className,
        x.innerText.slice(0, 14),
        x.clientWidth,
        x.scrollWidth,
        Array.from(x.children).map((c) => [c.className, c.clientWidth, c.scrollWidth])
      ])
  )
  assert.deepEqual(clipped, [], name + ' overflow: ' + JSON.stringify(clipped))
}
const button = (name) => page.getByRole('button', { name, exact: true }).first()
const tap = async (name) => {
  await button(name).click()
  await page.waitForTimeout(145)
}
const prefs = () =>
  page.evaluate(async () => {
    const p = (await window.tide.snapshot()).prefs
    return Object.fromEntries(
      ['chineseFont', 'latinFont', 'uiSize', 'newsSize', 'readerSize'].map((k) => [k, p[k]])
    )
  })
const select = async (label, text) => {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.locator('.sw-options [cmdk-input]').fill(text)
  await page.locator('.sw-options [cmdk-item]').getByText(text, { exact: true }).first().click()
  await page.locator('.sw-options').waitFor({ state: 'detached' })
}
const expectSize = async (selector, px) =>
  await page.waitForFunction(
    ([s, v]) => document.querySelector(s) && getComputedStyle(document.querySelector(s)).fontSize === v,
    [selector, px + 'px']
  )
async function key(field, key) {
  const slider = page.getByRole('slider', { name: field, exact: true })
  await slider.focus()
  await page.keyboard.press(key)
  await page.waitForTimeout(135)
}
async function checkSidebarFooter() {
  const rows = await page.locator('.side-bottom button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const { left, top, width, bottom } = button.getBoundingClientRect()
      const icon = button.querySelector('.nav-icon').getBoundingClientRect()
      return { name: button.getAttribute('aria-label'), left, top, width, bottom, icon: icon.left }
    })
  )
  assert.deepEqual(
    rows.map((row) => row.name),
    ['订阅源', '推送设置', '设置']
  )
  for (const [index, row] of rows.entries()) {
    assert.equal(row.left, rows[0].left)
    assert.equal(row.icon, rows[0].icon)
    assert.equal(row.width, rows[0].width)
    if (index) assert.ok(row.top >= rows[index - 1].bottom, 'Footer buttons must stack vertically')
  }
  assert.ok(rows[2].bottom <= (await page.evaluate(() => innerHeight)))
}
async function checkDefault() {
  const f = await faces('.type-preview h3')
  const body = await faces('.type-preview p')
  console.log('Rendered headline and body', f, body)
  for (const list of [f, body]) {
    assert.ok(list.some((x) => x.isCustomFont && /Nunito/i.test(x.familyName)))
    assert.ok(list.some((x) => x.isCustomFont && /975/i.test(x.postScriptName)))
  }
  assert.notDeepEqual(
    f.find((x) => /975/.test(x.postScriptName)).postScriptName,
    body.find((x) => /975/.test(x.postScriptName)).postScriptName
  )
}

try {
  await start()
  await size(1392, 890)
  assert.equal(await page.locator('.sidebar .topics, .sidebar [aria-label="新闻分类"]').count(), 0)
  assert.equal(
    await page.locator('.sidebar nav').first().locator('button').first().getAttribute('aria-label'),
    '新闻简报'
  )
  assert.equal(
    await page.locator('.sidebar nav').first().locator('button').nth(1).getAttribute('aria-label'),
    'X 关注'
  )
  await checkSidebarFooter()
  await tap('收起侧栏')
  await checkSidebarFooter()
  await tap('展开侧栏')
  await tap('实时快讯')
  const first = page.locator('.story-body').first()
  await first.waitFor()
  const h = await first.evaluate((el) => el.offsetHeight)
  assert.ok(h >= 115, 'expanded rows must leave room for the summary')
  await tap('切换紧凑列表')
  assert.ok((await first.evaluate((el) => el.offsetHeight)) < h - 20)
  await tap('显示摘要和图片')
  await tap('设置')
  await checkDefault()
  assert.match(await page.locator('.preview-interface').innerText(), /BLINK/)
  await shot('typography')
  // A drag updates the adjacent sample immediately, but persists only the released value.
  const track = await page.locator('[data-size-field=newsSize] [data-slot=slider-track]').boundingBox()
  assert.ok(track)
  await page.mouse.move(track.x + track.width * 0.25, track.y + track.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * 0.75, track.y + track.height / 2, { steps: 10 })
  await expectSize('.preview-copy h3', 20)
  assert.equal((await prefs()).newsSize, 16)
  await page.mouse.up()
  await page.waitForFunction(async () => (await window.tide.snapshot()).prefs.newsSize === 20)
  await tap('恢复默认字体与字号')
  await expectSize('.preview-copy h3', 16)
  await tap('加载更多本机字体')
  await button('重新读取本机字体').waitFor()
  await select('中文字体', '微软雅黑')
  await select('英文字体', 'Georgia')
  await key('界面字号', 'End')
  await key('新闻标题', 'End')
  await key('文章正文', 'End')
  const edited = {
    chineseFont: 'Microsoft YaHei',
    latinFont: 'Georgia',
    uiSize: 17,
    newsSize: 22,
    readerSize: 28
  }
  assert.deepEqual(await prefs(), edited)
  const custom = await faces('.type-preview h3')
  console.log('Chosen fonts', custom)
  assert.ok(custom.some((f) => /YaHei/i.test(f.postScriptName)))
  assert.ok(custom.some((f) => /Georgia/i.test(f.postScriptName)))
  await expectSize('.preview-copy p', 28)
  await expectSize('.nav-item', 17)
  await size(940, 610)
  await shot('max-settings')
  await tap('实时快讯')
  await expectSize('.story h3', 22)
  await shot('max-news')
  await page.keyboard.press('Alt+ArrowLeft')
  await page.locator('.fonts-group').waitFor()
  await page.keyboard.press('Alt+ArrowRight')
  await first.waitFor()
  await page.keyboard.press('Control+k')
  await page.locator('.search-panel input').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.search-panel').waitFor({ state: 'detached' })
  await page.evaluate(() => {
    window.uiChanges = []
    window.stopChecking = window.tide.onEvent(({ kind, appearance }) => {
      if (kind === 'change' || kind === 'appearance') window.uiChanges.push({ kind, appearance })
    })
  })
  await tap('切换至深色')
  await page.waitForFunction(
    () => window.uiChanges.length && document.documentElement.dataset.theme === 'dark'
  )
  const events = await page.evaluate(() => {
    window.stopChecking()
    return window.uiChanges
  })
  assert.equal(events.length, 1)
  assert.equal(events[0].kind, 'appearance')
  assert.equal(events[0].appearance.theme, 'dark')
  assert.equal(typeof events[0].appearance.motion, 'boolean')
  await tap('设置')
  await shot('max-dark')
  await tap('今日速览')
  await shot('max-home')
  await tap('新闻简报')
  await shot('max-brief')
  await tap('订阅源')
  await checkSidebarFooter()
  await shot('max-sources')
  await tap('推送设置')
  assert.equal(
    await page.locator('.side-bottom [aria-current="page"]').getAttribute('aria-label'),
    '推送设置'
  )
  await shot('max-push')
  await tap('设置')
  await tap('关于')
  assert.equal(await page.locator('.about h2').innerText(), '速览 BLINK')
  await shot('max-about')
  await app.close()
  await start()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.deepEqual(await prefs(), edited)
  await tap('设置')
  await expectSize('.preview-copy h3', 22)
  await shot('restart')
  await key('界面字号', 'Home')
  await key('新闻标题', 'Home')
  await key('文章正文', 'Home')
  assert.deepEqual(await prefs(), { ...edited, uiSize: 12, newsSize: 14, readerSize: 14 })
  await button('增大文章正文').click({ clickCount: 4, delay: 10 })
  await expectSize('.preview-copy p', 18)
  assert.equal((await prefs()).readerSize, 18)
  await shot('small')
  await tap('恢复默认字体与字号')
  await expectSize('.preview-copy p', 17)
  assert.deepEqual(await prefs(), fontDefaults)
  await checkDefault()
  await shot('reset')
  await app.close()
  await start()
  assert.deepEqual(await prefs(), fontDefaults)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: primary navigation, list density, custom glyphs, size limits, rapid changes, restart and reset'
  )
} catch (e) {
  await page?.screenshot({ path: path.join(dir, 'error.png') }).catch(() => {})
  throw e
} finally {
  await app?.close()
}
