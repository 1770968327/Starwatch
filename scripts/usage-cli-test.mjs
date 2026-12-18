// Exercise the installed executable and real JSONL encoder without a paid request.
// Temporary, empty Codex home, a loopback test provider and no user authentication.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { bundled } from './lib.mjs'
const { findCodex, runCodex, CodexCli, NewsStore, NewsService, CREDIT_SCALE } = await bundled(
  ['domain/codex', 'domain/service', 'domain/store', 'shared/usage']
    .map((f) => "export * from './src/" + f + "'")
    .join(';'),
  'qa-usage-cli'
)
const exe = await findCodex()
assert.ok(exe, 'Local Codex CLI installation required')
const base = fs.mkdtempSync(path.resolve('.cache', 'codex-loopback-'))
for (const name of ['HOME', 'APPDATA', 'USERPROFILE', 'LOCALAPPDATA', 'CODEX_HOME', 'TEMP', 'TMP']) {
  const dir = path.join(base, name)
  fs.mkdirSync(dir)
  process.env[name] = dir
}
for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY']) process.env[name] = 'http://127.0.0.1:1'
process.env.NO_PROXY = '127.0.0.1,localhost'
const model = 'gpt-6.3-astra'
let calls = 0
const server = createServer((req, res) => {
  if (req.url !== '/v1/responses' || req.method !== 'POST' || req.headers.authorization) {
    res.writeHead(400)
    res.end()
    return
  }
  calls++
  req.resume()
  req.on('end', () => {
    const usage = {
      input_tokens: 10900,
      input_tokens_details: { cached_tokens: 2000 },
      output_tokens: 1500,
      output_tokens_details: { reasoning_tokens: 120 },
      total_tokens: 12400
    }
    const response = { id: 'resp_test', object: 'response', model, created_at: Math.floor(Date.now() / 1000) }
    const text =
      calls === 1
        ? '{"title":"PONG","summary":""}'
        : JSON.stringify({
            cards: [
              {
                index: 1,
                title: '开发工具更新',
                body: '新增额度重置时间提示。',
                mark: '重置时间',
                section: 'OpenAI 与 Codex',
                tentative: false
              }
            ]
          })
    const content = [{ type: 'output_text', text, annotations: [] }]
    const item = { type: 'message', id: 'msg_test', role: 'assistant', status: 'completed', content }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'close'
    })
    const events = [
      { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
      {
        type: 'response.output_item.added',
        output_index: 0,
        item: { ...item, content: [], status: 'in_progress' }
      },
      {
        type: 'response.output_text.delta',
        item_id: item.id,
        output_index: 0,
        content_index: 0,
        delta: text
      },
      { type: 'response.output_text.done', item_id: item.id, output_index: 0, content_index: 0, text },
      { type: 'response.output_item.done', output_index: 0, item },
      { type: 'response.completed', response: { ...response, status: 'completed', output: [item], usage } }
    ]
    for (const [sequence_number, event] of events.entries())
      res.write('event: ' + event.type + '\ndata: ' + JSON.stringify({ ...event, sequence_number }) + '\n\n')
    res.end()
  })
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const baseUrl = 'http://127.0.0.1:' + server.address().port + '/v1'
const store = new NewsStore(':memory:', { encrypt: () => '', decrypt: () => '' })
const cli = new CodexCli(
  async (binary, args, options) => {
    if (args[0] === 'login') return { code: 0, out: 'Logged in using ChatGPT (test fixture)', err: '' }
    if (args[0] === '--version' || args[1] === '--help') return runCodex(binary, args, options)
    assert.equal(args[0], 'exec')
    const localArgs = [
      '-c',
      'model_provider="usage_test"',
      '-c',
      'model_providers.usage_test.name="local test"',
      '-c',
      'model_providers.usage_test.base_url="' + baseUrl + '"',
      '-c',
      'model_providers.usage_test.wire_api="responses"',
      '-c',
      'model_providers.usage_test.requires_openai_auth=false',
      '-c',
      'model_providers.usage_test.request_max_retries=0',
      '-c',
      'model_providers.usage_test.stream_max_retries=0',
      '-c',
      'analytics.enabled=false'
    ]
    const result = await runCodex(binary, [...args.slice(0, -1), ...localArgs, '-'], {
      ...options,
      timeout: 20000
    })
    console.log('Local exec', result.code, 'requests', calls)
    const records = result.out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    console.log('CLI event types', records.map((r) => r.type).join(', '))
    console.log('CLI usage', records.find((r) => r.type === 'turn.completed')?.usage)
    if (result.code !== 0) console.error(result.err.replaceAll(base, '<test>').slice(-500))
    return result
  },
  async () => exe,
  async () => [{ id: model, label: model }]
)
const svc = new NewsService(store, {
  codex: cli,
  event() {},
  version: 'qa',
  send: async () => '',
  convert: async () => null
})
try {
  const info = await svc.codexInfo()
  console.log('Codex CLI release', info.version)
  assert.equal(info.status, 'ready')
  const probe = await svc.testCodex(model)
  assert.equal(probe.status, 'ready', probe.message)
  const { totals } = svc.usage.today()
  assert.equal(calls, 1)
  assert.equal(totals.calls, 1)
  assert.equal(totals.input, 10900)
  assert.equal(totals.cached, 2000)
  assert.equal(totals.withWrite, 1)
  assert.equal(totals.cacheWrite, 0)
  assert.equal(totals.output, 1500)
  assert.equal(totals.reasoning, 120)
  assert.equal(totals.units / CREDIT_SCALE, 3.3)
  svc.usage.save({ tokens: 12400, calls: 0, credits: 0, hard: true })
  await assert.rejects(svc.testCodex(model), /上限/)
  assert.equal(calls, 1)
  store.configure({ prefs: { aiProvider: 'codex', codexModel: model, codexDaily: true, morningAt: '00:00' } })
  const item = {
    source: 'x-thsottiaux',
    sourceName: 'Tibo',
    event: 'x:mock',
    id: 'example',
    lang: 'en',
    url: 'https://x.com/thsottiaux/status/1000000000000000000',
    score: 88,
    tags: [],
    reasons: [],
    readAt: 0,
    savedAt: 0,
    published: Date.now() - 2000,
    title: 'Codex updated',
    summary: 'Codex now displays your next quota reset.',
    topic: '产品应用',
    related: []
  }
  await assert.rejects(svc.daily.run(Date.now(), [item], true), /上限/)
  assert.equal(calls, 1)
  svc.usage.save({ tokens: 0, calls: 0, credits: 0, hard: true })
  await svc.daily.run(Date.now(), [item])
  assert.equal(calls, 2)
  assert.equal(svc.usage.today().totals.calls, 2)
  assert.equal(svc.daily.current(Date.now()).cards[0].mark, '重置时间')
  console.log(
    'PASS installed CLI and loopback provider, metered schema responses, hard limit and daily editing'
  )
} finally {
  svc.stop()
  store.close()
  server.close()
}
