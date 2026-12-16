import { readerWindow } from './reader-window.mjs'
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'
import { DatabaseSync } from 'node:sqlite'
const require = createRequire(import.meta.url)
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const { NewsStore, defaults, parseFeed, twitterFeed, request, builtins } = await bundled(
  ['main/store', 'shared/model', 'main/parse', 'main/twitter', 'main/http', 'main/sources']
    .map((f) => "export * from './src/" + f + "'")
    .join(';'),
  'ui12'
)
const archive = process.argv.includes('--archive')
const dir = path.resolve('.cache/reader-review')
fs.mkdirSync(dir, { recursive: true })
const cwd = fs.mkdtempSync(path.join(dir, 'run-'))
const profile = path.resolve(cwd, '.cache/qa-profile')
fs.mkdirSync(profile, { recursive: true })
const dbFile = path.join(profile, 'news.sqlite')
const db = new NewsStore(dbFile, { encrypt: () => '', decrypt: () => '' })
db.set('prefs', { ...defaults, interval: 0, channels: { desktop: false, server: false, wecom: false } })
const source = builtins.find((s) => s.id === 'aibase')
const articleTime = Date.parse('2026-12-14T03:01:57Z')
const items = parseFeed(
  '<rss><channel>' +
    [
      ['OpenAI 推出 GPT-6.3 Astra，原生音视频理解与 24 小时持续模式上线', '32872'],
      ['AI 筛查揪出 500 篇“随机数论文”，含诺奖得主研究且占比疑翻倍', '32871'],
      ['商业合作 | AI 大会报名通道开启', '999999998'],
      ['手机壳选购指南，限时优惠券', '999999999']
    ]
      .map(
        ([title, id], i) =>
          '<item><title>' +
          title +
          '</title><link>https://www.aibase.com/news/' +
          id +
          '</link><pubDate>' +
          new Date(articleTime - i * 249000).toUTCString() +
          '</pubDate><description>' +
          '现有的长摘要。'.repeat(50) +
          '</description></item>'
      )
      .join('') +
    '</channel></rss>',
  { ...source, id: 'test-feed' },
  articleTime
).map((s) => ({ ...s, source: source.id }))
db.ingest(items)
const x = builtins.find((s) => s.id === 'x-thsottiaux')
const posts = await twitterFeed(x, request)
db.ingest(posts)
db.setSource({ ...x, count: posts.length, lastSuccess: Date.now(), lastCheck: Date.now() })
db.close()
const app = await electron.launch({
  executablePath: require('electron'),
  args: [
    path.resolve(archive ? 'release/win-unpacked/resources/app.asar' : '.'),
    '--tide-qa',
    '--twitter',
    '--tray'
  ],
  env,
  cwd,
  timeout: 20000
})
let page
try {
  page = await app.firstWindow({ timeout: 16000 })
  const { screen, verifyWindow, button, text, pause, click, shot, errors, snap } = await readerWindow({
    app,
    page,
    profile,
    archive,
    dir
  })
  console.log(
    'App',
    (await snap()).version,
    'X feed',
    await page.locator('.view-twitter .story').count(),
    await screen()
  )
  const side = await page.locator('.side-scroll').evaluate((el) => [el.scrollHeight, el.clientHeight])
  console.log('Side panel', side)
  await shot('twitter')
  await click(button('管理账号'))
  await page.locator('.source-card').first().waitFor()
  assert.equal(
    await page.locator('.source-card').count(),
    builtins.filter((s) => s.group === 'twitter').length
  )
  await click(button('设置'))
  await text('内容筛选').waitFor()
  await shot('settings')
  const review = page.locator('.filter-review summary')
  assert.match(await review.innerText(), /已过滤/)
  await click(review)
  assert.ok((await page.locator('.filter-review button').count()) >= 2)
  await click(review)
  await click(text('均衡'))
  assert.equal((await snap()).prefs.newsFilter, 'balanced')
  await click(text('严格'))
  await click(button('实时快讯'))
  const find = () => page.locator('.story-body').filter({ hasText: '24 小时持续模式' }).first()
  await find().waitFor()
  const initial = await screen()
  await click(find())
  await verifyWindow(initial)
  await page.locator('.article-prose').waitFor({ timeout: 23000 })
  const content = await page.locator('.article-prose').innerText()
  const status = await screen()
  console.log('Reader', status, content.length, await page.locator('.summary-title h3').innerText())
  await shot('reading')
  await verifyWindow(initial)
  assert.match(content, /推理过程保护机制/)
  assert.equal(await page.locator('.article-prose h3').count(), 2)
  assert.equal(await page.locator('.article-prose p.p').count(), 6)
  assert.ok(
    await page
      .locator('.reader')
      .evaluate((el) => Math.abs(el.getBoundingClientRect().width - window.innerWidth) < 2)
  )
  await page.locator('.inline-figure img').first().waitFor({ timeout: 15000 })
  await page
    .locator('.inline-figure img')
    .first()
    .evaluate((img) => img.decode())
  await shot('reading-image')
  await click(page.locator('.inline-figure .figure-button img').first())
  await page.locator('.article-photo-popup').first().waitFor({ state: 'visible' })
  await shot('zoom')
  await verifyWindow(initial)
  await page.keyboard.press('Escape')
  await pause(500)
  assert.equal(await page.locator('.article-photo-popup img:visible').count(), 0)
  assert.equal(await page.locator('.reader:visible').count(), 1)
  await verifyWindow(initial)
  await page.keyboard.press('End')
  await pause(480)
  const scrollState = () =>
    page
      .locator('.reader-scroll')
      .evaluate((el) => [Math.floor(el.scrollTop), el.scrollHeight - el.clientHeight])
  const [offset, limit] = await scrollState()
  console.log('End key', offset, limit)
  assert.ok(offset >= limit - 2 && limit > 0)
  await shot('end')
  await page.keyboard.press('Home')
  await pause(350)
  assert.equal((await scrollState())[0], 0)
  await page.keyboard.press('F11')
  await pause(550)
  await verifyWindow(initial)
  await shot('window')
  await verifyWindow(initial)
  await page.keyboard.press('Escape')
  await pause(670)
  await verifyWindow(initial, false)
  await click(find())
  await text('本地缓存').waitFor()
  await click(button('收起目录'))
  assert.equal(await page.locator('.reader-index').count(), 0)
  await click(button('展开目录'))
  await shot('before-index')
  await click(page.locator('.reader-index button').last())
  await shot('after-index')
  console.log('TOC scroll', await scrollState())
  assert.ok(await page.locator('.reader-scroll').evaluate((el) => el.scrollTop > 0))
  await click(button('回到顶部'))
  await pause(380)
  await page.keyboard.press('j')
  await pause(400)
  assert.doesNotMatch(await page.locator('.reader h2').innerText(), /24 小时持续模式/)
  await page.keyboard.press('k')
  await text('本地缓存').waitFor()
  assert.match(await page.locator('.reader h2').innerText(), /24 小时持续模式/)
  await verifyWindow(initial)
  await click(button('调整正文字号'))
  await click(button('增大文章正文'))
  assert.equal((await snap()).prefs.readerSize, 18)
  assert.equal(
    await page
      .locator('.article-prose')
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize),
    '18px'
  )
  await click(button('恢复默认字号'))
  assert.equal((await snap()).prefs.readerSize, 17)
  await page.keyboard.press('Escape')
  await page.locator('.reader-fonts').waitFor({ state: 'detached' })
  await verifyWindow(initial)
  await click(text('屏蔽发布方'))
  await page.locator('.sw-dialog').waitFor()
  await click(page.locator('.sw-dialog .dialog-actions .sw-button[data-variant=default]').first())
  assert.ok((await snap()).prefs.mutedPublishers.includes('AIbase'))
  await click(button('返回列表'))
  assert.equal(await find().count(), 0)
  await click(button('设置'))
  await click(button('解除屏蔽 AIbase'))
  assert.equal((await snap()).prefs.mutedPublishers.length, 0)
  await click(button('X 关注'))
  await verifyWindow(initial, false)
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.setSize(940, 610)
    w.setPosition(-4500, 52)
  })
  await pause(380)
  const compact = await screen()
  console.log('Compact X reader', compact)
  await click(page.locator('.view-twitter .story-body').first())
  await text('原创帖文').waitFor()
  await verifyWindow(compact)
  await shot('small-x')
  assert.equal(
    (await page.locator('.article-prose').innerText()).replace(/\s/g, ''),
    posts[0].summary.replace(/\s/g, '')
  )
  assert.equal((await snap()).secrets.ai, false)
  await click(button('生成中文摘要'))
  await page.locator('.reader-ai p').waitFor({ timeout: 25000 })
  await verifyWindow(compact)
  const cachedTranslation = await page.locator('.reader-ai p').innerText()
  assert.ok(cachedTranslation.trim())
  assert.equal((await snap()).entries.find((e) => e.id === posts[0].id).translationKind, 'local')
  await shot('compact-translation')
  await click(button('返回列表'))
  await verifyWindow(compact, false)
  await click(page.locator('.view-twitter .story-body').first())
  assert.equal(await page.locator('.reader-ai p').innerText(), cachedTranslation)
  assert.equal(
    (await page.locator('.article-prose').innerText()).replace(/\s/g, ''),
    posts[0].summary.replace(/\s/g, '')
  )
  await page.evaluate(async () => {
    const { prefs } = await window.tide.snapshot()
    await window.tide.configure({ prefs: { ...prefs, theme: 'dark' } })
  })
  await shot('compact-night')
  await verifyWindow(compact)
  assert.equal((await snap()).deliveries.length, 0)
  assert.deepEqual(errors, [])
  const verify = new DatabaseSync(dbFile, { readOnly: true })
  console.log('PASS', verify.prepare('select count(*) as cached from documents where body is not null').get())
  assert.ok(verify.prepare('SELECT count(*) AS n FROM illustrations').get().n > 0)
  verify.close()
  await Promise.all([
    app.waitForEvent('close', { timeout: 7000 }),
    page
      .locator('.reader-top button[aria-label="关闭窗口"]')
      .click()
      .catch((e) => {
        if (!page.isClosed()) throw e
      })
  ])
  console.log('Closing the app from the translated reader exits normally')
} catch (e) {
  if (page && !page.isClosed()) console.log((await page.locator('body').innerText()).slice(-220))
  throw e
} finally {
  await app.close().catch(() => {})
}
