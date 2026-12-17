import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { bundled } from './lib.mjs'
const {
  NewsStore,
  NewsService,
  CodexCli,
  runCodex,
  codexPing,
  defaults,
  dateKey,
  UsageLedger,
  UsageDenied,
  reportedTokens,
  estimateUnits,
  CREDIT_SCALE,
  unlimited,
  protection,
  tokenCount,
  unknownCount,
  RATE_DATE
} = await bundled(
  ['domain/store', 'domain/service', 'domain/usage', 'domain/codex', 'shared/model', 'shared/usage']
    .map((f) => "export * from './src/" + f + "'")
    .join(';'),
  'usage-qa'
)
const model = 'gpt-6.3-astra'
const other = 'gpt-6.2-sol'
const vault = { encrypt: (v) => v, decrypt: (v) => v }
const db = () => new NewsStore(':memory:', vault)
const fake = (id) => ({
  id,
  event: 'x:' + id,
  source: 'x-thsottiaux',
  sourceName: 'Demo',
  lang: 'en',
  score: 99,
  published: Date.now() - 100,
  title: 'A small update',
  summary: 'The new version has arrived. NEVER_RETAIN',
  topic: 'company',
  tags: [],
  reasons: [],
  url: 'https://example.org/' + id
})
const raw = {
  input_tokens: 10900,
  cached_input_tokens: 2000,
  cache_write_input_tokens: 250,
  output_tokens: 1500,
  reasoning_output_tokens: 120
}
const counts = { input: 10900, cached: 2000, cacheWrite: 250, output: 1500, reasoning: 120 }
const json = (type = 'turn.completed', usage = raw) => JSON.stringify({ type, usage })
const response = (out) => ({ out, code: 0, err: '' })
const answer = (value, usage = raw) =>
  response(
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(value) } }) +
      '\r\n' +
      json('turn.completed', usage) +
      '\n'
  )
