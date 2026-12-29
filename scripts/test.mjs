import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'
import { bundled } from './lib.mjs'
const {
  FullText,
  planBody,
  present,
  maskProse,
  localBody,
  ProjectLibrary,
  growing,
  validRepo,
  discover,
  measure,
  shiftDay,
  parseRanking,
  officialX,
  officialProduct,
  overviewItems,
  recommend,
  linkOfficialUpdates,
  edition,
  picks,
  releaseDates,
  NewsStore,
  NewsService,
  defaults,
  DAY,
  HOUR,
  clip,
  cluster,
  digest,
  visibleEntries,
  builtins,
  plan,
  Notifier,
  sender,
  markdown,
  testNotice,
  storyNotice,
  publicUrl,
  isPublicIP,
  httpLink,
  preferences,
  eventKey,
  canAlert,
  filterReason,
  extractDocument,
  articleURL,
  hash,
  twitterPosts,
  parseFeed,
  canonical,
  articleExcerpt,
  validateKey,
  classify,
  translate,
  modelFailure,
  checkModel,
  cloudPaused,
  localSummary,
  translateExcerpt,
  CodexCli,
  codexCatalog,
  codexArgs,
  codexReply,
  codexFailure,
  runCodex,
  codexPing,
  quietAt,
  publicError
} = await bundled(
  [
    'domain/github',
    'domain/service',
    'domain/store',
    'domain/article',
    'domain/twitter',
    'domain/parse',
    'domain/sources',
    'rules/http',
    'domain/delivery',
    'domain/language',
    'domain/local-language',
    'domain/codex',
    'domain/fulltext',
    'domain/prose',
    'domain/ranking',
    'domain/projects',
    'shared/projects',
    'shared/overview',
    'shared/official',
    'shared/model'
  ]
    .map((k) => "export * from './src/" + k + "';")
    .join('\n'),
  'test'
)
const t = (hh = 11, mm = 0, date = 14) => +new Date(2026, 11, date, hh, mm)
const ts = t(),
  post = (v) => ({
    code: 200,
    data: Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)),
    etag: '',
    modified: '',
    mime: 'application/json'
  })
const src = {
  id: 's',
  name: '样例',
  group: 'official',
  url: 'https://news.example.org/feed',
  lang: 'zh',
  enabled: true
}
const official = new Set([src.id])
const rss = (title = 'OpenAI 发布 GPT-9.5', stamp = ts, id = 0) =>
  '<rss version="2.0"><channel><item><title><![CDATA[' +
  title +
  ']]></title><pubDate>' +
  new Date(stamp).toUTCString() +
  '</pubDate><link>https://news.example.org/article/' +
  id +
  '?utm_source=rss</link><description><![CDATA[<p>来源正文 &amp; more.</p><img src="/post.jpg" /><script>doNotShow()</script>]]></description></item></channel></rss>'
