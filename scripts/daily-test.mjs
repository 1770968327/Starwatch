import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bundled } from './lib.mjs'
const {
  lane,
  allocate,
  quotas,
  parseFeed,
  builtins,
  isCompanyX,
  isExpertX,
  filterReason,
  selfReplies,
  morningText,
  DailyEditor,
  decodeDaily,
  paperFrom,
  NewsStore,
  NewsService,
  defaults,
  dateKey,
  cluster,
  candidates,
  briefPriority,
  digest,
  selectTop,
  briefNotice,
  markdown,
  importantReply,
  threadReplies,
  apiReplies,
  collectReplies,
  twitterPosts,
  xDefaults,
  preferences
} = await bundled(
  [
    'domain/parse',
    'domain/sources',
    'shared/mix',
    'domain/daily',
    'domain/store',
    'domain/service',
    'domain/delivery',
    'domain/replies',
    'domain/twitter',
    'shared/daily',
    'shared/priority',
    'shared/model',
    'shared/official'
  ]
    .map((n) => "export * from './src/" + n + "'")
    .join(';'),
  'daily-qa'
)
const now = new Date(2026, 11, 18, 10, 30).getTime()
const at = (n) => new Date(now - n * 60000).toISOString()
const base = {
  source: 'x-thsottiaux',
  sourceName: 'Tibo @thsottiaux',
  score: 93,
  readAt: 0,
  savedAt: 0,
  tags: [],
  reasons: [],
  lang: 'en',
  topic: '产品应用',
  related: []
}
const id = '2133642033437065443',
  id2 = '2133642033437065444',
  id3 = '2133642033437065445'
const sample = (n = 0) => ({
  ...base,
  id: 'article-' + n,
  url: 'https://x.com/thsottiaux/status/' + id,
  event: 'test:' + n,
  published: now - (n + 1) * 60000,
  title: 'Codex release notes for ' + n,
  summary: 'Update to Codex runtime version ' + n + '. New models available for developers.'
})
const tibo = xDefaults.find((x) => x.id === 'x-thsottiaux')
const row = (handle, id, n, body) =>
  '<article><a href="/' +
  handle +
  '">@' +
  handle +
  '</a><a href="/' +
  handle +
  '/status/' +
  id +
  '"><time datetime="' +
  at(n) +
  '"></time></a><div lang="en">' +
  body +
  '</div></article>'
const db = () => new NewsStore(':memory:', { encrypt: (v) => 'enc' + v, decrypt: (v) => v.slice(3) })
const cfg = { ...defaults, aiProvider: 'codex', codexModel: 'test-editor', morningAt: '08:00' }
const entry = (index = 1) => ({
  index,
  title: '编程工具更新 ' + index,
  body: '本次升级面向开发者，包含新的可用模型。',
  mark: '面向开发者',
  tentative: false,
  section: 'OpenAI 与 Codex'
})
test('简报复用未变化的报道，收藏、已读、同事件合并和拆分仍然生效', () => {
  const singletons = new WeakMap()
  const index = { prefs: cfg, rows: new WeakMap() }
  const lead = sample(1)
  const unchanged = sample(2)
  const marked = { ...lead, readAt: now, savedAt: now, openedAt: now }
  const other = { ...sample(3), event: lead.event, score: 41, sourceName: '另一来源' }
  const original = cluster([lead, unchanged], true, singletons)
  const paper = (rows) => paperFrom(undefined, rows, now, cfg, new Set(), index)
  const first = paper(original)
  assert.ok(first.cards.length)
  for (const entries of [
    [marked, unchanged],
    [lead, other, unchanged],
    [unchanged, lead]
  ]) {
    const grouped = cluster(entries, true, singletons)
    assert.equal(
      grouped.find((s) => s.id === unchanged.id),
      original[1]
    )
    assert.deepEqual(grouped, cluster(entries))
    assert.deepEqual(paper(grouped), paperFrom(undefined, cluster(entries), now, cfg, new Set()))
  }
  assert.deepEqual(paper(original), first)
})