function fakeApp({ login = 'ChatGPT', exec, confirm } = {}) {
  const store = db(),
    events = [],
    calls = [],
    prompts = []
  const cli = new CodexCli(
    async (_, args, opts) => {
      if (args[0] === '--version') return response('codex-cli 0.167.2')
      if (args[0] === 'login') return response('Logged in using ' + login)
      if (args[1] === '--help')
        return response('--json --output-schema --sandbox --ephemeral --ignore-user-config')
      if (args[0] === 'debug') return response(JSON.stringify({ models: [{ slug: model }, { slug: other }] }))
      assert.equal(args[0], 'exec')
      calls.push(args[args.indexOf('--model') + 1])
      if (exec) return exec(opts)
      if (opts.input === codexPing) return answer({ title: 'PONG', summary: '' })
      if (opts.input.includes('文章数据\n')) {
        const fields = JSON.parse(opts.input.split('\n').at(-1))
        return answer(
          Object.fromEntries(
            Object.entries(fields).map(([k, v]) => [
              k,
              '本地测试译文。' + (v.match(/⟦T\d+⟧/g) || []).join(' ')
            ])
          )
        )
      }
      return answer({ title: '今天发布了新版本。', summary: '' })
    },
    async () => 'stub',
    async () => [model, other, 'future'].map((id) => ({ id, label: id }))
  )
  store.configure({
    prefs: { ...defaults, aiProvider: 'codex', codexModel: model, codexAutoTranslate: true }
  })
  const svc = new NewsService(store, {
    codex: cli,
    event: (e) => events.push(e),
    send: async () => '',
    version: 'qa',
    confirmUsage: async (...args) => {
      prompts.push(args)
      return !!(await confirm?.(...args))
    },
    translateLocal: async (lines) => lines.map(() => '本地翻译。'),
    fetch: async () => {
      throw Error('unexpected API call')
    }
  })
  return {
    svc,
    calls,
    events,
    prompts,
    store,
    usage: svc.usage,
    close() {
      svc.stop()
      store.close()
    }
  }
}
const request = (extra = {}) => ({
  model,
  login: 'chatgpt',
  purpose: 'summary',
  signal: new AbortController().signal,
  ...extra
})
const query = (extra = {}) => ({ range: 'today', page: 1, ...extra })
const put = async (meter, settings = {}, amount = counts, status = 'ok') => {
  const ticket = await meter.begin(request(settings))
  meter.finish(ticket, status, amount)
  return ticket
}
test('turn usage: ignore content, diagnostics and duplicate completion. Keep known cost even on CLI failure', () => {
  const good = json()
  assert.deepEqual(reportedTokens('nonsense\n' + good + '\r\n' + good), counts)
  assert.deepEqual(reportedTokens(json('turn.failed')), counts)
  assert.equal(reportedTokens(answer({ title: good }, null).out), undefined)
  assert.equal(reportedTokens(json('item.completed')), undefined)
  assert.equal(reportedTokens('{"type":"turn.completed"}'), undefined)
  assert.equal(reportedTokens('{"type":"turn.completed","usage":'), undefined)
  for (const invalid of [-1, 1.1, 1e15, NaN, null, '1000', true, [], {}]) {
    assert.equal(reportedTokens(json('turn.completed', { ...raw, input_tokens: invalid })), undefined)
    assert.equal(reportedTokens(json('turn.completed', { ...raw, output_tokens: invalid })), undefined)
  }
  assert.deepEqual(
    reportedTokens(
      json('turn.completed', {
        input_tokens: 2,
        output_tokens: 1,
        cached_input_tokens: 3,
        reasoning_output_tokens: 1.1
      })
    ),
    { input: 2, output: 1, cached: null, cacheWrite: null, reasoning: null }
  )
})
test('all nine local models use the standard rate; input includes cache and output includes reasoning', () => {
  const prices = [
    [model, 200, 10, 1000],
    [other, 50, 2.5, 250],
    ['gpt-6.2-astra', 200, 10, 1000],
    ['gpt-6.1-terra', 25, 1.25, 125],
    ['gpt-6.1-sol', 50, 2.5, 250],
    ['gpt-6-astra', 250, 25, 1250],
    ['gpt-6-sol', 50, 5, 250],
    ['gpt-6-luna', 2.5, 0.25, 12.5],
    ['gpt-5.6-luna', 5, 0.5, 30]
  ]
  for (const [name, i, c, o] of prices) {
    const units = estimateUnits(name, 'chatgpt', counts)
    assert.ok(Number.isSafeInteger(units))
    assert.equal(units / CREDIT_SCALE, (8900 * i + 2000 * c + 1500 * o) / 1e6)
  }
  assert.equal(estimateUnits('gpt-6-luna', 'chatgpt', { input: 1, cached: 1, output: 0, reasoning: 0 }), 1)
  assert.equal(estimateUnits('future', 'chatgpt', counts), null)
  assert.equal(estimateUnits('constructor', 'chatgpt', counts), null)
  assert.equal(estimateUnits(model, 'api', counts), null)
  assert.equal(estimateUnits(model, 'chatgpt', { ...counts, cached: null }), null)
})
test('only actual CLI runs count, group purposes and models, never save private text', async (t) => {
  const { svc, store, calls, usage, close } = fakeApp()
  t.after(close)
  store.ingest([fake('initial'), fake('auto'), fake('private')])
  await svc.codexInfo(true)
  await svc.testCodex('unlisted')
  assert.equal(usage.today().totals.calls, 0)
  await svc.testCodex(model)
  await Promise.all([svc.translate('initial'), svc.translate('initial')])
  await svc.translate('initial', 'cloud')
  await svc.autoTranslate([fake('auto')])
  store.configure({ prefs: { ...store.prefs(), codexModel: other } })
  await svc.translate('initial', 'cloud')
  await svc.translate('private', 'local')
  const article = svc.full.attach('initial', {
    kind: 'post',
    blocks: [{ type: 'p', text: 'Hello everyone.' }]
  })
  const step = () => svc.full.step('initial', article.full.revision, 'codex')
  await Promise.all([step(), step()])
  await step()
  assert.deepEqual(calls, [model, model, model, other, other])
  const result = usage.report(query())
  assert.deepEqual(result.purposes.map((row) => row.purpose).sort(), [
    'auto',
    'body',
    'probe',
    'regenerate',
    'summary'
  ])
  assert.equal(result.models.length, 2)
  assert.deepEqual(result.total, usage.today().totals)
  assert.equal(result.total.calls, 5)
  assert.equal(result.total.known, 5)
  assert.equal(tokenCount(result.total), 62000)
  assert.equal(result.total.cached, 10000)
  assert.equal(result.total.cacheWrite, 1250)
  assert.equal(result.total.reasoning, 600)
  assert.equal(result.total.units / CREDIT_SCALE, 11.55)
  assert.equal(usage.report(query({ model: other, purpose: 'regenerate' })).matches, 1)
  const csv = usage.csv(query({ model: other, purpose: 'regenerate' })).data
  assert.equal(csv.trim().split('\r\n').length, 2)
  assert.ok(csv.includes('"12400","0.82500000"'))
  assert.doesNotMatch(csv, /NEVER_RETAIN|PONG|private|今天发布|gpt-6\.3-astra/)
  assert.equal(usage.report(query({ filter: 'issues' })).matches, 0)
  assert.ok(result.rows.every((r) => r.rate === RATE_DATE && r.elapsed >= 1))
  assert.doesNotMatch(JSON.stringify(result), /NEVER_RETAIN|PONG|private|今天发布/)
  store.clearHistory()
  assert.deepEqual(usage.today().totals, result.total)
})
test('denied requests: no spawn, no local fallback, no provider failure, no daily automatic slot', async (t) => {
  const { svc, usage, calls, store, prompts, close } = fakeApp()
  t.after(close)
  store.ingest([fake('ab')])
  const probe = await svc.testCodex(model)
  usage.save({ ...unlimited, calls: 1 })
  const check = svc.snapshot().codexCheck
  await svc.autoTranslate([fake('ab')])
  assert.equal(store.get('ai.count', null), null)
  await assert.rejects(svc.translate('ab'), UsageDenied)
  await assert.rejects(svc.testCodex(model), UsageDenied)
  assert.deepEqual(svc.snapshot().codexProbes, [probe])
  assert.deepEqual(svc.snapshot().codexCheck, check)
  assert.equal(prompts.length, 2)
  assert.equal(calls.length, 1)
  assert.equal(usage.today().totals.calls, 1)
  assert.equal(store.story('ab').translated, undefined)
  await svc.translate('ab', 'local')
  assert.equal(store.story('ab').translationKind, 'local')
  assert.equal(usage.today().totals.calls, 1)
})
test('80% notify once, cap halts automatic calls, one-shot approval is audited, strict mode blocks prompts', async (t) => {
  const { svc, usage, calls, events, store, prompts, close } = fakeApp({ confirm: () => true })
  t.after(close)
  usage.save({ ...unlimited, calls: 5 })
  const stories = Array.from({ length: 10 }, (_, i) => fake('b-' + i))
  store.ingest(stories)
  await svc.autoTranslate(stories)
  assert.equal(calls.length, 5)
  assert.equal(store.get('ai.count', {}).n, 5)
  assert.equal(prompts.length, 0)
  assert.equal(events.filter((e) => e.message?.includes('80%')).length, 1)
  assert.equal(events.filter((e) => e.message?.includes('已达上限')).length, 2)
  await svc.testCodex(model)
  assert.equal(calls.length, 6)
  assert.equal(prompts.length, 1)
  assert.equal(usage.report(query({ filter: 'approved' })).matches, 1)
  usage.save({ ...unlimited, calls: 5, hard: true })
  await assert.rejects(svc.testCodex(model), UsageDenied)
  assert.equal(prompts.length, 1)
  assert.equal(calls.length, 6)
  usage.save(unlimited)
  await svc.testCodex(model)
  assert.equal(calls.length, 7)
})
test('long article pauses at next batch, keeps progress and requires manual approval for one batch only', async (t) => {
  const { svc, usage, calls, store, prompts, close } = fakeApp({ confirm: () => true })
  t.after(close)
  store.ingest([fake('long')])
  const doc = {
    kind: 'page',
    blocks: Array.from({ length: 121 }, (_, i) => ({
      type: 'p',
      text: 'We have published article number ' + i + '.'
    }))
  }
  const attach = () => svc.full.attach('long', doc).full
  const job = attach()
  const step = (auto = false) => svc.full.step('long', job.revision, 'codex', auto)
  usage.save({ ...unlimited, tokens: 10000 })
  const a = await step()
  assert.ok(a.done > 0 && a.done < job.total)
  await assert.rejects(step(true), /已保存进度/)
  assert.equal(prompts.length, 0)
  assert.equal(attach().done, a.done)
  const b = await step()
  assert.ok(b.done > a.done && b.done < job.total)
  assert.equal(prompts.length, 1)
  await assert.rejects(step(true), UsageDenied)
  assert.equal(attach().done, b.done)
  assert.equal(calls.length, 2)
  usage.save(unlimited)
  const c = await step()
  assert.equal(c.done, job.total)
  await step()
  assert.equal(calls.length, 3)
  assert.equal(usage.report(query({ purpose: 'body' })).matches, 3)
})
test('malformed replies and explicit failures still charge reported tokens, missing data is unknown', async (t) => {
  let mode = 0
  const { usage, svc, close } = fakeApp({
    exec: () => {
      mode++
      if (mode === 1) return answer({ title: 'BAD', summary: 'private' })
      if (mode === 2) return { out: json('turn.failed'), code: 1, err: 'sk-private' }
      return answer({ title: 'PONG', summary: '' }, null)
    }
  })
  t.after(close)
  for (let i = 0; i < 3; i++) await svc.testCodex(model)
  const report = usage.report(query())
  assert.equal(report.total.calls, 3)
  assert.equal(report.total.ok, 1)
  assert.equal(report.total.priced, 2)
  assert.equal(unknownCount(report.total), 1)
  assert.equal(usage.report(query({ filter: 'unknown' })).matches, 1)
  assert.equal(usage.report(query({ filter: 'issues' })).matches, 2)
  assert.equal(tokenCount(report.total), 24800)
  assert.doesNotMatch(JSON.stringify(report), /private|BAD/)
  usage.save({ ...unlimited, tokens: 999999 })
  assert.ok(protection(usage.today()).unknown)
  await assert.rejects(svc.testCodex(model), UsageDenied)
  usage.save({ ...unlimited, calls: 10 })
  await svc.testCodex(model)
  assert.equal(usage.today().totals.calls, 4)
})
test('credit guard fails closed on unknown rate or missing breakdown; other providers unaffected', async (t) => {
  const { usage, svc, calls, close } = fakeApp({ login: 'API key' })
  t.after(close)
  usage.save({ ...unlimited, credits: 1, hard: true })
  await assert.rejects(svc.testCodex(model), UsageDenied)
  assert.equal(calls.length, 0)
  usage.save(unlimited)
  await svc.testCodex(model)
  assert.equal(usage.today().totals.priced, 0)
  assert.equal(usage.today().totals.known, 1)
  assert.equal(usage.report(query()).rows[0].units, null)
  usage.save({ ...unlimited, credits: 100 })
  assert.equal(protection(usage.today()).unknown, true)
})
test('exact daily caps, simultaneous attempts, restrictive policy change during confirmation and no reuse', async (t) => {
  const store = db()
  t.after(() => store.close())
  let respond
  const meter = new UsageLedger(
    store,
    () => {},
    () =>
      new Promise((r) => {
        respond = r
      })
  )
  meter.save({ ...unlimited, calls: 1, hard: true })
  const result = await Promise.allSettled(Array.from({ length: 20 }, () => meter.begin(request())))
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(meter.today().totals.pending, 1)
  meter.finish(result[0].value, 'ok', counts)
  meter.save({ ...unlimited, credits: 3.3 })
  assert.deepEqual(protection(meter.today()).hit, ['credits'])
  const pending = meter.begin(request())
  await assert.rejects(meter.begin(request()), /等待额度确认/)
  meter.save({ ...unlimited, credits: 3.3, hard: true })
  respond(true)
  await assert.rejects(pending, UsageDenied)
  assert.equal(meter.today().totals.calls, 1)
  meter.save({ ...unlimited, tokens: 24800 })
  const inFlight = await meter.begin(request())
  await assert.rejects(meter.begin(request()), /结算/)
  meter.finish(inFlight, 'ok', counts)
  assert.deepEqual(protection(meter.today()).hit, ['tokens'])
  assert.equal(meter.today().totals.calls, 2)
})
test('survives restart and midnight, calendar month and 7/30-day boundaries, stale running mark, pagination', async (t) => {
  const dir = fs.mkdtempSync(path.resolve('.cache', 'usage-restart-'))
  const file = path.join(dir, 'qa.sqlite')
  let store = new NewsStore(file, vault)
  t.after(() => {
    store.close()
    for (const entry of [file, file + '-wal', file + '-shm']) if (fs.existsSync(entry)) fs.unlinkSync(entry)
    fs.rmdirSync(dir)
  })
  let now = +new Date(2026, 11, 2, 23, 59, 58)
  const start = now
  const open = () =>
    new UsageLedger(
      store,
      () => {},
      undefined,
      () => now
    )
  let meter = open()
  for (const d of [2, 3, 25, 26, 27, 28, 29, 30, 31]) {
    now = +new Date(2026, 11, d, 23, 59, 58)
    await put(meter)
  }
  const stale = await meter.begin(request({ purpose: 'probe' }))
  meter.save({ ...unlimited, calls: 2, hard: true })
  store.close()
  store = new NewsStore(file, vault)
  meter = open()
  assert.equal(meter.today().since, start)
  assert.equal(meter.today().limits.calls, 2)
  assert.equal(meter.today().totals.pending, 0)
  assert.equal(meter.report(query()).rows[0].id, stale.id)
  assert.equal(meter.report(query()).rows[0].outcome, 'interrupted')
  await assert.rejects(meter.begin(request()), UsageDenied)
  now = +new Date(2027, 0, 1, 0, 0, 1)
  assert.equal(meter.today().totals.calls, 0)
  await put(meter)
  assert.equal(meter.report(query({ range: 'month' })).matches, 1)
  const week = meter.report(query({ range: 'week' }))
  assert.equal(week.matches, 8)
  assert.equal(week.total.ok, 7)
  assert.equal(week.daily.length, 7)
  assert.equal(week.start, '2026-12-26')
  const day = meter.report(query({ range: 'week', day: '2026-12-31' }))
  assert.equal(day.matches, 2)
  assert.equal(day.filtered.known, 1)
  assert.equal(day.filtered.units / CREDIT_SCALE, 3.3)
  assert.throws(() => meter.report(query({ range: 'week', day: '2026-12-25' })))
  assert.equal(meter.report(query({ range: 'recent' })).matches, 10)
  assert.equal(meter.report(query({ range: '2026-12' })).matches, 10)
  assert.deepEqual(meter.report(query()).months, ['2026-12'])
  meter.save(unlimited)
  for (let n = 0; n < 20; n++) await put(meter)
  const ids = [1, 2, 3].flatMap((page) => meter.report(query({ page })).rows.map((r) => r.id))
  assert.equal(new Set(ids).size, 21)
  assert.equal(meter.report(query({ page: 100 })).page, 3)
  const late = await meter.begin(request())
  now = +new Date(2027, 0, 2, 0, 0, 1)
  meter.finish(late, 'ok', counts)
  assert.equal(meter.today().totals.calls, 0)
  const last = meter.report(query({ range: 'week' })).rows[0]
  assert.equal(last.day, dateKey(late.start))
  assert.equal(last.units / CREDIT_SCALE, 3.3)
})
test('inputs rejected without silently disabling safeguards, model and purpose filters do not become SQL', () => {
  const store = db()
  const ledger = new UsageLedger(store, () => {})
  ledger.save({ ...unlimited, credits: 0.001 })
  for (const limits of [
    null,
    undefined,
    {},
    { tokens: -1 },
    { calls: '1' },
    { credits: 0.0001 },
    { credits: NaN },
    { tokens: 2.1 },
    { hard: 1 }
  ]) {
    assert.throws(() =>
      ledger.save(limits ? (Object.keys(limits).length ? { ...unlimited, ...limits } : limits) : limits)
    )
  }
  assert.equal(ledger.today().limits.credits, 0.001)
  for (const param of [
    { page: 0 },
    { range: 'month;-' },
    { purpose: 'toString' },
    { model: "' OR 1=1" },
    { filter: 'invalid' }
  ])
    assert.throws(() => ledger.report(query(param)))
  store.close()
})
test('partial CLI usage can settle on app shutdown even before process close', async (t) => {
  let ready
  const started = new Promise((r) => {
    ready = r
  })
  const { svc, usage, store } = fakeApp({
    exec: (opts) =>
      new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => {
          opts.onPartial(counts)
          reject(Error('aborted'))
        })
        ready()
      })
  })
  t.after(() => store.close())
  const result = svc.testCodex(model)
  await started
  svc.stop()
  assert.equal(await result, null)
  const totals = usage.today().totals
  assert.equal(totals.calls, 1)
  assert.equal(totals.known, 1)
  assert.equal(totals.input, 10900)
  assert.equal(totals.pending, 0)
})
test('80% and 100% use exact values even at a fractional credit cap', async (t) => {
  const store = db()
  t.after(() => store.close())
  const meter = new UsageLedger(store, () => {})
  meter.save({ ...unlimited, credits: 0.001 })
  const tiny = { input: 1, cached: 0, cacheWrite: null, output: 0, reasoning: 0 }
  for (let i = 0; i < 3; i++) await put(meter, {}, tiny)
  assert.deepEqual(protection(meter.today()).near, [])
  await put(meter, {}, tiny)
  assert.deepEqual(protection(meter.today()).near, ['credits'])
  assert.deepEqual(protection(meter.today()).hit, [])
  await put(meter, {}, tiny)
  assert.deepEqual(protection(meter.today()).hit, ['credits'])
  await assert.rejects(meter.begin(request()), UsageDenied)
})
test('unreadable policy blocks before spawn. Saving a valid policy restores operation', async (t) => {
  const { svc, usage, calls, close, store } = fakeApp({ confirm: () => true })
  t.after(close)
  store.db.exec("INSERT INTO settings(k,v) VALUES('codex.limits','{bad')")
  assert.equal(usage.today().invalidLimits, true)
  await assert.rejects(svc.testCodex(model), UsageDenied)
  assert.equal(calls.length, 0)
  usage.save({ ...unlimited, calls: 10 })
  await svc.testCodex(model)
  assert.equal(calls.length, 1)
})
test('spawn failure is rolled back. Real child timeout retains available usage, missing usage on cancellation stays unknown', async (t) => {
  const { svc, usage, close } = fakeApp({
    exec: (opts) => {
      const n = usage.today().totals.calls
      if (n === 1 && !started) {
        started = true
        return runCodex(path.resolve('not-installed-placeholder.exe'), [], opts)
      }
      const line = 'console.log(' + JSON.stringify(json()) + ');'
      return runCodex(process.execPath, ['-e', (n === 1 ? line : '') + 'setTimeout(()=>{},9000)'], {
        ...opts,
        timeout: n === 1 ? 600 : 5000
      })
    }
  })
  let started = false
  t.after(close)
  await svc.testCodex(model)
  assert.equal(usage.today().totals.calls, 0)
  await svc.testCodex(model)
  const r = usage.report(query()).rows[0]
  assert.equal(r.outcome, 'timeout')
  assert.equal(r.input, counts.input)
  const active = svc.testCodex(model)
  for (let i = 0; i < 150 && !usage.today().totals.pending; i++) await new Promise((r) => setTimeout(r, 10))
  svc.cancelCodexTest()
  assert.equal(await active, null)
  const cancelled = usage.report(query()).rows[0]
  assert.equal(cancelled.outcome, 'cancelled')
  assert.equal(cancelled.input, null)
  assert.equal(unknownCount(usage.today().totals), 1)
})