const mk = (s = src) => parseFeed(rss(), s, ts)[0]
const sample = mk()
const news = cluster([sample])
const vault = {
  encrypt: (v) => 'wrapped:' + Buffer.from(v).toString('base64'),
  decrypt: (v) => Buffer.from(v.slice(8), 'base64').toString()
}
function store() {
  return new NewsStore(':memory:', vault)
}
test('WebView2 styles never define CSS window drag regions', () => {
  // Each animated frame can otherwise rebuild dozens of child HWNDs on Windows.
  for (const file of fs.readdirSync('src/ui', { recursive: true }).filter((name) => name.endsWith('.css'))) {
    const css = postcss.parse(fs.readFileSync(path.join('src/ui', file), 'utf8'))
    css.walkDecls(/^(?:-webkit-app-region|app-region|window-drag)$/i, (decl) => {
      assert.fail(`${file}:${decl.source.start.line} uses ${decl.prop}. Keep window dragging in native.ts.`)
    })
  }
})
test('eight simulated days across two Sundays preserve caps and single delivery through restarts', async () => {
  const db = store()
  db.configure({
    prefs: { ...defaults, singleAlert: false, channels: { desktop: true, server: true, wecom: true } },
    keys: { server: 'SCT' + '1'.padStart(9, '0'), wecom: '00000000-test-only' }
  })
  let tick
  const calls = []
  const capture = async (channel, msg) => {
    calls.push({ channel, type: msg.type, at: tick, storyId: msg.storyId })
    return 'mock'
  }
  for (let day = 13; day <= 20; day++) {
    const today = Array.from({ length: 6 }, (_, n) => ({
      ...sample,
      id: day + '-' + n,
      event: 'news-day-' + day + '-' + n,
      published: t(n ? 11 : 6, 0, day)
    }))
    const morning = cluster(today.slice(0, 1)),
      all = cluster(today)
    db.set(
      'recent',
      today.slice(1).map((item) => item.event)
    )
    for (const [hour, minute] of [
      [7, 59],
      [8, 30],
      [8, 31],
      [9, 30],
      [11, 0],
      [11, 1],
      [11, 2],
      [11, 3],
      [11, 4],
      [11, 5],
      [20, 0],
      [20, 1],
      [23, 5]
    ]) {
      tick = t(hour, minute, day)
      const notifier = new Notifier(db, capture)
      await notifier.run(tick, hour < 11 ? morning : all, official)
    }
  }
  for (const channel of ['desktop', 'server', 'wecom']) {
    const sent = calls.filter((m) => m.channel === channel)
    assert.equal(sent.filter((m) => m.type === 'morning').length, 8)
    assert.equal(sent.filter((m) => m.type === 'weekly').length, 2)
    const breaking = sent.filter((m) => m.type === 'breaking')
    assert.equal(breaking.length, 24)
    assert.equal(new Set(breaking.map((m) => m.storyId)).size, 24)
    assert.ok(sent.every((m) => !quietAt(defaults, m.at)))
  }
  assert.equal(calls.length, 102)
  db.close()
})
test('a slow delivery cannot cause overlapping sends and two failed tries stop automatic retries', async () => {
  const db = store()
  db.set('recent', [sample.event])
  db.configure({ prefs: { ...defaults, morning: false } })
  let requests = 0,
    release
  const pending = new Promise((resolve) => {
    release = resolve
  })
  const n = new Notifier(db, async () => {
    requests++
    await pending
    throw Error('mock offline')
  })
  const first = n.run(ts, news, official)
  assert.equal(await n.run(ts + 1, news, official), false)
  release()
  await first
  for (const minute of [3, 14, 15, 16, 31, 45, 90]) await n.run(ts + minute * 60000, news, official)
  assert.equal(requests, 2)
  assert.ok(db.logs().every((m) => !m.ok))
  db.close()
})
test('RSS handles CDATA, media, UTM tracking, HTML removal, scoring and timestamps', () => {
  assert.equal(sample.title, 'OpenAI 发布 GPT-9.5')
  assert.equal(sample.url, 'https://news.example.org/article/0')
  assert.equal(sample.summary, '来源正文 & more.')
  assert.equal(sample.image, 'https://news.example.org/post.jpg')
  assert.equal(sample.published, ts)
  assert.equal(sample.topic, '大模型')
  assert.ok(sample.tags.includes('OpenAI'))
  assert.ok(sample.score >= 88)
  assert.equal(canonical('https://site.example.com/a?utm_medium=x&x=1#s'), 'https://site.example.com/a?x=1')
  assert.ok(
    articleExcerpt(
      '<article><p>可信文本的节选，一段不应包含广告的描述文字。</p><script>unsafe()</script></article>'
    ).startsWith('可信文本')
  )
})
test('Atom selects alternate link, ignores navigation pages and avoids unsafe addresses', () => {
  const atom =
    '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>DeepMind releases a language model</title><link rel="self" href="self"/><link rel="alternate" href="/story"/><updated>' +
    new Date(ts).toISOString() +
    '</updated><summary>&lt;b&gt;content&lt;/b&gt;</summary></entry></feed>'
  const a = parseFeed(atom, src, ts)[0]
  assert.equal(a.url, 'https://news.example.org/story')
  assert.equal(a.summary, 'content')
  for (const s of ['<html>Hello</html>', '<!DOCTYPE rss><rss></rss>', '<error/>', '<feed/>'])
    assert.throws(() => parseFeed(s, src))
  for (const url of [
    'file:///c:/x',
    'http://bad.site/',
    'https://localhost/a',
    'https://' + 'user:pwd' + '@news.example.org',
    'https://127.1/',
    'https://[::1]/',
    'https://intranet/',
    'https://internal.local/',
    'https://rss.org:8443/'
  ])
    assert.throws(() => publicUrl(url))
  for (const ip of [
    '10.0.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '172.20.1.2',
    '127.1.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    '::ffff:127.0.0.1'
  ])
    assert.equal(isPublicIP(ip), false)
  assert.ok(isPublicIP('1.1.1.1'))
  assert.ok(isPublicIP('2606:4700:4700::1111'))
  assert.equal(httpLink('javascript:alert(1)'), '')
  assert.equal(httpLink('//feed.example.org/test', src.url), 'https://feed.example.org/test')
})
test('age, AI relevance, advertising and warning labels', () => {
  assert.equal(parseFeed(rss('无关的新品'), { ...src, filter: true }, ts).length, 0)
  const ads = parseFeed(rss('人工智能特价促销'), src, ts)
  assert.equal(ads[0].promotion, true)
  assert.equal(visibleEntries(ads, defaults, [src]).length, 0)
  assert.equal(visibleEntries(ads, { ...defaults, newsFilter: 'all' }, [src]).length, 1)
  assert.equal(parseFeed(rss('OpenAI', ts - 46 * DAY), src, ts).length, 0)
  assert.equal(parseFeed(rss('OpenAI', ts + 8 * HOUR), src, ts).length, 0)
  assert.ok(classify('传闻 OpenAI 发布 GPT-7', '', { ...src, group: 'media' }).score < 88)
  assert.equal(clip('模型🚀发射', 3), '模型…')
  assert.notEqual(eventKey('OpenAI 发布 GPT-6.3'), eventKey('OpenAI 发布 GPT-6.4'))
  assert.notEqual(eventKey('OpenAI 发布 GPT-6.3'), eventKey('GPT-6.3 实测'))
})
test('same release in multiple languages is one event, with accessible original sources', () => {
  const cn = mk(),
    en = {
      ...cn,
      id: 'en',
      source: 'en',
      title: 'Introducing GPT‑9.5',
      lang: 'en',
      event: eventKey('Introducing GPT‑9.5')
    }
  const groups = cluster([en, cn])
  assert.equal(groups.length, 1)
  assert.equal(groups[0].lang, 'zh')
  assert.equal(groups[0].related[0].id, 'en')
  assert.equal(
    visibleEntries([cn, en], { ...defaults, blocked: ['gpt-9.5'] }, [src, { ...src, id: 'en' }]).length,
    0
  )
  assert.equal(
    visibleEntries([cn, en], { ...defaults, preference: 'en' }, [src, { ...src, id: 'en' }]).length,
    1
  )
  assert.equal(visibleEntries([cn], defaults, [{ ...src, enabled: false }]).length, 0)
})
test('real title-only seed has original links, no invented dates, no embedded article bodies', () => {
  const seed = JSON.parse(fs.readFileSync('assets/seed.json', 'utf8'))
  assert.ok(seed.entries.length > 40)
  for (const s of seed.entries) {
    assert.ok(builtins.some((b) => b.id === s.source))
    publicUrl(s.url)
    assert.ok(s.title.length >= 2 && s.published <= seed.at && s.published >= seed.at - 7 * DAY)
    assert.equal(s.summary, '')
    assert.ok(!s.image)
  }
})
test('similar syndicated stories stay grouped across refreshes, different figures and corrections stay distinct', () => {
  const db = store()
  const first = '人工智能企业今日宣布完成新一轮融资 3 亿元并在北京设立研发中心'
  const second = '快讯：人工智能企业今日完成新一轮融资 3 亿元，并在北京设立研发中心'
  const set = [first, second, second.replace('3', '5'), second.replace('完成', '否认完成')].map(
    (title, i) => parseFeed(rss(title, ts, i), { ...src, id: 'news-' + i }, ts)[0]
  )
  db.ingest(set.slice(0, 1), ts)
  db.mark([set[0].id], 'readAt', true, set[0].id)
  db.ingest(set.slice(1), ts)
  db.ingest([...set].reverse(), ts)
  const entries = db.entries()
  assert.equal(cluster(entries).length, 3)
  assert.equal(db.story(set[0].id).event, db.story(set[1].id).event)
  assert.ok(db.story(set[1].id).readAt)
  assert.equal(db.story(set[1].id).openedAt, 0)
  db.close()
})
test('bulk read is distinct from actual article visits and clearing history preserves bookmarks', () => {
  const db = store()
  db.ingest([sample])
  db.mark([sample.id], 'readAt', true)
  assert.equal(db.story(sample.id).openedAt, 0)
  db.mark([sample.id], 'readAt', true, sample.id)
  db.mark([sample.id], 'savedAt', true)
  assert.ok(db.story(sample.id).openedAt)
  db.clearHistory()
  const item = db.story(sample.id)
  assert.equal(item.openedAt, 0)
  assert.ok(item.readAt && item.savedAt)
  db.close()
})
test('date-only announcements can alert on discovery, undated feed items cannot trigger new alerts', () => {
  const withoutTime = (text) =>
    parseFeed(rss().replace(/<pubDate>.*?<\/pubDate>/, '<pubDate>' + text + '</pubDate>'), src, ts)[0]
  const day = withoutTime('2026-12-14'),
    none = withoutTime('')
  assert.equal(day.precision, 'day')
  assert.equal(none.precision, 'unknown')
  const current = new Set([day.event])
  const alerts = (item, at = ts) =>
    plan(
      at,
      { ...defaults, morning: false, weekly: false },
      cluster([{ ...item, firstSeen: ts }]),
      current,
      {},
      official
    )
  assert.equal(alerts(day).length, 1)
  assert.equal(alerts(none).length, 0)
  assert.equal(alerts({ ...day, published: ts - 2 * DAY }).length, 0)
  assert.equal(alerts(day, ts + 4 * HOUR).length, 0)
})
test('SQLite transaction rollback, cache updates, stable reading state and retention', () => {
  const db = store()
  assert.throws(() =>
    db.transaction(() => {
      db.ingest([sample])
      throw Error('rollback')
    })
  )
  assert.equal(db.entries().length, 0)
  assert.equal(db.ingest([sample]).length, 1)
  db.mark([sample.id], 'readAt', true)
  db.mark([sample.id], 'savedAt', true)
  db.setExcerpt(sample.id, 'one')
  db.setLanguage(sample.id, '标题', '文字', 'ai')
  assert.equal(db.ingest([{ ...sample, summary: 'updated' }]).length, 0)
  const row = db.story(sample.id)
  assert.equal(row.summary, 'updated')
  assert.ok(row.savedAt && row.readAt)
  assert.equal(row.synopsis, '文字')
  db.ingest([{ ...sample, title: '新标题' }])
  assert.ok(!db.excerpt(sample.id) && !db.story(sample.id).translated)
  db.prune(ts + 80 * DAY)
  assert.equal(db.entries().length, 1)
  db.mark([sample.id], 'savedAt', false)
  db.mark([sample.id], 'readAt', false)
  db.prune(ts + 80 * DAY)
  assert.equal(db.entries().length, 0)
  db.close()
})
test('key management keeps plaintext out of settings, rejects substituted endpoints', () => {
  const db = store()
  const secret = 'SCT' + '0123456789abcdef'
  db.configure({ prefs: defaults, keys: { server: secret, ai: 'test-dummy-key' } })
  assert.ok(!db.get('secret.server', '').includes(secret))
  assert.equal(db.secret('server'), secret)
  assert.throws(() =>
    db.configure({ prefs: { ...defaults, aiUrl: 'https://other.example.com/chat/completions' } })
  )
  assert.throws(() =>
    validateKey('wecom', 'https://notwecom.example.org/cgi-bin/webhook/send?key=' + '123456789012')
  )
  assert.throws(() => validateKey('server', 'sctp-invalid'))
  assert.equal(
    validateKey('wecom', 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=' + '123456789012'),
    '123456789012'
  )
  assert.throws(() =>
    db.configure({
      prefs: { ...defaults, channels: { ...defaults.channels, server: true } },
      keys: { server: '' }
    })
  )
  assert.equal(db.secret('server'), secret)
  db.configure({ prefs: defaults, keys: { server: '' } })
  assert.equal(db.keys().server, false)
  assert.throws(() => preferences({ ...defaults, quietTo: '25:00' }))
  assert.equal(preferences({ ...defaults, maxAlerts: 99 }).maxAlerts, 10)
  db.close()
})
test('quiet hours, threshold, age, first run, independent channels and daily cap', () => {
  const p = { ...defaults, morning: false, weekly: false }
  const recent = new Set([sample.event])
  assert.equal(quietAt(p, t(23)), true)
  assert.equal(quietAt(p, t(7, 59)), true)
  assert.equal(quietAt(p, t(8)), false)
  assert.equal(quietAt({ ...p, quietFrom: '12:00', quietTo: '13:00' }, t(12, 1)), true)
  assert.equal(plan(ts, p, news, new Set(), {}, official).length, 0)
  assert.equal(plan(ts, p, news, recent, {}, new Set()).length, 0)
  assert.equal(plan(ts + 4 * HOUR, p, news, recent, {}, official).length, 0)
  assert.equal(plan(ts, p, [{ ...news[0], readAt: ts }], recent, {}, official).length, 0)
  const all = plan(
    ts,
    { ...p, singleAlert: false, channels: { desktop: true, wecom: true, server: true } },
    news,
    recent,
    {},
    official
  )
  assert.equal(all.length, 3)
  const history = { [all[0].key]: { ok: true, stamp: ts, attempts: 1 } }
  assert.equal(plan(ts, p, news, recent, history, official).length, 0)
  const extra = { ...sample, id: '2', event: '2', score: 71 }
  const p2 = { ...p, watches: ['OpenAI'], maxAlerts: 1 }
  assert.equal(plan(ts, p2, cluster([extra]), new Set(['2']), history, new Set()).length, 0)
  assert.equal(plan(ts, p2, cluster([extra]), new Set(['2']), {}, new Set()).length, 1)
})
test('morning, weekly and catch-up windows select only eligible stories', () => {
  const p = { ...defaults, breaking: false }
  const monday = t(8, 30),
    sunday = t(20, 0, 13)
  const plans = (now) => plan(now, p, [{ ...news[0], published: now - 3 * HOUR }], new Set(), {}, official)
  assert.equal(plans(monday - 1).length, 0)
  assert.equal(plans(monday)[0].msg.type, 'morning')
  assert.equal(plans(monday + 4 * HOUR).length, 1)
  assert.equal(plans(monday + 6 * HOUR).length, 0)
  assert.equal(plans(sunday)[0].msg.type, 'weekly')
  assert.equal(plans(sunday + DAY).length, 0)
  const records = Array.from({ length: 12 }, (_, i) => ({
    ...news[0],
    // Distinct launches exercise the edition limits even after release deduplication.
    title: 'OpenAI 发布 GPT-9.' + i,
    id: String(i),
    event: String(i),
    published: ts - i * HOUR
  }))
  const repeats = records.map((s) => ({ ...s, title: news[0].title }))
  assert.equal(digest('morning', repeats, ts, p).items.length, 1)
  assert.equal(digest('weekly', repeats, ts, p).items.length, 1)
  assert.equal(digest('morning', records, ts, p).items.length, 6)
  assert.equal(digest('weekly', records, ts, p).items.length, 10)
  assert.equal(digest('morning', records, ts + 2 * DAY, p).items.length, 0)
})
test('dispatcher suppresses repeat sends, retries once and records results', async () => {
  const db = store()
  db.set('recent', [sample.event])
  db.configure({ prefs: { ...defaults, morning: false } })
  let calls = 0
  const n = new Notifier(db, async () => {
    if (++calls === 1) throw Error('测试失败')
    return 'submitted'
  })
  await n.run(ts, news, official)
  await n.run(ts + 10000, news, official)
  assert.equal(calls, 1)
  await n.run(ts + 16 * 60000, news, official)
  assert.equal(calls, 2)
  await n.run(ts + 24 * 60000, news, official)
  assert.equal(calls, 2)
  assert.equal(db.logs().filter((n) => !n.ok).length, 1)
  assert.equal(db.logs().filter((n) => n.ok).length, 1)
  db.close()
})
test('a story already sent in the morning is not repeated as a flash', async () => {
  const db = store()
  db.set('recent', [sample.event])
  const sent = []
  const n = new Notifier(db, async (c, msg) => {
    sent.push(msg.type)
    return 'accepted'
  })
  await n.run(ts, news, official)
  await n.run(ts + 60000, news, official)
  assert.deepEqual(sent, ['morning'])
  db.close()
})
test('the edition in history is an immutable snapshot even after edits or expiry', async () => {
  const db = store()
  db.ingest([sample])
  const n = new Notifier(db, async () => 'accepted')
  await n.run(ts, news, official)
  db.ingest([{ ...sample, title: '补充更新的标题' }])
  db.prune(ts + 50 * DAY)
  const log = db.logs()[0]
  assert.equal(log.archive.length, 1)
  assert.equal(log.archive[0].title, sample.title)
  assert.equal(log.archive[0].url, sample.url)
  assert.equal(log.archive[0].sourceName, sample.sourceName)
  assert.equal(db.entries().length, 0)
  db.close()
})
test('mock outbound formats and acknowledgements (no network requests)', async () => {
  const db = store()
  db.configure({ prefs: defaults, keys: { server: 'SCT' + '1234567890abcd', wecom: '123456789-test' } })
  const got = []
  const send = sender(
    db,
    async () => {
      throw Error('should not display')
    },
    async (url, opt) => {
      const wecom = url.startsWith('https://qyapi.weixin.qq.com/')
      got.push({ wecom, body: opt.body })
      return post(wecom ? { errcode: 0 } : { code: 0 })
    }
  )
  await send('wecom', storyNotice(sample, 'manual'))
  await send('server', testNotice())
  const docs = JSON.parse(got[0].body)
  assert.equal(docs.msgtype, 'markdown')
  assert.ok(docs.markdown.content.includes(sample.url))
  assert.equal(new URLSearchParams(got[1].body).get('title'), '速览 · 通道测试')
  const huge = Array.from({ length: 10 }, (_, i) => ({
    ...sample,
    title: '原标题'.repeat(70),
    summary: '摘要'.repeat(80),
    url: 'https://news.example.org/' + String(i) + '/' + 'x'.repeat(260)
  }))
  const md = markdown({ type: 'weekly', title: '标题', items: huge, detail: '' }, 4030)
  assert.ok(Buffer.byteLength(md) <= 4030)
  assert.ok(md.includes('10. '))
  assert.equal(docs.markdown.content.split(sample.title).length, 2)
  for (const reply of [{ errcode: 40058 }, {}, 'not JSON']) {
    const reject = sender(
      db,
      async () => '',
      async () => post(reply)
    )
    await assert.rejects(reject('wecom', testNotice()))
  }
  await assert.rejects(
    sender(
      db,
      async () => '',
      async () => post({ code: 0, data: { errno: 10001 } })
    )('server', testNotice())
  )
  assert.ok(!publicError(new Error('oops https://test.example.org/?key=hello')).includes('hello'))
  db.close()
})
test('AI summaries use only a configured service, are cached and support original comparison', async () => {
  const db = store()
  db.ingest([sample])
  await assert.rejects(
    translate(sample, db, async () => {
      throw Error('no callback expected')
    }),
    /配置|填写/
  )
  db.configure({ prefs: defaults, keys: { ai: 'dummy-key-local-test' } })
  const result = await translate(sample, db, async (url, opts) => {
    assert.equal(url, defaults.aiUrl)
    const payload = JSON.parse(opts.body)
    assert.equal(payload.messages.length, 2)
    assert.ok(!opts.body.includes('dummy-key'))
    return post({ choices: [{ message: { content: '{"title":"中文标题","summary":"中文摘要"}' } }] })
  })
  assert.equal(result.title, sample.title)
  assert.equal(result.translated, '中文标题')
  await assert.rejects(translate(sample, db, async () => post({})))
  db.close()
})
for (const count of [1, 10]) {
  test(
    'refresh clears progress before one final change event with ' + (count === 1 ? 'one feed' : 'ten feeds'),
    async () => {
      const db = store()
      db.configure({
        prefs: {
          interval: 0,
          morning: false,
          weekly: false,
          breaking: false,
          codexDaily: false,
          autoTranslate: false,
          codexAutoTranslate: false
        }
      })
      db.set('sources', [
        ...builtins.map((s) => ({ ...s, enabled: false })),
        ...Array.from({ length: count }, (_, i) => ({
          ...src,
          id: 'test-' + i,
          group: 'custom',
          url: src.url + i
        }))
      ])
      const changes = []
      let calls = 0
      let offline = false
      const svc = new NewsService(db, {
        version: 'qa',
        event(event) {
          if (event.kind !== 'change') return
          const { sync, entries } = svc.snapshot()
          changes.push([sync?.done, entries.length])
        },
        send: async () => assert.fail('unexpected notification'),
        convert: async () => null,
        fetch: async () => {
          calls++
          if (offline) throw Error('HTTP 503')
          return post(rss('AI 新闻测试 ' + calls, Date.now(), calls))
        }
      })
      try {
        const first = svc.refresh()
        assert.equal(svc.refresh(), first)
        assert.equal((await first).added, count)
        assert.equal(calls, count)
        // First-run previews must contain usable stories while more feeds are pending.
        const previews = count === 1 ? [] : [5, 7].map((done) => [done, done])
        assert.deepEqual(changes.splice(0), [...previews, [undefined, count]])

        assert.equal((await svc.refresh()).added, count)
        assert.deepEqual(changes.splice(0), [[undefined, 2 * count]])
        offline = true
        assert.equal((await svc.refresh()).failed, count)
        assert.deepEqual(changes, [[undefined, 2 * count]])
      } finally {
        svc.stop()
        db.close()
      }
    }
  )
}

test('network outage does not remove existing stories, concurrent refresh coalesces, private settings omitted', async () => {
  const db = store()
  db.configure({
    prefs: { ...defaults, channels: { desktop: false, wecom: false, server: false } },
    keys: { ai: 'test-secret-for-local' }
  })
  let offline = false,
    count = 0
  const svc = new NewsService(db, {
    version: 'test',
    event: () => {},
    send: async () => '',
    convert: async () => null,
    fetch: async (url) => {
      count++
      if (offline) throw Error('网络连接失败')
      return post(rss('AI 新闻测试', Date.now(), count))
    }
  })
  const r = svc.refresh()
  assert.equal(svc.refresh(), r)
  await r
  assert.equal(count, builtins.filter((s) => s.id !== 'github-picks').length)
  const top = db.entries().length
  assert.ok(top > 8)
  const snapshot = JSON.stringify(svc.snapshot())
  assert.ok(!snapshot.includes('test-secret-for-local'))
  offline = true
  const result = await svc.refresh()
  assert.equal(result.failed, result.total)
  assert.equal(db.entries().length, top)
  await assert.rejects(svc.source('remove', { id: builtins[0].id }))
  offline = false
  await svc.source('add', { url: 'https://feeds.example.org/feed', name: '测试源' })
  const custom = db.sources().find((s) => s.group === 'custom')
  assert.ok(custom)
  await svc.source('toggle', { id: custom.id, enabled: false })
  assert.equal(db.sources().find((s) => s.id === custom.id).enabled, false)
  await svc.source('remove', { id: custom.id })
  assert.equal(db.sources().length, builtins.length)
  db.close()
})

test('legacy GitHub coverage is retired without deleting bookmarks or read history', () => {
  const old = store()
  old.set('since', ts)
  old.set('sources', [{ ...builtins.find((s) => s.id === 'geek'), enabled: false }])
  old.ingest([sample, ...picks])
  old.mark([sample.id], 'savedAt', true)
  old.mark([picks[0].id], 'savedAt', true)
  old.mark([picks[1].id], 'readAt', true, picks[1].id)
  const dir = fs.mkdtempSync(path.resolve('.cache/upgrade-'))
  const file = path.join(dir, 'profile.sqlite')
  let db
  try {
    old.db.exec("VACUUM INTO '" + file.replaceAll("'", "''") + "'")
    old.close()
    const open = () => new NewsStore(file, vault, 'assets/seed.json')
    db = open()
    const issue = () => db.entries().filter((s) => s.source === edition.id)
    assert.equal(issue().length, 22)
    assert.equal(cluster(issue()).length, 22)
    assert.ok(db.story(sample.id).savedAt)
    assert.equal(db.sources().find((s) => s.id === 'geek').enabled, false)
    assert.equal(db.sources().filter((s) => s.group === 'github').length, 0)
    assert.ok(db.story(picks[1].id).openedAt)
    assert.ok(!db.sources().some((s) => s.id === edition.id))
    assert.ok(db.sources().some((s) => s.id === 'x-anatolikopadze'))
    for (const id of ['aihot', 'hex2077', 'aitobox'])
      assert.ok(db.sources().some((s) => s.id === id && s.enabled))
    assert.deepEqual(
      ['版本发布', '代码合并', '研究项目'].map((k) => issue().filter((s) => s.tags.includes(k)).length),
      [14, 3, 5]
    )
    assert.equal(visibleEntries(issue(), defaults, db.sources()).length, 0)
    db.close()
    db = open()
    assert.ok(db.story(picks[0].id).savedAt)
    assert.equal(visibleEntries(issue(), defaults, db.sources()).length, 0)
    // Old project articles follow the same 45-day retention as other retired feeds.
    db.prune(ts + 150 * DAY)
    assert.deepEqual(
      issue().map((p) => p.id),
      [picks[0].id]
    )
    assert.ok(db.story(picks[0].id).savedAt)
    assert.ok(!db.get('recent', []).length)
  } finally {
    db?.close()
    fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
})

test('project versions are distinct, exclude previews and prefer verified publication dates', async () => {
  const feed = (repo, tag) =>
    '<feed><entry><title>v' +
    tag +
    '</title><updated>2026-12-14T01:00:00Z</updated><link href="' +
    repo +
    '/releases/tag/v' +
    tag +
    '"/><content>Highlights A new change.</content></entry></feed>'
  const qwen = {
    id: 'gh-qwen-code',
    name: 'Qwen Code',
    group: 'github',
    lang: 'en',
    url: 'https://github.com/QwenLM/qwen-code/releases.atom'
  }
  const repo = 'https://github.com/QwenLM/qwen-code'
  for (const tag of ['0.30.0rc2', '0.30.0-rc1', '0.30.0-nightly', '0.30.0-beta.1'])
    assert.deepEqual(parseFeed(feed(repo, tag), qwen, ts), [])
  const read = () => parseFeed(feed(repo, '0.30.0'), qwen, ts)
  const [release] = read()
  assert.ok(release.title.includes('Qwen Code'))
  assert.equal(release.precision, 'unknown')
  assert.equal(release.event, picks[0].event)
  assert.notEqual(release.id, picks[0].id)
  const ollama = {
    id: 'gh-ollama',
    name: 'Ollama',
    group: 'github',
    lang: 'en',
    url: 'https://github.com/ollama/ollama/releases.atom'
  }
  const [other] = parseFeed(feed('https://github.com/ollama/ollama', '0.30.0'), ollama, ts)
  assert.notEqual(release.event, other.event)
  const items = await releaseDates(
    qwen,
    read(),
    () => undefined,
    async () => post([{ html_url: release.url, published_at: '2026-12-13T18:52:48Z' }]),
    ts
  )
  assert.equal(items[0].published, picks[0].published)
  assert.equal(items[0].precision, undefined)
  const db = store()
  db.ingest([...picks, ...items])
  assert.equal(db.entries().length, 23)
  assert.equal(cluster(db.entries()).length, 22)
  let requests = 0
  const again = await releaseDates(
    qwen,
    read(),
    (id) => db.story(id),
    async () => {
      requests++
      throw Error('offline')
    },
    ts
  )
  assert.equal(requests, 0)
  assert.equal(again[0].published, picks[0].published)
  db.close()
  const fallback = await releaseDates(
    qwen,
    read(),
    () => undefined,
    async () => {
      throw Error('offline')
    },
    ts
  )
  assert.equal(fallback[0].precision, 'unknown')
})

test('later reports in Chinese and English share one launch without swallowing model changes or corrections', () => {
  const first = eventKey('DeepSeek-V4.1-Flash-1214 发布，强化并行能力')
  assert.match(first, /^release:/)
  for (const title of [
    'DeepSeek · DeepSeek-V4.1-Flash-1214 更新',
    'DeepSeek 上线 V4.1-Flash-1214：并行调用',
    'DeepSeek V4.1 Flash-1214 发布',
    'DeepSeek-V4.1-Flash-1214 Adds Computer Use'
  ]) {
    assert.equal(eventKey(title), first, title)
  }
  for (const title of [
    'DeepSeek 发布 V4.1-Flash-1215',
    'DeepSeek 发布 V4.1-Pro-1214',
    '辟谣：DeepSeek 发布 V4.1-Flash-1214',
    'DeepSeek V4.1 Flash-1214 实测',
    'DeepSeek V4.1 Flash-1214 API 调价',
    'DeepSeek V4.1 Flash-1214 上线 OpenRouter'
  ]) {
    assert.notEqual(eventKey(title), first, title)
  }
  const astra = eventKey('OpenAI 推出 GPT-6.3 Astra，原生音视频理解与 24 小时持续模式上线')
  assert.equal(astra, eventKey('Introducing GPT‑6.3 Astra'))
  assert.notEqual(astra, eventKey('Introducing GPT-6.3 mini'))
  assert.notEqual(astra, eventKey('Introducing GPT-6.3'))
})

test('publisher extraction and reviewable filters retain editorial reporting and reject PR, even when a watch matches', () => {
  const media = { ...src, group: 'media', id: 'aihot', name: '资讯聚合' }
  const sampleFrom = (extra = '', title = 'OpenAI 发布 GPT-9.5') =>
    parseFeed(rss(title).replace('</item>', extra + '</item>'), media, ts)[0]
  const original = sampleFrom('<author>noreply@aihot.news (公众号：某科技周刊)</author>')
  assert.equal(original.publisher, '某科技周刊')
  assert.equal(filterReason(original, defaults), '')
  const blocked = { ...defaults, mutedPublishers: ['某科技周刊'], newsFilter: 'all' }
  assert.match(filterReason(original, blocked), /屏蔽/)
  assert.equal(visibleEntries([original], blocked, [media]).length, 0)
  assert.equal(digest('morning', cluster([original]), ts, blocked).items.length, 0)
  assert.equal(filterReason({ ...original, publisher: '独立编辑部' }, blocked), '')
  const p = { ...defaults, watches: ['OpenAI'] }
  const ads = [
    sampleFrom('<source>PR Newswire</source>'),
    sampleFrom('<category>厂商供稿</category>'),
    sampleFrom('<dc:publisher>美通社</dc:publisher>'),
    sampleFrom('', 'OpenAI 开发者活动火热报名'),
    sampleFrom('', '【商业合作】OpenAI 推出全新模型')
  ]
  for (const ad of ads) {
    assert.ok(filterReason(ad, p), ad.title + ' ' + ad.publisher)
    assert.equal(filterReason(ad, { ...p, newsFilter: 'all' }), '')
    assert.equal(canAlert(ad, { ...p, newsFilter: 'all' }), false)
    assert.equal(digest('morning', cluster([ad]), ts, { ...p, newsFilter: 'all' }).items.length, 0)
  }
  const free = {
    ...original,
    source: 'ithome',
    sourceName: 'IT之家',
    title: '手机壳正式推出',
    summary: '另有 OpenAI 模型参与了产品展示',
    score: 76
  }
  assert.ok(filterReason(free, p))
  const adjacent = { ...free, title: '微软新增音频编辑功能' }
  assert.ok(filterReason(adjacent, p))
  assert.equal(filterReason(adjacent, { ...p, newsFilter: 'balanced' }), '')
  assert.equal(canAlert(adjacent, { ...p, newsFilter: 'balanced' }), false)
  const legitimate = { ...original, title: 'OpenAI 否认 ChatGPT 将展示广告，发布透明度报告' }
  assert.equal(filterReason(legitimate, p), '')
  const roundup = { ...original, title: '一周回顾：OpenAI 发布 GPT-9.5，更多 AI 快讯' }
  assert.equal(canAlert(roundup, p), false)
})

test('single delivery covers newly enabled channels, same-day digests, syndication and prior alerts', () => {
  const p = {
    ...defaults,
    channels: { server: true, wecom: true, desktop: true },
    weekly: false,
    morning: false
  }
  const recent = new Set([sample.event])
  const run = (prefs = p, history = {}, items = news) => plan(ts, prefs, items, recent, history, official)
  const notices = run()
  assert.deepEqual(
    notices.map((x) => [x.channel, x.msg.type]),
    [['wecom', 'breaking']]
  )
  const history = { [notices[0].key]: { ok: true, stamp: ts - 60000, attempts: 1 } }
  const switched = { ...p, channels: { ...p.channels, wecom: false } }
  assert.equal(run(switched)[0].channel, 'server')
  assert.equal(run(switched, history).length, 0)
  assert.equal(run({ ...switched, morning: true }, history).length, 0)
  const alternative = cluster([
    { ...sample, id: 'another', sourceName: '另一家媒体', title: 'OpenAI正式发布GPT-9.5' },
    sample
  ])
  assert.equal(run(switched, history, alternative).length, 0)
  const digestTasks = run({ ...p, morning: true })
  assert.deepEqual(
    digestTasks.map((x) => [x.channel, x.msg.type]),
    [['wecom', 'morning']]
  )
  const dayHistory = {
    [digestTasks[0].key]: { ok: true, stamp: ts, attempts: 1 },
    ['wecom|included|' + hash(sample.event)]: { ok: true, stamp: ts, attempts: 1 }
  }
  assert.equal(run({ ...switched, morning: true }, dayHistory).length, 0)
  assert.equal(run({ ...p, singleAlert: false, morning: true }).length, 3)
})

test('public X follows suppress old posts, retain delayed new posts, respect the cap and preserve local content offline', async () => {
  const db = store()
  const x = db.sources().find((s) => s.id === 'x-thsottiaux')
  const start = Date.now()
  db.set(
    'sources',
    db.sources().map((s) => ({ ...s, enabled: s.id === x.id }))
  )
  const reminders = []
  db.set('prefs', {
    ...defaults,
    quiet: false,
    morning: false,
    weekly: false,
    preference: 'zh',
    maxAlerts: 1
  })
  const tweet = (id, timestamp) =>
    '<article><a href="/thsottiaux/status/' +
    id +
    '"><time datetime="' +
    new Date(timestamp).toISOString() +
    '"></time></a><div data-testid="tweetText">Codex news ' +
    id +
    '</div></article>'
  const initial = tweet('1000000000000000001', start - HOUR)
  let response = initial
  const svc = new NewsService(db, {
    event() {},
    version: 'qa',
    send: async (c, m) => {
      reminders.push([c, m.storyId])
      return 'mock'
    },
    fetch: async (url) => {
      assert.equal(url, x.url)
      return post(response)
    },
    convert: async () => null
  })
  const run = async () => {
    const p = await svc.refresh()
    await new Promise((resolve) => setImmediate(resolve))
    return p
  }
  assert.equal((await run()).added, 1)
  assert.equal(db.get('recent', []).length, 0)
  assert.equal(reminders.length, 0)
  const actual = db.sources().find((s) => s.id === x.id)
  assert.ok(actual.followedSince >= start)
  db.setSource({ ...actual, followedSince: start - 45 * 60000, lastSuccess: start - 5 * 60000 })
  response +=
    tweet('1000000000000000002', start - 17 * 60000) + tweet('1000000000000000003', start - 50 * 60000)
  assert.equal((await run()).added, 2)
  const delayed = db.entries().find((s) => s.event === 'x:1000000000000000002')
  assert.deepEqual(db.get('recent', []), [delayed.event])
  assert.deepEqual(reminders, [['desktop', delayed.id]])
  assert.equal((await svc.detail(delayed.id)).kind, 'post')
  assert.equal((await run()).added, 0)
  response += tweet('1000000000000000004', start - 10000)
  await run()
  assert.equal(reminders.length, 1)
  response = '<html><body>Sign in to X</body></html>'
  assert.equal((await run()).failed, 1)
  assert.equal(db.entries().length, 4)
  assert.match(db.sources().find((s) => s.id === x.id).error, /公开原创帖文/)
  assert.equal((await svc.detail(delayed.id)).blocks[0].text, delayed.summary)
  db.close()
})

test('full article extraction keeps final paragraphs, headings, text and pictures without loading active HTML', () => {
  const title = 'OpenAI 发布测试版'
  const story = { ...sample, source: 'aibase', title, url: 'https://www.aibase.com/news/456' }
  assert.equal(articleURL(story), 'https://www.aibase.com/zh/news/456')
  const html =
    '<div class="post-content"><h1>' +
    title +
    '</h1><p>' +
    '段落内容含有 <strong>重点</strong> 文本。'.repeat(100) +
    '</p><h2>关键测试</h2><ul><li>列表项目</li></ul><pre>let x = 1\n   code</pre><table><tr><th>价格</th><td>未定</td></tr></table><img data-src="/pic.jpg"><img src="javascript:bad"><img src="http://127.0.0.1/blocked"><script>secret_script</script><iframe>secret_iframe</iframe><aside>secret_footer</aside><p>结尾的独立内容。</p></div>'
  const doc = extractDocument(html, story)
  assert.equal(doc.kind, 'page')
  assert.ok(doc.blocks[0].text.length > 900)
  assert.equal(doc.blocks[0].type, 'p')
  assert.equal(doc.blocks.at(-1).text, '结尾的独立内容。')
  assert.deepEqual(
    doc.blocks.map((b) => b.type),
    ['p', 'heading', 'item', 'code', 'table', 'image', 'p']
  )
  assert.deepEqual(
    doc.blocks.filter((b) => b.src).map((b) => b.src),
    ['https://www.aibase.com/pic.jpg']
  )
  assert.doesNotMatch(JSON.stringify(doc), /secret_|127\.0\.0|javascript/)
  assert.equal(extractDocument('<title>Just a moment...</title>' + html, story), undefined)
  assert.equal(extractDocument(html + '<p>登录后查看全文</p>', story), undefined)
  assert.equal(
    extractDocument(
      '<script type="application/ld+json">' +
        JSON.stringify({
          '@type': 'NewsArticle',
          isAccessibleForFree: false,
          articleBody: 'unavailable'.repeat(100)
        }) +
        '</script>',
      story
    ),
    undefined
  )
  const partial = extractDocument(html.replace('结尾的独立内容。', '点击展开全文'), story)
  assert.equal(partial.kind, 'partial')
})

test('long legacy summaries cannot prevent reading and caching full text, and a failed reload keeps the good copy', async () => {
  const db = store()
  let offline = false,
    calls = 0
  const item = {
    ...sample,
    source: 'aibase',
    url: 'https://www.aibase.com/news/456',
    summary: '这是一段很长的摘要。'.repeat(45)
  }
  db.ingest([item])
  db.setExcerpt(item.id, '旧摘录'.repeat(120))
  const full = '<div class="post-content"><p>' + '正文内容。'.repeat(220) + '</p><p>这是最后一段。</p></div>'
  const svc = new NewsService(db, {
    event() {},
    version: 'qa',
    send: async () => '',
    convert: async () => null,
    fetch: async (url) => {
      calls++
      if (offline) throw Error('网络连接失败')
      assert.equal(url, articleURL(item))
      return { ...post(full), mime: 'text/html; charset=UTF-8' }
    }
  })
  const results = await Promise.all([svc.detail(item.id), svc.detail(item.id)])
  assert.equal(calls, 1)
  assert.equal(results[0].kind, 'page')
  assert.equal(results[0].blocks.at(-1).text, '这是最后一段。')
  assert.ok(db.excerpt(item.id).length > 1000)
  assert.doesNotMatch(JSON.stringify(svc.snapshot()), /这是最后一段/)
  offline = true
  assert.equal((await svc.detail(item.id)).cached, true)
  assert.equal(calls, 1)
  const retry = await svc.detail(item.id, true)
  assert.equal(calls, 2)
  assert.equal(retry.cached, true)
  assert.match(retry.note, /刷新失败/)
  assert.equal(retry.blocks.at(-1).text, '这是最后一段。')
  db.ingest([{ ...item, title: '另一篇文章' }])
  assert.equal((await svc.detail(item.id)).kind, 'abstract')
  const feed = parseFeed(
    rss().replace(
      '</item>',
      '<content:encoded><![CDATA[<p>' +
        '公开的订阅正文'.repeat(200) +
        '</p><p>订阅内容的末尾</p>]]></content:encoded></item>'
    ),
    src,
    ts
  )
  db.ingest(feed)
  const fallback = await svc.detail(feed[0].id)
  assert.equal(fallback.kind, 'feed')
  assert.ok(fallback.blocks.at(-1).text.includes('订阅内容的末尾'))
  assert.doesNotMatch(JSON.stringify(svc.snapshot()), /订阅内容的末尾/)
  db.close()
})

test('upgrading a populated 1.1 profile groups reports without losing own bookmarks, disabling choices or sending old news', async () => {
  const old = store()
  const now = Date.now()
  const source = builtins.find((s) => s.id === 'aibase')
  const articles = ['DeepSeek 上线 V4.1-Flash-1214', 'DeepSeek-V4.1-Flash-1214 发布，提升并行效率'].map(
    (title, i) => ({
      ...sample,
      title,
      event: 'title:legacy-' + i,
      source: source.id,
      sourceName: source.name,
      id: 'report' + i,
      published: now - 5 * 60000,
      score: 97
    })
  )
  old.ingest(articles)
  old.set('groupVersion', 1)
  old.set('prefs', {
    channels: defaults.channels,
    interval: 30,
    morning: false,
    weekly: false,
    quiet: false,
    watches: ['DeepSeek']
  })
  old.set('sources', [{ ...builtins.find((s) => s.id === 'geek'), enabled: false }])
  old.set(
    'recent',
    articles.map((s) => s.event)
  )
  old.mark([articles[1].id], 'readAt', true, articles[1].id)
  old.mark([articles[0].id], 'savedAt', true)
  old.setLanguage(articles[0].id, '翻译标题', '译文摘要', 'ai')
  old.log({
    type: 'breaking',
    channel: 'desktop',
    ok: true,
    time: now - 60000,
    id: 'old-delivery',
    storyId: articles[1].id
  })
  old.set('journal', {
    ['desktop|breaking|' + hash(articles[1].event)]: { stamp: now - 60000, attempts: 1, ok: true }
  })
  const dir = fs.mkdtempSync(path.resolve('.cache/reader-upgrade-'))
  const file = path.join(dir, 'profile.sqlite')
  let db
  try {
    old.db.exec("VACUUM INTO '" + file.replaceAll("'", "''") + "'")
    old.close()
    db = new NewsStore(file, vault)
    const groups = cluster(db.entries())
    assert.equal(groups.length, 1)
    assert.equal(groups[0].related.length, 1)
    assert.ok(groups[0].readAt && groups[0].savedAt && groups[0].openedAt)
    assert.ok(db.story(articles[0].id).savedAt)
    assert.ok(db.story(articles[1].id).openedAt)
    assert.equal(db.story(articles[0].id).translated, '翻译标题')
    assert.equal(db.prefs().interval, 30)
    assert.equal(db.prefs().newsFilter, 'strict')
    assert.equal(db.prefs().singleAlert, true)
    assert.deepEqual(db.prefs().watches, ['DeepSeek'])
    assert.equal(db.sources().find((s) => s.id === 'geek').enabled, false)
    assert.equal(db.sources().find((s) => s.id === 'x-thsottiaux').enabled, true)
    assert.equal(db.get('groupVersion', 0), 2)
    const recent = new Set(db.get('recent', []))
    assert.deepEqual([...recent], [groups[0].event])
    const journal = db.get('journal', {})
    assert.ok(journal['desktop|included|' + hash(groups[0].event)]?.ok)
    assert.equal(
      plan(now, db.prefs(), [{ ...groups[0], readAt: 0 }], recent, journal, new Set([source.id])).length,
      0
    )
    db.close()
    db = new NewsStore(file, vault)
    assert.deepEqual(cluster(db.entries()), groups)
  } finally {
    db?.close()
    for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(file + suffix)) fs.unlinkSync(file + suffix)
    fs.rmdirSync(dir)
  }
})

test('a blocked publisher page can still show the original, uncut short RSS newsflash', async () => {
  const kr = builtins.find((s) => s.id === 'kr')
  const story = parseFeed(
    rss('OpenAI 发布 GPT-9.5').replace('news.example.org/article/', '36kr.com/newsflashes/'),
    kr,
    ts
  )[0]
  assert.ok(story.feedText)
  const db = store()
  db.ingest([story])
  const svc = new NewsService(db, {
    event() {},
    send: async () => '',
    convert: async () => null,
    fetch: async () => ({ ...post('<main>正在进行安全检测...</main>'), mime: 'text/html' })
  })
  const doc = await svc.detail(story.id)
  assert.equal(doc.kind, 'feed')
  assert.equal(doc.blocks[0].text, story.summary)
  db.close()
})

test('article image cache survives service restart, respects the image switch and evicts changed articles', async () => {
  const db = store()
  db.ingest([sample])
  const article = {
    kind: 'page',
    blocks: [
      { type: 'image', text: '一幅图', src: 'https://images.example.org/diagram.jpg' },
      { type: 'p', text: '正文' }
    ]
  }
  db.setArticle(sample.id, article)
  const packet = Buffer.from('test jpeg bytes')
  let count = 0
  const service = () =>
    new NewsService(db, {
      version: 'qa',
      event() {},
      send: async () => '',
      fetch: async (url) => {
        count++
        assert.equal(url, article.blocks[0].src)
        return { data: packet, mime: 'image/jpeg' }
      },
      convert: async (b) => b
    })
  const first = service()
  const [left, right] = await Promise.all([
    first.illustration(sample.id, 0),
    first.illustration(sample.id, 0)
  ])
  assert.equal(count, 1)
  assert.equal(left, right)
  assert.equal(left, 'data:image/jpeg;base64,' + packet.toString('base64'))
  assert.equal(await first.illustration(sample.id, 1), '')
  assert.equal(await first.illustration(sample.id, -1), '')
  assert.equal(await service().illustration(sample.id, 0), left)
  assert.equal(count, 1)
  db.set('prefs', { images: false })
  assert.equal(await service().illustration(sample.id, 0), '')
  db.ingest([{ ...sample, title: '标题改变' }])
  assert.equal(db.db.prepare('select count(*) as n from illustrations').get().n, 0)
  db.close()
})

const languageStory = {
  ...sample,
  source: 'x-thsottiaux',
  id: 'qa-language',
  event: 'x:012345678912345678',
  title: 'A small update',
  summary: 'A small update\nWe made the response faster.',
  lang: 'en'
}
test('inline translation preserves paragraphs, batches long posts and rejects changed figures', async () => {
  const sizes = []
  const text = Array(13).fill('A new release.').join('\n')
  const translated = await translateExcerpt(text, async (lines) => {
    sizes.push(lines.length)
    return lines.map(() => '新版本。')
  })
  assert.deepEqual(sizes, [12, 1])
  assert.equal(
    (await translateExcerpt('The release is ready. Are you ready?', async () => ['已发布', '准备好了吗']))
      .text,
    '已发布。准备好了吗？'
  )
  assert.deepEqual(translated, { text: Array(13).fill('新版本。').join('\n'), partial: false })
  assert.deepEqual(
    await translateExcerpt('Good morning.\nWait 15 minutes.', async () => ['早上好。', '等待 5 分钟。']),
    {
      text: '早上好。\nWait 15 minutes.',
      partial: true
    }
  )
  await assert.rejects(
    translateExcerpt('Hello there.', async () => []),
    /完整结果/
  )
  await assert.rejects(
    translateExcerpt('Hello there.', async () => ['Hello there.']),
    /保留原文/
  )
  await assert.rejects(
    translateExcerpt('a'.repeat(12001), async () => []),
    /12000/
  )
})

const languageService = (
  db,
  fetch,
  translateLocal = async (lines) => lines.map((_, i) => (i ? '响应更快了。' : '小更新'))
) =>
  new NewsService(db, {
    version: 'test',
    event() {},
    send: async () => {
      throw Error('no push')
    },
    convert: async () => null,
    fetch,
    translateLocal
  })
test('model verification is body-free, scoped to saved origin and never surfaces credentials', async () => {
  const db = store()
  const key = 'qa-private-key'
  assert.equal(validateKey('ai', ' Bearer  ' + key + ' '), key)
  assert.equal(validateKey('ai', '"' + key + '"'), key)
  assert.throws(() => validateKey('ai', 'sk-****abcd'))
  assert.throws(() => validateKey('ai', 'sk-...abcd'))
  let count = 0
  const verify = async (url, options) => {
    count++
    assert.equal(url, 'https://model.example.org/v1/models')
    assert.equal(options.redirects, 0)
    assert.equal(options.body, undefined)
    assert.equal(options.headers.Authorization, 'Bearer ' + key)
    return post({ data: [{ id: defaults.aiModel }] })
  }
  assert.equal((await checkModel(db, verify)).status, 'unknown')
  assert.equal(count, 0)
  db.configure({
    prefs: { ...defaults, aiUrl: 'https://model.example.org/v1/chat/completions' },
    keys: { ai: key }
  })
  const svc = languageService(db, verify)
  const results = await Promise.all([svc.checkModel(), svc.checkModel()])
  assert.equal(count, 1)
  assert.ok(results.every((r) => r.status === 'ready'))
  assert.equal((await checkModel(db, async () => post({ data: [{ id: 'missing' }] }))).status, 'model')
  for (const [code, status] of [
    [401, 'auth'],
    [402, 'balance'],
    [403, 'blocked'],
    [404, 'unknown'],
    [429, 'unknown'],
    [503, 'unknown']
  ]) {
    const err = Error('HTTP ' + code + ' · ' + key)
    const check = await checkModel(db, async () => {
      throw err
    })
    assert.equal(check.status, status)
    assert.ok(!check.message.includes(key))
    assert.equal(cloudPaused(modelFailure(err)), [401, 402, 403].includes(code))
  }
  assert.equal(JSON.stringify(svc.snapshot()).includes(key), false)
  db.close()
})

test('401 falls back once, pauses further calls across restarts and resumes only after repair', async () => {
  const db = store()
  const other = {
    ...languageStory,
    id: 'qa-other',
    event: 'x:012345678912345679',
    published: Date.now(),
    score: 99
  }
  db.ingest([languageStory, other])
  const prefs = { ...defaults, autoTranslate: true }
  db.configure({ prefs, keys: { ai: 'test-inactive-token' } })
  let calls = 0,
    local = 0
  const denied = async (_url, opts) => {
    calls++
    const payload = JSON.parse(opts.body)
    assert.deepEqual(payload.thinking, { type: 'disabled' })
    assert.deepEqual(payload.response_format, { type: 'json_object' })
    assert.equal(opts.redirects, 0)
    assert.ok(!opts.body.includes('test-inactive-token'))
    throw Error('HTTP 401 · 访问被拒绝')
  }
  const svc = languageService(db, denied, async (lines) => {
    local++
    assert.deepEqual(lines, ['A small update', 'We made the response faster.'])
    return ['小更新', '响应更快了。']
  })
  const translated = await Promise.all([svc.translate(languageStory.id), svc.translate(languageStory.id)])
  assert.equal(calls, 1)
  assert.equal(local, 1)
  assert.equal(translated[0].translationKind, 'local')
  assert.equal(translated[0].summary, languageStory.summary)
  assert.equal(translated[0].synopsis, '响应更快了。')
  assert.equal(svc.snapshot().modelCheck.status, 'auth')
  db.configure({ prefs: { ...prefs, theme: 'dark' } })
  const again = languageService(db, denied)
  assert.equal(again.snapshot().modelCheck.status, 'auth')
  const offlineCheck = languageService(db, async () => {
    throw Error('offline')
  })
  assert.equal(cloudPaused(await offlineCheck.checkModel()), true)
  await again.autoTranslate([other])
  assert.equal(db.story(other.id).translated, undefined)
  await again.translate(other.id)
  await again.translate(languageStory.id)
  assert.equal(calls, 1)
  assert.equal(local, 1)
  assert.equal(db.prefs().autoTranslate, true)
  assert.equal(db.secret('ai'), 'test-inactive-token')
  db.configure({ prefs, keys: { ai: 'qa-refreshed-token' } })
  const valid = languageService(db, async (_url, options) => {
    if (!options.body) return post({ data: [{ id: defaults.aiModel }] })
    return post({ choices: [{ message: { content: '{"title":"云端结果","summary":"经模型处理。"}' } }] })
  })
  assert.equal(valid.snapshot().modelCheck, undefined)
  assert.equal((await valid.checkModel()).status, 'ready')
  const cloud = await valid.translate(languageStory.id, 'cloud')
  assert.equal(cloud.translationKind, 'ai')
  assert.equal(cloud.localFormat, undefined)
  assert.equal(cloud.translated, '云端结果')
  assert.equal(cloud.summary, languageStory.summary)
  assert.equal(db.logs().length, 0)
  db.close()
})

test('a late authentication failure or completion cannot overwrite new settings or a revised post', async () => {
  const db = store()
  db.ingest([languageStory])
  db.configure({ prefs: defaults, keys: { ai: 'test-original-token' } })
  let finish
  const svc = languageService(
    db,
    () =>
      new Promise((r) => {
        finish = r
      })
  )
  const check = svc.checkModel()
  db.configure({ prefs: defaults, keys: { ai: 'test-newer-token' } })
  finish(post({ data: [] }))
  await check
  assert.equal(svc.snapshot().modelCheck, undefined)
  const first = svc.translate(languageStory.id)
  db.configure({ prefs: defaults, keys: { ai: 'test-newest-token' } })
  finish(post({ choices: [{ message: { content: '{"title":"旧结果"}' } }] }))
  await assert.rejects(first, /已更改/)
  assert.equal(db.story(languageStory.id).translated, undefined)
  const result = await svc.translate(languageStory.id, 'local')
  assert.equal(result.localFormat, 'post')
  db.ingest([{ ...languageStory, summary: languageStory.summary + ' This was edited.' }])
  assert.equal(db.story(languageStory.id).translated, undefined)
  db.close()
})

test('local excerpts, numeric and product safeguards and optional offline mode', async () => {
  const db = store()
  db.ingest([languageStory, sample])
  const chinese = '研究团队今天公布了全新的模型。\n训练成本比上个版本低 15%。\n训练成本比上个版本低 15%。'
  db.setExcerpt(sample.id, chinese)
  let calls = 0
  const missing = async () => {
    calls++
    throw Error('no network or inference for a Chinese source')
  }
  const excerpt = await languageService(db, missing, missing).translate(sample.id)
  assert.equal(excerpt.localFormat, 'extract')
  assert.equal(excerpt.synopsis, chinese.split('\n').slice(0, 2).join('\n'))
  assert.equal(calls, 0)
  const named = { ...languageStory, title: 'Codex', summary: 'Codex' }
  db.ingest([named])
  const proper = await localSummary(named, db, missing)
  assert.equal(proper.localFormat, 'original')
  assert.equal(proper.translated, 'Codex')
  assert.equal(calls, 0)
  const changed = { ...languageStory, summary: 'Codex added 37 features.' }
  db.ingest([changed])
  const keep = await localSummary(changed, db, async () => {
    calls++
    return ['增加了99个功能。']
  })
  assert.equal(calls, 2)
  assert.equal(keep.localFormat, 'partial')
  assert.equal(keep.translated, changed.summary)
  const retry = await localSummary(changed, db, async (lines) => [
    '新增了' + lines[0].split(' ')[0] + '的37个功能。'
  ])
  assert.match(retry.translated, /Codex.*37/)
  db.close()
})

const cliRaw = (answer, status = 0, err = '') => ({
  code: status,
  err,
  out: [
    { type: 'thread.started' },
    { type: 'turn.started' },
    { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(answer) } },
    { type: 'turn.completed' }
  ]
    .map((e) => JSON.stringify(e))
    .join('\n')
})
test('Codex model catalog excludes hidden identifiers and the CLI accepts only safe model arguments', async () => {
  const list = codexCatalog(
    JSON.stringify({
      models: [
        { slug: 'masked', visibility: 'hide' },
        { slug: 'qa-b', priority: 4, display_name: 'Example B' },
        { slug: 'qa-a', priority: 0, visibility: 'list', display_name: 'Example A' },
        { slug: 'qa-a', priority: 2 },
        { slug: 'bad model' },
        { slug: '-m' },
        { id: 'no', hidden: true }
      ]
    })
  )
  assert.deepEqual(list, [
    { id: 'qa-a', label: 'Example A' },
    { id: 'qa-b', label: 'Example B' }
  ])
  for (const name of [
    '--bad',
    'x\\foo',
    'foo & arg',
    'm\nq',
    'a/b',
    'bad"slug',
    '',
    null,
    [],
    {},
    'a'.repeat(100)
  ]) {
    assert.throws(() => codexArgs(name, 'schema.json'))
    assert.throws(() => preferences({ ...defaults, codexModel: name, aiProvider: 'codex' }))
  }
  const args = codexArgs('qa-a', 'test file.json')
  assert.equal(args[args.indexOf('--model') + 1], 'qa-a')
  assert.equal(args.at(-1), '-')
  assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only')
  assert.ok(
    [
      '--ignore-user-config',
      '--ephemeral',
      '--json',
      '--output-schema',
      'features.hooks=false',
      'features.apps=false',
      'features.shell_tool=false',
      'features.unified_exec=false',
      'features.plugins=false',
      'features.multi_agent=false',
      'web_search="disabled"'
    ].every((a) => args.includes(a))
  )
  assert.equal(
    args.some((a) => a.includes('bypass')),
    false
  )
  assert.equal(preferences({ aiModel: defaults.aiModel, autoTranslate: true }).aiProvider, 'api')
})

