import { readerWindow } from './reader-window.mjs'
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'

const require = createRequire(import.meta.url)
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const { NewsStore, defaults, twitterPosts, builtins } = await bundled(
  ['main/store', 'shared/model', 'main/parse', 'main/twitter', 'main/http', 'main/sources']
    .map((f) => "export * from './src/" + f + "'")
    .join(';'),
  'qa-language'
)
const archive = process.argv.includes('--archive')
const dir = path.resolve('.cache/translation-review')
fs.mkdirSync(dir, { recursive: true })
const cwd = fs.mkdtempSync(path.join(dir, 'run-'))
const profile = path.resolve(cwd, '.cache/qa-profile')
fs.mkdirSync(profile, { recursive: true })
const dbFile = path.join(profile, 'news.sqlite')
const db = new NewsStore(dbFile, { encrypt: () => '', decrypt: () => '' })
db.set('prefs', { ...defaults, interval: 0, channels: { desktop: false, server: false, wecom: false } })
const x = builtins.find((s) => s.id === 'x-thsottiaux')
const texts = [
  '48 days later\nNarrator: It turns out, they indeed had locked in.',
  'The team wants another round of feedback on Daybreak. Do you use the plugin or the models? What could be better?',
  'OpenAI added a new feature to ChatGPT and Codex.',
  'We are working hard on the next version.',
  'Livestream at 11am PST. Something fast.'
]
const posts = twitterPosts(
  texts
    .map(
      (line, i) =>
        '<article><a href="/thsottiaux/status/' +
        (1900000000000000000n + BigInt(i)) +
        '"><time datetime="' +
        new Date(Date.now() - i * 60000 - 120000).toISOString() +
        '"></time></a><div data-testid="tweetText">' +
        line.replaceAll('\n', '<br>') +
        '</div></article>'
    )
    .join(''),
  x
)
assert.equal(posts.length, texts.length)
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
  const { screen, verifyWindow, button, pause, click, shot, errors, snap } = await readerWindow({
    app,
    page,
    profile,
    archive,
    dir
  })
  // A mock HTTPS provider lives only inside the isolated Playwright QA instance.
  // There are no network requests, no credentials from the regular profile,
  // and no overrides of the production IPC, database or local worker.
  await app.evaluate(() => {
    const https = process.getBuiltinModule('node:https')
    const { EventEmitter } = process.getBuiltinModule('node:events')
    const { Readable } = process.getBuiltinModule('node:stream')
    globalThis.calls = []
    https.request = (url, options, reply) => {
      if (url.hostname !== 'model.example.org') throw Error('unexpected host')
      const req = new EventEmitter()
      req.end = (body) => {
        globalThis.calls.push([url.pathname, options.method, !!body])
        const valid = options.headers.Authorization === 'Bearer ' + 'qa-valid-model-key'
        const data =
          options.method === 'GET'
            ? { data: [{ id: 'qa-model' }] }
            : {
                choices: [
                  {
                    message: { content: JSON.stringify({ title: '模拟云端返回的标题', summary: '模拟译文' }) }
                  }
                ]
              }
        const res = Readable.from([Buffer.from(JSON.stringify(data))])
        res.headers = { 'content-type': 'application/json' }
        res.statusCode = valid ? 200 : 401
        queueMicrotask(() => reply(res))
      }
      return req
    }
  })
  const calls = () => app.evaluate(() => globalThis.calls)
  const prefs = {
    ...(await snap()).prefs,
    aiUrl: 'https://model.example.org/v1/chat/completions',
    aiModel: 'qa-model'
  }
  await page.evaluate((prefs) => window.tide.configure({ prefs, keys: { ai: 'qa-inactive-key' } }), prefs)
  await pause(390)
  assert.equal((await snap()).secrets.ai, true)
  const before = await screen()
  await click(page.locator('.view-twitter .story-body').filter({ hasText: '48 days later' }).first())
  await verifyWindow(before)
  const original = await page.locator('.article-prose').innerText()
  assert.match(original, /48 days later/)
  const start = Date.now()
  await click(button('生成中文摘要'))
  await page.locator('.reader-ai .local-note').waitFor({ timeout: 19500 })
  const result = await page.locator('.reader-ai p').innerText()
  console.log('Local CPU', Date.now() - start, 'ms', result)
  assert.match(result, /48\s*天后/)
  assert.match(result, /集中|专注/)
  assert.doesNotMatch(result, /锁在|AI00\d/)
  assert.equal(await page.locator('.article-prose').innerText(), original)
  assert.equal((await snap()).modelCheck.status, 'auth')
  assert.equal((await snap()).entries.find((e) => e.id === posts[0].id).translationKind, 'local')
  assert.equal(await page.locator('[data-sonner-toast][data-type=error]').count(), 0)
  await verifyWindow(before)
  await shot('tibo-zh')
  await click(button('收起摘要'))
  assert.equal(await page.locator('.reader-ai').count(), 0)
  await click(button('查看中文摘要'))
  await click(button('下一篇'))
  await click(button('生成中文摘要'))
  await page.locator('.reader-ai p').waitFor()
  const next = await page.locator('.reader-ai p').innerText()
  console.log('Second local', next)
  assert.match(next, /Daybreak/)
  assert.match(next, /[\u3400-\u9fff]/)
  assert.deepEqual(await calls(), [['/v1/chat/completions', 'POST', true]])
  await click(button('更新密钥'))
  await page.locator('.model-check').waitFor()
  await click(button('验证连接'))
  assert.match(await page.locator('.model-check').innerText(), /401/)
  await shot('model-auth')
  await click(button('修改配置'))
  const input = page.locator('.sw-dialog input[type=password]')
  assert.equal(await input.inputValue(), '')
  await input.fill('Bearer ' + 'qa-valid-model-key')
  await click(page.locator('.sw-dialog .dialog-actions .sw-button[data-variant=default]'))
  await page.locator('.sw-dialog').waitFor({ state: 'hidden' })
  assert.equal((await snap()).modelCheck, undefined)
  await click(button('验证连接'))
  await page.locator('.model-check.passed').waitFor()
  assert.match(await page.locator('.model-check').innerText(), /验证通过/)
  assert.equal((await snap()).modelCheck.status, 'ready')
  assert.deepEqual((await calls()).slice(1), [
    ['/v1/models', 'GET', false],
    ['/v1/models', 'GET', false]
  ])
  await click(button('X 关注'))
  await click(page.locator('.view-twitter .story-body').filter({ hasText: '48天后' }).first())
  await click(button('用云端重新生成'))
  await page.locator('.reader-ai p').filter({ hasText: '模拟译文' }).waitFor()
  assert.equal((await snap()).entries.find((e) => e.id === posts[0].id).translationKind, 'ai')
  assert.equal(await page.locator('.article-prose').innerText(), original)
  await click(button('返回列表'))
  await page.evaluate((prefs) => window.tide.configure({ prefs, keys: { ai: '' } }), prefs)
  await pause(410)
  assert.equal((await snap()).secrets.ai, false)
  await click(page.locator('.view-twitter .story-body').filter({ hasText: 'ChatGPT and Codex' }).first())
  await click(button('生成中文摘要'))
  await page.locator('.reader-ai p').waitFor()
  const offline = await page.locator('.reader-ai p').innerText()
  assert.match(offline, /OpenAI.*ChatGPT.*Codex/)
  assert.match(offline, /[\u3400-\u9fff]/)
  console.log('No credentials', offline)
  assert.equal(await page.locator('.local-note').count(), 0)
  await shot('offline')
  await click(button('下一篇'))
  await click(button('下一篇'))
  await click(button('生成中文摘要'))
  await page.locator('.reader-ai p').waitFor()
  assert.match(await page.locator('.reader-ai p').innerText(), /PST 上午11点/)
  const localProcesses = () =>
    app.evaluate(({ app }) =>
      app
        .getAppMetrics()
        .filter((m) => m.name === '巡星本地翻译')
        .map((m) => m.pid)
    )
  const pid = await localProcesses()
  assert.equal(pid.length, 1)
  if (process.argv.includes('--idle')) {
    const until = Date.now() + 70000
    while (Date.now() < until && (await localProcesses()).length) await pause(1000)
    assert.equal((await localProcesses()).length, 0)
    await click(button('上一篇'))
    await click(button('生成中文摘要'))
    await page.locator('.reader-ai p').waitFor()
    const fresh = await localProcesses()
    assert.equal(fresh.length, 1)
    assert.notEqual(fresh[0], pid[0])
    console.log('Idle release and cold restart OK')
  }
  await verifyWindow(before)
  assert.equal((await calls()).length, 4)
  assert.equal((await snap()).deliveries.length, 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    archive ? 'archive' : 'dev',
    '401 → local, paused, validation, new config, cloud mock, no-key offline'
  )
} catch (e) {
  if (page) console.log((await page.locator('body').innerText()).slice(-220))
  throw e
} finally {
  await app.close().catch(() => {})
}