test('简报缓存重新检查时间边界、过滤偏好和修改后的标题', () => {
  const index = { prefs: cfg, rows: new WeakMap() }
  const stories = [sample(0), { ...sample(3), published: now + 120000 }]
  const select = (at, prefs) => candidates(stories, at, prefs, 30, true, index)
  assert.equal(select(now, cfg).length, 1)
  assert.equal(select(now + 120000, cfg).length, 2)
  assert.equal(select(now + 86400000, cfg).length, 1)
  assert.equal(select(now, { ...cfg, blocked: ['Codex'] }).length, 0)
  assert.equal(select(now, cfg).length, 1)
  const news = sample(8)
  assert.equal(briefPriority(news), false)
  news.title = news.summary = 'We will reset Codex usage limits tomorrow.'
  assert.equal(briefPriority(news), true)
  assert.equal(briefPriority({ ...news, source: 'rss-independent' }), false)
})

test('a public profile accepts substantial replies, excludes chatter, quotes and reposts', () => {
  const html =
    row('thsottiaux', id, 25, '@someone Codex usage limits will be reset tomorrow.') +
    row('thsottiaux', id2, 15, '@someone Thanks!') +
    row('other', id3, 10, '@someone Codex pricing changed today')
  const found = twitterPosts(html, tibo, now)
  assert.equal(found.length, 1)
  assert.equal(found[0].xReply.to, 'someone')
  assert.equal(found[0].source, tibo.id)
  assert(!importantReply('Thank you!'))
  assert(!importantReply('DM me for 50% off Codex credits'))
  assert(!importantReply('Yes'))
  assert(importantReply('Yes', 'Is the new Codex limit permanent?'))
})
test('public conversation attaches community evidence only under its real author', () => {
  const root = { ...sample(), published: now - 3600000 }
  const html =
    row('thsottiaux', id, 60, 'Root') +
    row('helper', id2, 24, 'I reproduced the Codex bug with 500 tokens in the CLI.') +
    row('OpenAIDevs', id3, 16, 'We fixed the issue. Codex will roll out today.') +
    row('quoted', '2133642033437065446', 11, 'thanks')
  const { comments, replies } = threadReplies(html, root, xDefaults, now)
  assert.equal(comments.length, 1)
  assert.equal(comments[0].handle, 'helper')
  assert.equal(replies.length, 1)
  assert.equal(replies[0].source, 'x-openaidevs')
  assert.equal(replies[0].xReply.parentId, id)
  assert.equal(replies[0].score, 99)
  assert.equal(replies[0].xReply.context, root.summary)
  const unrelated = threadReplies(
    html.replace('/thsottiaux/status/' + id, '/someone/status/' + id),
    root,
    xDefaults,
    now
  )
  assert.deepEqual(unrelated, { replies: [], comments: [], available: false })
})
const api = {
  meta: { newest_id: id2, result_count: 1 },
  data: [
    {
      id: id2,
      created_at: at(12),
      author_id: '101',
      text: '@author Yes',
      referenced_tweets: [{ type: 'replied_to', id }]
    }
  ],
  includes: {
    users: [
      { id: '101', username: 'thsottiaux' },
      { id: '102', username: 'author' }
    ],
    tweets: [{ id, text: 'Are new Codex limits permanent?', author_id: '102' }]
  }
}
test('X API includes the parent for terse answers, enforces author identity and does not resend a token to redirects', async () => {
  const found = apiReplies(api, [tibo], now)
  assert.equal(found.length, 1)
  assert.equal(found[0].xReply.context, api.includes.tweets[0].text)
  assert.equal(apiReplies(api, [], now).length, 0)
  const store = db()
  let calls = 0
  const key = 'test'.repeat(9)
  const fetch = async (url, opts) => {
    calls++
    const apiURL = new URL(url)
    assert.equal(apiURL.origin, 'https://api.x.com')
    assert.equal(opts.redirects, 0)
    assert(!url.includes(key))
    assert.equal(opts.headers.Authorization, 'Bearer ' + key)
    if (calls === 2) assert.equal(apiURL.searchParams.get('since_id'), id2)
    return { data: Buffer.from(JSON.stringify(api)) }
  }
  assert.deepEqual(await collectReplies(store, fetch, [tibo], [], now), [])
  store.configure({ prefs: {}, keys: { x: key } })
  assert.equal((await collectReplies(store, fetch, [tibo], [], now)).length, 1)
  await collectReplies(store, fetch, [tibo], [], now + 10000)
  assert.equal(calls, 1)
  assert.equal((await collectReplies(store, fetch, [tibo], [], now + 2000000)).length, 1)
  store.configure({ prefs: {}, keys: { x: '' } })
  assert.equal(store.keys().x, false)
  await collectReplies(store, fetch, [tibo], [], now + 4000000)
  assert.equal(calls, 2)
  store.close()
})
test('daily editor selects a whole issue, removes duplicates, rejects fabricated sources and never upgrades community evidence', () => {
  const source = Array.from({ length: 52 }, (_, i) => sample(i))
  source.push({ ...sample(57), published: now - 87000000 })
  source.push({ ...sample(1), id: 'double' })
  const pool = candidates(source, now, cfg)
  assert.equal(pool.length, 52)
  assert.equal(new Set(pool.map((s) => s.title)).size, 52)
  const cards = decodeDaily(
    {
      cards: [
        entry(),
        entry(),
        entry(66),
        { ...entry(2), body: 'https://invalid.example 篡改' },
        { ...entry(3), tentative: true }
      ]
    },
    pool,
    new Set()
  )
  assert.equal(cards.length, 2)
  assert.equal(cards[0].evidence, '内部人员透露')
  assert.equal(cards[1].evidence, '未经证实')
  const all = decodeDaily({ cards: pool.map((_, i) => entry(i + 1)) }, pool, new Set())
  assert.equal(all.length, 30)
  const issue = { cards: all, model: 'editor', at: now }
  const paper = paperFrom(issue, source, now, cfg, new Set())
  assert.equal(paper.focus.length, 6)
  assert.equal(paper.cards.at(-1).no, 30)
  assert.equal(paperFrom(issue, [], now, cfg, new Set()).cards.length, 0)
  const msg = briefNotice('morning', source, now, cfg, issue)
  assert.equal(msg.items.length, 30)
  assert.match(msg.title, /编程工具更新/)
  assert(Buffer.byteLength(markdown(msg, 4030)) <= 4030)
})
test('28 accounts, 74 distinct subscriptions and old settings remain visible after upgrading', () => {
  const store = db()
  const off = builtins.find((s) => s.id === 'geek')
  store.set('sources', [
    { ...off, enabled: false },
    {
      id: 'x-privatecheck',
      name: 'Example',
      url: 'https://x.com/privatecheck',
      group: 'twitter',
      lang: 'en',
      enabled: true
    }
  ])
  const merged = store.sources()
  assert.equal(xDefaults.length, 28)
  assert.equal(new Set(builtins.map((s) => s.id)).size, 74)
  assert.equal(new Set(builtins.map((s) => s.url)).size, 74)
  assert.equal(merged.length, 75)
  assert(!merged.find((s) => s.id === 'geek').enabled)
  for (const key of [
    'x-thsottiaux',
    'x-anatolikopadze',
    'x-privatecheck',
    'x-bcherny',
    'x-sama',
    'x-officiallogank',
    'copilot',
    'cursor',
    'devin',
    'claude-code',
    'mcp',
    'hn',
    'reddit-llama'
  ])
    assert(merged.find((s) => s.id === key)?.enabled, key)
  assert(isCompanyX('x-anthropicai') && !isCompanyX('x-anthropic') && !isCompanyX('x-cursor'))
  assert(isExpertX('x-bcherny') && !isCompanyX('x-bcherny'))
  store.close()
})
test('published percentages total 100% including uneven and sparse issues', () => {
  assert.deepEqual(allocate([15, 8, 4, 0], 1000), [556, 296, 148, 0])
  assert.deepEqual(allocate([0, 0, 0, 0], 1000), [0, 0, 0, 0])
  for (let n = 1; n <= 72; n++) {
    assert.equal(
      allocate(quotas(n), 1000).reduce((a, b) => a + b, 0),
      1000
    )
  }
})
test('final source mix respects 50/30/15/5, favours replies and caps individual outlets', () => {
  const output = (ids) => {
    const list = ids.map((source, i) => ({
      ...sample(i),
      source,
      ...(i === ids.length - 1 ? { xReply: { to: 'reader' } } : {})
    }))
    const index = new Map(list.map((s) => [s.id, s]))
    return decodeDaily({ cards: list.map((_, i) => entry(i + 1)) }, list, new Set()).map((c) =>
      index.get(c.id)
    )
  }
  const repeat = (v, n) => Array(n).fill(v)
  const issue = output([...repeat('openai', 6), ...repeat('ithome', 7), 'hn', ...repeat('x-bcherny', 10)])
  assert.equal(issue.length, 20)
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => issue.filter((s) => lane(s) === i).length),
    [10, 6, 3, 1]
  )
  assert(issue[0].xReply)
  const odd = output([...repeat('openai', 6), ...repeat('ithome', 7), 'hn', ...repeat('x-bcherny', 13)])
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => odd.filter((s) => lane(s) === i).length),
    [11, 6, 3, 1]
  )
  assert(odd[0].xReply)
  assert.equal(lane(issue[0], true), 3)
  assert.equal(output(repeat('ithome', 14)).length, 3)
  for (let n = 1; n <= 72; n++)
    assert.equal(
      quotas(n).reduce((a, b) => a + b, 0),
      n
    )
})
test('own replies combine with original only for the same author and can be quoted in exports', () => {
  const parent = sample()
  const thread = [
    parent,
    ...[1, 2].map((n) => ({
      ...sample(n),
      url: parent.url.slice(0, -1) + (3 + n),
      xReply: { to: 'thsottiaux', parentId: id, context: parent.summary }
    }))
  ]
  const separate = {
    ...sample(3),
    source: 'x-bcherny',
    url: 'https://x.com/bcherny/status/' + id3,
    xReply: { to: 'thsottiaux', parentId: id }
  }
  const selected = candidates([...thread, separate], now, cfg)
  assert.equal(selected.length, 2)
  const card = selected.find((s) => s.source === 'x-thsottiaux')
  assert.equal(selfReplies(card).length, 1)
  const cards = decodeDaily({ cards: [entry()] }, [card], new Set())
  const paper = paperFrom({ cards, at: now, model: 'test' }, thread, now, cfg, new Set())
  assert.equal(paper.cards[0].otherReplies.length, 1)
  assert(morningText(paper).includes('本人补充'))
  assert.equal(cards[0].original, card.summary)
})
test('new feeds keep version anchors, link to HN discussions and isolate weak media noise', () => {
  const parse = (src, inner) =>
    parseFeed(
      '<rss><channel>' + inner + '</channel></rss>',
      builtins.find((s) => s.id === src),
      now
    )
  const make = (version) =>
    '<item><title>2.1.' +
    version +
    '</title><link>https://code.claude.com/docs/en/changelog#2-1-' +
    version +
    '</link><pubDate>' +
    at(6) +
    '</pubDate></item>'
  const cc = parse('claude-code', make(100) + make(101))
  assert.equal(cc.length, 2)
  assert.notEqual(cc[0].event, cc[1].event)
  const hn = parse(
    'hn',
    '<item><title>New MCP agent skills</title><link>https://example.com/release</link><comments>https://news.ycombinator.com/item?id=12345</comments><pubDate>' +
      at(6) +
      '</pubDate></item>'
  )
  assert.equal(hn[0].url, 'https://news.ycombinator.com/item?id=12345')
  const ad = { ...sample(), source: 'ithome', title: '品牌推出内置 AI 的新款 45 英寸显示器' }
  assert(filterReason(ad, cfg))
  assert.equal(filterReason(ad, { ...cfg, newsFilter: 'all' }), '')
  assert.equal(filterReason({ ...ad, title: 'Anthropic 下调 Claude API 价格' }, cfg), '')
  assert.equal(candidates([{ ...sample(), precision: 'unknown' }], now, cfg).length, 0)
})