test('Codex status: no local install, signed out, model refresh fallback, no user prompts or diagnostics in test replies', async () => {
  assert.equal((await new CodexCli(undefined, async () => undefined).inspect()).status, 'missing')
  const outputs = [],
    directories = []
  let signed = true,
    ok = false
  const cli = new CodexCli(
    async (_exe, args, options) => {
      directories.push(options.cwd)
      const cmd = args.slice(0, 2).join(' ')
      if (args[0] === '--version') return { out: 'codex-cli 0.167.2\n', code: 0, err: '' }
      if (cmd === 'exec --help')
        return { out: '--ephemeral --ignore-user-config --output-schema --json --sandbox', code: 0, err: '' }
      if (cmd === 'login status')
        return {
          out: '',
          code: signed ? 0 : 1,
          err: signed ? 'Logged in using ChatGPT - PRIVATE' : 'not logged in'
        }
      if (cmd === 'debug models')
        return { out: ok ? '{"models":[{"slug":"qa-lite"}]}' : '', code: ok ? 0 : 1, err: 'PRIVATE' }
      assert.equal(args[0], 'exec')
      const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8'))
      assert.equal(schema.additionalProperties, false)
      assert.ok(!args.join(' ').includes('Example document'))
      assert.deepEqual(fs.readdirSync(options.cwd), ['schema.json'])
      outputs.push(options.input)
      return options.input === codexPing
        ? cliRaw({ title: 'PONG', summary: '' })
        : cliRaw({ title: '测试标题', summary: '正确。' })
    },
    async () => '/stub',
    async () => [{ id: 'qa-lite', label: 'QA Lite' }]
  )
  const info = await cli.inspect()
  assert.equal(info.login, 'chatgpt')
  assert.ok(!JSON.stringify(info).includes('PRIVATE'))
  const result = await cli.generate('qa-lite', 'Example document', undefined, true)
  assert.ok(result.elapsedMs >= 1)
  await cli.generate('qa-lite', 'Example document')
  await assert.rejects(cli.generate('qa-other', 'Example document'), /列表/)
  assert.deepEqual(outputs, [codexPing, 'Example document'])
  assert.equal((await cli.inspect(true)).source, 'cache')
  ok = true
  assert.equal((await cli.inspect(true)).source, 'cli')
  signed = false
  assert.equal((await cli.inspect(true)).status, 'signed-out')
  assert.ok(directories.every((dir) => !fs.existsSync(dir)))
  cli.stop()
})

