import { _electron as electron } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { bundled } from './lib.mjs'
const { NewsStore, defaults, planBody, fetchArticle, request, builtins, parseFeed } = await bundled(
  ['main/store', 'shared/model', 'main/prose', 'main/article', 'main/http', 'main/sources', 'main/parse']
    .map((s) => "export * from './src/" + s + "'")
    .join(';'),
  'long-form-test'
)
const dir = path.resolve('.cache/full-text-qa')
fs.mkdirSync(dir, { recursive: true })
const cwd = fs.mkdtempSync(path.join(dir, 'run-'))
const profile = path.resolve(cwd, '.cache/qa-profile')
fs.mkdirSync(profile, { recursive: true })
const file = path.join(profile, 'news.sqlite')
const vault = { encrypt: () => '', decrypt: () => '' }
const db = new NewsStore(file, vault)
const src = builtins.find((s) => s.id === 'mtp')
const url =
  'https://www.marktechpost.com/2026/12/14/best-inference-platforms-kimi-k3-1-pro-deepseek-v4-1-flash/'
const title = 'Best Inference Platforms for Kimi K3.1 Pro and DeepSeek V4.1 Flash (December 2026)'
const story = parseFeed(
  '<rss><channel><item><title>' +
    title +
    '</title><link>' +
    url +
    '</link><pubDate>' +
    new Date('2026-12-15T00:10:03Z').toUTCString() +
    '</pubDate></item></channel></rss>',
  src
)[0]
assert.ok(story)
const fixture = path.resolve('.cache/article-20k.json')
const doc =
  process.argv.includes('--live') || !fs.existsSync(fixture)
    ? await fetchArticle(story, request)
    : JSON.parse(fs.readFileSync(fixture)).doc
assert.equal(doc?.kind, 'page')
assert.ok(doc.blocks.length > 100)
const total = planBody(story, doc).units.length
const code = doc.blocks.find((b) => b.type === 'code')
const tables = doc.blocks.filter((b) => b.type === 'table')
console.log(
  'Original',
  doc.blocks.map((b) => b.text).join('').length,
  'characters',
  doc.blocks.length,
  'blocks',
  tables.length,
  'tables',
  total,
  'targets'
)
assert.ok(code && tables.length >= 10)
// Optional review profile mirrors a chosen CLI, without submitting anything to that service.
const model = process.argv.find((a) => a.startsWith('--model='))?.slice(8)
db.set('prefs', {
  ...defaults,
  interval: 0,
  aiProvider: model ? 'codex' : 'local',
  codexModel: model || '',
  codexAutoTranslate: false,
  morning: false,
  weekly: false,
  breaking: false,
  channels: { desktop: false, server: false, wecom: false }
})
db.ingest([story])
db.mark([story.id], 'savedAt', true)
db.setArticle(story.id, doc)
db.close()
const archive = process.argv.includes('--archive')
const require = createRequire(import.meta.url)
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
async function launch() {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [path.resolve(archive ? 'release/win-unpacked/resources/app.asar' : '.'), '--tide-qa', '--tray'],
    cwd,
    env,
    timeout: 20000
  })
  const page = await app.firstWindow({ timeout: 14000 })
  app.process().on('exit', (code, signal) => console.log('Test process exit', code, signal))
  page.on('crash', () => console.log('Window crash'))
  const profileName = await app.evaluate(({ BrowserWindow, app }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.webContents.setBackgroundThrottling(false)
    w.setSize(1392, 890)
    w.setPosition(-6000, 0)
    w.setSkipTaskbar(true)
    w.showInactive()
    return app.getPath('userData')
  })
  assert.equal(profileName, profile)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(13500)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const click = async (name) => {
    await button(name).click()
    await page.waitForTimeout(300)
  }
  const shot = async (name) => {
    await page.mouse.move(2, 2)
    await page.waitForTimeout(380)
    await page.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled' })
  }
  const open = async () => {
    await click('我的收藏')
    await page.locator('.story-body').first().click()
    await page.locator('.article-prose').waitFor()
    await page.waitForTimeout(400)
  }
  const counts = async () => page.locator('.full-status small').innerText()
  const read = () => page.evaluate((id) => window.tide.detail(id), story.id)
  return { app, page, click, button, shot, open, counts, errors, read }
}
let ui = await launch(),
  completed = 0
