import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { open } from './view.mjs'
const { app, page, errors, shot, resize, click, button, pause, stable, cwd, archiveMode } = await open()
const q = (sel) => page.locator(sel).first()
const text = async (sel) => (await q(sel).innerText()).trim()
const exact = (t) => page.getByText(t, { exact: true }).first()
const snapshot = () => page.evaluate(() => window.tide.snapshot())
const expectTitle = async (name) => assert.equal(await text('.page-title h1'), name)
const tap = async (sel) => {
  await q(sel).click()
  await pause(350)
}
try {
  // A scheduled desktop balloon can redirect the test window while the reader is being checked.
  // Keep delivery in this isolated test process from the start, including the explicit share check.
  await app.evaluate(({ Tray }) => {
    Tray.prototype.displayBalloon = function (opts) {
      globalThis.testNotice = opts
    }
  })
  await stable()
  const qaPath = await app.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(path.resolve(qaPath), path.resolve(cwd, '.cache/qa-profile'))
  if (archiveMode) {
    assert.equal(
      await app.evaluate(({ app }) => app.getAppPath()),
      path.resolve('release/win-unpacked/resources/app.asar')
    )
    assert.ok(page.url().includes('/resources/app.asar/out/ui/index.html'))
    console.log('Release archive loaded successfully', await page.title())
  }
  await page.evaluate(async () => {
    const { prefs, entries } = await window.tide.snapshot()
    await window.tide.read(
      entries.filter((e) => e.readAt).map((e) => e.id),
      false
    )
    await window.tide.save(
      entries.filter((e) => e.savedAt).map((e) => e.id),
      false
    )
    await window.tide.clearHistory()
    await window.tide.configure({
      prefs: {
        ...prefs,
        theme: 'light',
        watches: [],
        morning: false,
        weekly: false,
        breaking: false,
        tray: true,
        channels: { desktop: true, wecom: false, server: false }
      },
      keys: { server: '', wecom: '' }
    })
  })
  if (await button('展开侧栏').isVisible()) await click('展开侧栏')
  await resize(1392, 890)
  const live = (await snapshot()).sources
  console.log(
    'Connected',
    live.filter((s) => s.lastSuccess && !s.error).length,
    'of',
    live.length,
    live.filter((s) => s.error).map((s) => s.name + ' ' + s.error)
  )
  await shot('full')
  const title = await text('.hero h2')
  const heroId = await q('.hero-open').getAttribute('data-story')
  const focused = async () => q('.reader').getAttribute('data-story')
  await click('下一条焦点')
  assert.notEqual(await text('.hero h2'), title)
  await shot('slide2')
  await click('下一条焦点')
  await shot('slide3')
  await click('下一条焦点')
  assert.equal(await text('.hero h2'), title)
  await tap('.hero-open')
  await shot('detail')
  assert.equal(await focused(), heroId)
  await page.keyboard.press('j')
  await pause(380)
  assert.notEqual(await focused(), heroId)
  await page.keyboard.press('k')
  await pause(380)
  assert.equal(await focused(), heroId)
  const details = JSON.stringify((await snapshot()).entries.filter((s) => s.readAt).length)
  assert.ok(+details > 0)
  await page.keyboard.press('s')
  await page.locator('.reader .save.active').waitFor()
  await tap('.reader-top button')
  await click('我的收藏')
  await expectTitle('我的收藏')
  assert.equal(await page.locator('.news-list [data-story="' + heroId + '"]').count(), 1)
  await shot('bookmark')
  await tap('.story .save.active')
  assert.equal((await snapshot()).entries.filter((n) => n.savedAt).length, 0)
  await click('阅读历史')
  assert.equal(await page.locator('.news-list [data-story="' + heroId + '"]').count(), 1)
  await tap('.story-body')
  await click('推送')
  await shot('share-no-key')
  assert.ok(await button('配置推送通道').isVisible())
  await click('取消')
  await tap('.reader-top button')
  await click('清空历史')
  await click('清空记录')
  assert.equal((await snapshot()).entries.filter((n) => n.openedAt).length, 0)
  assert.ok((await snapshot()).entries.some((n) => n.readAt))
  console.log('OK detail, read, save, share guard')
  const follows = live.filter((s) => s.enabled && s.group === 'twitter')
  assert.deepEqual(
    follows.slice(0, 6).map((s) => s.id),
    ['x-openaidevs', 'x-geminiapp', 'x-deepseek_ai', 'x-claudeai', 'x-thsottiaux', 'x-anatolikopadze']
  )
  assert.equal(await page.locator('.side-scroll .nav-item').nth(1).getAttribute('aria-label'), 'X 关注')
  await click('X 关注')
  await page.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden', timeout: 5500 })
  await page.waitForTimeout(550)
  await shot('x-accounts')
  const profiles = page.locator('.x-accounts button')
  assert.equal(await profiles.count(), 7)
  assert.equal(await page.locator('.x-accounts button svg').count(), 4)
  const events = await snapshot()
  for (const [index, source] of follows.entries()) {
    const posts = events.entries.filter((i) => i.source === source.id)
    console.log('X source', source.id, posts.length, source.error || '')
    assert.ok(posts.length)
    if (index < 4) assert.ok(posts.every((p) => p.score === 99))
    await profiles.nth(index + 1).click()
    await pause(220)
    assert.ok(await page.locator('.view-twitter .story').count())
    assert.deepEqual(
      await page
        .locator('.view-twitter .story')
        .evaluateAll((es) => [...new Set(es.map((e) => e.dataset.source))]),
      [source.id]
    )
    if (index === 0) {
      await shot('codex-x')
      await tap('.view-twitter .story-body')
      await page.locator('.reader-meta .x-priority').waitFor()
      if (posts[0].xArticle) {
        await page.locator('.article-prose p').first().waitFor({ timeout: 20000 })
        console.log('X article body length', (await text('.article-prose')).length)
        await shot('long-x')
      }
      await click('返回列表')
    }
    if (index === 5) {
      await shot('anatoli')
      await resize(940, 610)
      await shot('small-x-focus')
      assert.ok(await q('.view-twitter').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await resize(1392, 890)
    }
  }
  await click('管理账号')
  assert.equal(await page.locator('.source-card').count(), 6)
  await shot('x-controls')
  await click('今日速览')
  await click('X 动态')
  assert.ok(await page.locator('.stream .story').count())
  assert.ok(
    await page
      .locator('.stream .story')
      .evaluateAll((es) => es.every((e) => e.dataset.source.startsWith('x-')))
  )
  await click('官方更新')
  await shot('product-updates')
  assert.ok(await page.locator('.stream .story').count())
  assert.ok(
    await page
      .locator('.stream .story')
      .evaluateAll((es) => es.every((e) => !e.dataset.source.startsWith('x-')))
  )
  await click('推荐')
  console.log('OK X priority, six accounts and official news tabs')
  await page.keyboard.press('Control+k')
  await q('.search-panel input:focus').waitFor()
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'INPUT')
  await q('.search-panel input').fill('DeepSeek')
  await shot('search')
  await page.keyboard.press('Enter')
  await pause(400)
  await expectTitle('搜索结果')
  assert.ok(await q('.story').count())
  if (await button('关注此关键词').isVisible()) await click('关注此关键词')
  await click('我的关注')
  await expectTitle('我的关注')
  await shot('following')
  await click('取消关注 DeepSeek')
  assert.equal((await snapshot()).prefs.watches.length, 0)
  await click('实时快讯')
  await shot('timeline')
  await click('未读')
  await click('筛选新闻')
  await shot('filter')
  await page.keyboard.press('Escape')
  await click('新闻简报')
  const target = path.resolve('.cache/qa-export.md')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, target)
  assert.equal(await page.evaluate(() => window.tide.export('morning')), true)
  const brief = fs.readFileSync(target, 'utf8')
  assert.match(brief, /每日早报/)
  assert.ok(brief.includes('https://'))
  await shot('brief')
  await exact('每周回顾').click()
  await pause(250)
  await shot('week')
  assert.match(await text('.brief-cover h2'), /一周/)
  await click('大模型')
  await expectTitle('大模型')
  await click('收起侧栏')
  await click('今日速览')
  await shot('compact')
  await click('展开侧栏')
  console.log('OK search, filter, watch, digest, sidebar')
  await click('订阅源')
  await shot('sources')
  await click('添加订阅')
  await page.locator('.sw-dialog input').first().fill('http://localhost/unsafe')
  await click('验证并添加')
  assert.ok(await page.getByText(/仅支持标准 HTTPS/).count())
  await click('取消')
  await page.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })
  await click('设置')
  await expectTitle('设置')
  await shot('settings')
  await click('推送设置')
  await shot('channels')
  await click('配置')
  await shot('key')
  const dummyKey = 'SCTofflineTestDigits01234'
  await page.locator('.sw-dialog input[type=password]').first().fill(dummyKey)
  await click('保存')
  const checkKey = await snapshot()
  assert.equal(checkKey.secrets.server, true)
  assert.equal(checkKey.prefs.channels.server, false)
  assert.ok(!JSON.stringify(checkKey).includes(dummyKey))
  await click('修改')
  assert.equal(await page.locator('.sw-dialog input[type=password]').first().inputValue(), '')
  await click('移除凭据')
  await click('移除')
  assert.equal((await snapshot()).secrets.server, false)
  console.log('OK real Windows encryption, key display and deletion, no remote delivery')
  await page.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })
  await click('AI 翻译与摘要')
  await click('配置模型')
  await shot('ai')
  await click('取消')
  await click('关于')
  await shot('about')
  await click('通知中心')
  await shot('notices')
  assert.equal((await snapshot()).deliveries.filter((d) => d.channel !== 'desktop').length, 0)
  await app.evaluate(() => {
    globalThis.testNotice = undefined
  })
  await page.evaluate(() => window.tide.share('desktop', 'morning'))
  assert.match(await app.evaluate(() => globalThis.testNotice?.title || ''), /每日早报/)
  await click('查看本期')
  assert.ok((await page.locator('.log-archive section').count()) > 0)
  await shot('archive')
  await tap('.log-archive button')
  assert.ok(await q('.reader h2').isVisible())
  await tap('.reader-top button')
  console.log('OK sources, settings, validation')
  await click('切换至深色')
  await click('今日速览')
  await shot('night')
  await tap('.story-body')
  await pause(1500)
  await shot('article-night')
  await tap('.reader-top button')
  await resize(940, 610)
  await click('阅读早报')
  await shot('small-brief')
  assert.equal(
    await page.evaluate(
      () => document.querySelector('.frame').scrollWidth <= document.querySelector('.frame').clientWidth + 1
    ),
    true
  )
  await click('设置')
  await click('推送与提醒')
  await shot('small-push')
  await click('订阅源')
  await shot('small-sources')
  await click('今日速览')
  await click('下一条焦点')
  await shot('small-long-title')
  await click('切换至浅色')
  await resize(1392, 890)
  assert.equal((await snapshot()).prefs.theme, 'light')
  await click('关闭窗口')
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].showInactive())
  assert.equal(errors.length, 0)
  console.log('OK dark mode, minimum window, close-to-tray. No browser errors.')
} catch (e) {
  console.log('ERROR', e.message, (await page.locator('body').innerText()).slice(-470))
  await shot('error')
  throw e
} finally {
  await app.close().catch(() => {})
}