test('automatic daily run is once per day, joins concurrent clicks, preserves the previous issue on failure', async () => {
  const store = db()
  store.configure({ prefs: cfg })
  let calls = 0
  const editor = new DailyEditor(
    store,
    {
      editDaily: async (model, input, schema, signal, automatic) => {
        assert.equal(model, cfg.codexModel)
        assert.match(input, /Codex runtime/)
        assert(schema.properties.cards)
        assert(!signal.aborted)
        calls++
        return { cards: automatic ? [entry()] : [] }
      }
    },
    () => {}
  )
  assert(!editor.due(now - 4 * 3600000, cfg))
  assert(editor.due(now, cfg))
  const job = editor.run(now, [sample()], true)
  assert.equal(job, editor.run(now, [sample()]))
  await job
  await editor.run(now, [sample()], true)
  assert.equal(calls, 1)
  assert.equal(editor.current(now).cards.length, 1)
  assert.equal(editor.current(now + 86400000), undefined)
  await assert.rejects(editor.run(now, [sample()]), /可核对/)
  assert.equal(editor.current(now).cards.length, 1)
  assert(editor.error(now))
  assert(!editor.due(now + 86400000, { ...cfg, codexDaily: false }))
  assert(preferences({}).codexDaily)
  store.close()
})
test('scheduled delivery waits for Codex without blocking other alerts, then uses the edited title', async () => {
  const store = db()
  const stamp = Date.now()
  const story = {
    ...sample(),
    published: stamp - 60000,
    source: 'openai',
    sourceName: 'OpenAI',
    title: 'OpenAI introduces a Codex update'
  }
  store.ingest([story])
  store.set('lastSync', stamp)
  store.configure({
    prefs: {
      ...cfg,
      morningAt: String(new Date(stamp).getHours()).padStart(2, '0') + ':00',
      quiet: false,
      breaking: false,
      weekly: false,
      interval: 0,
      newsFilter: 'all'
    }
  })
  const messages = []
  let finish
  const pending = new Promise((resolve) => (finish = resolve))
  const service = new NewsService(store, {
    version: 'test',
    event: () => {},
    send: async (_, msg) => {
      messages.push(msg)
      return 'ok'
    },
    codex: { stop() {}, editDaily: async () => pending }
  })
  await service.tick(stamp)
  assert(service.daily.busy)
  assert.equal(messages.length, 0)
  finish({ cards: [entry()] })
  await new Promise((resolve) => setImmediate(resolve))
  await service.tick(stamp + 60000)
  assert.equal(messages.length, 1)
  assert.match(messages[0].title, /编程工具更新/)
  assert.equal(service.daily.current(stamp).cards[0].evidence, '官方确认')
  service.stop()
  store.close()
})

