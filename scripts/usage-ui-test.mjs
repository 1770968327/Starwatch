import { readerWindow } from './reader-window.mjs'
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'
const require = createRequire(import.meta.url)
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const archive = process.argv.includes('--archive')
const { NewsStore, UsageLedger, defaults, builtins, twitterPosts, dateKey } = await bundled(
  ['main/store', 'main/usage', 'shared/model', 'main/twitter', 'main/sources']
    .map((f) => "export * from './src/" + f + "'")
    .join(';'),
  'qa-usage-ui'
)
const dir = path.resolve(archive ? '.cache/usage-release' : '.cache/usage-review')
fs.mkdirSync(dir, { recursive: true })
const cwd = fs.mkdtempSync(path.join(dir, 'run-'))
const profile = path.join(cwd, '.cache/qa-profile')
fs.mkdirSync(profile, { recursive: true })
env.CODEX_HOME = path.join(cwd, 'codex-test')
fs.mkdirSync(env.CODEX_HOME)
// All CLI processes are intercepted in the isolated Electron test process.
// A placeholder allows discovery on build machines that don't have a CLI.
fs.writeFileSync(path.join(env.CODEX_HOME, 'codex.exe'), 'test placeholder')
env.PATH = env.CODEX_HOME + ';' + (env.PATH || env.Path || '')
delete env.Path
const file = path.join(profile, 'news.sqlite')
const db = new NewsStore(file, { encrypt: () => '', decrypt: () => '' })
const model = 'gpt-6.3-astra',
  other = 'gpt-6.2-sol'
db.set('prefs', {
  ...defaults,
  interval: 0,
  aiProvider: 'codex',
  codexModel: model,
  codexAutoTranslate: true,
  channels: { desktop: false, server: false, wecom: false }
})
const source = builtins.find((s) => s.id === 'x-thsottiaux')
const posts = twitterPosts(
  '<article><a href="/thsottiaux/status/1900000000000000004"><time datetime="' +
    new Date(Date.now() - 90000).toISOString() +
    '"></time></a><div data-testid="tweetText">The new model is available for testing.</div></article>',
  source
)
assert.equal(posts.length, 1)
db.ingest(posts)
db.setSource({ ...source, count: 1, lastSuccess: Date.now(), lastCheck: Date.now() })
const today = new Date()
const shift = (d) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + d, 9).getTime()
let now = shift(-45)
const meter = new UsageLedger(
  db,
  () => {},
  undefined,
  () => now
)
const kinds = ['summary', 'auto', 'regenerate', 'body', 'body', 'auto', 'summary', 'probe']
const controller = new AbortController()
for (const [offset, number] of [
  [-42, 1],
  [-9, 5],
  [-6, 3],
  [-5, 6],
  [-4, 8],
  [-3, 4],
  [-2, 11],
  [-1, 7],
  [0, 7]
]) {
  for (let i = 0; i < number; i++) {
    now = offset
      ? shift(offset) + i * 540000
      : +today -
        Math.min(8 * 60000, Math.floor((+today - new Date(today.toDateString()).getTime()) / 10)) * (8 - i)
    const ticket = await meter.begin({
      purpose: kinds[i % 8],
      login: 'chatgpt',
      signal: controller.signal,
      model: offset && i % 2 ? other : model
    })
    const factor = offset ? 1 + (i % 3) : 1
    now += 3560 + 451 * i
    meter.finish(ticket, 'ok', {
      input: 1400 * factor,
      cached: 600 * factor,
      cacheWrite: 0,
      output: 150 * factor,
      reasoning: 50 * factor
    })
  }
}
meter.stop()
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
    cwd,
    env,
    timeout: 20000
  })