const start = Date.now()
try {
  const { page, click, shot, open, errors, read } = ui
  await open()
  assert.equal(await page.locator('.reader h2').innerText(), title)
  if (model) await ui.button('用 Codex 翻译全文').waitFor()
  await shot('original')
  await click(model ? '离线全文' : '翻译全文')
  await page.waitForFunction(
    () => parseInt(document.querySelector('.full-status small')?.textContent) > 8,
    undefined,
    { timeout: 45000 }
  )
  await click('暂停翻译')
  completed = (await read()).full.done
  console.log('Paused at', completed)
  assert.ok(completed > 0 && completed < total)
  await shot('pause')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error('Test interrupted', e.message)
  await ui.shot('error').catch(() => {})
  throw e
} finally {
  await ui.app.close()
}
ui = await launch()
try {
  const { page, app, click, shot, open, errors, read, button } = ui
  await open()
  const initial = await read()
  assert.equal(initial.full.done, completed)
  assert.equal(await page.locator('.article-prose h3').first().innerText(), '本指南内容')
  await click('继续翻译')
  await button('暂停翻译').waitFor()
  await shot('translating')
  await button('暂停翻译').waitFor({ state: 'hidden', timeout: 480000 })
  const result = await read()
  assert.equal(result.full.done, total)
  assert.equal(result.full.provider, 'local')
  assert.equal(result.full.issue, undefined)
  console.log(
    'Translated',
    total,
    'of',
    result.full.total,
    'in',
    Math.round((Date.now() - start) / 1000),
    's'
  )
  assert.ok(result.full.title.includes('推理平台'))
  assert.equal(result.full.texts.length, doc.blocks.length)
  assert.deepEqual(
    result.blocks.map((b) => b.text),
    doc.blocks.map((b) => b.text)
  )
  assert.ok(result.full.texts.at(-1).includes('https://'))
  assert.match(result.full.texts.at(-1), /[\u3400-\u9fff]/)
  assert.equal(await page.locator('.article-prose pre.code').first().textContent(), code.text)
  assert.equal(await page.locator('.reader-table table').count(), tables.length)
  assert.equal(
    await page.locator('.reader-table table tr').count(),
    tables.reduce((n, t) => n + t.text.split('\n').length, 0)
  )
  for (const [index, b] of doc.blocks.entries()) {
    const tr = result.full.texts[index] || b.text
    if (b.type !== 'code' && b.type !== 'image' && /[a-z]{4}/i.test(b.text))
      assert.match(tr, /[\u3400-\u9fff]/, 'No Chinese at ' + index)
    for (const value of b.text.match(/https?:\/\/[^\s<>]+|\$\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*%?/g) || [])
      assert.ok(tr.includes(value), 'Lost literal ' + value + ' at ' + index)
    if (b.type === 'table')
      assert.deepEqual(
        tr.split('\n').map((x) => x.split('|').length),
        b.text.split('\n').map((x) => x.split('|').length)
      )
  }
  await shot('chinese')
  await click('双语')
  assert.ok((await page.locator('.article-prose .parallel-text').count()) > 80)
  assert.ok((await page.locator('.article-prose').innerText()).includes('In this guide'))
  await shot('bilingual')
  await click('原文')
  assert.equal(await page.locator('.reader h2').innerText(), title)
  assert.equal(await page.locator('.reader-index button').first().innerText(), 'In this guide')
  assert.equal(await page.locator('.article-prose .parallel-text').count(), 0)
  await click('中文')
  const toc = page.locator('.reader-index button')
  assert.equal(await toc.first().innerText(), '本指南内容')
  await toc.nth(1).click()
  await page.waitForTimeout(850)
  assert.equal(await toc.nth(1).getAttribute('aria-current'), 'location')
  await shot('paragraphs')
  const firstContent = page.locator('.article-prose .heading').nth(1)
  const top1 = await firstContent.evaluate((el) => el.getBoundingClientRect().top)
  await click('双语')
  const top2 = await firstContent.evaluate((el) => el.getBoundingClientRect().top)
  assert.ok(Math.abs(top2 - top1) < 5, 'The current section moved after switching languages')
  assert.equal(
    await page
      .locator('.article-prose .heading .parallel-text')
      .first()
      .evaluate((el) => getComputedStyle(el).display),
    'block'
  )
  await shot('side-by-side')
  await click('中文')
  await toc.nth(2).click()
  await page.waitForTimeout(850)
  assert.equal(await toc.nth(2).getAttribute('aria-current'), 'location')
  await shot('table')
  await page.locator('.reader-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await shot('end')
  assert.ok(await page.locator('.full-bar').evaluate((el) => el.getBoundingClientRect().top >= 45))
  await click('返回列表')
  await page.locator('.story-body').first().click()
  await page.locator('.full-status').waitFor()
  assert.equal((await read()).full.done, total)
  assert.equal(await page.locator('.reader h2').innerText(), result.full.title)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 610))
  await shot('compact')
  assert.deepEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('.reader-column,.reader-scroll,.full-bar,.summary-title,.article-prose')]
        .filter((el) => el.scrollWidth > el.clientWidth + 2)
        .map((el) => el.className)
    ),
    []
  )
  await click('双语')
  await shot('small-both')
  const final = await page.evaluate(() => window.tide.snapshot())
  assert.equal(final.deliveries.length, 0)
  assert.ok(!final.entries.find((e) => e.id === story.id).translated)
  if (model) {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1392, 890))
    await click('返回列表')
    await click('设置')
    await click('AI 翻译与摘要')
    await page.locator('.cli-login').waitFor({ timeout: 25000 })
    const info = await page.evaluate(() => window.tide.codexInfo())
    assert.equal(info.status, 'ready')
    assert.ok(info.models.some((m) => m.id === model))
    assert.equal(final.prefs.codexModel, model)
    assert.equal(final.codexProbes.length, 0)
    console.log(
      'Detected installed Codex CLI',
      info.version,
      info.models.length,
      'models and selected model',
      model,
      'without inference.'
    )
    await shot('codex-settings')
    await page.locator('.cli-model').click()
    await shot('codex-models')
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS locally translated full article with pause, app restart, dual text, original, cache and compact layout'
  )
} catch (e) {
  console.error('Test interrupted', e.message)
  await ui.shot('error').catch(() => {})
  throw e
} finally {
  await ui.app.close()
}
