import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bundled } from './lib.mjs'

const { request, twitterPosts, twitterFeed } = await bundled(
  "export * from './src/domain/twitter'; export * from './src/rules/http';",
  'twitter'
)
const source = {
  id: 'x-thsottiaux',
  group: 'twitter',
  name: 'Tibo',
  url: 'https://x.com/thsottiaux',
  lang: 'en',
  enabled: true
}
const now = Date.parse('2026-12-15T03:00:00Z')
const id = '2132579380165849579'
const post = (owner, number, body, tail = '', time = '') =>
  '<article><a href="/' +
  owner +
  '">@' +
  owner +
  '</a><a href="/' +
  owner +
  '/status/' +
  number +
  '">' +
  time +
  '</a><div lang="en">' +
  body +
  '</div>' +
  tail +
  '</article>'

test('public X profile uses original author, only top-level posts, and exact post identity', () => {
  const quote = post('other', '2132540349994438860', 'Quote body')
  const entry = post(
    'thsottiaux',
    id,
    'Alpha &amp; Beta<br>Second line<script>skip me</script>',
    '<div data-slot="embedded-tweet-frame">' + quote + '</div>'
  )
  const page =
    entry +
    quote +
    entry +
    post('thsottiaux', '2132541970656772548', '@other ignored reply') +
    post('thsottiaux', '2132542840286879982', '回复内容', '<div data-testid="replyIndicator">reply</div>') +
    post(
      'thsottiaux',
      '2132557034906361913',
      'repost',
      '<span data-testid="socialContext">Tibo reposted</span>'
    ) +
    post('THSOTTIAUX', '2132540349994438860', '这是一个中文帖') +
    post('thsottiaux', '2106610099720720811', 'Ancient pinned post')
  const records = twitterPosts(page, source, now)
  assert.equal(records.length, 2)
  assert.equal(records[0].event, 'x:' + id)
  assert.equal(records[0].url, 'https://x.com/thsottiaux/status/' + id)
  assert.equal(records[0].published, Date.parse('2026-12-14T20:52:00.297Z'))
  assert.equal(records[0].sourceName, source.name)
  assert.equal(records[0].title, 'Alpha & Beta')
  assert.equal(records[0].summary, 'Alpha & Beta\nSecond line')
  assert.equal(records[1].lang, 'zh')
  assert.equal(records[1].title, records[1].summary)
  assert.equal(records[0].id, twitterPosts(entry, source, now + 50000)[0].id)
})

test('dynamic X accounts use only their own public profile and respect explicit dates', async () => {
  const profile = { ...source, id: 'x-ada', name: 'Ada', url: 'https://x.com/Ada/' }
  const created = '2026-12-14T20:40:04Z'
  const data = Buffer.from(
    post('ada', id, 'Project update', '', '<time datetime="' + created + '">2h</time>')
  )
  const [item] = await twitterFeed(
    profile,
    async (url, options) => {
      assert.equal(url, 'https://x.com/ada')
      assert.equal(options.redirects, 0)
      assert.equal(options.headers, undefined)
      return { data }
    },
    now
  )
  assert.equal(item.published, Date.parse(created))
  assert.equal(item.url, 'https://x.com/ada/status/' + id)
  assert.equal(item.source, profile.id)
  assert.ok(item.tags.includes('@ada'))
})

test('X sync fails visibly for inaccessible or stale pages and never retries after a limit', async () => {
  for (const url of [
    'https://example.org/a',
    'https://x.com/@someone',
    'https://x.com/name?key=foo',
    'https://x.com/../../a'
  ]) {
    await assert.rejects(
      twitterFeed({ ...source, url }, async () => assert.fail('unexpected request')),
      /账号/
    )
  }
  assert.throws(() => twitterPosts('<body>Sign in</body>', source, now), /X 未提供/)
  assert.throws(() => twitterPosts(post('other', id, 'someone else'), source, now), /X 未提供/)
  assert.throws(() => twitterPosts(post('thsottiaux', '2106610099720720811', 'old'), source, now), /近 45 天/)
  let count = 0
  await assert.rejects(
    twitterFeed(source, async () => {
      count++
      throw Error('HTTP 429')
    }),
    /429/
  )
  assert.equal(count, 1)
})

if (process.argv.includes('--live'))
  test('public X posts for @thsottiaux are readable', async () => {
    const posts = await twitterFeed(source, request)
    assert.ok(posts.length)
    assert.ok(posts.every((p) => p.url.startsWith(source.url + '/status/') && p.title && p.summary))
    assert.equal(new Set(posts.map((p) => p.event)).size, posts.length)
    console.log(
      'Public X posts',
      posts.length,
      'Latest',
      posts[0].url,
      new Date(posts[0].published).toISOString()
    )
  })
