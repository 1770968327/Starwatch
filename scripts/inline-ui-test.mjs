import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { session, profile, resize } from './webview-test.mjs'
import { bundled } from './lib.mjs'
const { NewsStore, defaults, sections } = await bundled(
  ['domain/store', 'shared/daily', 'shared/model'].map((n) => "export * from './src/" + n + "'").join(';'),
  'inline-exe'
)
fs.mkdirSync(profile, { recursive: true })
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
db.set('prefs', { ...defaults, motion: false, newsFilter: 'all', interval: 0 })
const at = Date.now()
const post = 'At 4pm PST today, something was pressed. It takes 10-15 minutes for the world to notice.'
const reply = 'Artificial intelligence is changing how people write software.'
const lines = [post, reply, '测试中文原文。', 'A new product is coming soon.']
const xOnly = process.argv.includes('--x-only')
if (xOnly) {
  lines.push(
    'The holidays are putting our servers to the test.',
    'People can now build and share their own tools.',
    'The research team is working on a new model.',
    'We are going to release a new version next week.',
    'Our new application is now available for everyone.',
    'Thank you for your feedback.',
    'We have made the model faster and more reliable.',
    'The meeting starts at 4pm PST.',
    'The first public release is available today.',
    'You can now use this tool to edit your photos.',
    'Our team fixed a problem with the service.',
    'We have published the code and documentation.',
    'The system can now process longer documents.',
    'The new features are available to all users.',
    'OpenAI released a new model today.',
    'The latest update includes several bug fixes.',
    'The service is back online.',
    'A new chapter begins today.',
    'The full report will be published tomorrow.'
  )
}
for (const [i, summary] of lines.entries()) {
  const id = 'inline-' + i
  db.ingest([
    {
      id,
      event: 'x:' + id,
      source: 'x-thsottiaux',
      sourceName: 'Tibo @thsottiaux',
      title: summary,
      summary,
      score: 92,
      lang: i === 2 ? 'zh' : 'en',
      published: at - i * 60000,
      readAt: 0,
      savedAt: 0,
      reasons: [],
      tags: [],
      topic: '产品应用',
      url: 'https://x.com/thsottiaux/status/10000000000000000' + i,
      ...(i === 1 ? { xReply: { to: 'reader', context: 'What is changing?' } } : {})
    }
  ])
}
db.setLanguage('inline-3', '已有中文摘要', '保留已有内容', 'codex')
db.set('daily.issue', {
  at,
  cards: [
    {
      id: 'inline-0',
      title: '测试简报',
      body: '保留简报中的中文正文。',
      original: post,
      section: sections[0],
      evidence: '内部人员透露',
      mark: ''
    }
  ],
  model: 'test'
})
db.close()
const started = performance.now()
const { page, stop } = await session()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
try {
  await resize(page, 1180, 780)
  const row = (i) => page.locator('[data-story="inline-' + i + '"]')
  await row(0).waitFor()
  const usage = () => page.evaluate(async () => (await window.tide.usageToday()).totals)
  const before = await usage()
  assert.equal(await row(2).locator('.inline-translation').count(), 0)
  async function show(parent) {
    const trigger = parent.locator('.inline-translation button')
    await trigger.click()
    await parent
      .locator('.inline-result, .inline-translation [role=status]:not(:empty)')
      .first()
      .waitFor({ timeout: 30000 })
    assert.equal(await trigger.innerText(), '收起译文', await parent.innerText())
    const value = await parent.locator('.inline-result').innerText()
    assert.match(value, /[\u3400-\u9fff]/)
    return value
  }
  const original = (i) => row(i).getByRole('button', { name: '查看原文', exact: true })
  await original(0).waitFor({ timeout: 30000 })
  const first = performance.now() - started
  const value = await row(0).locator('.tweet-body').innerText()
  console.log('Post:', value)
  assert.match(value, /4.*。.*10.*15/)
  assert.match(await row(0).innerText(), /测试简报/)
  await original(0).click()
  assert.equal(await row(0).locator('.tweet-body').innerText(), post)
  await row(0).getByText('查看译文').click()
  assert.equal(await row(0).locator('.tweet-body').innerText(), value)
  await original(3).waitFor({ timeout: 30000 })
  assert.match(await row(3).innerText(), /已有中文摘要/)
  if (xOnly) {
    assert.equal(await page.locator('.view-twitter .story').count(), 22)
    assert.equal(await row(22).count(), 0)
    await page.waitForFunction(() => !document.querySelector('.post-pending'), null, { timeout: 90000 })
    const completed = await page.locator('.tweet-body[lang="zh-CN"]').count()
    console.log(
      'Cold launch to first Chinese post %d ms, first page settled %d ms, %d/21 translated.',
      Math.round(first),
      Math.round(performance.now() - started),
      completed
    )
    assert.ok(completed >= 18)
    if (process.argv.includes('--capture')) await page.screenshot({ path: '.cache/x-check.png' })
    await page.locator('.view-twitter .more').click()
    await original(22).waitFor({ timeout: 30000 })
    const sample = await page.evaluate(() =>
      window.tide.translateExcerpt(
        'Plus reset\nLands by 4pm PST. https://t.co/example pic.twitter.com/abc123',
        'inline-0'
      )
    )
    assert.equal(
      sample.text,
      'Plus 额度重置\n将于 PST 下午4点前上线。 https://t.co/example pic.twitter.com/abc123'
    )
    assert.equal(sample.partial, false)
  }
  await page.locator('.feed-tabs').getByText('重要回复').click()
  await page.locator('[aria-label="切换紧凑列表"]').click()
  await resize(page, 960, 720)
  await original(1).waitFor()
  assert.match(await row(1).locator('.tweet-body').innerText(), /[\u3400-\u9fff]/)
  assert.ok(await row(1).evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  if (!xOnly) {
    await page.locator('.sidebar [aria-label="新闻简报"]').first().click()
    const paper = page.locator('.paper-entry').first()
    assert.equal(await show(paper), value)
    assert.equal(await paper.locator('.proof-quote').innerText(), post)
  }
  const stories = await page.evaluate(async () =>
    (await window.tide.snapshot()).entries.filter((s) => s.id.startsWith('inline-'))
  )
  assert.equal(stories.length, lines.length)
  assert.ok(stories.every((s) => !s.readAt && !s.savedAt))
  assert.equal(stories.find((s) => s.id === 'inline-3').translated, '已有中文摘要')
  assert.deepEqual(await usage(), before)
  assert.deepEqual(errors, [])
  console.log(
    'Passed translation, preserving read state, summaries and quota.',
    xOnly ? 'X only.' : 'X and daily.'
  )
} finally {
  await stop()
}

if (xOnly) {
  // Restart the actual app on the same disposable library. A second read must
  // not execute OPUS again or incidentally cache the still-unopened next page.
  const open = () =>
    new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
  const saved = open()
  const cached = saved.db.prepare('SELECT post,revision,result FROM x_translations').all()
  assert.equal(cached.length, 22)
  assert.ok(cached.every((c) => c.post !== 'inline-2'))
  const first = cached.find((c) => c.post === 'inline-0')
  assert.match(first.result, /4.*10.*15/)
  assert.equal(saved.postTranslation(first.post, 'changed'), undefined)
  saved.close()
  const again = performance.now()
  const second = await session()
  try {
    await second.page.locator('[data-story="inline-0"] .tweet-body[lang="zh-CN"]').waitFor()
    const firstMs = Math.round(performance.now() - again)
    await second.page.waitForFunction(
      () => document.querySelectorAll('.tweet-body[lang="zh-CN"]').length === 21
    )
    console.log(
      'Restart to first cached post %d ms, all 21 in %d ms.',
      firstMs,
      Math.round(performance.now() - again)
    )
    assert.equal(await second.page.locator('[data-story="inline-0"] .tweet-body').innerText(), first.result)
    assert.equal(await second.page.locator('[data-story="inline-22"]').count(), 0)
  } finally {
    await second.stop()
  }
  const check = open()
  const sample = check.story('inline-0')
  for (let i = 0; i < 258; i++) {
    const id = 'cache-' + i
    check.ingest([{ ...sample, id, event: 'x:' + id }])
    check.savePostTranslation(id, 'version', '测试 ' + i)
  }
  assert.equal(check.db.prepare('SELECT COUNT(*) AS n FROM x_translations').get().n, 256)
  assert.equal(check.postTranslation('cache-1', 'version'), undefined)
  assert.equal(check.postTranslation('cache-257', 'version'), '测试 257')
  check.db.prepare('DELETE FROM items WHERE id=?').run('cache-257')
  assert.equal(check.postTranslation('cache-257', 'version'), undefined)
  check.close()
}
