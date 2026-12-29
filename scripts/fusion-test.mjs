import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bundled } from './lib.mjs'
const {
  NewsService,
  NewsStore,
  defaults,
  dueSource,
  readTimeline,
  PublicXIndex,
  hnDiscussion,
  redditStories,
  decodeDaily,
  ProjectLibrary,
  activeSearch,
  priorityXIds,
  optionalProfiles,
  morningText,
  paperFrom
} = await bundled(
  [
    'domain/store',
    'domain/service',
    'domain/twitter',
    'domain/radar',
    'domain/daily',
    'domain/projects',
    'shared/model',
    'shared/official',
    'shared/daily'
  ]
    .map((n) => "export * from './src/" + n + "'")
    .join(';'),
  'fusion'
)
const minute = 60000
const now = Date.now()
const reply = (data) => ({
  code: 200,
  data: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data))
})
const vault = { encrypt: (v) => v, decrypt: (v) => v }
function setup(t, fetch) {
  const db = new NewsStore(':memory:', vault)
  db.configure({
    prefs: { interval: 120, breaking: false, weekly: false, morning: false, codexDaily: false }
  })
  const svc = new NewsService(db, {
    fetch,
    send: async () => assert.fail('意外推送'),
    event() {},
    version: 'test',
    convert: async () => null
  })
  t.after(() => {
    svc.stop()
    db.close()
  })
  return { db, svc }
}
const hit = {
  objectID: '1234',
  title: 'Codex tools for agents',
  created_at: new Date(now - minute).toISOString(),
  points: 38,
  num_comments: 8
}
test('all 34 X subscriptions and priority flags survive a refresh and concurrent preference change', async (t) => {
  const { db, svc } = setup(t, async () => {
    throw Error('请求超时')
  })
  const added = optionalProfiles.map(({ handle, name }, i) => ({
    id: 'x-' + handle.toLowerCase(),
    name,
    url: 'https://x.com/' + handle.toLowerCase(),
    group: 'twitter',
    enabled: true,
    xPreset: true,
    xPriority: i < 4,
    lang: 'en'
  }))
  db.set('sources', [...db.sources().map((s) => ({ ...s, enabled: s.group === 'twitter' })), ...added])
  const enabled = () => db.sources().filter((s) => s.enabled)
  assert.equal(enabled().length, 34)
  const before = priorityXIds(enabled())
  const run = svc.refresh()
  await assert.rejects(svc.source('priority', { id: 'x-karpathy', xPriority: true }), /正在同步/)
  db.setSource({ ...enabled().find((s) => s.id === 'x-karpathy'), xPriority: true })
  assert.equal((await run).failed, 34)
  assert.equal(enabled().length, 34)
  assert.deepEqual(priorityXIds(enabled()), new Set([...before, 'x-karpathy']))
  assert.ok(enabled().every((s) => s.retryAt > now && s.failures === 1))
})
test('Telegram and Bluesky subscriptions use public channel URLs and reject cross-channel posts', async (t) => {
  const date = new Date().toISOString()
  const { db, svc } = setup(t, async (url) => {
    if (url === 'https://t.me/s/demo_channel')
      return reply(
        ['demo_channel', 'notmine']
          .map(
            (c) =>
              '<div class="tgme_widget_message" data-post="' +
              c +
              '/42"><div class="tgme_widget_message_text">OpenAI Codex update</div><time datetime="' +
              date +
              '"></time></div>'
          )
          .join('')
      )
    assert.equal(url, 'https://bsky.app/profile/example.org/rss')
    return reply(
      '<rss><channel><item><description>Bluesky Codex test post</description><pubDate>' +
        date +
        '</pubDate><link>https://bsky.app/profile/example.org/post/xyz</link></item></channel></rss>'
    )
  })
  await svc.source('add', { url: 'https://t.me/Demo_Channel' })
  await svc.source('add', { url: 'https://bsky.app/profile/example.org' })
  assert.equal(db.entries().length, 2)
  assert.ok(db.entries().some((s) => s.title === 'Bluesky Codex test post'))
  assert.ok(db.entries().every((s) => !s.url.includes('notmine')))
  for (const s of db.entries()) assert.equal((await svc.detail(s.id)).kind, 'post')
})
test('MiniMax keeps its subscription key, priority and enablement after handle change', (t) => {
  const { db } = setup(t, async () => assert.fail())
  const id = 'x-minimax_ai'
  db.set('sources', [
    {
      id,
      url: 'https://x.com/minimax_ai',
      group: 'twitter',
      enabled: false,
      xPriority: true,
      followedSince: now - minute,
      error: 'HTTP 404'
    }
  ])
  const rows = db.sources().filter((s) => s.id === id)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].url, 'https://x.com/minimax__ai')
  assert.equal(rows[0].enabled, false)
  assert.equal(rows[0].xPriority, true)
  assert.equal(rows[0].followedSince, now - minute)
  assert.equal(rows[0].error, undefined)
})
test('priority checking preserves the full-sync timer and avoids duplicate or manual-only runs', async (t) => {
  const calls = []
  const { db, svc } = setup(t, async (url) => {
    calls.push(url)
    throw Error('HTTP 429')
  })
  db.set(
    'sources',
    db.sources().map((s) => ({
      ...s,
      enabled: ['x-karpathy', 'x-sama', 'openai'].includes(s.id),
      xPriority: s.id === 'x-karpathy',
      lastCheck: now - 11 * minute
    }))
  )
  db.set('lastAttempt', now)
  await svc.tick(now)
  assert.deepEqual(calls, ['https://x.com/karpathy'])
  assert.equal(db.get('lastAttempt'), now)
  const s = db.sources().find((x) => x.id === 'x-karpathy')
  assert.equal(dueSource(s, defaults, now + 20 * minute), false)
  assert.equal(dueSource(s, defaults, s.retryAt + 1), true)
  await svc.refresh('failed')
  assert.equal(calls.length, 1)
  db.configure({ prefs: { interval: 0 } })
  await svc.tick(now + 150 * minute)
  assert.equal(calls.length, 1)
})
test('X timeout can use verified fallback without disclosing manually added accounts', async () => {
  const x = {
    id: 'x-thsottiaux',
    url: 'https://x.com/thsottiaux',
    group: 'twitter',
    enabled: true,
    xPriority: true
  }
  const stamp = now - minute
  const id = String(BigInt(stamp - 1288834974657) << 22n)
  const url = x.url + '/status/' + id
  const calls = []
  const fetch = async (u) => {
    calls.push(u)
    if (u.startsWith('https://x.com/')) throw Error('请求超时')
    if (u.endsWith('/rss'))
      return reply(
        '<rss><channel><title>Tibo / @thsottiaux</title><item><dc:creator>@thsottiaux</dc:creator><link>https://shitter.privacy2026.st/thsottiaux/status/' +
          id +
          '</link><pubDate>' +
          new Date(stamp).toUTCString() +
          '</pubDate></item></channel></rss>'
      )
    return reply({
      author_url: x.url,
      url,
      html: '<blockquote class="twitter-tweet"><p>Codex update</p><a href="' + url + '">post</a></blockquote>'
    })
  }
  const batch = await readTimeline(x, fetch, now, new PublicXIndex())
  assert.equal(batch.items[0].url, url)
  assert.equal(batch.indexed, true)
  calls.length = 0
  await assert.rejects(
    readTimeline(
      { ...x, id: 'x-privateuser', url: 'https://x.com/privateuser' },
      fetch,
      now,
      new PublicXIndex()
    )
  )
  assert.ok(calls.every((u) => u === 'https://x.com/privateuser'))
})
test('only approved terms leave the app, single-provider failure does not erase search or saved articles', async (t) => {
  const calls = []
  let down = false
  const { db, svc } = setup(t, async (url) => {
    calls.push(url)
    if (down || url.includes('google.com')) throw Error('请求超时')
    return reply({
      hits: [hit, hit, { ...hit, objectID: '4321', title: 'Unrelated' }, { ...hit, objectID: 'bad' }]
    })
  })
  db.configure({ prefs: { watches: ['private', 'Codex'] } })
  assert.equal((await svc.refresh('search')).total, 0)
  assert.equal(calls.length, 0)
  db.configure({ prefs: { searches: ['Codex', 'not-watched'] } })
  assert.deepEqual(db.prefs().searches, ['Codex'])
  const r = await svc.refresh('search')
  assert.equal(r.added, 1)
  assert.equal(calls.length, 2)
  assert.ok(calls.every((u) => u.includes('Codex') && !u.includes('private')))
  const src = () => db.sources().find((s) => s.searchTerm)
  assert.ok(src().partial.includes('Google'))
  assert.equal(src().route, 'HN')
  const row = db.entries()[0]
  db.mark([row.id], 'savedAt', true)
  assert.equal((await svc.refresh('search')).added, 0)
  down = true
  assert.equal((await svc.refresh('search')).failed, 1)
  assert.equal(db.entries().length, 1)
  db.configure({ prefs: { watches: ['private'] } })
  assert.equal(src(), undefined)
  assert.ok(db.story(row.id).savedAt)
})
test('Google search accepts dated matching articles only and never ingests off-site feed links', async () => {
  const src = { id: 'rss-search-1', searchTerm: 'Codex', name: '主动搜索', group: 'media', lang: 'en' }
  const row = (url) =>
    '<item><title>Codex API update - Example</title><link>' +
    url +
    '</link><pubDate>' +
    new Date(now - minute).toUTCString() +
    '</pubDate></item>'
  const feed =
    '<rss><channel>' +
    row('https://news.google.com/rss/articles/Abc?oc=5') +
    row('https://example.org/a') +
    '</channel></rss>'
  const r = await activeSearch(
    src,
    async (u) => (u.includes('google.com') ? reply(feed) : reply({ hits: [] })),
    now
  )
  assert.equal(r.items.length, 1)
  assert.equal(r.items[0].publisher, 'Example')
})
test('community reads check parent, identity and time before displaying text', async () => {
  const page = await hnDiscussion(
    { url: 'https://news.ycombinator.com/item?id=99', title: 'AI' },
    async (u) => {
      const id = Number(u.split('/').pop().split('.')[0])
      return reply(
        id === 99
          ? { type: 'story', id, kids: [11, 12], score: 83 }
          : {
              type: 'comment',
              id,
              parent: id === 11 ? 99 : 100,
              by: 'author',
              text: 'test <script>foo</script>'
            }
      )
    }
  )
  assert.equal(page.blocks.length, 2)
  assert.ok(!page.blocks[1].text.includes('foo'))
  const post = {
    id: 'abc',
    permalink: '/r/ClaudeAI/comments/abc/hello/',
    title: 'Claude AI',
    subreddit: 'ClaudeAI',
    created_utc: now / 1000
  }
  const children = [post, { ...post, subreddit: 'notClaude' }, { ...post, over_18: true }].map((data) => ({
    kind: 't3',
    data
  }))
  const items = await redditStories(
    { id: 'reddit-claude', name: 'ClaudeAI', group: 'media' },
    'ClaudeAI',
    async () => reply({ data: { children } }),
    now
  )
  assert.equal(items.length, 1)
})
test('daily AI scores affect order, cannot overstate unverified news, and old cards remain readable', () => {
  const rows = [0, 1, 2, 3].map((i) => ({
    id: 'item' + i,
    url: 'https://example.org/' + i,
    title: 'AI update ' + i,
    source: 'openai',
    sourceName: 'OpenAI',
    summary: 'New features',
    event: 'ev' + i,
    related: [],
    published: now,
    tags: [],
    reasons: [],
    score: 85
  }))
  const cards = [5, 9, 10, 999].map((score, i) => ({
    index: i + 1,
    title: '编程工具更新' + i,
    body: '新增本地测试支持。',
    section: 'AI 产品',
    mark: '',
    tentative: i === 2,
    reason: '可直接使用',
    score
  }))
  const result = decodeDaily({ cards }, rows, new Set(['openai']))
  assert.equal(result[0].aiScore, 9)
  assert.equal(result.find((c) => c.id === 'item2').aiScore, 6)
  assert.equal(result.find((c) => c.id === 'item3').aiScore, undefined)
  assert.equal(result[0].scoreReason, '可直接使用')
  const paper = paperFrom({ at: now, cards: result, model: 'test' }, rows, now, defaults, new Set(['openai']))
  assert.match(morningText(paper), /AI 9\/10/)
})
test('Trending accepts chart members only, keeps bookmarks and reuses a recent chart', async (t) => {
  const { db } = setup(t, async () => assert.fail())
  let calls = 0
  const lib = new ProjectLibrary(db, async (url) => {
    calls++
    if (url.includes('/trending')) return '<article><h2><a href="/someone/tool-kit">Tool</a></h2></article>'
    return JSON.stringify({
      items: ['someone/tool-kit', 'different/unlisted'].map((full_name) => ({
        full_name,
        created_at: '2025-01-01T00:00:00Z',
        pushed_at: '2026-01-01T00:00:00Z',
        fork: false,
        archived: false,
        stargazers_count: 32,
        language: 'Rust',
        topics: ['cli'],
        description: 'Developer utility'
      }))
    })
  })
  const first = await lib.trending()
  assert.deepEqual(first.search.repos, ['someone/tool-kit'])
  lib.save('someone/tool-kit', true)
  assert.ok((await lib.trending()).saved.some((p) => p.repo === 'someone/tool-kit'))
  assert.equal(calls, 2)
})