const priorityStory = (source, title, summary = title) => ({
  ...sample(),
  source,
  sourceName: builtins.find((s) => s.id === source)?.name || source,
  url: source.startsWith('x-')
    ? 'https://x.com/' + source.slice(2) + '/status/' + id
    : 'https://news.example.org/post',
  lang: /[\u3400-\u9fff]/.test(title) ? 'zh' : 'en',
  title,
  summary
})

test('brief priority recognizes reset notices from Tibo, including the original shorthand and replies', () => {
  const announcement = 'OK fine. Reset landing tomorrow by 4pm PST.'
  assert.equal(briefPriority(priorityStory(tibo.id, announcement)), true)
  assert.equal(briefPriority(priorityStory(tibo.id, '明天将重置所有用户的 Codex 额度。')), true)
  const [reply] = twitterPosts(
    row('thsottiaux', id, 25, '@someone Codex usage limits will be reset tomorrow.'),
    tibo,
    now
  )
  assert.equal(briefPriority(reply), true)
  const copy = priorityStory('x-someone', announcement)
  assert.equal(briefPriority({ ...copy, sourceName: tibo.name }), false)
  for (const text of [
    'Will Codex usage limits reset tomorrow?',
    'No quota reset tomorrow.',
    'There won’t be a Codex reset tomorrow.',
    'We reset all limits earlier today.',
    'You can reset your password tomorrow.',
    'Codex 今日更新了 Windows 客户端。'
  ])
    assert.equal(briefPriority(priorityStory(tibo.id, text)), false, text)
})

