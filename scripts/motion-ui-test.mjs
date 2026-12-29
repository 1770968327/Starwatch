import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from './support/motion-preview.mjs'
import fs from 'node:fs'
import path from 'node:path'

const out = path.resolve('.cache/motion-ui')
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1330, height: 850 }, reducedMotion: 'no-preference' })
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const root = page.locator('html')
const button = (name) => page.getByRole('button', { name, exact: true }).first()
const waitForMotion = (mode) =>
  page.waitForFunction((mode) => document.documentElement.dataset.motion === mode, mode)
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') })
const settle = () => page.waitForTimeout(420)
const motionEvents = () => page.evaluate(() => window.qa.events)
try {
  await preview(page)
  await page.evaluate(() => window.qa.unlock())
  await page.locator('.paper-cover').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await waitForMotion('yes')
  await page.waitForFunction(() => window.qa.events.includes('ink-join'))
  await page.waitForTimeout(720)
  await shot('paper')
  // Pressing a different section dims the current pane without moving it.
  // Commit on click, not on pointer-down or after a transition timeout.
  const news = page.locator('#news-body')
  const paneStyle = () =>
    news.evaluate((el) => {
      const style = getComputedStyle(el)
      return { opacity: Number(style.opacity), transform: style.transform, translate: style.translate }
    })
  const opaque = { opacity: 1, transform: 'none', translate: 'none' }
  await page.locator('.nav-item[aria-label="X 关注"]').hover()
  await page.mouse.down()
  await page.waitForFunction(
    () => Number(getComputedStyle(document.querySelector('#news-body')).opacity) < 0.95
  )
  const pressed = await paneStyle()
  assert.ok(pressed.opacity >= 0.8 && pressed.transform === 'none' && pressed.translate === 'none')
  assert.equal(await page.locator('.view-brief').count(), 1)
  await page.mouse.up()
  await page.locator('.view-twitter').waitFor()
  await page.keyboard.press('Alt+ArrowLeft')
  await page.locator('.view-brief').waitFor()
  await page.keyboard.press('Alt+ArrowRight')
  await page.locator('.view-twitter').waitFor()
  await button('新闻简报').click()
  await settle()
  assert.deepEqual(await paneStyle(), opaque)
  const sync = page.locator('.sync-island')
  const right = () => page.locator('.theme-toggle').evaluate((el) => el.getBoundingClientRect().right)
  const start = await right()
  await page.evaluate(() => window.qa.sync(31))
  await page.locator('[data-phase="sync"]').waitFor()
  assert.equal(await sync.innerText(), '同步 31/74')
  assert.equal(await right(), start)
  assert.equal(await sync.locator('circle').last().getAttribute('stroke-dashoffset'), String(1 - 31 / 74))
  await page.waitForTimeout(315)
  await shot('island')
  await page.evaluate(() => window.qa.sync(74))
  await page.waitForFunction(() => document.querySelector('.sync-island').textContent.includes('74/74'))
  await page.evaluate(() => window.qa.sync(null))
  await page.locator('[data-phase="done"]').waitFor()
  assert.match(await sync.innerText(), /新增 8 条/)
  const theme = page.locator('.theme-toggle')
  await theme.click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  if (await page.evaluate(() => typeof document.startViewTransition === 'function')) {
    await page.waitForFunction(() => window.qa.events.includes('mirror-reveal'))
    await shot('mirror')
  }
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-recolor'))
  await settle()
  await shot('night')
  await theme.click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await page.evaluate(() => window.qa.change({ theme: 'dark' }))
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await settle()
  assert.equal(await root.getAttribute('data-theme'), 'dark')
  // Delay the bridge, then reverse the first click while it's still pending.
  // The UI should reflect the latest intent and never fetch a news snapshot.
  const snapshots = await page.evaluate(() => {
    const qa = window.qa
    qa.writes = []
    qa.mock = {
      configure: (change) =>
        new Promise((resolve, reject) => {
          qa.writes.push({ change, commit: () => resolve(qa.configure(change)), reject })
        })
    }
    return qa.snapshots
  })
  await theme.click()
  await page.waitForFunction(
    () => window.qa.writes.length === 1 && document.documentElement.dataset.theme === 'light'
  )
  await theme.click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await page.evaluate(() => window.qa.writes[0].commit())
  await page.waitForFunction(() => window.qa.writes.length === 2)
  assert.deepEqual(await page.evaluate(() => window.qa.writes.map((t) => t.change.prefs.theme)), [
    'light',
    'dark'
  ])
  await page.evaluate(() => window.qa.writes[1].commit())
  await page.waitForFunction(() => window.fixtures.prefs.theme === 'dark')
  await theme.click()
  await page.waitForFunction(
    () => window.qa.writes.length === 3 && document.documentElement.dataset.theme === 'light'
  )
  await page.evaluate(() => window.qa.writes[2].reject(Error('测试外观保存失败')))
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await settle()
  assert.equal(await page.evaluate(() => window.qa.snapshots), snapshots)
  await page.evaluate(() => {
    window.qa.mock = {}
  })
  await button('实时快讯').click()
  await page.locator('.view-timeline .story').first().waitFor()
  const star = page.locator('.story .save').first()
  await star.click()
  await page.waitForSelector('.bookmark-burst[data-mode="save"]', { state: 'attached' })
  assert.equal(await page.locator('.bookmark-burst i').count(), 12)
  await page.waitForSelector('.bookmark-burst', { state: 'detached' })
  await star.click()
  await page.waitForSelector('.bookmark-burst[data-mode="remove"]', { state: 'attached' })
  await page.waitForSelector('.bookmark-burst', { state: 'detached' })
  await page.evaluate(() => {
    window.qa.rejectSave = true
  })
  await star.click()
  await page
    .getByText(/测试保存失败/)
    .first()
    .waitFor()
  assert.equal(await page.locator('.bookmark-burst').count(), 0)
  await page.evaluate(() => {
    window.qa.rejectSave = false
  })
  // A successful but slow save must not scatter particles on the next page.
  await page.evaluate(() => {
    window.qa.events.length = 0
    window.qa.mock.save = () =>
      new Promise((resolve) => {
        window.qa.finishSave = resolve
      })
  })
  await star.click()
  await page.waitForFunction(() => !!window.qa.finishSave)
  await button('我的收藏').click()
  await page.locator('.view-saved').waitFor()
  await page.evaluate(() => {
    window.qa.finishSave(true)
    delete window.qa.mock.save
  })
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.bookmark-burst').count(), 0)
  assert.ok(!(await motionEvents()).includes('bookmark-dust'))
  await button('实时快讯').click()
  await button('收起侧栏').click()
  await page.locator('.compact').first().waitFor()
  await button('展开侧栏').click()
  assert.ok(!(await motionEvents()).includes('ink-join'))
  await button('GitHub 项目').click()
  await page.locator('.project-row').first().waitFor()
  await button('从 GitHub 搜索').click()
  await page.waitForFunction(() => !!window.qa.finishSearch)
  await page.locator('.project-fetch:focus[aria-busy="true"]').waitFor()
  await page.waitForFunction(() => window.qa.events.includes('repo-search-pass'))
  await page.evaluate(() => window.qa.finishSearch())
  await page
    .getByText(/本批匹配/)
    .first()
    .waitFor()
  await page.keyboard.press('Alt+ArrowLeft')
  await page.locator('.view-timeline').waitFor()
  await page.keyboard.press('Control+k')
  const input = page.locator('.search-panel input')
  await input.fill('Codex')
  await page.getByText('搜索全部「Codex」', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.search-panel').waitFor({ state: 'detached' })
  // Drive a second click before the previous route settles. A short-lived
  // visit must not reload the full database or the already loaded catalog.
  const quick = await page.evaluate(async () => {
    const initial = window.qa.snapshots
    let reads = 0
    window.qa.mock.projects = (refresh) => {
      if (!refresh) reads++
      return structuredClone(window.catalog)
    }
    const routes = [
      ['今日速览', 'home'],
      ['我的收藏', 'saved'],
      ['GitHub 项目', 'github'],
      ['阅读历史', 'history'],
      ['X 关注', 'twitter'],
      ['新闻简报', 'brief'],
      ['实时快讯', 'timeline']
    ]
    let steps = 0
    for (let pass = 0; pass < 3; pass++) {
      for (const [name, page] of routes) {
        const button = document.querySelector('.nav-item[aria-label="' + name + '"]')
        button.click()
        await new Promise(requestAnimationFrame)
        if (!button.matches('[aria-current="page"]') || !document.querySelector('.view-' + page))
          throw Error('页面未响应 ' + name)
        const pane = document.querySelector('#news-body')
        const animations = pane.getAnimations()
        const fade = animations[0]?.effect
        const frames = fade?.getKeyframes()
        if (
          animations.length !== 1 ||
          fade.getTiming().duration > 180 ||
          !frames.every(
            (f) => Number(f.opacity) >= 0.8 && !f.transform && !f.translate && !f.rotate && !f.scale
          ) ||
          Number(frames[0].opacity) >= 1 ||
          Number(frames.at(-1).opacity) !== 1
        )
          throw Error('栏目切换应只有一次轻微淡入 ' + name)
        if (document.querySelectorAll('.nav-highlight').length !== 1) throw Error('导航指示条重复')
        if (page === 'github' && !document.querySelector('.project-row')) throw Error('项目列表出现空帧')
        steps++
      }
    }
    delete window.qa.mock.projects
    return { steps, reads, reloads: window.qa.snapshots - initial }
  })
  assert.deepEqual(quick, { steps: 21, reads: 0, reloads: 0 })
  await settle()
  assert.equal(await page.locator('.nav-highlight').evaluate((el) => el.getAnimations().length), 0)
  assert.equal(await page.locator('#news-body').evaluate((el) => el.getAnimations().length), 0)
  // Turn the app setting off during a fade. Re-enabling it
  // must not replay the interrupted transition.
  await page.evaluate(async () => {
    document.querySelector('.nav-item[aria-label="我的收藏"]').click()
    await new Promise(requestAnimationFrame)
    const pane = document.querySelector('#news-body')
    window.qa.during = pane.getAnimations().some((a) => a.playState === 'running')
    await window.qa.change({ motion: false })
  })
  await waitForMotion('no')
  assert.equal(await page.evaluate(() => window.qa.during), true)
  assert.equal(await page.locator('#news-body').evaluate((el) => el.getAnimations().length), 0)
  await page.evaluate(() => window.qa.change({ motion: true }))
  await waitForMotion('yes')
  assert.equal(await page.locator('#news-body').evaluate((el) => el.getAnimations().length), 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await waitForMotion('no')
  await page.evaluate(() => (window.qa.events.length = 0))
  await page.locator('.nav-item[aria-label="新闻简报"]').hover()
  await page.mouse.down()
  await page.waitForTimeout(90)
  assert.deepEqual(await paneStyle(), opaque)
  await page.mouse.up()
  await page.locator('.view-brief').waitFor()
  assert.deepEqual(await paneStyle(), opaque)
  await theme.click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await page.evaluate(() => window.qa.sync(25))
  await settle()
  assert.equal(
    await page
      .evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a.playState === 'running')
          .map((a) => a.animationName || a.constructor.name)
      )
      .then((arr) => arr.length),
    0
  )
  assert.ok(
    !(await motionEvents()).some((name) =>
      ['ink-join', 'mirror-reveal', 'island-shine', 'bookmark-dust'].includes(name)
    )
  )
  await page.evaluate(() => window.qa.sync(null))
  await page.evaluate(() => window.qa.change({ motion: false }))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await waitForMotion('no')
  await button('实时快讯').click()
  await star.click()
  await page.waitForTimeout(80)
  assert.equal(await page.locator('.bookmark-burst').count(), 0)
  assert.equal(await page.locator('#news-body').evaluate((el) => el.getAnimations().length), 0)
  // Hold back React for a navigation. The document must already have the
  // user's palette and a usable mark, without waiting for both reading fonts.
  await theme.click()
  await page.waitForFunction(() => localStorage.getItem('blink.appearance') === 'dark-no')
  await page.route(
    '**/app.js',
    (route) => route.fulfill({ contentType: 'application/javascript', body: '' }),
    { times: 1 }
  )
  await page.reload()
  assert.equal(await root.getAttribute('data-theme'), 'dark')
  const startup = await page.locator('section.launch').evaluate(async (el) => {
    await document.fonts.ready
    const mark = el.querySelector('img')
    return {
      logo: mark.complete && mark.naturalWidth > 0,
      dark: getComputedStyle(el).colorScheme === 'dark',
      fonts: performance.getEntriesByType('resource').filter((r) => r.name.includes('LXGW975YuanSC')).length
    }
  })
  assert.deepEqual(startup, { logo: true, dark: true, fonts: 0 })
  // Restricted WebView profiles and unavailable snapshot capture must keep
  // the normal controls usable. Exercise the same paths with an empty feed.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('restricted', 'SecurityError')
      }
    })
    document.startViewTransition = () => {
      throw new DOMException('no capture', 'InvalidStateError')
    }
  })
  await page.reload()
  await page.locator('.launch').waitFor()
  await page.evaluate(() => {
    window.fixtures.entries = []
    window.qa.unlock()
  })
  await button('重新同步').waitFor()
  await theme.click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  for (const route of ['今日速览', '实时快讯']) {
    await button(route).click()
    await button('管理订阅源').waitFor()
    await button('重新同步').waitFor()
  }
  await button('GitHub 项目').click()
  await page.locator('.project-row').first().waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS launch, first palette without React or reading fonts, sync island, mirror reversal/rollback, bookmark feedback, history, search, motion settings and restricted WebView'
  )
} catch (e) {
  console.error(errors)
  await shot('failure')
  throw e
} finally {
  await browser.close()
}