test('Codex requires valid structured output; errors and partial text do not leak', async () => {
  const answer = { title: '中文', summary: '摘要' }
  assert.deepEqual(codexReply(cliRaw(answer)), answer)
  for (const [reason, status] of [
    ['401 Login required', 'auth'],
    ['Usage limit exceeded', 'balance'],
    ['model is not supported', 'model'],
    ['403', 'blocked'],
    ['429 rate_limit', 'unknown']
  ]) {
    const failure = cliRaw(answer, 1, reason + ' sk-NEVER_PRINT')
    assert.throws(
      () => codexReply(failure),
      (e) => {
        const safe = codexFailure(e)
        assert.equal(safe.status, status)
        assert.ok(!safe.message.includes('NEVER_PRINT'))
        return true
      }
    )
  }
  assert.throws(() => codexReply(cliRaw({ title: '' })))
  const invalid = cliRaw(answer)
  invalid.out = invalid.out.split('\n').slice(0, -1).join('\n')
  assert.throws(() => codexReply(invalid))
  invalid.out += '\n{"type":"item.completed","item":{"type":"command_execution"}}\n{"type":"turn.completed"}'
  assert.throws(() => codexReply(invalid), /非文本/)
})

test('Codex process exits on timeout or cancellation and never receives API env vars', async () => {
  const signal = new AbortController()
  const opts = { cwd: process.cwd(), timeout: 5000, signal: signal.signal }
  const result = await runCodex(
    process.execPath,
    [
      '-e',
      'console.log(Boolean(process.env.CODEX_API_KEY||process.env.OPENAI_API_KEY||process.env.CODEX_THREAD_ID))'
    ],
    opts
  )
  assert.equal(result.out.trim(), 'false')
  const args = ['-e', 'setTimeout(()=>{},15000)']
  await assert.rejects(runCodex(process.execPath, args, { ...opts, timeout: 50 }), /超时/)
  await assert.rejects(
    runCodex(process.execPath, ['-e', 'console.log("1234567890")'], { ...opts, limit: 4 }),
    /限制/
  )
  const pending = runCodex(process.execPath, args, opts)
  signal.abort()
  await assert.rejects(pending, /取消/)
  await assert.rejects(runCodex(process.execPath, args, opts), /取消/)
})