test('brief priority recognizes new model launches in each requested family', () => {
  for (const [source, title] of [
    ['x-deepseek_ai', 'Introducing DeepSeek-V4, our newest reasoning model.'],
    ['deepseek', 'DeepSeek 正式发布新模型 DeepSeek-V4'],
    ['gemini', 'Google 发布 Gemini 3.5 Pro 新模型'],
    ['x-geminiapp', 'Introducing Gemini 3.5 Flash'],
    [
      'x-geminiapp',
      'Everyday help just got a lift. Gemini Helium, our newest model, is rolling out globally.'
    ],
    ['gemini', '谷歌正式发布 Gemini 4 Pro，价格不变'],
    ['anthropic', 'Introducing Claude Opus 5'],
    ['anthropic', 'Anthropic 发布 Claude Opus 4.6，现已在 Claude Code 上线'],
    ['x-claudeai', 'Claude Sonnet 5 新模型正式上线'],
    ['openai', 'Introducing GPT-6'],
    ['openai', 'Introducing GPT-Live-1.2 with full-duplex video'],
    ['x-openai', 'Introducing GPT-6. It will roll out today to everyone.'],
    ['x-openai', 'OpenAI 正式发布 GPT-6'],
    ['codex', 'OpenAI 发布新一代 Codex 编程模型'],
    ['x-openaidevs', 'Introducing GPT-6-Codex, our new coding model.']
  ])
    assert.equal(briefPriority(priorityStory(source, title)), true, title)
})