async function mock(app) {
  await app.evaluate(
    ({ dialog, shell }, filePath) => {
      const cp = process.getBuiltinModule('node:child_process')
      const { EventEmitter } = process.getBuiltinModule('node:events')
      const { PassThrough } = process.getBuiltinModule('node:stream')
      const original = cp.spawn
      globalThis.qa = { calls: 0, allow: false, prompts: [], missing: false }
      dialog.showSaveDialog = async () => ({ canceled: false, filePath })
      shell.openExternal = async (url) => {
        globalThis.qa.url = url
      }
      dialog.showMessageBox = async (_window, opts) => {
        globalThis.qa.prompts.push(opts)
        return { response: globalThis.qa.allow ? 1 : 0 }
      }
      cp.spawn = (exe, args, opts) => {
        if (!/codex\.exe$/i.test(exe)) return original(exe, args, opts)
        const p = new EventEmitter()
        p.pid = 12345
        p.stdout = new PassThrough()
        p.stderr = new PassThrough()
        p.stdin = new PassThrough()
        let timer
        p.kill = () => {
          clearTimeout(timer)
          p.emit('close', null)
        }
        p.stdin.on('finish', () => {
          const cmd = args.slice(0, 2).join(' ')
          let out,
            delay = 5
          if (args[0] === '--version') out = 'codex-cli 0.167.2'
          else if (cmd === 'login status') out = 'Logged in using ChatGPT'
          else if (cmd === 'exec --help')
            out = '--json --output-schema --sandbox --ephemeral --ignore-user-config'
          else if (cmd === 'debug models')
            out = JSON.stringify({
              models: [
                { slug: 'gpt-6.3-astra', display_name: 'GPT-6.3-Astra' },
                { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol' }
              ]
            })
          else if (args[0] === 'exec') {
            globalThis.qa.calls++
            delay = 400
            const usage = globalThis.qa.missing
              ? undefined
              : {
                  input_tokens: 1400,
                  cached_input_tokens: 600,
                  cache_write_input_tokens: 0,
                  output_tokens: 150,
                  reasoning_output_tokens: 50
                }
            out = [
              {
                type: 'item.completed',
                item: { type: 'agent_message', text: '{"title":"PONG","summary":""}' }
              },
              { type: 'turn.completed', usage }
            ]
              .map((o) => JSON.stringify(o))
              .join('\r\n')
          } else throw Error('unexpected CLI call')
          timer = setTimeout(() => {
            p.stdout.write(out.slice(0, 24))
            p.stdout.end(out.slice(24))
            p.stderr.end()
            p.emit('close', 0)
          }, delay)
        })
        return p
      }
    },
    path.join(cwd, 'usage.csv')
  )
}
let app = await launch()
let page
try {
  await mock(app)
  page = await app.firstWindow({ timeout: 16000 })
  const { button, click, shot, errors, pause, snap } = await readerWindow({
    app,
    page,
    profile,
    archive,
    dir
  })
  const dialog = page.locator('.usage-modal')
  const tab = (name) => dialog.getByRole('button', { name, exact: true })
  const choose = async (text) =>
    click(
      dialog
        .locator('.ant-segmented-item-label')
        .getByText(text, { exact: true })
        .or(dialog.locator('.ant-segmented-item-label').filter({ hasText: new RegExp('^' + text + '$') }))
        .first()
    )
  const stats = () => page.evaluate(() => window.tide.usageToday())
  const qa = () => app.evaluate(() => globalThis.qa)
  const closeModal = async () => {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  const checkBounds = async (tag) => {
    const metrics = await dialog.evaluate((el) => {
      const bounds = el.getBoundingClientRect()
      const bad = [
        ...el.querySelectorAll(
          '.usage-body,.usage-tabs,.usage-scroll,.usage-table,.usage-summary,.budget-line'
        )
      ].filter((n) => n.scrollWidth > n.clientWidth + 2)
      return {
        ok:
          bounds.top >= 0 &&
          bounds.left >= 0 &&
          bounds.bottom <= innerHeight + 1 &&
          bounds.right <= innerWidth + 1,
        overflow: bad.map((n) => [n.className, n.scrollWidth, n.clientWidth])
      }
    })
    assert.deepEqual(metrics, { ok: true, overflow: [] }, tag + JSON.stringify(metrics))
  }
  const fill = async (label, val) => dialog.getByLabel(label).fill(val)
  const openGuard = async () => {
    await click(button('设置额度保护'))
    await dialog.locator('.budget-line').first().waitFor()
  }
  const save = async () => {
    await click(tab('保存上限'))
    await page.waitForFunction(() => document.querySelector('.usage-settings button[type=submit]')?.disabled)
  }
  const step = async () => {
    await click(button('测试延迟'))
    await page.locator('.probe-clock').waitFor({ state: 'hidden' })
    await pause(240)
  }
  await click(button('设置'))
  await click(button('AI 翻译与摘要'))
  await page.locator('.cli-login').waitFor()
  assert.equal((await stats()).totals.calls, 7)
  await click(button('刷新模型'))
  assert.equal((await qa()).calls, 0)
  await step()
  assert.equal((await qa()).calls, 1)
  assert.equal((await stats()).totals.calls, 8)
  assert.equal((await stats()).totals.units, 10112000)
  await page.locator('.usage-link').filter({ hasText: '12,400' }).waitFor()
  await shot('settings')
  await click(button('查看 Codex 用量'))
  await dialog.locator('.usage-summary').waitFor()
  await checkBounds('week')
  assert.equal(await dialog.locator('.usage-plot button').count(), 7)
  const heights = await dialog
    .locator('.usage-track i')
    .evaluateAll((list) => list.map((el) => el.getBoundingClientRect().height))
  const projected = [6, 12, 15, 7, 21, 13, 8]
  assert.ok(Math.max(...heights) > 55, 'chart bars must be visible')
  assert.ok(
    heights.every((h, i) => Math.abs(h / heights[4] - projected[i] / 21) < 0.01),
    JSON.stringify(heights)
  )
  assert.equal(await dialog.locator('.usage-table tbody tr').count(), 5)
  await page.mouse.move(2, 2)
  await shot('overview')
  await click(tab('账号总用量'))
  assert.equal((await qa()).url, 'https://chatgpt.com/codex/settings/usage')
  await click(dialog.locator('.usage-plot button').last())
  assert.equal(await dialog.locator('.usage-rows tbody tr').count(), 8)
  assert.match(await dialog.locator('.page-footer').innerText(), /12,400 Tokens/)
  await click(tab('用量概览'))
  await choose('按模型')
  assert.equal(await dialog.locator('.usage-table tbody tr').count(), 2)
  await click(tab('预估积分'))
  await shot('models')
  await click(dialog.locator('.usage-detail-link').filter({ hasText: model }).first())
  assert.ok((await dialog.locator('.usage-rows tbody tr').allInnerTexts()).every((s) => s.includes(model)))
  await checkBounds('history')
  await page.mouse.move(2, 2)
  await shot('details')
  await click(tab('导出 CSV'))
  const exported = fs.readFileSync(path.join(cwd, 'usage.csv'), 'utf8')
  assert.equal(exported.charCodeAt(0), 0xfeff)
  assert.equal(exported.trim().split('\r\n').length, 30)
  assert.ok(
    exported
      .trim()
      .split('\r\n')
      .slice(1)
      .every((l) => l.includes(model) && !l.includes(other))
  )
  assert.doesNotMatch(exported, /PONG|testing|example.org|auth\.json/)
  // Recalculate the full three-page fixture independently of the ledger's pricing code.
  // These test rows contain only quoted values without commas or embedded quotes.
  const [header, ...data] = exported.trim().split('\r\n')
  const columns = header.split(',')
  const ids = new Set()
  let tokenSum = 0
  let creditMicros = 0
  for (const line of data) {
    const row = line.split(',').map((field) => JSON.parse(field))
    assert.equal(row.length, columns.length)
    const cell = (label) => row[columns.indexOf(label)]
    ids.add(cell('序号'))
    const input = Number(cell('输入 Tokens'))
    const cached = Number(cell('缓存读取'))
    const output = Number(cell('输出 Tokens'))
    const micros = (input - cached) * 200 + cached * 10 + output * 1000
    assert.equal(cell('总 Tokens'), String(input + output))
    assert.equal(cell('预估积分'), (micros / 1e6).toFixed(8))
    tokenSum += input + output
    creditMicros += micros
  }
  assert.deepEqual([ids.size, tokenSum, creditMicros], [29, 74400, 15168000])
  const subtotal = await dialog.locator('.page-footer').innerText()
  assert.match(subtotal, /74,400 Tokens/)
  assert.match(subtotal, /15\.168/)
  console.log('PASS CSV independent reconciliation: 29 rows, 74400 tokens, 15.168 credits')
  await click(tab('下一页'))
  assert.match(await dialog.locator('.page-footer').innerText(), /2 \/ /)
  await choose('今日')
  assert.equal(await dialog.locator('.usage-rows tbody tr').count(), 8)
  await click(tab('用量概览'))
  assert.equal(await dialog.locator('.usage-summary strong').nth(1).innerText(), '12,400')
  await choose('本月')
  await choose('近 30 天')
  assert.equal(await dialog.locator('.usage-plot button').count(), 30)
  await shot('month')
  await dialog.locator('.prev-month').click()
  await click(page.locator('.ant-select-dropdown:visible .ant-select-item-option').first())
  assert.ok(await dialog.locator('.usage-summary').isVisible())
  await click(tab('额度保护'))
  await fill('每日调用次数上限', '1.25')
  await fill('每日预估积分上限', '-1')
  assert.equal(await tab('保存上限').isDisabled(), true)
  assert.equal(await dialog.locator('[role=alert]').count(), 2)
  await page.keyboard.press('Escape')
  await click(button('继续编辑'))
  assert.equal(await dialog.locator('[role=alert]').count(), 2)
  await fill('每日调用次数上限', '10')
  await fill('每日总 Tokens上限', '30000')
  await fill('每日预估积分上限', '8.5')
  await save()
  assert.deepEqual((await stats()).limits, { calls: 10, tokens: 30000, credits: 8.5, hard: false })
  await checkBounds('guard')
  await pause(2300)
  await shot('guard')
  await closeModal()
  await step()
  await step()
  const probe = (await snap()).codexProbes[0]
  assert.equal((await stats()).totals.calls, 10)
  await step()
  let state = await qa()
  assert.equal(state.calls, 3)
  assert.equal(state.prompts.length, 1)
  assert.equal(state.prompts[0].cancelId, 0)
  assert.equal(state.prompts[0].defaultId, 0)
  assert.deepEqual(state.prompts[0].buttons, ['取消', '仅允许本次'])
  assert.match(state.prompts[0].message, /调用次数已达上限/)
  assert.deepEqual((await snap()).codexProbes[0], probe)
  await app.evaluate(() => {
    globalThis.qa.allow = true
  })
  await step()
  assert.equal((await stats()).totals.calls, 11)
  assert.equal((await qa()).prompts.length, 2)
  await openGuard()
  await click(dialog.getByRole('switch'))
  await save()
  await closeModal()
  await step()
  assert.equal((await qa()).prompts.length, 2)
  assert.equal((await qa()).calls, 4)
  const approved = await page.evaluate(() =>
    window.tide.usageReport({ range: 'week', filter: 'approved', page: 1 })
  )
  assert.equal(approved.matches, 1)
  assert.equal(approved.rows[0].approved, 1)
  console.log(
    'PASS native confirmation options, cancel, one-time override, CLI process count and strict stop'
  )
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.setSize(940, 610)
    w.setPosition(-5000, 50)
  })
  await page.evaluate(async () => {
    const { prefs } = await window.tide.snapshot()
    await window.tide.configure({ prefs: { ...prefs, theme: 'dark' } })
  })
  await pause(4000)
  await shot('compact-settings')
  assert.ok(await page.locator('.provider-sheet').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await openGuard()
  await checkBounds('compact guard')
  assert.ok(await tab('保存上限').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
  await page.mouse.move(4, 4)
  await shot('compact-guard')
  await click(tab('用量概览'))
  await checkBounds('compact overview')
  await shot('compact-overview')
  await click(tab('调用明细'))
  await checkBounds('compact history')
  await shot('compact-history')
  await closeModal()
  await page.evaluate(() => window.tide.saveLimits({ calls: 0, tokens: 0, credits: 0, hard: false }))
  await app.evaluate(() => {
    globalThis.qa.missing = true
  })
  await step()
  assert.equal((await stats()).totals.known, 11)
  await click(button('查看 Codex 用量'))
  await click(dialog.locator('button.usage-alert'))
  assert.equal(await dialog.locator('tbody tr').count(), 1)
  assert.match(await dialog.locator('tbody').innerText(), /未知/)
  await closeModal()
  await openGuard()
  await fill('每日总 Tokens上限', '120000')
  await save()
  await closeModal()
  const result = await stats()
  assert.equal(result.totals.calls, 12)
  assert.deepEqual(errors, [])
  await app.close()
  app = await launch()
  await mock(app)
  page = await app.firstWindow({ timeout: 18000 })
  const restored = await readerWindow({ app, page, profile, archive, dir })
  assert.deepEqual(await stats(), result)
  await restored.click(restored.button('设置'))
  await restored.click(restored.button('AI 翻译与摘要'))
  await page.locator('.usage-guard-link.alert').waitFor()
  await restored.click(restored.button('测试延迟'))
  assert.equal((await qa()).calls, 0)
  assert.match((await qa()).prompts[0].message, /未能计量/)
  assert.equal((await stats()).day, dateKey(Date.now()))
  assert.deepEqual(restored.errors, [])
  console.log(
    'PASS',
    archive ? 'archive' : 'dev',
    'overview, model & purpose drilldown, filters, pagination, ranges, missing usage, limits, 940x610 dark, restart'
  )
} catch (e) {
  if (page && !page.isClosed()) {
    console.log((await page.locator('.usage-modal,.ai-settings').allInnerTexts()).join(' ').slice(0, 700))
    await page.screenshot({ path: path.join(dir, 'failure.png') }).catch(() => {})
  }
  throw e
} finally {
  await app.close().catch(() => {})
}