const qaCLI = (db, generate, translateLocal = async (lines) => lines.map(() => '本地短句。')) =>
  new NewsService(db, {
    event() {},
    version: 'qa',
    send: async () => '',
    convert: async () => null,
    translateLocal,
    fetch: async () => {
      throw Error('no API fallback allowed')
    },
    codex: {
      generate,
      stop() {},
      inspect: async () => ({ status: 'ready', models: [{ id: 'qa-lite', label: 'QA Lite' }] })
    }
  })
const cliPrefs = { ...defaults, aiProvider: 'codex', codexModel: 'qa-lite' }

test('Codex, API and offline summaries stay separate, selected model persists and an explicit switch replaces a cached result', async () => {
  const db = store()
  db.ingest([languageStory])
  db.configure({ prefs: { ...defaults, autoTranslate: true }, keys: { ai: 'qa-test-secret' } })
  db.set('ai.check', { status: 'auth', time: 11, message: 'API credential rejected' })
  db.configure({ prefs: { ...cliPrefs, autoTranslate: true } })
  const calls = []
  const svc = qaCLI(db, async (model, input, _s, probe) => {
    calls.push({ model, input, probe })
    return probe
      ? { title: 'PONG', summary: '', elapsedMs: 1352 }
      : { title: '新模型的结果', summary: '译文', elapsedMs: 3333 }
  })
  assert.equal(db.prefs().codexAutoTranslate, false)
  await svc.autoTranslate([{ ...languageStory, score: 99, published: Date.now() }])
  assert.equal(calls.length, 0)
  await svc.testCodex('qa-lite')
  assert.equal(calls[0].input, '')
  assert.equal(svc.snapshot().codexProbes[0].elapsedMs, 1352)
  const [one, two] = await Promise.all([svc.translate(languageStory.id), svc.translate(languageStory.id)])
  assert.equal(calls.length, 2)
  assert.equal(calls[1].model, 'qa-lite')
  assert.ok(calls[1].input.includes('We made the response faster.'))
  assert.ok(!calls[1].input.includes('qa-test-secret'))
  assert.deepEqual(one, two)
  assert.equal(one.translationKind, 'codex')
  assert.equal(one.translationModel, 'qa-lite')
  assert.equal(one.summary, languageStory.summary)
  assert.equal(svc.snapshot().modelCheck.status, 'auth')
  assert.equal(svc.snapshot().codexCheck.status, 'ready')
  assert.equal((await svc.translate(languageStory.id, 'cloud')).translationModel, 'qa-lite')
  assert.equal(calls.length, 2)
  db.configure({ prefs: { ...db.prefs(), codexModel: 'qa-plus' } })
  assert.equal(svc.snapshot().codexCheck, undefined)
  assert.equal((await svc.translate(languageStory.id, 'cloud')).translationModel, 'qa-plus')
  assert.equal(calls.length, 3)
  assert.equal(svc.snapshot().modelCheck.status, 'auth')
  assert.equal(db.secret('ai'), 'qa-test-secret')
  db.configure({ prefs: { ...db.prefs(), aiProvider: 'local' } })
  assert.equal((await svc.translate(languageStory.id)).translationKind, 'codex')
  assert.equal(calls.length, 3)
  db.close()
})

test('Codex ignores late results, blocks duplicate probes and preserves previous measurements on cancellation', async () => {
  const db = store()
  db.configure({ prefs: cliPrefs })
  db.ingest([languageStory])
  let release
  const svc = qaCLI(
    db,
    (_model, _text, signal) =>
      new Promise((resolve, reject) => {
        release = resolve
        signal?.addEventListener('abort', () => reject(Error('cancelled')))
      })
  )
  await assert.rejects(svc.testCodex('--flag'), /有效/)
  const first = svc.testCodex('qa-lite')
  assert.equal(svc.snapshot().testingCodex.model, 'qa-lite')
  await assert.rejects(svc.testCodex('qa-other'), /正在进行/)
  release({ title: 'PONG', summary: '', elapsedMs: 37 })
  assert.equal((await first).elapsedMs, 37)
  const second = svc.testCodex('qa-lite')
  svc.cancelCodexTest()
  assert.equal(await second, null)
  assert.equal(svc.snapshot().testingCodex, undefined)
  assert.equal(svc.snapshot().codexProbes[0].elapsedMs, 37)
  const pending = svc.translate(languageStory.id)
  db.configure({ prefs: { ...cliPrefs, codexModel: 'qa-different' } })
  release({ title: '错过时机', summary: '' })
  await assert.rejects(pending, /更改/)
  assert.equal(db.story(languageStory.id).translated, undefined)
  assert.equal(svc.snapshot().codexCheck, undefined)
  db.close()
})

test('Codex automatic translation is opt-in, shares the daily limit, and auth failure falls back only to local mode', async () => {
  const db = store()
  db.configure({ prefs: { ...cliPrefs, codexAutoTranslate: true } })
  const items = Array.from({ length: 15 }, (_, i) => ({
    ...languageStory,
    id: 'c-' + i,
    event: 'x:' + i,
    score: 89,
    published: Date.now() - i * 1000
  }))
  db.ingest(items)
  let n = 0
  const svc = qaCLI(db, async () => {
    n++
    return { title: '自动生成', summary: '简短测试', elapsedMs: 133 }
  })
  await svc.autoTranslate(items)
  assert.equal(n, 12)
  assert.equal(db.get('ai.count', {}).n, 12)
  await svc.autoTranslate(items)
  assert.equal(n, 12)
  const bad = qaCLI(db, async () => {
    n++
    return codexReply(cliRaw({}, 1, '401 Unauthorized SECRET_VALUE'))
  })
  const last = await bad.translate(items[12].id)
  assert.equal(last.translationKind, 'local')
  assert.equal(n, 13)
  assert.equal(bad.snapshot().codexCheck.status, 'auth')
  assert.ok(!JSON.stringify(bad.snapshot()).includes('SECRET_VALUE'))
  await bad.translate(items[13].id)
  assert.equal(n, 13)
  db.configure({ prefs: { ...db.prefs(), aiProvider: 'local' } })
  assert.equal((await bad.translate(items[14].id)).translationKind, 'local')
  assert.equal(n, 13)
  db.close()
})

const socialSource = (id) => builtins.find((s) => s.id === 'x-' + id.toLowerCase())
function socialPost(handle, i, title, at = ts - 60000) {
  const s = socialSource(handle)
  const text =
    '<article><a href="/' +
    new URL(s.url).pathname.slice(1) +
    '/status/' +
    (2000000000000000000n + BigInt(i)) +
    '"><time datetime="' +
    new Date(at).toISOString() +
    '"></time></a><div data-testid="tweetText">' +
    title +
    '</div></article>'
  return twitterPosts(text, s, ts)[0]
}

test('official X identity, four product feeds and personal watch list are independent and ordered', () => {
  const sources = builtins.filter((s) => s.group === 'twitter')
  assert.deepEqual(
    sources.slice(0, 6).map((s) => s.id),
    ['x-openaidevs', 'x-geminiapp', 'x-deepseek_ai', 'x-claudeai', 'x-thsottiaux', 'x-anatolikopadze']
  )
  const all = sources.map((s, i) =>
    socialPost(s.id.slice(2), i, 'New workflow for developers in our tools ' + i)
  )
  assert.deepEqual(
    all.slice(0, 6).map((s) => officialX(s.source)),
    ['Codex', 'Gemini', 'DeepSeek', 'Claude', undefined, undefined]
  )
  assert.ok(all.slice(0, 4).every((s) => s.score === 99 && s.reasons.includes('官方 X 原创帖 · 最高优先级')))
  assert.ok(all.slice(4).every((s) => !s.reasons.some((r) => r.includes('最高优先级'))))
  assert.ok(!officialX('x-claudeai_fake'))
  const feeds = ['codex', 'gemini', 'deepseek', 'claude'].map((id) => builtins.find((s) => s.id === id))
  assert.ok(feeds.every((s) => s.group === 'official' && s.enabled))
  assert.deepEqual(
    feeds.map((s) => officialProduct({ ...sample, source: s.id })),
    ['Codex', 'Gemini', 'DeepSeek', 'Claude']
  )
  assert.ok(!officialProduct({ ...sample, source: 'ithome', title: 'Codex、Claude 和 Gemini 发布' }))
  const page = {
    ...sample,
    source: 'claude',
    title: 'Claude desktop productivity for teams',
    id: 'page',
    event: 'page',
    score: 88
  }
  const items = overviewItems(cluster([...all.slice(0, 3), all[5], page, { ...sample, score: 99 }]), ts)
  const recommended = recommend(items, 6, ts, defaults)
  assert.ok(officialX(recommended[0].source))
  assert.equal(recommended[1].id, 'page')
  assert.equal(recommended[2].source, 'x-anatolikopadze')
  const cover = recommend(items, 3, ts, defaults, true)
  assert.equal(new Set(cover.map(officialProduct)).size, 3)
  assert.ok(cover.every((r) => !!officialProduct(r)))
  const dated = cluster([{ ...all[0], published: ts - 6 * DAY }, page])
  assert.equal(recommend(dated, 2, ts, defaults, true)[0].id, 'page')
})

test('official post takes the lead, homepage unites the same launch and preserves every alternative', () => {
  const title = 'Codex introduces parallel background agents and cloud environments'
  const x = socialPost('OpenAIDevs', 1, title)
  const source = {
    ...sample,
    id: 'web',
    source: 'codex',
    title,
    lang: 'en',
    score: 85,
    event: 'release-test'
  }
  const media = {
    ...source,
    id: 'press',
    source: 'ithome',
    title: 'Codex 推出后台助手',
    score: 96,
    lang: 'zh'
  }
  const related = cluster([x, source, media])
  assert.equal(related.length, 2)
  const joined = overviewItems(related, ts)
  assert.equal(joined.length, 1)
  assert.equal(joined[0].id, x.id)
  assert.deepEqual(new Set(joined[0].related.map((s) => s.id)), new Set(['web', 'press']))
  assert.equal(overviewItems(cluster([source, media]), ts)[0].id, 'web')
  assert.equal(linkOfficialUpdates(related, ts).find((s) => s.id === x.id).coverage, source.event)
  assert.ok(!x.coverage)
  assert.equal(overviewItems(cluster([x, { ...source, source: 'gemini' }]), ts).length, 2)
  assert.equal(overviewItems(cluster([x, { ...source, published: ts - 5 * DAY }]), ts).length, 2)
  assert.equal(
    overviewItems(
      cluster([
        { ...x, title: title + ' 3.4' },
        { ...source, title: title + ' 3.5' }
      ]),
      ts
    ).length,
    2
  )
  assert.equal(overviewItems(cluster([x, { ...source, title: 'Review of ' + title }]), ts).length, 2)
})
test('official X posts lead dispatch even at the ordinary cap, respect quiet hours, read state and blocks', async () => {
  const four = ['OpenAIDevs', 'GeminiApp', 'deepseek_ai', 'claudeai'].map((name, i) =>
    socialPost(name, 30 + i, 'Service release for desktop users ' + i, ts - (i + 1) * HOUR)
  )
  const people = [
    socialPost('thsottiaux', 50, 'Please share developer feedback'),
    socialPost('AnatoliKopadze', 51, 'A new app demo for the community')
  ]
  const other = { ...sample, score: 99 }
  const stories = cluster([other, ...people, ...four])
  const recent = new Set(stories.map((s) => s.event))
  const history = { 'desktop|breaking|old': { stamp: ts - 1, ok: true, attempts: 1 } }
  const p = {
    ...defaults,
    morning: false,
    weekly: false,
    maxAlerts: 1,
    threshold: 98,
    channels: { server: true, desktop: true, wecom: true }
  }
  const go = (change = {}, rows = stories, events = recent, clock = ts) =>
    plan(clock, { ...p, ...change }, rows, events, history, official)
  assert.equal(go()[0].msg.storyId, four[0].id)
  assert.equal(go()[0].channel, 'wecom')
  assert.equal(go({ singleAlert: false }).length, 3)
  assert.equal(go({ breaking: false }).length, 0)
  assert.equal(go({ blocked: ['desktop users'] }).length, 0)
  assert.equal(go({}, stories, new Set()).length, 0)
  assert.equal(go({}, stories, recent, t(23, 30)).length, 0)
  assert.equal(go({}, cluster(four.map((s) => ({ ...s, readAt: ts })))).length, 0)
  assert.equal(go({}, cluster([{ ...four[0], published: ts - DAY }])).length, 0)
  assert.equal(go({}, cluster([{ ...four[0], published: ts - 12 * HOUR }])).length, 1)
  assert.equal(go({}, cluster(people)).length, 0)
  const db = store(),
    calls = []
  db.set('prefs', p)
  db.set('journal', history)
  db.set('recent', [...recent])
  const notifier = new Notifier(db, async (c, msg) => {
    calls.push([c, msg.storyId])
    return 'mock'
  })
  for (let i = 0; i < 5; i++) await notifier.run(ts + 60000 * i, stories, official)
  assert.deepEqual(
    calls,
    four.map((s) => ['wecom', s.id])
  )
  const saved = db.get('journal', {})
  assert.equal(Object.values(saved).filter((r) => r.ok && r.priority).length, 4)
  assert.equal(
    plan(ts + 6 * 60000, { ...p, channels: { desktop: true } }, stories, recent, saved, official).length,
    0
  )
  const withQuota = plan(ts + 6 * 60000, { ...p, maxAlerts: 2 }, stories, recent, saved, official)
  assert.equal(withQuota.length, 1)
  assert.ok(people.some((s) => s.id === withQuota[0].msg.storyId))
  db.close()
})
const personalX = {
  id: 'x-_qa_author',
  name: '@_qa_author',
  group: 'twitter',
  lang: 'en',
  url: 'https://x.com/_qa_author',
  enabled: true
}
const personalPost = (n, at, text = 'Developer tooling release') =>
  `<article><a href="/_qa_author/status/213432323232323239${n}"><time datetime="${new Date(at).toISOString()}"></time></a><div data-testid="tweetText">${text}</div></article>`