test('brief priority excludes research, product changes, speculative news and other model families', () => {
  for (const [source, title] of [
    ['ithome', 'Anthropic 将限制下一代 Opus 参与大模型预训练研究'],
    ['claude-code', 'Claude Code 更新支持更丰富的终端交互与 MCP 调用'],
    ['deepseek', 'DeepSeek 公开 3FS 论文，披露日服务超 75 万亿 Token'],
    ['x-geminiapp', 'Gemini now supports photo editing on Android'],
    ['openai', 'OpenAI releases new pricing for GPT-5'],
    ['x-figma', 'GPT-6.3 Astra is now available in Figma Make'],
    ['ithome', '字节跳动发布新模型，性能超过 Claude Opus 4.6'],
    ['openai', 'GPT-6 发布新功能'],
    ['codex', 'Codex CLI 0.120.0 发布，修复了终端显示问题'],
    ['ithome', '传闻 OpenAI 即将发布 GPT-6 新模型'],
    ['tc', 'Will Google release Gemini 4 tomorrow?'],
    ['ithome', 'MiniMax 正式发布 M4 系列新模型']
  ])
    assert.equal(briefPriority(priorityStory(source, title)), false, title)
})

const announcement = (n, source, title) => ({
  ...priorityStory(source, title),
  id: 'release-' + n,
  event: 'launch:' + n,
  published: now - n * 60000,
  score: 1
})
const reset = announcement(1, tibo.id, 'OK fine. Reset landing tomorrow by 4pm PST.')
const gemini = announcement(2, 'x-geminiapp', 'Introducing Gemini 4 Flash')
const gpt = announcement(3, 'openai', 'Introducing GPT-6.3')

test('brief priority precedes ranking, replies and quotas while ordinary reading stays unchanged', () => {
  const busy = Array.from({ length: 96 }, (_, i) => ({ ...sample(i), xReply: { to: 'reader' } }))
  const stories = [...busy, reset, gemini, gpt]
  const ids = [reset.id, gemini.id, gpt.id]
  assert(!selectTop(stories, 3, now, cfg).some(briefPriority))
  assert.deepEqual(
    candidates(stories, now, cfg, 3).map((s) => s.id),
    ids
  )
  for (const type of ['morning', 'weekly']) {
    const result = digest(type, stories, now, cfg)
    assert.deepEqual(
      result.items.slice(0, 3).map((s) => s.id),
      ids
    )
    assert.equal(result.items.length, type === 'morning' ? 6 : 10)
  }
  const media = Array.from({ length: 5 }, (_, i) =>
    announcement(i + 4, 'ithome', 'DeepSeek 正式发布 DeepSeek-V' + (8 + i))
  )
  const decoded = decodeDaily({ cards: media.map((_, i) => entry(i + 1)) }, media, new Set())
  assert.equal(decoded.length, 5)
})

