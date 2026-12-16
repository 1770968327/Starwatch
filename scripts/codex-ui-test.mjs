import { readerWindow } from './reader-window.mjs'
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'
const require = createRequire(import.meta.url)
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const live = process.argv.includes('--live')
const archive = process.argv.includes('--archive')
const { NewsStore, defaults, builtins, twitterPosts } = await bundled(
  ['main/store', 'shared/model', 'main/twitter', 'main/sources']
    .map((f) => "export * from './src/" + f + "'")
    .join(';'),
  'qa-codex'
)
const dir = path.resolve(live ? '.cache/codex-live' : '.cache/codex-review')
fs.mkdirSync(dir, { recursive: true })
const cwd = fs.mkdtempSync(path.join(dir, 'run-'))
const profile = path.resolve(cwd, '.cache/qa-profile')
fs.mkdirSync(profile, { recursive: true })
if (!live) {
  env.CODEX_HOME = path.join(cwd, 'cli-home')
  fs.mkdirSync(env.CODEX_HOME)
}
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
db.set('prefs', { ...defaults, interval: 0, channels: { desktop: false, server: false, wecom: false } })
const x = builtins.find((s) => s.id === 'x-thsottiaux')
// A synthetic source in the isolated fixture. No real article or user data is submitted.
const sentence = 'The test team published a smaller language model on Monday.'
const posts = twitterPosts(
  '<article><a href="/thsottiaux/status/1900000000000000004"><time datetime="' +
    new Date(Date.now() - 90000).toISOString() +
    '"></time></a><div data-testid="tweetText">' +
    sentence +
    '</div></article>',
  x
)
assert.equal(posts.length, 1)
posts[0].sourceName = 'Demo'
db.ingest(posts)
db.setSource({ ...x, count: 1, lastSuccess: Date.now(), lastCheck: Date.now() })
db.close()
const launch = () =>
  electron.launch({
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
let app = await launch()
let page
try {
  // Reproduce an upgrade from a pre-Codex profile. Use an isolated, fake API key
  // encrypted by Electron. Never read the regular profile or call the old API.
  if (!live) {
    page = await app.firstWindow({ timeout: 16000 })
    const setup = await readerWindow({ app, page, profile, archive, dir })
    const prefs = {
      ...(await setup.snap()).prefs,
      aiUrl: 'https://model.example.org/v1/chat/completions',
      aiModel: 'qa-legacy',
      autoTranslate: true
    }
    await page.evaluate((prefs) => window.tide.configure({ prefs, keys: { ai: 'qa-inactive-key' } }), prefs)
    assert.equal((await setup.snap()).secrets.ai, true)
    await app.close()
    const legacy = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
    try {
      const config = legacy.get('prefs', {})
      for (const k of ['aiProvider', 'codexModel', 'codexAutoTranslate']) delete config[k]
      legacy.set('prefs', config)
      legacy.set('ai.check', { status: 'auth', message: 'HTTP 401 · 测试用旧配置', time: Date.now() })
    } finally {
      legacy.close()
    }
    app = await launch()
  }
  page = await app.firstWindow({ timeout: 16000 })
  const { screen, verifyWindow, button, pause, click, shot, errors, snap } = await readerWindow({
    app,
    page,
    profile,
    archive,
    dir
  })
  if (!live)
    await app.evaluate(() => {
      const cp = process.getBuiltinModule('node:child_process')
      const { EventEmitter } = process.getBuiltinModule('node:events')
      const { PassThrough, Writable } = process.getBuiltinModule('node:stream')
      const orig = cp.spawn
      globalThis.invocations = []
      globalThis.scenario = 'good'
      cp.spawn = (exe, args, opts) => {
        if (!/codex\.exe$/i.test(exe)) return orig(exe, args, opts)
        const proc = new EventEmitter()
        proc.stdout = new PassThrough()
        proc.stderr = new PassThrough()
        let timer
        proc.kill = () => {
          clearTimeout(timer)
          proc.emit('close', null)
          return true
        }
        proc.stdin = new Writable({
          write(chunk, enc, cb) {
            cb()
          }
        })
        proc.stdin.on('finish', () => {
          const mode = globalThis.scenario
          const command = args.slice(0, 2).join(' ')
          let out,
            delay = 5,
            error = ''
          if (args[0] === '--version') out = 'codex-cli 0.167.2'
          else if (command === 'login status') out = 'Logged in using ChatGPT'
          else if (command === 'exec --help')
            out = '--json --output-schema --sandbox --ephemeral --ignore-user-config'
          else if (command === 'debug models')
            out = JSON.stringify({
              models: [
                { slug: 'qa-fast', visibility: 'list', display_name: 'QA Fast' },
                { slug: 'qa-pro', visibility: 'list', display_name: 'QA Pro' },
                { slug: 'internal', visibility: 'hide' }
              ]
            })
          else if (args[0] === 'exec') {
            const model = args[args.indexOf('--model') + 1]
            globalThis.invocations.push({ model, hidden: opts.windowsHide, unsafe: opts.shell })
            const answer =
              mode === 'full'
                ? { p0: '测试团队在周一发布了一个更小的语言模型。' }
                : mode === 'summary'
                  ? { title: '测试团队在周一发布了更小的语言模型。', summary: '' }
                  : { title: 'PONG', summary: '' }
            out = [
              { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(answer) } },
              { type: 'turn.completed' }
            ]
              .map((o) => JSON.stringify(o))
              .join('\n')
            delay = mode === 'hold' ? 35000 : 800
            if (mode === 'deny') {
              error = '401 Unauthorized secret=NEVER_SHOW'
              out = '{"type":"turn.failed"}'
            }
          } else throw Error('unexpected CLI invocation')
          timer = setTimeout(() => {
            proc.stdout.end(out)
            proc.stderr.end(error)
            proc.emit('close', error ? 1 : 0)
          }, delay)
        })
        return proc
      }
    })
  const radio = (k) => page.getByRole('radio', { name: k, exact: true })
  const flag = (m) =>
    app.evaluate((_, v) => {
      globalThis.scenario = v
    }, m)
  const select = page.locator('.cli-model')
  const pick = async (label) => {
    await select.click()
    await page.locator('.ant-select-dropdown:visible .cli-option').filter({ hasText: label }).first().click()
    await pause(480)
  }
  const go = async () => {
    await click(button('设置'))
    await click(button('AI 翻译与摘要'))
    await page.locator('.cli-login').waitFor({ timeout: 25000 })
  }
  const before = await screen()
  await go()
  const info = await page.evaluate(() => window.tide.codexInfo())
  assert.equal(info.status, 'ready')
  assert.ok(info.models.length > 1)
  if (live) assert.equal(info.login, 'chatgpt')
  if (!live) assert.equal(info.models.length, 2)
  console.log('Detected', info.version, info.login, info.models.length, 'models')
  const [first, second] = info.models
  assert.equal((await snap()).prefs.aiProvider, 'api')
  if (!live) {
    assert.equal(await radio('API 服务').isChecked(), true)
    assert.equal((await snap()).modelCheck.status, 'auth')
    assert.equal((await snap()).prefs.autoTranslate, true)
    assert.equal((await snap()).prefs.codexAutoTranslate, false)
    assert.equal(await radio('Codex CLI').isEnabled(), true)
  }
  await shot('available')
  if (!live) {
    await flag('hold')
    await click(button('测试延迟'))
    await page.locator('.probe-clock').waitFor()
    await click(button('取消测试'))
    await page.locator('.probe-clock').waitFor({ state: 'hidden' })
    assert.equal((await snap()).codexProbes.length, 0)
    await flag('deny')
    await click(button('测试延迟'))
    await page.locator('.probe-result.attention').waitFor()
    assert.match(await page.locator('.probe-result').innerText(), /登录/)
    assert.doesNotMatch(JSON.stringify(await snap()), /NEVER_SHOW/)
    await flag('good')
    await click(button('刷新模型'))
    await pause(340)
  }
  await pick(second.label)
  assert.equal((await snap()).prefs.codexModel, second.id)
  assert.equal((await snap()).prefs.aiProvider, 'api')
  assert.equal(await page.locator('.probe-result').count(), 0)
  await click(button('测试延迟'))
  await page.locator('.probe-result').waitFor({ timeout: 55000 })
  const report = (await snap()).codexProbes[0]
  console.log('Latency', report.model, report.status, report.elapsedMs + 'ms')
  assert.equal(report.status, 'ready', report.message)
  assert.equal(report.model, second.id)
  assert.ok(report.elapsedMs > 0)
  await click(radio('Codex CLI'))
  assert.equal((await snap()).prefs.aiProvider, 'codex')
  assert.equal((await snap()).prefs.codexAutoTranslate, false)
  await shot('settings')
  await select.click()
  await shot('models')
  await page.keyboard.press('Escape')
  await pause(310)
  if (!live) await flag('summary')
  await click(button('X 关注'))
  await click(page.locator('.view-twitter .story-body').filter({ hasText: sentence }).first())
  await click(button('用 Codex 生成中文摘要'))
  await page.locator('.reader-ai p').waitFor({ timeout: 86000 })
  const record = (await snap()).entries.find((s) => s.id === posts[0].id)
  assert.equal(record.translationKind, 'codex')
  assert.equal(record.translationModel, second.id)
  assert.match(record.translated, /[\u3400-\u9fff]/)
  assert.equal(await page.locator('.article-prose').innerText(), sentence)
  assert.ok((await page.locator('.reader-model').innerText()).includes(second.id))
  console.log(
    'Summary',
    record.translationKind,
    record.translationModel,
    record.translated.length,
    'characters'
  )
  await verifyWindow(before)
  await shot('reading')
  if (!live) {
    await flag('full')
    await click(button('用 Codex 翻译帖文'))
    await page.locator('.full-status').filter({ hasText: '已翻译' }).waitFor()
    assert.equal(await page.locator('.article-prose').innerText(), '测试团队在周一发布了一个更小的语言模型。')
    await click(button('双语'))
    assert.equal(await page.locator('.parallel-text').innerText(), sentence)
    await click(button('原文'))
    assert.equal(await page.locator('.article-prose').innerText(), sentence)
    await flag('summary')
  }
  await click(button('返回列表'))
  await go()
  await pick(first.label)
  assert.equal((await snap()).prefs.codexModel, first.id)
  assert.equal((await snap()).prefs.aiProvider, 'codex')
  if (!live) assert.match(await page.locator('.probe-result').innerText(), /登录/)
  else assert.equal(await page.locator('.probe-result').count(), 0)
  await click(button('X 关注'))
  await click(page.locator('.view-twitter .story-body').first())
  await button('用 Codex 重新生成').waitFor()
  if (!live) {
    await click(button('用 Codex 重新生成'))
    await page.waitForFunction(
      (m) => document.querySelector('.reader-model')?.textContent?.includes(m),
      first.id
    )
  }
  await click(button('返回列表'))
  await go()
  await pick(second.label)
  await page.locator('.probe-result.passed').waitFor()
  const same = (await snap()).codexProbes.find((r) => r.model === second.id)
  assert.equal(same.elapsedMs, report.elapsedMs)
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.setSize(940, 610)
    w.setPosition(-5100, 56)
  })
  await page.evaluate(async () => {
    const { prefs } = await window.tide.snapshot()
    await window.tide.configure({ prefs: { ...prefs, theme: 'dark' } })
  })
  await shot('compact')
  assert.ok(await page.locator('.provider-sheet').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await click(radio('本地翻译与摘录'))
  assert.equal((await snap()).prefs.aiProvider, 'local')
  assert.deepEqual(errors, [])
  if (!live) {
    const calls = await app.evaluate(() => globalThis.invocations)
    assert.ok(calls.every((c) => c.hidden === true && c.unsafe === false))
    assert.deepEqual(
      calls.map((c) => c.model),
      [first.id, first.id, second.id, second.id, second.id, first.id]
    )
  }
  if (!live) {
    await click(radio('API 服务'))
    assert.equal((await snap()).modelCheck.status, 'auth')
    await click(radio('Codex CLI'))
    await app.close()
    app = await launch()
    page = await app.firstWindow({ timeout: 16000 })
    const restored = await readerWindow({ app, page, profile, archive, dir })
    const snapshot = await restored.snap()
    assert.equal(snapshot.prefs.aiProvider, 'codex')
    assert.equal(snapshot.prefs.codexModel, second.id)
    assert.equal(snapshot.prefs.aiModel, 'qa-legacy')
    assert.equal(snapshot.prefs.autoTranslate, true)
    assert.equal(snapshot.prefs.codexAutoTranslate, false)
    assert.equal(snapshot.secrets.ai, true)
    assert.equal(snapshot.modelCheck.status, 'auth')
    assert.equal(snapshot.codexProbes.find((t) => t.model === second.id)?.elapsedMs, report.elapsedMs)
    assert.equal(snapshot.codexProbes.find((t) => t.model === first.id)?.status, 'auth')
    assert.equal(snapshot.testingCodex, undefined)
    console.log('PASS legacy API 401 → Codex → restart, provider, key, automatic settings and both probes')
  }
  console.log(
    'PASS',
    archive ? 'archive' : 'dev',
    live ? 'live CLI' : 'simulated CLI',
    'switch, probe, cancellation guard, summary, original, saved timings, small dark window'
  )
} catch (error) {
  if (page && !page.isClosed()) {
    console.log(
      (
        await page
          .locator('.ai-settings,.reader-ai')
          .first()
          .innerText({ timeout: 800 })
          .catch(() => '')
      ).slice(0, 420)
    )
    await page.screenshot({ path: path.join(dir, 'failed.png') }).catch(() => {})
  }
  throw error
} finally {
  await app.close().catch(() => {})
}
