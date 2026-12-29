import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from './support/motion-preview.mjs'

// Minimum app window, maximum type, keyboard navigation and reduced motion.
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 940, height: 610 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(6000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const focused = (target) => target.and(page.locator(':focus')).waitFor()
const press = (key) => page.keyboard.press(key)
const enter = async (target) => {
  await target.focus()
  await press('Enter')
}
async function fits() {
  const overflow = await page
    .locator('html, #news-body, .dialog-body, .usage-body')
    .evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className || el.id || el.tagName)
    )
  assert.deepEqual(overflow, [])
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running'))
}
try {
  await preview(page)
  await page.evaluate(() => {
    Object.assign(window.fixtures.prefs, { uiSize: 17, newsSize: 22, readerSize: 28, theme: 'dark' })
    const day = '2026-12-29'
    const totals = {
      calls: 8,
      pending: 0,
      ok: 8,
      known: 8,
      withCache: 8,
      withWrite: 8,
      withReasoning: 8,
      priced: 8,
      input: 10000,
      cached: 4000,
      cacheWrite: 300,
      output: 2400,
      reasoning: 400,
      units: 10112000
    }
    window.qa.mock = {
      codexInfo: (refresh) =>
        refresh
          ? { status: 'ready', login: 'chatgpt', models: [{ id: 'demo', label: 'Demo' }] }
          : { status: 'signed-out', models: [] },
      usageToday: () => ({
        day,
        since: Date.now(),
        totals,
        limits: { calls: 10, tokens: 30000, credits: 8.5, hard: false }
      }),
      usageReport: () => ({
        start: '2026-12-23',
        end: day,
        months: ['2026-11'],
        total: totals,
        daily: [{ ...totals, day }],
        models: [{ ...totals, model: 'demo' }],
        purposes: [{ ...totals, purpose: 'probe' }],
        matches: 8,
        filtered: totals,
        page: 1,
        rows: []
      })
    }
    window.qa.unlock()
  })
  await page.locator('.paper-cover').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('html[data-motion=no][data-theme=dark]').waitFor()
  await enter(button('收起侧栏'))
  await focused(button('展开侧栏'))
  await press('Enter')
  await focused(button('收起侧栏'))
  const search = button('搜索新闻、来源或话题')
  await enter(search)
  await focused(page.locator('.search-panel input'))
  await press('Escape')
  await focused(search)

  // Opening a story consumes the search dialog. Its input will be gone
  // by the time we close the reader, so focus must return to the trigger.
  await press('Control+k')
  await page.locator('.search-panel input').fill('AI')
  await page.locator('.search-panel [data-value^=item]').first().waitFor()
  await press('ArrowDown')
  await press('Enter')
  await focused(page.locator('.reader-scroll'))
  await press('Escape')
  await focused(search)

  await enter(button('实时快讯'))
  const first = page.locator('.story-body').first()
  await first.waitFor()
  await press('j')
  await focused(first)
  await press('Enter')
  await focused(page.locator('.reader-scroll'))
  // The reader's own modal must isolate the background even on long feeds.
  assert.equal(await first.evaluate((el) => !!el.closest('[aria-hidden="true"], [inert]')), true)
  assert.equal(await first.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
  await first.evaluate((el) => el.focus({ preventScroll: true }))
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('.reading-layer')), true)
  await press('Tab')
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('.reading-layer')), true)
  await fits()
  await press('Escape')
  await focused(first)
  assert.equal(await first.evaluate((el) => !!el.closest('[aria-hidden="true"], [inert]')), false)
  assert.notEqual(await first.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')

  await enter(button('设置'))
  await button('阅读与同步').focus()
  await press('ArrowRight')
  await press('ArrowRight')
  await focused(button('AI 翻译与摘要'))
  await press('Enter')
  await page.locator('.cli-login[data-state=signed-out]').waitFor()
  const model = page.locator('button[aria-label="Codex 模型"]')
  assert.equal(await model.isDisabled(), true)
  await enter(button('刷新模型'))
  await page.locator('.cli-login[data-state=ready]').waitFor()
  assert.equal(await model.isEnabled(), true)
  await enter(model)
  await focused(page.locator('.sw-options input'))
  await press('Escape')
  await focused(model)
  await fits()

  const overview = button('查看 Codex 用量')
  await enter(overview)
  await focused(button('用量概览'))
  await page.locator('.usage-plot [data-day]').first().waitFor()
  await fits()
  await press('End')
  await focused(button('额度保护'))
  await press('Enter')
  await page.locator('.usage-alert').filter({ hasText: '80%' }).waitFor()
  const cap = page.locator('#cap-calls')
  await cap.fill('21')
  await press('Escape')
  await focused(button('继续编辑'))
  await press('Enter')
  await focused(cap)
  assert.equal(await cap.inputValue(), '21')
  await press('Escape')
  await focused(button('继续编辑'))
  await press('Shift+Tab')
  await focused(button('放弃更改'))
  await press('Enter')
  await focused(overview)

  const guard = button('设置额度保护')
  await enter(guard)
  await focused(button('额度保护'))
  assert.equal(await cap.inputValue(), '10')
  await fits()
  await press('Escape')
  await focused(guard)
  assert.deepEqual(errors, [])
  console.log('PASS keyboard focus, compact sidebar, search, reader, model picker and nested usage dialogs')
} catch (e) {
  fs.mkdirSync('.cache/motion-ui', { recursive: true })
  await page.screenshot({ path: '.cache/motion-ui/access-failure.png' })
  console.error(errors)
  throw e
} finally {
  await browser.close()
}
