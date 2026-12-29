import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from './support/motion-preview.mjs'

// Deterministic delayed IPC in the production UI. The packaged EXE test
// separately verifies actual OPUS-MT output and unchanged quota/read state.
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--disable-background-networking', '--proxy-server=http://127.0.0.1:9']
})
const page = await browser.newPage({ viewport: { width: 1300, height: 835 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(8000)
const row = (i) => page.locator('[data-story="x-post-' + i + '"]')
const tabs = page.locator('.feed-tabs')
const mode = page.getByRole('button', { name: '自动翻译', exact: true })
const calls = () => page.evaluate(() => window.qa.calls)
const done = () => page.waitForFunction(() => !document.querySelector('.post-pending'))

try {
  await preview(page, 'twitter')
  await page.evaluate(() => {
    const { qa, fixtures } = window
    fixtures.sources = fixtures.sources.filter((s) => s.group === 'twitter').slice(0, 2)
    const at = Date.now()
    fixtures.entries = Array.from({ length: 397 }, (_, i) => {
      const source = fixtures.sources[i % 2]
      const text =
        i === 1
          ? '中文原帖'
          : i === 2
            ? '@test https://example.org'
            : 'A new model is coming ' + (i === 3 ? 0 : i)
      return {
        id: 'x-post-' + i,
        event: 'x:post-' + i,
        summary: text,
        title: text,
        source: source.id,
        sourceName: source.name,
        score: 86,
        tags: [],
        reasons: [],
        topic: '产品应用',
        lang: i === 1 ? 'zh' : 'en',
        published: at - i * 60000,
        readAt: 0,
        savedAt: 0,
        url: 'https://x.com/test/status/' + (100000 + i),
        ...(i === 4 ? { translated: '已有译文', translationKind: 'local', localFormat: 'post' } : {}),
        ...(i === 5 ? { translated: '保留摘要', synopsis: '已有内容', translationKind: 'codex' } : {}),
        ...(i % 2 ? { xReply: { to: 'test', context: 'What is new?' } } : {})
      }
    })
    fixtures.daily = {
      at,
      cards: [
        { id: 'x-post-0', original: fixtures.entries[0].summary, title: '简报标题' },
        { id: 'x-post-6', original: 'An outdated post', title: '错误标题' }
      ]
    }
    qa.calls = []
    qa.max = qa.busy = 0
    qa.hold = true
    qa.mock = {
      async translateExcerpt(text) {
        const id = Number(text.split(' ').at(-1))
        qa.calls.push(id)
        qa.max = Math.max(qa.max, ++qa.busy)
        if (qa.hold) {
          qa.hold = false
          await new Promise((resolve) => (qa.resume = resolve))
        }
        await new Promise((resolve) => setTimeout(resolve, 5))
        qa.busy--
        if (id === 7 && !qa.failed) {
          qa.failed = true
          throw Error('Simulated failure')
        }
        return { text: '本地译文 ' + id, partial: id === 8 }
      }
    }
    qa.unlock()
  })
  await row(0).waitFor()
  await page.waitForFunction(() => !!window.qa.resume)
  assert.equal(await mode.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.story').count(), 22)
  assert.match(await row(0).innerText(), /简报标题[\s\S]*A new model/)
  assert.deepEqual(await calls(), [0])
  assert.equal(await row(1).locator('.inline-translation').count(), 0)
  assert.equal(await row(2).locator('.inline-translation').count(), 0)
  assert.equal(await row(4).locator('.tweet-body').innerText(), '已有译文')
  await page.evaluate(() => window.qa.resume())
  await done()
  assert.equal((await calls()).length, 18)
  assert.ok((await calls()).every((i) => i < 22))
  assert.equal(await row(3).locator('.tweet-body').innerText(), '本地译文 0')
  assert.match(await row(5).innerText(), /保留摘要[\s\S]*已有内容/)
  assert.doesNotMatch(await row(6).innerText(), /错误标题/)
  assert.match(await row(7).innerText(), /A new model[\s\S]*重试翻译/)
  assert.match(await row(8).innerText(), /部分内容保留原文/)
  await row(7).getByText('重试翻译').click()
  await row(7).getByText('查看原文').waitFor()
  await row(0).getByText('查看原文').click()
  assert.match(await row(0).locator('.tweet-body').innerText(), /A new model/)
  await row(0).getByText('查看译文').click()
  assert.equal((await calls()).length, 19)
  // Loading one additional page must not start the next one.
  await page.locator('.view-twitter .more').click()
  await row(51).waitFor()
  await done()
  assert.equal((await calls()).length, 49)
  assert.ok((await calls()).every((i) => i < 52))
  assert.equal(await page.locator('.story').count(), 52)
  await page.evaluate(() => {
    window.qa.hold = true
    window.qa.resume = null
  })
  await page.locator('.view-twitter .more').click()
  await page.waitForFunction(() => !!window.qa.resume)
  await tabs.getByText('重要回复').click()
  assert.equal(await page.locator('.story').count(), 22)
  await page.evaluate(() => window.qa.resume())
  await done()
  await page.waitForTimeout(100)
  assert.equal((await calls()).filter((i) => i >= 52).length, 1)
  assert.equal(await page.evaluate(() => window.qa.max), 1)
  await tabs.getByText('最新').click()
  await done()
  const previous = (await calls()).length
  await mode.click()
  assert.equal(await mode.getAttribute('aria-pressed'), 'false')
  await row(0).getByText('翻译', { exact: true }).click()
  assert.equal(await row(0).locator('.inline-result').innerText(), '本地译文 0')
  assert.equal((await calls()).length, previous)
  await mode.click()
  await done()
  // Sync can replace the text without changing the post ID.
  await page.evaluate(() => {
    const { qa, fixtures } = window
    qa.hold = true
    qa.resume = null
    fixtures.entries[0].summary = 'An update is coming 900'
    return qa.change({})
  })
  await page.waitForFunction(() => !!window.qa.resume)
  await page.evaluate(() => {
    window.fixtures.entries[0].summary = 'A different update is coming 901'
    return window.qa.change({})
  })
  await row(0).getByText('A different update is coming 901').waitFor()
  await page.evaluate(() => window.qa.resume())
  await row(0).getByText('本地译文 901').waitFor()
  assert.doesNotMatch(await row(0).innerText(), /900|简报标题/)
  const accounts = page.locator('.x-accounts button')
  await accounts.nth(2).click()
  await done()
  assert.equal(await row(0).count(), 0)
  assert.equal(await page.locator('.story').count(), 22)
  assert.equal(await row(1).locator('.inline-translation').count(), 0)
  await accounts.first().click()
  await row(0).getByText('本地译文 901').waitFor()
  const switches = await page.evaluate(async () => {
    const buttons = document.querySelectorAll('.feed-tabs button')
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const samples = []
    for (let i = 0; i < 24; i++) {
      await frame()
      const start = performance.now()
      buttons[1 - (i % 2)].click()
      await frame()
      samples.push(performance.now() - start)
      await frame()
    }
    return samples.sort((a, b) => a - b)
  })
  console.log(
    'X tabs, click to next frame in ms: median %s, p95 %s.',
    switches[12].toFixed(1),
    switches[22].toFixed(1)
  )
  await done()
  await page.setViewportSize({ width: 920, height: 650 })
  await page.locator('[aria-label="切换紧凑列表"]').click()
  assert.ok(await page.locator('.feed-heading').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  assert.ok(await row(0).evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  assert.deepEqual(errors, [])
  console.log(
    'X: 397 posts, 22 + 30, one active job, cancellation, original, deduplication and retry passed.'
  )
} finally {
  await browser.close()
}