const personalHooks = {
  event() {},
  version: 'test',
  fetch: async () => post(personalPost(0, Date.now() - HOUR)),
  send: async () => assert.fail('Changing priority must not send notifications'),
  convert: async () => null
}

test('personal X priority survives reopening, is local to the profile and can be removed', async () => {
  const dir = fs.mkdtempSync(path.resolve('.cache/x-priority-'))
  const file = path.join(dir, 'profile.sqlite')
  let db = new NewsStore(file, vault)
  const { id } = personalX
  const account = () => db.sources().find((s) => s.id === id)
  try {
    const svc = new NewsService(db, personalHooks)
    await svc.source('add', { group: 'twitter', url: '@_QA_Author' })
    const baseline = account().followedSince
    assert.ok(baseline)
    assert.ok(!account().xPriority)
    await assert.rejects(svc.source('priority', { id, xPriority: 'false' }))
    await assert.rejects(svc.source('priority', { id: 'x-openaidevs', xPriority: false }))
    await assert.rejects(svc.source('priority', { id: 'gemini', xPriority: true }))
    assert.ok(!account().xPriority)
    await svc.source('priority', { id, xPriority: true })
    assert.equal(svc.snapshot().sources.find((s) => s.id === id).xPriority, true)
    assert.deepEqual(db.get('recent', []), [])
    assert.deepEqual(db.logs(), [])
    svc.stop()
    db.close()
    db = new NewsStore(file, vault)
    assert.equal(account().xPriority, true)
    assert.equal(account().followedSince, baseline)
    assert.equal(account().enabled, true)
    assert.equal(db.sources().filter((s) => s.id === id).length, 1)
    const other = store()
    assert.ok(!other.sources().some((s) => s.id === id))
    other.close()
    const restored = new NewsService(db, personalHooks)
    await restored.source('priority', { id, xPriority: false })
    assert.ok(!account().xPriority)
    assert.equal(account().followedSince, baseline)
    assert.equal(account().enabled, true)
    restored.stop()
  } finally {
    db.close()
    fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
})

test('personal X priority bypasses only the ordinary cap, never the notification safeguards or identity checks', async () => {
  const db = store()
  const source = { ...personalX, xPriority: true }
  db.setSource(source)
  const [item] = twitterPosts(personalPost(1, ts - 12 * HOUR), source, ts)
  const ordinary = socialPost('AnatoliKopadze', 83, 'Another developer tooling release')
  const prefs = { ...defaults, morning: false, weekly: false, maxAlerts: 1 }
  const messages = []
  const capture = async (channel, msg) => {
    messages.push({ channel, msg })
    return 'mock'
  }
  const run = async (items, changes = {}) => {
    db.set('prefs', { ...prefs, ...changes })
    return new Notifier(db, capture).run(ts, cluster(items), official)
  }
  db.set('journal', { 'desktop|breaking|spent': { stamp: ts - 1, ok: true, attempts: 1 } })
  db.set('recent', [item.event, ordinary.event])
  await run([ordinary])
  await run([item], { quiet: true, quietFrom: '10:00', quietTo: '12:00' })
  await run([item], { breaking: false })
  await run([item], { blocked: ['developer tooling'] })
  await run([{ ...item, readAt: ts }])
  await run([{ ...item, published: ts - DAY }])
  assert.deepEqual(messages, [])
  await run([item, ordinary])
  await run([item, ordinary])
  assert.equal(messages.length, 1)
  assert.equal(messages[0].channel, 'desktop')
  assert.equal(messages[0].msg.storyId, item.id)
  assert.doesNotMatch(messages[0].msg.title, /官方/)
  assert.ok(!officialX(item.source) && !officialProduct(item))
  assert.ok(!item.reasons.some((reason) => reason.includes('官方 X')))
  assert.equal(db.logs()[0].priority, true)
  assert.equal(db.get('journal', {})['desktop|breaking|' + hash(item.event)].priority, true)
  const svc = new NewsService(db, personalHooks)
  await svc.source('priority', { id: source.id, xPriority: false })
  // An already parsed post cannot retain privileged delivery after the setting changes.
  const [next] = twitterPosts(personalPost(2, ts - 60000), source, ts)
  db.set('recent', [next.event])
  await run([next])
  assert.equal(messages.length, 1)
  await run([next], { maxAlerts: 2 })
  assert.equal(messages.length, 2)
  assert.ok(!db.logs().find((log) => log.storyId === next.id).priority)
  svc.stop()
  db.close()
})

test('personal X priority keeps delayed new posts and important replies eligible after a silent initial sync', async () => {
  const db = store()
  const now = Date.now()
  db.set('prefs', { ...defaults, quiet: false, interval: 0, morning: false, weekly: false, preference: 'zh' })
  db.set('sources', [
    ...db.sources().map((s) => ({ ...s, enabled: false })),
    { ...personalX, xPriority: true, followedSince: now - DAY }
  ])
  let timeline = personalPost(3, now - 20 * HOUR)
  const calls = []
  const svc = new NewsService(db, {
    ...personalHooks,
    fetch: async (url) => post(url.includes('/status/') ? '' : timeline),
    send: async (_, msg) => {
      calls.push(msg.items[0])
      return 'mock'
    }
  })
  const sync = async () => {
    await svc.refresh()
    await new Promise((resolve) => setImmediate(resolve))
  }
  await sync()
  assert.deepEqual(db.get('recent', []), [])
  assert.deepEqual(calls, [])
  timeline += personalPost(4, now - 12 * HOUR)
  await sync()
  timeline += personalPost(5, now - 8 * HOUR, '@qa_reader The API limit has doubled for all subscriptions.')
  await sync()
  await sync()
  assert.deepEqual(
    calls.map((s) => s.event),
    ['x:2134323232323232394', 'x:2134323232323232395']
  )
  assert.ok(calls[1].xReply)
  assert.ok(db.logs().every((log) => log.ok && log.priority))
  svc.stop()
  db.close()
})

test('the same release never makes a second alert or the morning brief when X and media arrive in either order', async () => {
  const x = {
    ...socialPost('GeminiApp', 63, 'Introducing a better reading mode for Gemini'),
    coverage: sample.event
  }
  const stories = cluster([x, sample])
  const events = new Set([x.event, sample.event])
  const p = { ...defaults, maxAlerts: 10, weekly: false, morning: true }
  const tasks = plan(ts, p, stories, events, {}, official)
  assert.deepEqual(
    tasks.map((t) => [t.msg.type, t.msg.storyId]),
    [['breaking', x.id]]
  )
  const oldAlert = { ['desktop|breaking|' + hash(sample.event)]: { ok: true, stamp: ts - 100, attempts: 1 } }
  assert.equal(plan(ts, p, stories, events, oldAlert, official).length, 0)
  const db = store()
  db.set('prefs', p)
  db.set('recent', [...events])
  const calls = []
  const notifier = new Notifier(db, async (c, msg) => {
    calls.push(msg.storyId)
    return 'mock'
  })
  await notifier.run(ts, stories, official)
  await notifier.run(ts + 60000, news, official)
  assert.deepEqual(calls, [x.id])
  assert.ok(db.get('journal', {})['desktop|included|' + hash(sample.event)]?.ok)
  db.close()
})
test('X first sync is silent, language preferences do not suppress priority, and re-enable skips the muted period', async () => {
  const db = store(),
    start = Date.now()
  const x = socialSource('claudeai')
  db.set('prefs', { ...defaults, preference: 'zh', quiet: false, morning: false, weekly: false, interval: 0 })
  db.set(
    'sources',
    db.sources().map((s) => ({ ...s, enabled: s.id === x.id }))
  )
  const html = (i, stamp) =>
    '<article><a href="/claudeai/status/213432323232323232' +
    i +
    '"><time datetime="' +
    new Date(stamp).toISOString() +
    '"></time></a><div data-testid="tweetText">An update for developer workflows ' +
    i +
    '</div></article>'
  let stream = html(0, start - 2 * HOUR)
  const calls = []
  const service = new NewsService(db, {
    event() {},
    version: 'test',
    fetch: async () => post(stream),
    send: async (c, m) => {
      calls.push(m.storyId)
      return 'mock'
    },
    convert: async () => null
  })
  const sync = async () => {
    await service.refresh()
    await new Promise((r) => setImmediate(r))
  }
  await sync()
  assert.deepEqual(calls, [])
  assert.equal(db.get('recent', []).length, 0)
  db.setSource({ ...db.sources().find((s) => s.id === x.id), followedSince: start - HOUR })
  stream += html(1, start - 30 * 60000)
  await sync()
  assert.equal(calls.length, 1)
  db.set('prefs', { ...db.prefs(), breaking: false })
  stream += html(2, start - 10 * 60000)
  await sync()
  assert.equal(calls.length, 1)
  await service.source('toggle', { id: 'gemini', enabled: true })
  await service.source('toggle', { id: x.id, enabled: false })
  await service.source('toggle', { id: x.id, enabled: true })
  db.set('prefs', { ...db.prefs(), breaking: true })
  await service.tick(start + 120000)
  assert.equal(calls.length, 1)
  db.close()
})

test('the offline GitHub catalog has verified growth windows and a usable SEO and UI library', () => {
  const library = new ProjectLibrary(storeMock(), () =>
    assert.fail('cached browsing must not make a network call')
  )
  const { projects, asOf } = library.current()
  const unique = new Set(projects.map((p) => p.repo.toLowerCase()))
  assert.equal(unique.size, projects.length)
  const recent = projects.filter(growing),
    old = projects.filter((p) => p.classic)
  assert.ok(recent.length >= 40 && old.length >= 70)
  assert.ok(old.filter((p) => p.cat.includes('SEO')).length >= 20)
  assert.ok(recent.filter((p) => p.cat.includes('UI')).length >= 10)
  assert.ok(projects.some((p) => p.repo === 'google/schema-dts' && p.tasks.SEO.includes('结构化数据')))
  for (const p of projects) {
    assert.ok(validRepo(p.repo) && p.summary && p.tip && p.cat.length)
    assert.ok(p.license && p.license !== 'NOASSERTION')
    assert.ok(p.cat.every((c) => p.tasks?.[c].length))
    assert.equal(library.url(p.repo), 'https://github.com/' + p.repo)
    if (p.classic) assert.ok(Date.parse(p.created) < Date.parse(asOf) - 179 * DAY)
    else assert.ok(growing(p))
    if (p.basis === 'snapshot') {
      assert.equal(p.measured, asOf)
      assert.equal(p.trend.length, 15)
      assert.equal(p.trend.at(-1) - p.trend[0], p.gain)
    } else if (growing(p)) {
      assert.equal(p.basis, 'new')
      assert.equal(p.gain, p.stars)
      assert.equal(p.trend, undefined)
      assert.ok(Date.parse(p.created) >= library.current().updated - 14 * DAY)
    }
  }
  for (const value of [
    'https://github.com/good/repo',
    'not/in-catalog',
    'google/..',
    'google/.',
    'google/other?repo',
    'user/a/b',
    'git@github.com:a/b',
    '../escape',
    null
  ]) {
    assert.throws(() => library.url(value))
    assert.throws(() => library.save(value, true))
  }
  assert.equal(library.current().saved.length, 0)
})
function storeMock() {
  const map = new Map()
  return {
    get: (k, d) => (map.has(k) ? structuredClone(map.get(k)) : d),
    set: (k, v) => map.set(k, structuredClone(v))
  }
}
const repoMeta = (extra = {}) => ({
  full_name: 'example/fast-ui',
  language: 'TypeScript',
  stargazers_count: 3000,
  description: 'Open-source UI components and design system with animation support',
  topics: ['ui', 'design-system'],
  license: { spdx_id: 'MIT' },
  created_at: '2026-12-08T00:00:00Z',
  pushed_at: '2026-12-14T00:00:00Z',
  fork: false,
  archived: false,
  ...extra
})
test('a large lifetime star count never substitutes for the two-week gain; no fabricated points or unlicensed projects', () => {
  const end = '2026-12-15',
    at = Date.parse(end + 'T15:12:30Z')
  const first = new Map([['example/fast-ui', 55000]])
  const last = new Map([['example/fast-ui', 56999]])
  const data = new Map([
    [shiftDay(end, -14), first],
    [end, last]
  ])
  const meta = repoMeta({ created_at: '2023-01-01T00:00:00Z', stargazers_count: 100000 })
  assert.equal(discover(meta, end, data, at), undefined)
  last.set('example/fast-ui', 57000)
  const found = discover(meta, end, data, at)
  assert.equal(found.gain, 2000)
  assert.equal(found.stars, 57000)
  assert.ok(found.cat.includes('UI'))
  assert.equal(found.trend, undefined)
  last.set('example/fast-ui', 54000)
  assert.equal(discover(meta, end, data, at), undefined)
  assert.equal(discover(meta, end, new Map(), at), undefined)
  const exact = new Date(at - 14 * DAY).toISOString()
  const created = discover(repoMeta({ created_at: exact, stargazers_count: 2000 }), end, new Map(), at)
  assert.equal(created.basis, 'new')
  assert.equal(created.gain, 2000)
  assert.equal(created.measured, end)
  for (const change of [
    { stargazers_count: 1999 },
    { created_at: new Date(at - 14 * DAY - 1).toISOString() },
    { created_at: new Date(at + 1).toISOString() },
    { archived: true },
    { fork: true },
    { disabled: true },
    { license: null },
    { license: { spdx_id: 'NOASSERTION' } },
    { private: true },
    { description: 'Limited offer on a crypto trading site' },
    { description: 'A project about sea birds', topics: [], full_name: 'example/biology-notes' }
  ]) {
    assert.equal(discover(repoMeta(change), end, new Map(), at), undefined, JSON.stringify(change))
  }
})
const testCsv = (stars) => {
  const row = (r, k, v) =>
    r +
    ',rank,' +
    k +
    ',' +
    v +
    ',12,TypeScript,https://github.com/example/' +
    k +
    ',example,0,2026,"text, quoted description"'
  return (
    'rank,item,repo_name,stars,forks,language,repo_url,username,issues,last_commit,description\r\n' +
    [row(1, 'fast-ui', stars), ...Array.from({ length: 120 }, (_, i) => row(i + 2, 'base-' + i, 1000))].join(
      '\r\n'
    )
  )
}
test('rolling project refresh deduplicates requests, survives missing snapshots and preserves fallen bookmarks', async () => {
  const db = storeMock()
  const requests = []
  const seed = new ProjectLibrary(db).current()
  const time = Date.parse(shiftDay(seed.asOf, 1) + 'T12:00:00Z')
  const end = shiftDay(seed.asOf, 1)
  let offline = false
  const fetch = async (addr) => {
    requests.push(addr)
    if (offline) throw Error('connection unavailable')
    const url = new URL(addr)
    assert.equal(url.protocol, 'https:')
    if (url.hostname === 'raw.githubusercontent.com')
      return testCsv(url.pathname.endsWith(end + '.csv') ? 61000 : 58000)
    assert.equal(url.hostname, 'api.github.com')
    assert.equal(url.pathname, '/search/repositories')
    const clause = url.searchParams.get('q')
    return JSON.stringify({
      items: clause.includes('repo:example/fast-ui') ? [repoMeta({ created_at: '2020-01-01T00:00:00Z' })] : []
    })
  }
  const lib = new ProjectLibrary(db, fetch)
  const kept = seed.projects.find((p) => p.basis === 'snapshot' && !p.classic)
  lib.save(kept.repo, true)
  lib.save(kept.repo, true)
  assert.equal(lib.current().saved.length, 1)
  const one = lib.refresh(time),
    two = lib.refresh(time + 50)
  assert.equal(one, two)
  const next = await one
  assert.equal(next.asOf, end)
  assert.equal(next.updated, time)
  assert.equal(next.projects.filter(growing).length, 1)
  assert.ok(!next.projects.some((p) => p.repo === kept.repo))
  assert.equal(next.projects.find((p) => p.repo === 'example/fast-ui').gain, 3000)
  assert.equal(next.saved[0].repo, kept.repo)
  assert.equal(lib.url(kept.repo), 'https://github.com/' + kept.repo)
  const calls = requests.length
  assert.ok(calls <= 9)
  assert.match((await lib.refresh(time + 1000)).notice, /一分钟/)
  assert.equal(requests.length, calls)
  offline = true
  const restarted = new ProjectLibrary(db, fetch)
  const stale = await restarted.refresh(time + DAY)
  assert.match(stale.notice, /保留/)
  assert.equal(stale.updated, time)
  assert.equal(stale.asOf, end)
  assert.deepEqual(stale.projects, next.projects)
  assert.deepEqual(stale.saved, next.saved)
  assert.equal(restarted.save(kept.repo, false).length, 0)
  assert.throws(() => restarted.url(kept.repo))
  assert.throws(() => parseRanking('bad snapshot'))
  assert.throws(() => parseRanking(testCsv(4000).slice(0, 200)))
})
test('shifted trend lines keep real observations and leave missing dates blank', () => {
  const p = new ProjectLibrary(storeMock()).current().projects.find((p) => p.trend && !p.classic)
  const key = p.repo.toLowerCase(),
    end = shiftDay(p.measured, 3)
  const first = p.trend[3]
  const next = measure(
    p,
    end,
    new Map([
      [shiftDay(end, -14), new Map([[key, first]])],
      [end, new Map([[key, p.stars + 7000]])]
    ]),
    Date.parse(end)
  )
  assert.equal(next.gain, p.stars + 7000 - first)
  assert.deepEqual(next.trend.slice(0, 12), p.trend.slice(3))
  assert.deepEqual(next.trend.slice(12), [null, null, p.stars + 7000])
  assert.ok(!measure(p, end, new Map(), Date.parse(end)).trend)
})

const longStory = {
  ...sample,
  id: 'test-body',
  event: 'test-body',
  source: 'mtp',
  lang: 'en',
  title: 'Reading about inference on the desktop',
  summary: 'Do not translate just this excerpt.'
}
const bodyDoc = {
  kind: 'page',
  blocks: [
    { type: 'heading', text: 'The first section' },
    { type: 'item', text: '1. The first section' },
    { type: 'quote', text: 'Keep the quote with the surrounding evidence.' },
    { type: 'table', text: 'Provider | Cost per task | Task time\nExample Cloud | $0.71 | 15 ms' },
    { type: 'code', text: 'console.log("do not translate code")' },
    { type: 'image', src: 'https://example.org/media/asset.jpg', text: 'Artwork' },
    { type: 'p', text: '中文段落保持不变。' },
    { type: 'p', text: 'Please read the original document at https://example.org/post?q=5' },
    ...Array.from({ length: 160 }, (_, i) => ({
      type: 'p',
      text:
        'This paragraph covers an important point about the cloud and reliability at the given date ' +
        i +
        '.'
    })),
    { type: 'p', text: 'The final paragraph should still be translated.' }
  ]
}
const mockFields = (fields, label = '译文') =>
  Object.fromEntries(
    Object.entries(fields).map(([id, text]) => [id, label + ' ' + (text.match(/⟦T\d+⟧/g) || []).join(' ')])
  )
test('full-text plan spans the entire article and protects links, price cells, code and product versions', () => {
  const source = JSON.stringify(bodyDoc)
  assert.ok(source.length > 15000)
  const plan = planBody(longStory, bodyDoc)
  assert.ok(plan.units.includes(bodyDoc.blocks.at(-1).text))
  assert.ok(!plan.units.join(' ').includes('do not translate code'))
  assert.equal(plan.units.filter((s) => s === 'The first section').length, 1)
  const recorded = present(plan, {
    provider: 'api',
    model: 'demo',
    translated: plan.units.map((s, i) => '译段' + i)
  })
  assert.equal(recorded.texts.length, bodyDoc.blocks.length)
  assert.equal(recorded.texts[1], '1. ' + recorded.texts[0])
  assert.ok(recorded.texts[3].includes('Example Cloud | $0.71 | 15 ms'))
  assert.deepEqual(recorded.texts.slice(4, 7), [null, null, null])
  assert.equal(recorded.done, recorded.total)
  assert.ok(recorded.texts.at(-1).startsWith('译段'))
  assert.equal(JSON.stringify(bodyDoc), source)
  const masked = maskProse('A run of DeepSeek V4.1 Flash cost $0.005 on https://example.org/x', false)
  const restored = masked.restore('在 ⟦T2⟧ 上运行 ⟦T0⟧ 的成本为 ⟦T1⟧')
  assert.equal(restored, '在 https://example.org/x 上运行 DeepSeek V4.1 Flash 的成本为 $0.005')
  assert.equal(masked.restore('随意改写了 500 个价格'), undefined)
  assert.equal(masked.restore('重复 ⟦T0⟧ ⟦T0⟧ ⟦T2⟧'), undefined)
  assert.equal(masked.restore('加入额外数字 2 ⟦T1⟧ ⟦T0⟧ ⟦T2⟧'), undefined)
  assert.equal(masked.restore('添加链接 https://x.invalid ⟦T1⟧ ⟦T0⟧ ⟦T2⟧'), undefined)
})
test('API full text uses the selected endpoint and model, no background requests, persists and resumes on the next launch', async () => {
  const db = store()
  db.ingest([longStory])
  db.setArticle(longStory.id, bodyDoc)
  db.setLanguage(longStory.id, '原来的标题', '原来的摘要', 'ai', undefined, 'a')
  const p = { ...defaults, aiUrl: 'https://model.example.org/v1/chat/completions', aiModel: 'reader-demo' }
  db.configure({ prefs: p, keys: { ai: 'qa-private-key' } })
  const calls = []
  let urlSeen = '',
    secretSeen = ''
  const fetch = async (url, opts) => {
    urlSeen = url
    secretSeen = opts.headers.Authorization
    const config = JSON.parse(opts.body)
    const data = JSON.parse(config.messages[1].content)
    calls.push([opts.redirects, config.model, data, opts.signal instanceof AbortSignal])
    return post({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(mockFields(data)) } }]
    })
  }
  let ft = new FullText(db, { fetch })
  const first = ft.attach(longStory.id, bodyDoc).full
  assert.equal(calls.length, 0)
  assert.ok(first.total > 160)
  const next = () => ft.step(longStory.id, first.revision, 'api')
  const [a, b] = await Promise.all([next(), next()])
  assert.equal(a.done, b.done)
  assert.equal(calls.length, 1)
  assert.equal(urlSeen, p.aiUrl)
  assert.equal(secretSeen, 'Bearer ' + 'qa-private-key')
  assert.ok(a.done > 0 && a.done < first.total)
  ft.stop()
  ft = new FullText(db, { fetch })
  const prior = ft.attach(longStory.id, db.article(longStory.id)).full
  assert.equal(prior.done, a.done)
  let current = prior
  while (current.done < current.total) current = await next()
  assert.ok(current.texts.at(-1).startsWith('译文'))
  assert.ok(current.texts[7].includes('https://example.org/post?q=5'))
  assert.equal(current.texts[4], null)
  const count = calls.length
  assert.ok(count >= 4)
  assert.ok(
    calls.every(
      ([redirects, model, fields, abort]) =>
        redirects === 0 && model === p.aiModel && Object.keys(fields).length <= 46 && abort
    )
  )
  assert.equal(calls.flatMap((c) => Object.values(c[2])).length, first.total)
  assert.doesNotMatch(
    JSON.stringify(calls),
    /qa-private-key|do not translate code|do not translate just|asset\.jpg/i
  )
  assert.equal((await next()).done, first.total)
  assert.equal(calls.length, count)
  assert.deepEqual(db.article(longStory.id), bodyDoc)
  assert.equal(db.story(longStory.id).synopsis, '原来的摘要')
  const changed = ft.attach(longStory.id, { ...bodyDoc, blocks: bodyDoc.blocks.slice(1) })
  assert.equal(changed.full.done, 0)
  await assert.rejects(next(), /更新/)
  await assert.rejects(ft.step(longStory.id, changed.full.revision, 'codex'), /选择翻译服务/)
  ft.stop()
  db.close()
})
test('Codex returns whole fields, honors the selected model, and cancellation rejects late results without cross-writing', async () => {
  const db = store()
  db.ingest([longStory])
  const p = { ...defaults, aiProvider: 'codex', codexModel: 'qa-body-alpha' }
  db.configure({ prefs: p })
  const doc = { kind: 'page', blocks: [{ type: 'p', text: 'The team is testing the new desktop reader.' }] }
  const calls = []
  let complete
  const ft = new FullText(db, {
    codex: {
      translateFields: (model, payload, keys, signal) =>
        new Promise((resolve) => {
          calls.push({ model, payload, keys, signal })
          complete = () => resolve({ p0: '桌面端推理', p1: '团队正在测试新款桌面阅读器。' })
        })
    }
  })
  const source = ft.attach(longStory.id, doc).full
  const run = () => ft.step(longStory.id, source.revision, 'codex')
  const first = run()
  assert.equal(calls[0].model, 'qa-body-alpha')
  assert.match(calls[0].payload, /The team is testing/)
  assert.deepEqual(calls[0].keys, ['p0', 'p1'])
  ft.pause(longStory.id)
  assert.ok(calls[0].signal.aborted)
  complete()
  await assert.rejects(first, /暂停/)
  assert.equal(ft.attach(longStory.id, doc).full.done, 0)
  const stale = run()
  db.configure({ prefs: { ...p, codexModel: 'qa-body-beta' } })
  complete()
  await assert.rejects(stale, /配置已更改/)
  const fresh = run()
  complete()
  const translated = await fresh
  assert.equal(translated.model, 'qa-body-beta')
  assert.equal(translated.done, 2)
  assert.equal(translated.texts[0], '团队正在测试新款桌面阅读器。')
  assert.equal(ft.attach(longStory.id, doc).full.provider, 'codex')
  assert.equal(db.story(longStory.id).translationKind, undefined)
  ft.stop()
  db.close()
})
test('a rejected API token never becomes an article translation or an automatic retry loop', async () => {
  const db = store()
  db.ingest([longStory])
  db.configure({ prefs: defaults, keys: { ai: 'qa-model-private' } })
  let requests = 0
  const svc = languageService(db, async () => {
    requests++
    throw Error('HTTP 401 · qa-model-private')
  })
  const ft = svc.full
  const doc = { kind: 'page', blocks: [{ type: 'p', text: 'The current version works offline.' }] }
  const original = ft.attach(longStory.id, doc).full
  const step = () => ft.step(longStory.id, original.revision, 'api')
  await assert.rejects(step(), (e) => /401/.test(e.message) && !/qa-model-private/.test(e.message))
  await assert.rejects(step(), /401/)
  assert.equal(requests, 1)
  assert.equal(svc.snapshot().modelCheck.status, 'auth')
  assert.equal(ft.attach(longStory.id, doc).full.done, 0)
  const local = await ft.step(longStory.id, original.revision, 'local')
  assert.equal(local.provider, 'local')
  assert.equal(local.total, local.done)
  assert.equal(requests, 1)
  svc.stop()
  db.close()
})
test('malformed translation batches fail closed and do not overwrite valid prior text', async () => {
  const db = store()
  db.ingest([longStory])
  db.configure({ prefs: defaults, keys: { ai: 'qa-model-private' } })
  const bad = [{ p0: '只有一个题目' }, { p0: '错误 123', p1: '错误 456' }, { p0: '标题', p2: '不匹配的键' }]
  const ft = new FullText(db, {
    fetch: async () =>
      post({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(bad.shift()) } }] })
  })
  const doc = { kind: 'feed', blocks: [{ type: 'p', text: 'The standard plan costs $12.' }] }
  const source = ft.attach(longStory.id, doc).full
  for (let i = 0; i < 3; i++) {
    await assert.rejects(ft.step(longStory.id, source.revision, 'api'), /格式不完整/)
    assert.equal(ft.attach(longStory.id, doc).full.done, 0)
  }
  ft.stop()
  db.close()
})
test('technical translation retains identifiers, order, Chinese paragraphs and every input sentence without excerpt selection', async () => {
  const seen = []
  const translator = async (input) => {
    seen.push(...input)
    return input.map((s) => '这是一句中文。' + (s.match(/XYZ|ABC|DEF|KLM/g) || []).join(' '))
  }
  const text = [
    'A little one.',
    'Second test.',
    'Third text.',
    'Already visible.',
    'Finally this sentence.',
    'Read more at https://example.org/a.',
    'Kimi K3.1 Pro and DeepSeek V4.1 Flash at a glance',
    'Input / 1M'
  ]
  const out = await localBody(text, translator, new AbortController().signal)
  assert.equal(out.length, text.length)
  assert.ok(seen.some((s) => s.includes('Finally')))
  assert.ok(out.at(-3).includes('https://example.org/a.'))
  assert.match(out.at(-2), /Kimi K3.1 Pro.*DeepSeek V4.1 Flash.*概览/)
  assert.equal(out.at(-1), '输入 / 1M')
  const p = planBody(
    { ...longStory, title: '中文标题' },
    {
      kind: 'page',
      blocks: [
        { type: 'p', text: '这是中文原文。' },
        { type: 'code', text: 'return execute()' }
      ]
    }
  )
  assert.equal(p.units.length, 0)
})

