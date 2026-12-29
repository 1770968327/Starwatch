import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { session, profile } from './webview-test.mjs'
import { bundled } from './lib.mjs'

const { NewsStore, builtins, twitterPosts, parseFeed } = await bundled(
  ['store', 'sources', 'twitter', 'parse']
    .map((name) => "export * from './src/domain/" + name + "'")
    .join(';'),
  'reader-return'
)
fs.mkdirSync(profile, { recursive: true })
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
const x = builtins.find((s) => s.group === 'twitter' && s.id === 'x-claudeai')
const news = builtins.find((s) => s.id === 'aibase')
const sample = (index) => {
  const number = String(2132579380165849579n + BigInt(index))
  const stamp = new Date(Date.now() - (index + 1) * 60000).toISOString()
  const user = x.url.split('/').pop()
  const post = twitterPosts(
    `<article><a href="/${user}">@${user}</a><a href="/${user}/status/${number}"><time datetime="${stamp}"></time></a><div lang="en">Sample update ${index} for the desktop reader. Test opening and returning to this post.</div></article>`,
    x
  )[0]
  const story = parseFeed(
    `<rss><channel><item><title>DeepSeek 推出开源模型测试版 ${index}.0</title><link>https://www.aibase.com/news/${90000 + index}</link><pubDate>${stamp}</pubDate></item></channel></rss>`,
    { ...news, id: 'example' }
  )[0]
  return [post, { ...story, source: news.id, topic: '大模型' }]
}
db.ingest(Array.from({ length: 12 }, (_, i) => sample(i)).flat())
// Keep events independent of title clustering so the filtered list always
// spans at least eight additional pages, even on an empty offline installation.
const template = sample(13)[1]
const add = db.db.prepare(
  'INSERT INTO items(id,source,event,published,firstSeen,payload,readAt,savedAt,openedAt,language) VALUES(?,?,?,?,?,?,0,0,0,NULL)'
)
db.transaction(() => {
  for (let i = 0; i < 270; i++) {
    const id = 'deep-' + i
    const published = template.published - 60000 * (1 + i)
    const story = {
      ...template,
      id,
      published,
      event: id,
      title: '开源模型测试进展 ' + i,
      url: 'https://example.test/news/' + i
    }
    add.run(id, story.source, id, published, published, JSON.stringify(story))
  }
})
db.close()

const { page, stop } = await session()
try {
  const rows = page.locator('.news-list .story-body')
  const target = rows.nth(1)
  const read = async (byKey = false) => {
    if (byKey) await page.keyboard.press('Enter')
    else await target.click()
    await page.locator('.reader-back').waitFor()
    await page.waitForTimeout(200)
  }
  const back = async (esc) => {
    if (esc) await page.keyboard.press('Escape')
    else await page.locator('.reader-back').click()
    await page.locator('.reading-layer').waitFor({ state: 'detached' })
    await page.waitForTimeout(400)
  }
  const state = () =>
    target.evaluate((button) => {
      const row = button.closest('.story')
      const label = row.querySelector('h3')
      return {
        active: button === document.activeElement,
        outline: getComputedStyle(button).outlineStyle,
        opacity: getComputedStyle(row, '::before').opacity,
        seen: row.classList.contains('seen'),
        color: getComputedStyle(label).color
      }
    })
  const waitForRest = async () => {
    const result = await state()
    assert.equal(result.seen, true)
    assert.equal(result.active, false)
    assert.equal(result.outline, 'none')
    assert.equal(result.opacity, '0')
    return result.color
  }
  const listPosition = () => page.locator('#news-body').evaluate((el) => el.scrollTop)
  async function checkList(label) {
    await target.waitFor()
    assert.ok((await rows.count()) > 2)
    const top = await listPosition()
    await read()
    await back(false)
    const seen = await waitForRest()
    assert.equal(await listPosition(), top)
    await read()
    await back(true)
    assert.equal(await waitForRest(), seen, 'stationary pointer must not recolor the read item')
    assert.equal(await listPosition(), top)
    // Actual mouse movement should restore normal hover feedback.
    await target.hover({ position: { x: 52, y: 22 } })
    await page.waitForTimeout(360)
    const hovered = await state()
    assert.equal(hovered.opacity, '1')
    assert.notEqual(hovered.color, seen)
    await page.mouse.move(100, 125)
    await page.waitForTimeout(360)
    assert.equal(await waitForRest(), seen)
    await page.keyboard.press('j')
    assert.equal(await rows.evaluateAll((nodes) => nodes.indexOf(document.activeElement)), 2)
    await page.keyboard.press('ArrowUp')
    assert.equal((await state()).active, true)
    await read(true)
    await back(true)
    const keyboard = await state()
    assert.ok(keyboard.active && keyboard.outline === 'solid')
    console.log('PASS', label, 'mouse back, Esc, read state, hover recovery, J, arrows and keyboard focus')
  }
  await checkList('X')
  await page.getByRole('button', { name: '实时快讯', exact: true }).first().click()
  await page.getByRole('button', { name: '筛选新闻' }).click()
  await page.getByText('全部分类', { exact: true }).first().click()
  await page.getByRole('option', { name: '大模型', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.locator('.news-list .story[data-source=aibase]').first().waitFor()
  await page.waitForTimeout(420)
  await checkList('news')
  const first = await rows.first().elementHandle()
  for (let i = 0; i < 8; i++) {
    await page.locator('.news-list + .more').click()
    await rows.nth(51 + i * 30).waitFor()
  }
  assert.equal(await rows.count(), 262)
  assert.equal(await first.evaluate((el) => el === document.querySelector('.news-list .story-body')), true)
  const deep = rows.nth(221)
  const id = (row) => row.evaluate((el) => el.closest('.story').dataset.story)
  const current = await id(deep)
  const next = await id(rows.nth(222))
  await deep.evaluate((el) => {
    el.scrollIntoView({ block: 'center' })
    el.focus({ preventScroll: true })
  })
  const top = await listPosition()
  assert.ok(top > 5000)
  await page.keyboard.press('Enter')
  await page.locator('.reader[data-story="' + current + '"]').waitFor()
  await page.keyboard.press('j')
  await page.locator('.reader[data-story="' + next + '"]').waitFor()
  await page.keyboard.press('k')
  await page.locator('.reader[data-story="' + current + '"]').waitFor()
  await back(true)
  assert.equal(await deep.evaluate((el) => document.activeElement === el), true)
  assert.equal(await listPosition(), top)
  await page.locator('.nav-item[aria-label="今日速览"]').click()
  await page.locator('.view-home').waitFor()
  await page.keyboard.press('Alt+ArrowLeft')
  await deep.waitFor()
  await page.waitForTimeout(320)
  assert.equal(await rows.count(), 262)
  assert.equal(await id(deep), current)
  assert.equal(await listPosition(), top)
  console.log('PASS 262 filtered rows, same first node, reader queue, keyboard and history position')
} finally {
  await stop()
}
