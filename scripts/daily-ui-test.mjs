import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { session, profile, resize } from './webview-test.mjs'
import { bundled } from './lib.mjs'
const { NewsStore, defaults, sections } = await bundled(
  ['domain/store', 'shared/daily', 'shared/model'].map((n) => "export * from './src/" + n + "'").join(';'),
  'paper-exe'
)
fs.mkdirSync(profile, { recursive: true })
const output = path.resolve('.cache/native-tests')
fs.mkdirSync(output, { recursive: true })
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
db.set('prefs', {
  ...defaults,
  newsFilter: 'all',
  interval: 0,
  motion: false,
  aiProvider: 'codex',
  codexModel: 'demo-editor',
  codexDaily: false
})
const at = Date.now()
const titles = [
  'Codex 额度调整，开发者可以查看重置时间',
  'Gemini 更新多文件分析与引用方式',
  'Claude 改进长文档中的代码定位',
  '国产模型推理接口新增批量任务',
  '编辑器新增多仓库导航',
  '图像工具简化透明背景导出',
  '开源评测集增加中文代码任务',
  '推理硬件支持更大的上下文窗口'
]
const names = ['Tibo @thsottiaux', 'Gemini @GeminiApp', 'Claude @claudeai', 'DeepSeek @deepseek_ai']
const sources = ['x-thsottiaux', 'x-geminiapp', 'x-claudeai', 'x-deepseek_ai']
const cards = []
const samplePhoto = await sharp('assets/orbit.png').resize(380).jpeg().toBuffer()
for (let i = 0; i < 30; i++) {
  const id = 'example-' + i
  const title = titles[i % 8] + (i < 8 ? '' : ' · 示例 ' + (i + 1))
  const summary =
    i === 0
      ? 'The next reset time will be visible in settings. This is an example for layout testing.'
      : 'Original source excerpt used to check line wrapping, CJK typography and the Windows WebView2 image export. ' +
        (i + 1)
  const source = sources[i % 4]
  db.ingest([
    {
      id,
      event: 'x:' + id,
      source,
      sourceName: names[i % 4],
      title,
      summary,
      score: 95,
      lang: 'en',
      published: at - i * 60000,
      readAt: 0,
      savedAt: 0,
      reasons: [],
      tags: [],
      topic: '产品应用',
      url: 'https://x.com/' + source.slice(2) + '/status/10000000000000000' + String(i).padStart(2, '0'),
      ...(i === 0
        ? { xReply: { to: 'reader', context: 'Will I be able to see when the quota resets?' } }
        : {}),
      image: 'https://example.invalid/sample.jpg'
    }
  ])
  db.setImage(id, samplePhoto)
  const body =
    i === 0
      ? '本期为界面测试示例。开发者可以直接在设置里看到下次额度重置时间，安排耗时较长的编码任务时，可以据此决定什么时候开始。'
      : '这是速览早报的排版测试数据，用来检查中文内容、产品名称和关键数字的展示。请以对应的来源信息为准。'.repeat(
          i >= 8 ? 4 : 1
        )
  cards.push({
    id,
    aiScore: 9,
    scoreReason: '涉及产品可用范围。',
    title,
    body,
    ...(i === 1
      ? { original: Array.from({ length: 15 }, (_, n) => 'Source line ' + (n + 1)).join('\n') }
      : {}),
    mark: i === 0 ? '下次额度重置时间' : '关键数字',
    section: sections[i % 8],
    evidence: i === 0 ? '内部人员透露' : i === 3 ? '未经证实' : '官方确认'
  })
}
db.set('daily.issue', { at, cards, model: 'gpt-6.3-astra' })
db.close()
const { page, stop } = await session([])
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
try {
  await page.locator('.workspace').waitFor()
  assert.equal(
    await page.locator('.sidebar nav').first().locator('button').first().getAttribute('aria-label'),
    '新闻简报'
  )
  assert.equal(await page.evaluate(() => window.tide.initialView), 'brief')
  await page.locator('.paper-entry').first().waitFor()
  assert.equal(await page.locator('.paper-entry').count(), 30)
  assert.equal(await page.locator('.brief-score').first().textContent(), 'AI 9/10')
  assert.match(await page.locator('.score-reason').first().textContent(), /产品可用范围/)
  assert.equal(await page.locator('.paper-toc button').count(), 30)
  const leads = page.locator('.paper-leads button')
  assert.equal(await leads.count(), 6)
  assert.deepEqual(await leads.locator('strong').allTextContents(), titles.slice(0, 6))
  const sixth = await leads.last().locator('span').innerText()
  await leads.last().click()
  await page.waitForFunction((id) => document.activeElement?.id === id, 'daily-' + Number(sixth))
  await page.getByText('回到封面', { exact: true }).click()
  assert.equal(await page.locator('.paper-entry mark').count(), 30)
  assert.equal(await page.locator('.paper-proof .proof-source').filter({ hasText: '英文原文' }).count(), 30)
  const trigger = page.locator('.mix-trigger')
  const pane = page.locator('.mix-space')
  assert.equal(await trigger.getAttribute('aria-controls'), await pane.getAttribute('id'))
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
  assert.equal(await pane.evaluate((el) => el.inert), true)
  await trigger.press('Enter')
  await page.locator('.mix-list').waitFor()
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
  assert.equal(await pane.evaluate((el) => el.inert), false)
  assert.match(await page.locator('.paper-bar [role=status]').innerText(), /GPT6\.3 Astra/)
  assert.equal(await page.locator('.mix-list strong').count(), 4)
  // One DeepSeek item is unconfirmed and must be listed separately from its official posts.
  assert.equal(await page.locator('.mix-trigger b').innerText(), '4')
  assert.equal(await page.locator('.mix-section').first().locator('.mix-source').count(), 4)
  const unverified = page.locator('.mix-section').last().locator('.mix-source')
  assert.equal(await unverified.count(), 1)
  assert.equal(await unverified.locator('b').innerText(), 'DeepSeek')
  assert.equal(await unverified.locator('.mix-count').innerText(), '1 条')
  const counts = await page.locator('.mix-count').allInnerTexts()
  assert.equal(
    counts.reduce((sum, s) => sum + parseInt(s), 0),
    30
  )
  const tibo = page.locator('.mix-source').filter({ hasText: '@thsottiaux' })
  assert.equal(await tibo.locator('b').innerText(), 'Tibo')
  assert.equal(await tibo.locator('small').innerText(), '@thsottiaux')
  await tibo.click()
  const choices = page.locator('.mix-stories button')
  await choices.first().waitFor()
  assert.equal(await choices.count(), 8)
  const pick = choices.nth(1)
  const index = Number(await pick.locator('span').innerText())
  await pick.click()
  await page.locator('.mix-stories').waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'daily-' + index)
  await page.evaluate(() => document.querySelector('#news-body').scrollTo({ top: 0, behavior: 'instant' }))
  await tibo.click()
  await choices.first().waitFor()
  await choices.first().focus()
  await page.keyboard.press('ArrowDown')
  assert(await choices.nth(1).evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  assert(await choices.last().evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Escape')
  await page.locator('.mix-stories').waitFor({ state: 'hidden' })
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
  assert.match(await page.locator('.mix-list').innerText(), /目标\s*50%/)
  await page.waitForFunction(() => document.activeElement?.classList.contains('mix-source'))
  await page.keyboard.press('Escape')
  await page.locator('.mix-list').waitFor({ state: 'detached' })
  assert(await trigger.evaluate((el) => el === document.activeElement))
  assert.equal(await pane.evaluate((el) => el.inert), true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => window.tide.configure({ prefs: { motion: true } }))
  await page.waitForFunction(() => document.documentElement.dataset.motion === 'yes')
  // Interrupt both directions. Only the latest action should determine the panel height and focusability.
  for (const delay of [65, 45, 320]) {
    await trigger.evaluate((el) => el.click())
    await page.waitForTimeout(delay)
  }
  await page.waitForFunction(() => {
    const panel = document.querySelector('.mix-space')
    return panel && !panel.inert && panel.offsetHeight > 0 && panel.offsetHeight >= panel.scrollHeight - 1
  })
  assert.equal(await page.locator('.mix-list').count(), 1)
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
  await trigger.press('Space')
  await page.locator('.mix-list').waitFor({ state: 'detached' })
  assert.equal(await pane.evaluate((el) => el.offsetHeight), 0)
  // One persistent slider follows the active panel in either direction, even on rapid reversal.
  const editions = page.getByRole('tablist', { name: '简报周期' })
  const morning = editions.getByRole('tab', { name: '每日早报' })
  const week = editions.getByRole('tab', { name: '每周回顾' })
  const slider = await editions.locator('.edition-slider').elementHandle()
  const verifyEdition = async (tab, content) => {
    // Both editions have a .paper-cover. Radix applies keyboard selection on
    // the next task, so the outgoing weekly cover alone cannot signal morning.
    await tab.and(page.locator('[aria-selected="true"]')).waitFor()
    await page.locator('.edition-page[data-state=active]').locator(content).waitFor()
    await page.waitForFunction(() => {
      const pages = document.querySelectorAll('.edition-page')
      const stage = document.querySelector('.edition-stage')
      const selected = document.querySelector('.edition-tabs [aria-selected=true]')
      const bar = document.querySelector('.edition-slider')
      const delta = (a, b) => Math.abs(a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      return (
        pages.length === 1 &&
        !pages[0].inert &&
        pages[0].id === selected.getAttribute('aria-controls') &&
        delta(stage, pages[0]) < 1 &&
        delta(bar, selected) < 1
      )
    })
    assert.equal(await tab.getAttribute('aria-selected'), 'true')
    assert(await slider.evaluate((el) => el.isConnected))
    assert.equal(await page.getByRole('tabpanel').locator(content).count(), 1)
    assert.equal(await page.locator('#news-body').evaluate((el) => el.scrollLeft), 0)
  }
  await verifyEdition(morning, '.paper-cover:not(.week)')
  await week.click()
  await verifyEdition(week, '.brief-cover.week')
  assert.equal(
    await page
      .locator('.edition-tabs [aria-selected=true]')
      .evaluate((el) => getComputedStyle(el).outlineStyle),
    'none'
  )
  await week.press('ArrowLeft')
  await verifyEdition(morning, '.paper-cover:not(.week)')
  assert(
    await morning.evaluate(
      (el) => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'
    )
  )
  await morning.press('ArrowRight')
  await verifyEdition(week, '.brief-cover.week')
  for (const tab of [morning, week, morning]) {
    await tab.click()
    await page.waitForTimeout(55)
  }
  await verifyEdition(morning, '.paper-cover:not(.week)')
  assert.equal(await page.locator('.paper-entry').count(), 30)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => document.documentElement.dataset.motion === 'no')
  await week.click()
  assert.equal(await page.locator('.edition-page').count(), 1)
  await verifyEdition(week, '.brief-cover.week')
  await morning.click()
  await verifyEdition(morning, '.paper-cover:not(.week)')
  await trigger.press('Enter')
  await page.locator('.mix-list').waitFor()
  assert.equal(await page.locator('.mix-reveal').count(), 0)
  await trigger.press('Escape')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction(() => document.documentElement.dataset.motion === 'yes')
  await page.evaluate(() => window.tide.configure({ prefs: { motion: false } }))
  await page.waitForFunction(() => document.documentElement.dataset.motion === 'no')
  await page.evaluate(async () => {
    await document.fonts.ready
    await window.tide.configure({ prefs: { images: true } })
  })
  // Six leads can push the first thumbnail below the fold. Scroll to trigger lazy loading.
  const firstProof = page.locator('.paper-proof').first()
  await firstProof.scrollIntoViewIfNeeded()
  const photo = firstProof.locator('img')
  await photo.waitFor()
  assert(
    await photo.evaluate(async (image) => {
      await image.decode()
      return image.naturalWidth > 0 && image.naturalHeight > 0
    })
  )
  await page.locator('#news-body').evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }))
  for (const [width, height, theme] of [
    [1340, 900, 'light'],
    [1010, 725, 'dark']
  ]) {
    await page.evaluate((theme) => window.tide.configure({ prefs: { theme } }), theme)
    await resize(page, width, height)
    const preview = page.locator('.proof-preview').filter({ hasText: 'Source line 15' })
    const lines = await preview.evaluate(
      (el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)
    )
    assert(Math.abs(lines - 5) < 0.1, 'Long source previews should show five complete lines')
    await page.screenshot({ path: path.join(output, 'morning-' + theme + '.png'), animations: 'disabled' })
    const clipped = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.paper-entry,.paper-leads,.paper-layout,.daily-paper,.paper-toc,.paper-proof,.paper-bar,.page-title'
        )
      ]
        .filter((e) => e.scrollWidth > e.clientWidth + 3)
        .map((e) => e.className)
    )
    assert.deepEqual(clipped, [])
    assert.equal(
      await page.locator('.paper-cover h2').evaluate((e) => getComputedStyle(e).color),
      'rgb(255, 255, 255)'
    )
    assert.equal(
      await page
        .locator('.paper-toc button span:first-child')
        .first()
        .evaluate((e) => getComputedStyle(e).whiteSpace),
      'nowrap'
    )
  }
  await resize(page, 1340, 900)
  await page.locator('.paper-toc button').last().click()
  await page.waitForFunction(() => document.activeElement?.id === 'daily-30')
  await page.getByText('回到封面', { exact: true }).click()
  await page.locator('.paper-proof').first().click()
  await page.locator('.reader').waitFor()
  await page.getByRole('button', { name: '返回列表' }).click()
  await page.locator('.reader').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '导出长图' }).click()
  await page.getByText('已保存整期 PNG 长图', { exact: true }).waitFor({ timeout: 30000 })
  const png = path.join(profile, 'daily-qa.png')
  const info = await sharp(png).metadata()
  assert.equal(info.format, 'png')
  assert(info.height > 13000 && info.height <= 30000 && info.width > 520)
  const crop = async (name, top, height) =>
    sharp(png)
      .extract({ left: 0, top, width: info.width, height })
      .resize(625)
      .png()
      .toFile(path.join(output, 'morning-' + name + '.png'))
  await crop('top', 0, Math.round(info.width * 1.48))
  await crop('end', info.height - info.width, info.width)
  await week.click()
  await verifyEdition(week, '.brief-cover.week')
  await page.getByRole('button', { name: 'Markdown', exact: true }).waitFor()
  await page.getByText('X 关注', { exact: true }).first().click()
  await page.getByRole('button', { name: '重要回复', exact: true }).first().click()
  assert.equal(await page.locator('.story-body').count(), 1)
  await page.locator('.reply-options button').click()
  await page.getByPlaceholder('输入 X 开发者应用的令牌').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS Windows daily issue, mobile-width PNG, evidence, theme, contents, 30 stories, two-way edition slider, focus and motion settings, reply tab',
    info.width,
    info.height
  )
} finally {
  await stop()
}