test('full-text translation protects embedded literals, very long links, metrics and unhandled sentences', () => {
  const longUrl = 'https://example.org/a/' + 'abc'.repeat(480) + '/原文'
  const rows = [
    'This is the first part ' + longUrl + ' with explanations after the link.',
    'The next section covers the new search feature.',
    '0.55 ms | 70 kWh | 0.2 s | 22:10 | $12.11 | 100 Mbps | 40 MHz'
  ]
  const plan = planBody(
    { ...longStory, title: '标题' },
    { kind: 'page', blocks: rows.map((text, i) => ({ type: i === 2 ? 'table' : 'p', text })) }
  )
  assert.equal(plan.units.length, 3)
  assert.ok(plan.units.every((s) => s.length < 950 && !s.includes('abc')))
  const view = present(plan, {
    provider: 'local',
    model: 'OPUS-MT',
    translated: ['第一部分', '链接后的说明', rows[1]]
  })
  assert.equal(view.texts[0], '第一部分 ' + longUrl + ' 链接后的说明')
  assert.equal(view.texts[2], null)
  assert.equal(view.done, view.total)
  assert.ok(view.issue.includes('1 处'))
  const tech = maskProse(
    'The new model costs $0.50. Refer to https://example.net/搜索APIv4 or `get中文Text()` for usage details.',
    false
  )
  assert.ok(tech.hints.includes('金额') && tech.hints.includes('网址') && tech.hints.includes('代码'))
  assert.doesNotMatch(tech.hints, /https|example|搜索|0\.50/)
  assert.equal(
    tech.restore('新模型定价为 ⟦T0⟧。请参阅 ⟦T1⟧ 和 ⟦T2⟧。'),
    '新模型定价为 $0.50。请参阅 https://example.net/搜索APIv4 和 `get中文Text()`。'
  )
})