test('local and cached editions share the lead, export and notice without rewriting the editor result', () => {
  const ordinary = Array.from({ length: 30 }, (_, i) => sample(i))
  const stories = [...ordinary, reset, gemini, gpt, announcement(4, 'ithome', '谷歌发布 Gemini 4 Flash')]
  const cards = decodeDaily({ cards: ordinary.map((_, i) => entry(i + 1)) }, ordinary, new Set())
  const cached = { at: now - 3600000, model: 'editor', cards }
  const original = structuredClone(cached)
  for (const issue of [undefined, cached]) {
    const paper = paperFrom(issue, stories, now, cfg, new Set())
    assert.equal(paper.focus.length, 6)
    assert.equal(new Set(paper.focus.map((c) => c.id)).size, 6)
    assert.deepEqual(
      paper.focus.slice(0, 3).map((c) => c.id),
      [reset.id, gemini.id, gpt.id]
    )
    assert.deepEqual(paper.cards.slice(0, 3), paper.focus.slice(0, 3))
    assert.equal(paper.groups[0].cards.length, 3)
    assert.equal(paper.cards.length, 30)
    assert.equal(paper.focus[0].supplement, !!issue)
    assert.match(morningText(paper), /今日重点\s+- Tibo 预告额度重置/)
    assert.equal(morningText(paper).split('## ')[1].match(/^- /gm).length, 6)
    const notice = briefNotice('morning', stories, now, cfg, issue)
    assert.equal(notice.items[0].id, reset.id)
    assert.equal(notice.detail.split('  /  ').length, 6)
    assert.equal(briefNotice('weekly', stories, now, cfg, issue).detail.split('  /  ').length, 3)
  }
  assert.deepEqual(cached, original)
  const muted = paperFrom(cached, stories, now, { ...cfg, blocked: ['reset', 'Gemini'] }, new Set())
  assert.equal(muted.focus[0].id, gpt.id)
  assert(!muted.cards.some((c) => c.id === reset.id || c.id === gemini.id))
})

test('edited launch text and uncertainty survive merging, filtered stories stay out of the leads', () => {
  const stale = { ...reset, published: now - 2 * 86400000 }
  const stories = [sample(3), gemini, gpt, stale]
  const cards = decodeDaily(
    { cards: [entry(1), { ...entry(2), tentative: true }, entry(3)] },
    stories,
    new Set()
  )
  const paper = paperFrom({ cards, at: now, model: 'editor' }, stories, now, cfg, new Set())
  assert.equal(paper.focus[0].title, entry(3).title)
  assert.equal(paper.focus.length, 3)
  assert.equal(paper.cards.length, 3)
  assert.equal(paper.cards.at(-1).evidence, '未经证实')
  assert.equal(digest('weekly', stories, now, cfg).items[2].id, reset.id)
  const member = { ...sample(), related: [{ ...gpt, event: sample().event }] }
  assert.equal(candidates([member], now, cfg)[0].id, gpt.id)
  assert.equal(digest('weekly', [member], now, cfg).items[0].id, gpt.id)
  assert.equal(digest('weekly', [member], now, { ...cfg, blocked: ['GPT-6.3'] }).items[0].id, member.id)
})

test('one slot per named launch preserves separate dated model variants', () => {
  const stories = [
    announcement(1, 'anthropic', 'Introducing Opus 5'),
    announcement(2, 'x-claudeai', 'Introducing Claude Opus 5'),
    announcement(3, 'deepseek', 'Introducing DeepSeek-V3-0324'),
    announcement(4, 'deepseek', 'Introducing DeepSeek-V3-0528')
  ]
  assert.equal(candidates(stories, now, cfg).length, 3)
  assert.equal(digest('weekly', stories, now, cfg).items.length, 3)
})