test('incomplete fields with a valid sibling are filled locally, unrelated response keys cannot be committed', async () => {
  const db = store()
  db.ingest([longStory])
  db.configure({ prefs: defaults, keys: { ai: 'qa-model-private' } })
  const replies = [
    { p0: '推理入门', bad: '其他' },
    { p0: '推理入门', p1: '价格 999 不是原价' }
  ]
  const ft = new FullText(db, {
    fetch: async () =>
      post({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(replies.shift()) } }] }),
    translateLocal: async (lines) => lines.map((line) => '译文 ' + (line.match(/X\d+/g) || []).join(' '))
  })
  const article = { kind: 'page', blocks: [{ type: 'p', text: 'The price is $1.50.' }] }
  const rev = ft.attach(longStory.id, article).full.revision
  await assert.rejects(ft.step(longStory.id, rev, 'api'), /格式不完整/)
  assert.equal(ft.attach(longStory.id, article).full.done, 0)
  const answer = await ft.step(longStory.id, rev, 'api')
  assert.equal(answer.title, '推理入门')
  assert.equal(answer.assisted, 1)
  assert.match(answer.texts[0], /\$1\.50/)
  assert.doesNotMatch(answer.texts[0], /999/)
  assert.equal(ft.attach(longStory.id, article).full.assisted, 1)
  ft.stop()
  db.close()
})

test('cached translations preserve work from another engine and do not modify original or saved state', async () => {
  const db = store()
  db.ingest([longStory])
  db.mark([longStory.id], 'savedAt', true)
  db.configure({ prefs: defaults, keys: { ai: 'qa-model-private' } })
  const ft = new FullText(db, {
    fetch: async () =>
      post({ choices: [{ message: { content: JSON.stringify({ p0: '标题', p1: '在线中文正文。' }) } }] }),
    translateLocal: async (lines) => lines.map(() => '离线中文译文。')
  })
  const article = {
    kind: 'page',
    blocks: [{ type: 'p', text: 'The desktop application can translate long documents.' }]
  }
  const rev = ft.attach(longStory.id, article).full.revision
  const local = await ft.step(longStory.id, rev, 'local')
  const cloud = await ft.step(longStory.id, rev, 'api')
  assert.ok(local.model !== cloud.model)
  assert.equal(ft.attach(longStory.id, article).full.texts[0], '在线中文正文。')
  const prior = await ft.step(longStory.id, rev, 'local')
  assert.deepEqual(local, prior)
  assert.ok(db.story(longStory.id).savedAt)
  assert.equal(db.story(longStory.id).title, longStory.title)
  assert.equal(ft.attach(longStory.id, { kind: 'page', blocks: [] }).full, undefined)
  ft.stop()
  db.close()
})

test('long articles pass through Codex CLI schemas in full, preserve every placeholder and skip code', async () => {
  // A captured public article can be replayed locally. No real CLI, account or network request is used.
  const { story, doc } =
    process.env.TIDE_REPLAY_LONG_ARTICLE === '1'
      ? JSON.parse(fs.readFileSync('.cache/article-20k.json', 'utf8'))
      : { story: longStory, doc: bodyDoc }
  const model = 'qa-article',
    batches = [],
    dirs = []
  const plan = planBody(story, doc)
  const expected = plan.units.map((t) => maskProse(t, false).input)
  const db = store()
  db.ingest([story])
  db.setArticle(story.id, doc)
  db.configure({ prefs: { ...defaults, aiProvider: 'codex', codexModel: model } })
  const cli = new CodexCli(
    async (_, args, opts) => {
      const cmd = args.slice(0, 2).join(' ')
      const success = (out) => ({ code: 0, out, err: '' })
      if (args[0] === '--version') return success('codex-cli 0.167.2')
      if (cmd === 'login status') return success('Logged in using ChatGPT')
      if (cmd === 'exec --help')
        return success('--json --output-schema --ephemeral --ignore-user-config --sandbox')
      if (cmd === 'debug models') return success(JSON.stringify({ models: [{ slug: model }] }))
      assert.equal(args[0], 'exec')
      assert.equal(args[args.indexOf('--model') + 1], model)
      assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only')
      assert.equal(args.at(-1), '-')
      assert.equal(opts.timeout, 120000)
      assert.ok(!opts.signal.aborted)
      const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8'))
      dirs.push(opts.cwd)
      const line = opts.input.split('\n').at(-1)
      const fields = JSON.parse(line)
      const ids = Object.keys(fields)
      assert.ok(ids.length > 0 && ids.length <= 46)
      assert.deepEqual(schema.required, ids)
      assert.deepEqual(Object.keys(schema.properties), ids)
      assert.ok(ids.every((k) => schema.properties[k].type === 'string'))
      assert.equal(schema.additionalProperties, false)
      const values = Object.values(fields)
      batches.push(values)
      const reply = Object.fromEntries(
        Object.entries(fields).map(([k, v]) => {
          const filler = '测试译文。'.repeat(Math.ceil(v.length / 36))
          const tags = (v.match(/⟦T\d+⟧/g) || []).join(' ')
          return [k, filler + ' ' + tags]
        })
      )
      return cliRaw(reply)
    },
    async () => '/stub',
    async () => [{ id: model, label: model }]
  )
  const svc = new FullText(db, { codex: cli })
  try {
    let current = svc.attach(story.id, doc).full
    for (let n = 0; current.done < current.total && n < 40; n++) {
      const next = await svc.step(story.id, current.revision, 'codex')
      assert.ok(next.done > current.done)
      current = next
    }
    assert.equal(current.done, current.total)
    assert.equal(current.total, plan.units.length)
    assert.ok(batches.length >= 4)
    assert.deepEqual(batches.flat(), expected)
    assert.equal(current.issue, undefined)
    assert.equal(current.assisted, undefined)
    assert.ok(current.texts.at(-1).includes('测试译文'))
    for (const [n, b] of doc.blocks.entries()) {
      if (b.type === 'code' || b.type === 'image') assert.equal(current.texts[n], null)
      if (b.type === 'table')
        assert.deepEqual(
          (current.texts[n] || b.text).split('\n').map((row) => row.split('|').length),
          b.text.split('\n').map((row) => row.split('|').length)
        )
    }
    assert.deepEqual(db.article(story.id).blocks, doc.blocks)
    assert.ok(dirs.every((d) => !fs.existsSync(d)))
    const count = batches.length
    await svc.step(story.id, current.revision, 'codex')
    assert.equal(batches.length, count)
    if (process.env.TIDE_REPLAY_LONG_ARTICLE === '1')
      console.log(
        'Replayed public document through mock CLI. Batches',
        batches.map((b) => b.length),
        'total',
        current.total
      )
  } finally {
    svc.stop()
    cli.stop()
    db.close()
  }
})

test('排版偏好迁移已有字号，校验本机字体和数值边界', () => {
  const legacy = preferences({ font: 'large', typeface: 'system' })
  assert.deepEqual(
    [legacy.chineseFont, legacy.latinFont, legacy.uiSize, legacy.newsSize, legacy.readerSize],
    ['system', 'system', 14, 18, 20]
  )
  const fallback = preferences({
    chineseFont: '字体",url(https://invalid.test)',
    latinFont: 'a; width:0',
    uiSize: NaN,
    readerSize: Infinity,
    newsSize: '21'
  })
  assert.deepEqual(fallback, preferences({}))
  const bounds = preferences({
    chineseFont: '霞鹜文楷',
    latinFont: 'Calibri Light',
    uiSize: 99,
    readerSize: -12,
    newsSize: 19.7
  })
  assert.deepEqual(
    [bounds.chineseFont, bounds.latinFont, bounds.uiSize, bounds.newsSize, bounds.readerSize],
    ['霞鹜文楷', 'Calibri Light', 17, 20, 14]
  )
  const db = new NewsStore(':memory:', { encrypt: () => '', decrypt: () => '' })
  try {
    db.set('prefs', { font: 'large', motion: false })
    db.configure({ prefs: { latinFont: 'Georgia' } })
    db.configure({ prefs: { uiSize: 15 } })
    db.configure({ prefs: { newsSize: 16 } })
    const current = db.prefs()
    assert.deepEqual(
      [current.latinFont, current.uiSize, current.newsSize, current.readerSize, current.motion],
      ['Georgia', 15, 16, 20, false]
    )
  } finally {
    db.close()
  }
})

test('Reddit migration preserves disabled sources and clears validators and old RSS cooldowns', () => {
  const db = store()
  try {
    const old = builtins
      .filter((s) => s.id.startsWith('reddit-'))
      .map((s) => ({
        ...s,
        enabled: s.id === 'reddit-llama',
        url: 'https://www.reddit.com/r/' + (s.id === 'reddit-llama' ? 'LocalLLaMA' : 'ClaudeAI') + '/.rss',
        lastCheck: Date.now(),
        error: 'HTTP 429',
        etag: 'old',
        modified: 'yesterday'
      }))
    db.set('sources', old)
    const updated = db.sources().filter((s) => s.id.startsWith('reddit-'))
    assert.deepEqual(
      updated.map((s) => s.enabled),
      [true, false]
    )
    for (const s of updated) {
      assert.equal(new URL(s.url).hostname, 'hn.algolia.com')
      assert.match(s.name, /HN 收录/)
      assert.ok(!s.lastCheck && !s.error && !s.etag && !s.modified)
    }
  } finally {
    db.close()
  }
})

test('HN submissions only link the exact Reddit community and use collection time', () => {
  const source = builtins.find((s) => s.id === 'reddit-llama')
  const url = 'https://www.reddit.com/r/LocalLLaMA/comments/abc123/demo/'
  const hit = { url, title: 'AI model release', created_at: new Date(ts - HOUR).toISOString() }
  const wrong = [
    { ...hit, url: url.replace('LocalLLaMA', 'ClaudeAI') },
    { ...hit, url: url.replace('reddit.com', 'reddit.com.example.org') },
    { ...hit, url: url + 'comment123/' },
    { ...hit, created_at: 'invalid' },
    { ...hit, created_at: new Date(ts - 46 * DAY).toISOString() }
  ]
  const parse = (hits) => parseFeed(JSON.stringify({ hits }), source, ts)
  const share = 'https://www.reddit.com/r/LocalLLaMA/s/AbC456'
  const rows = parse([...wrong, hit, { ...hit, url: url + '?utm_source=test' }, { ...hit, url: share }])
  assert.deepEqual(
    rows.map((s) => s.url),
    [url, share]
  )
  assert.equal(rows[0].published, ts - HOUR)
  assert.equal(rows[0].precision, 'unknown')
  assert.throws(() => parse(wrong), /HN/)
  assert.throws(() => parseFeed('<html>blocked</html>', source, ts), /HN/)
})

test('GeekPark falls back on 403 only, validates indexed links and never shares conditional headers', async () => {
  const db = store()
  const direct = builtins.find((s) => s.id === 'geek')
  db.set(
    'sources',
    builtins.map((s) => ({ ...s, enabled: s.id === 'geek', etag: 'direct-tag' }))
  )
  const link = 'https://news.google.com/rss/articles/AbC-18?oc=5'
  const item = (url, site) =>
    '<item><title>AI 模型发布 - 极客公园</title><link>' +
    url +
    '</link><source url="' +
    site +
    '">极客公园</source><pubDate>' +
    new Date().toUTCString() +
    '</pubDate></item>'
  const publisher = 'https://www.geekpark.net'
  const index =
    '<rss><channel>' +
    item(link, publisher) +
    item(link.replace('18', '19'), publisher + '.example.org') +
    item('https://example.org/fake', publisher) +
    '</channel></rss>'
  const calls = []
  let failure = 403
  const service = new NewsService(db, {
    version: 'qa',
    event() {},
    send: async () => '',
    convert: async () => null,
    fetch: async (url, opts) => {
      calls.push([url, opts.headers])
      if (url === direct.url) throw Error('HTTP ' + failure)
      return { ...post(index), etag: 'other-tag' }
    }
  })
  try {
    const result = await service.refresh()
    assert.equal(result.failed, 0)
    assert.equal(result.added, 1)
    assert.equal(calls[0][1]['If-None-Match'], 'direct-tag')
    assert.equal(new URL(calls[1][0]).hostname, 'news.google.com')
    assert.equal(calls[1][1], undefined)
    assert.equal(db.sources().find((s) => s.id === 'geek').etag, 'direct-tag')
    const [story] = db.entries()
    assert.equal(story.url, link)
    assert.equal(story.title, 'AI 模型发布')
    assert.match(story.sourceName, /Google 新闻/)
    failure = 429
    assert.equal((await service.refresh()).failed, 1)
    assert.equal(calls.length, 3)
    assert.equal(db.entries().length, 1)
  } finally {
    service.stop()
    db.close()
  }
})

test('X index respects disabled settings, preserves first-sync history and never reports a cache hit as a new sync', async () => {
  const db = store()
  const x = db.sources().find((s) => s.id === 'x-thsottiaux')
  db.set(
    'sources',
    db.sources().map((s) => ({ ...s, enabled: s.id === x.id }))
  )
  db.configure({ prefs: { xPublicIndex: false, weekly: false, morning: false, breaking: false } })
  const time = Date.now() - 5000
  const id = String(BigInt(time - 1288834974657) << 22n)
  const url = x.url + '/status/' + id
  const rss =
    '<rss><channel><title>Tibo / @thsottiaux</title><item><dc:creator>@thsottiaux</dc:creator><title>ignored</title><link>https://shitter.privacy2026.st/thsottiaux/status/' +
    id +
    '#m</link><pubDate>' +
    new Date(time).toUTCString() +
    '</pubDate></item></channel></rss>'
  const embed = {
    url,
    author_url: x.url,
    html:
      '<blockquote class="twitter-tweet"><p>Example public post</p><a href="' +
      url +
      '">date</a></blockquote>'
  }
  let indexed = 0
  const svc = new NewsService(db, {
    version: 'qa',
    event() {},
    convert: async () => null,
    send: async () => assert.fail('unexpected alert'),
    fetch: async (url) => {
      if (url === x.url) return post('<title>X</title><script></script>')
      indexed++
      return post(url.includes('/rss') ? rss : embed)
    }
  })
  try {
    assert.equal((await svc.refresh()).failed, 1)
    assert.equal(indexed, 0)
    db.configure({ prefs: { xPublicIndex: true } })
    assert.equal((await svc.refresh()).added, 1)
    assert.equal(indexed, 2)
    const saved = db.sources().find((s) => s.id === x.id)
    assert.ok(saved.xIndexAt && saved.lastSuccess && !saved.error)
    assert.equal(db.get('recent', []).length, 0)
    const row = db.entries()[0]
    db.mark([row.id], 'savedAt', true)
    const stamp = db.get('lastSync', 0)
    const next = await svc.refresh()
    assert.equal(next.cached, 1)
    assert.equal(next.added, 0)
    assert.equal(db.get('lastSync', 0), stamp)
    assert.equal(db.sources().find((s) => s.id === x.id).lastSuccess, saved.lastSuccess)
    db.setSource({ ...saved, xIndexAt: Date.now() - 41 * 60000 })
    assert.equal((await svc.refresh()).added, 0)
    assert.equal(indexed, 3)
    assert.ok(db.story(row.id).savedAt)
  } finally {
    svc.stop()
    db.close()
  }
})
