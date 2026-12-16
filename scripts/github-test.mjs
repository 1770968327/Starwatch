import { _electron as electron } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { bundled } from './lib.mjs'

const require = createRequire(import.meta.url)
const live = process.argv.includes('--live')
const source = path.resolve(
  process.env.TIDE_TEST_ARCHIVE ||
    (process.argv.includes('--dev') ? '.' : 'release/win-unpacked/resources/app.asar')
)
const dir = path.resolve('.cache/github-projects-qa')
fs.mkdirSync(dir, { recursive: true })
const cwd = fs.mkdtempSync(path.join(dir, 'run-'))
const profile = path.join(cwd, '.cache', 'qa-profile')
fs.mkdirSync(profile, { recursive: true })
const { NewsStore, defaults } = await bundled(
  "export * from './src/main/store';export * from './src/shared/model'",
  'github-ui'
)
const db = new NewsStore(path.join(profile, 'news.sqlite'), { encrypt: () => '', decrypt: () => '' })
db.set('prefs', {
  ...defaults,
  theme: 'light',
  interval: 0,
  channels: { desktop: false, wecom: false, server: false },
  morning: false,
  weekly: false,
  breaking: false,
  autoTranslate: false,
  codexAutoTranslate: false,
  aiProvider: 'local'
})
db.close()
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
Object.assign(env, { APPDATA: cwd, USERPROFILE: cwd, LOCALAPPDATA: cwd, CODEX_HOME: cwd })

async function run(restart) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [source, '--tide-qa', '--tray'],
    cwd,
    env,
    timeout: 18000
  })
  let page
  try {
    page = await app.firstWindow({ timeout: 14000 })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(10000)
    const actual = await app.evaluate(({ app, BrowserWindow }, offline) => {
      // Install the network guard before entering GitHub, even on a stale snapshot.
      if (offline)
        process.getBuiltinModule('node:https').request = () => {
          throw Error('Offline GitHub UI test')
        }
      const w = BrowserWindow.getAllWindows()[0]
      w.webContents.setBackgroundThrottling(false)
      w.setSize(1392, 890)
      w.setPosition(-6000, 0)
      w.setSkipTaskbar(true)
      w.showInactive()
      return [app.getPath('userData'), app.getAppPath()]
    }, !live || !restart)
    assert.equal(actual[0], profile)
    assert.equal(path.resolve(actual[1]), source)
    const shot = async (name) => {
      await page.mouse.move(1, 1)
      await page.waitForTimeout(420)
      await page.locator('.ant-message-notice').first().waitFor({ state: 'hidden' })
      await overflow()
      await page.screenshot({ path: path.join(dir, name + '.png') })
    }

    const snapshot = () => page.evaluate(() => window.tide.snapshot())
    const library = () => page.evaluate(() => window.tide.projects())
    const rows = page.locator('.project-row')
    const btn = (name) => page.getByRole('button', { name, exact: true }).first()
    const cat = (name) => page.locator('.project-categories button').filter({ hasText: name }).first()
    const mode = (name) => page.locator('.project-tabs button').filter({ hasText: name }).first()
    const overflow = async () =>
      assert.deepEqual(
        await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              '.frame,#news-body,.view-github,.project-tabs,.projects-topline,.project-categories,.project-tasks,.project-filters,.project-presets,.project-columns,.project-row,.project-main,.repo-body,.titlebar,.project-foot,.ant-modal'
            )
          ]
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => [e.className, e.scrollWidth, e.clientWidth])
        ),
        []
      )
    const min = page.getByLabel('最低星数', { exact: true })
    const max = page.getByLabel('最高星数', { exact: true })
    const current = () => rows.evaluateAll((list) => list.map((r) => r.dataset.repo))
    const count = async (node, n) => {
      const text = (await node.textContent()).replaceAll(',', '').trim()
      assert.equal(Number(text.match(/\d+$/)?.[0]), n, text)
    }
    let size = restart ? 50 : 20
    async function checkRows(items, index = 1) {
      const start = (index - 1) * size
      const expected = items.slice(start, start + size).length
      await page.waitForFunction((n) => document.querySelectorAll('.project-row').length === n, expected)
      const repos = await current()
      assert.equal(new Set(repos).size, expected)
      const all = new Set(items.map((p) => p.repo))
      for (const repo of repos) assert.ok(all.has(repo), 'Unexpected project ' + repo)
      if (expected) {
        assert.equal(Number(await rows.first().locator('.repo-number').innerText()), start + 1)
        await rows.first().getByRole('button').first().waitFor()
      }
      return repos
    }
    async function choose(field, options) {
      await page.locator('.project-' + field).click()
      if (field === 'lang') await shot('lang')
      for (const label of [options].flat())
        await page
          .locator('.ant-select-dropdown:visible .ant-select-item-option[title="' + label + '"]')
          .click()
      await page.keyboard.press('Escape')
      await page.locator('.ant-select-dropdown:visible').first().waitFor({ state: 'hidden' })
    }
    async function advanced() {
      if (!(await page.locator('.project-created').isVisible())) await btn('更多筛选').click()
      for (const name of ['created', 'pushed', 'license', 'kind'])
        await page.locator('.project-' + name).waitFor()
    }
    async function pageSize(value) {
      await choose('page-size', value + ' 条/页')
      size = value
      await checkRows(projects)
    }
    async function openInfo(repo) {
      await btn('查看项目 ' + repo).click()
      await page.locator('.project-info').waitFor()
      // A transparent dialog may have a valid bounding box and still block all input.
      await page.waitForFunction(() => {
        const modal = document.querySelector('.project-modal')
        if (!modal?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false
        const r = modal.getBoundingClientRect()
        return (
          Number(getComputedStyle(modal).opacity) === 1 &&
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1 &&
          modal.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
      })
      return page.locator('.project-info').innerText()
    }
    async function closeInfo() {
      await page.keyboard.press('Escape')
      await page.locator('.project-info').waitFor({ state: 'hidden' })
    }
    await page.locator('.view-home').waitFor()
    const book = await library()
    // A moving clock would eventually age all the bundled candidates out.
    const day = restart && live ? book.asOf : '2026-12-16'
    await page.clock.setSystemTime(new Date(day + 'T12:00:00Z'))
    await page.reload()
    await btn('GitHub 项目').click()
    await rows.first().waitFor()
    const data = await snapshot()
    assert.equal(data.version, require('../package.json').version)
    assert.ok(!data.sources.some((s) => s.group === 'github'))
    assert.ok(!data.entries.some((e) => e.source.startsWith('gh-') || e.source === 'github-picks'))
    assert.equal(data.prefs.interval, 0)
    assert.equal(data.prefs.aiProvider, 'local')
    assert.equal(book.saved.length, restart ? 1 : 0)
    const projects = [
      ...new Map([...(book.discovery || []), ...book.projects].map((p) => [p.repo.toLowerCase(), p])).values()
    ]
    assert.equal(projects.length, book.projects.length + book.discovery.length, 'Duplicate discovery results')
    const inDays = (stamp, days) =>
      stamp.slice(0, 10) <= day &&
      stamp.slice(0, 10) >= new Date(Date.parse(day) - days * 86400000).toISOString().slice(0, 10)
    const risers = book.projects
      .filter((p) => p.gain >= 2000)
      .sort((a, b) => b.gain - a.gain || b.stars - a.stars)
    const classic = book.projects.filter((p) => p.classic)
    const geo = projects.filter((p) => p.cat.includes('GEO'))
    const potential = projects.filter(
      (p) => p.stars >= 5 && p.stars <= 500 && inDays(p.created, 90) && inDays(p.pushed, 14)
    )
    const withTrend = risers.find((p) => p.trend?.length)
    const languages = ['JavaScript', 'TypeScript']
    const byLanguage = (p) => languages.includes(p.language)
    const sample = projects.filter(
      (p) => byLanguage(p) && p.stars >= 10 && p.stars <= 500 && p.license === 'MIT'
    )
    const presetName = '前端工具 · MIT'
    const preset = page.locator('.project-presets button').filter({ hasText: presetName }).first()
    async function verifySample() {
      assert.equal(await min.inputValue(), '10')
      assert.equal(await max.inputValue(), '500')
      await count(cat('全部'), sample.length)
      const repos = await checkRows(sample)
      assert.deepEqual(
        repos.map((repo) => sample.find((p) => p.repo === repo).stars),
        sample
          .map((p) => p.stars)
          .sort((a, b) => b - a)
          .slice(0, size)
      )
    }

    console.log('GitHub', book.asOf, data.version, {
      projects: projects.length,
      classic: classic.length,
      rising: risers.length,
      geo: geo.length,
      potential: potential.length
    })
    assert.ok(withTrend && classic.length >= 75 && projects.length > classic.length + risers.length)
    assert.ok(geo.length > 3 && potential.length > 3 && sample.length > 3)
    assert.equal(await mode('发现项目').getAttribute('aria-pressed'), 'true')
    await count(mode('发现项目'), projects.length)
    await count(mode('潜力项目'), potential.length)
    await count(mode('近 14 天飙升'), risers.length)
    await count(mode('经典项目'), classic.length)
    const first = await checkRows(projects)
    if (!restart) {
      await btn('从 GitHub 搜索').waitFor()
      await shot('github')
      for (const [category, label] of Object.entries({
        UI: 'UI 与动效',
        FN: '功能组件',
        SEO: 'SEO',
        GEO: 'GEO',
        DEV: '开发工具',
        AI: 'AI 开发',
        BE: '后端与数据',
        DESK: '桌面开发'
      })) {
        const matching = projects.filter((p) => p.cat.includes(category))
        await count(cat(label), matching.length)
        await cat(label).click()
        await checkRows(matching)
        if (category === 'GEO') {
          await shot('geo')
          for (const task of ['AI 提及与引用', '站点诊断', '内容优化', '研究与指南', '其他工具']) {
            const scoped = matching.filter((p) => p.tasks?.GEO?.includes(task))
            if (!scoped.length) continue
            await btn(task).click()
            await checkRows(scoped)
          }
          await btn('全部用途').click()
          await checkRows(matching)
        }
      }
      await cat('全部').click()
      await btn('下一页').click()
      const second = await checkRows(projects, 2)
      assert.ok(second.every((repo) => !first.includes(repo)))
      await btn('上一页').click()
      assert.deepEqual(await checkRows(projects), first)
      await pageSize(100)
      await pageSize(50)
      await btn('下一页').click()
      await checkRows(projects, 2)
      await mode('潜力项目').click()
      await checkRows(potential)
      await shot('potential')
      // Widening a preset carries all other fields into discovery, never a hidden floor.
      await min.fill('0')
      assert.equal(await mode('发现项目').getAttribute('aria-pressed'), 'true')
      await checkRows(projects.filter((p) => p.stars <= 500 && inDays(p.created, 90) && inDays(p.pushed, 14)))
      await btn('重置筛选').click()
      await max.fill('0')
      const zeros = projects.filter((p) => p.stars === 0)
      assert.ok(zeros.length > 20)
      await checkRows(zeros)
      await min.fill('1')
      await checkRows([])
      await page.getByText('最低星数不能高于最高星数').waitFor()
      assert.ok(await btn('从 GitHub 搜索').isDisabled())
      await mode('近 14 天飙升').click()
      assert.deepEqual(
        await checkRows(risers),
        risers.slice(0, size).map((p) => p.repo)
      )
      assert.ok((await openInfo(withTrend.repo)).includes(withTrend.tip))
      const slider = page.getByRole('slider')
      await slider.focus()
      await slider.press('Home')
      assert.ok(
        (await page.locator('.chart-readout').innerText()).includes(
          (withTrend.stars - withTrend.gain).toLocaleString('en-US')
        )
      )
      await slider.press('End')
      assert.ok(
        (await page.locator('.chart-readout').innerText()).includes(withTrend.stars.toLocaleString('en-US'))
      )
      await shot('project')
      await btn('收藏项目').click()
      await btn('已收藏').waitFor()
      assert.equal((await library()).saved[0].repo, withTrend.repo)
      await closeInfo()
      const recent = risers.find((r) => r.basis === 'new')
      if (recent) {
        assert.ok((await openInfo(recent.repo)).includes('创建时 0 星'))
        assert.equal(await page.locator('.project-info .project-chart').count(), 0)
        await closeInfo()
      }
      await choose('sort', '累计星数')
      assert.equal(
        await rows.first().getAttribute('data-repo'),
        [...risers].sort((a, b) => b.stars - a.stars)[0].repo
      )
      await cat('UI 与动效').click()
      await checkRows(risers.filter((p) => p.cat.includes('UI')))
      await shot('ui')
      await mode('经典项目').click()
      await checkRows(classic)
      await shot('classic')
      await cat('SEO').click()
      await checkRows(classic.filter((p) => p.cat.includes('SEO')))
      await shot('seo')
      await btn('结构化数据').click()
      await checkRows(classic.filter((p) => p.tasks?.SEO?.includes('结构化数据')))
      await page.locator('[data-repo="google/schema-dts"]').waitFor()
      await btn('站点地图与收录').click()
      await page.locator('[data-repo="google/robotstxt"]').waitFor()
      await btn('全部用途').click()
      await page.keyboard.press('Control+k')
      await page.keyboard.type('sitemap')
      await page.locator('[data-repo="iamvishnusankar/next-sitemap"]').waitFor()
      assert.ok((await rows.count()) >= 2)
      await page.keyboard.press('Escape')
      await mode('发现项目').click()
      await choose('lang', languages)
      await checkRows(projects.filter(byLanguage))
      await count(cat('SEO'), projects.filter((p) => byLanguage(p) && p.cat.includes('SEO')).length)
      await min.fill('10')
      await max.fill('500')
      await advanced()
      await choose('license', 'MIT')
      await choose('sort', '累计星数')
      await verifySample()
      await shot('filters')
      await btn('保存筛选').click()
      await page.getByLabel('筛选名称', { exact: true }).fill(presetName)
      await btn('确认保存').click()
      await preset.waitFor()
      await btn('重置筛选').click()
      await checkRows(projects)
      // Recreate the potential set independently with the general filters.
      await min.fill('5')
      await max.fill('500')
      await advanced()
      await choose('created', '近 90 天')
      await choose('pushed', '近 14 天')
      await count(cat('全部'), potential.length)
      await checkRows(potential)
      const kind = potential.find((p) => p.types?.length).types[0]
      await choose('kind', kind)
      const typed = potential.filter((p) => p.types?.includes(kind))
      await count(cat('全部'), typed.length)
      await checkRows(typed)
      await btn('重置筛选').click()
      await checkRows(projects)
      await advanced()
      await page.getByLabel('最低净增', { exact: true }).fill('50')
      await page.getByLabel('最低涨幅', { exact: true }).fill('1')
      const growing = projects.filter(
        (p) =>
          p.basis === 'snapshot' &&
          p.gain >= 50 &&
          p.stars > p.gain &&
          (100 * p.gain) / (p.stars - p.gain) >= 1
      )
      assert.ok(
        growing.some((p) => p.gain < 2000),
        'Custom growth filter must find non-rising projects'
      )
      await count(cat('全部'), growing.length)
      await checkRows(growing)
      await btn('重置筛选').click()
      await checkRows(projects)
      await page.keyboard.press('Control+k')
      await page.keyboard.type('no-match-tide-qa-8473651')
      await checkRows([])
      await shot('empty')
      await btn('重置筛选').click()
      await checkRows(projects)
      // A failed remote request must not silently discard this local selection.
      await cat('GEO').click()
      const before = await checkRows(geo)
      await btn('从 GitHub 搜索').click()
      await page
        .getByText(/已保留本地项目/)
        .first()
        .waitFor()
      assert.equal(await cat('GEO').getAttribute('aria-pressed'), 'true')
      assert.deepEqual(await checkRows(geo), before)
    } else {
      // A new Electron process reuses only the isolated profile created above.
      await preset.click()
      await verifySample()
      await btn('删除筛选 ' + presetName).click()
      await preset.waitFor({ state: 'hidden' })
      await verifySample()
      await btn('重置筛选').click()
      await checkRows(projects)
      await btn('项目收藏 1').click()
      assert.deepEqual(await checkRows(book.saved), [withTrend.repo])
      await btn('取消收藏 ' + withTrend.repo).click()
      await page.getByText('还没有收藏项目', { exact: true }).waitFor()
      assert.equal((await library()).saved.length, 0)
      await mode('发现项目').click()
      await cat('GEO').click()
      await btn('切换至深色').click()
      await btn('切换至浅色').waitFor()
      await shot('dark')
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 610))
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await shot('compact')
      await advanced()
      await shot('compact-filters')
      await btn('切换至浅色').click()
      await mode('经典项目').click()
      await cat('SEO').click()
      await shot('compact-seo')
      await openInfo('GoogleChrome/lighthouse')
      await shot('compact-detail')
      assert.ok(
        await page.locator('.project-actions').evaluate((e) => e.getBoundingClientRect().bottom < innerHeight)
      )
      await closeInfo()
      await btn('今日速览').click()
      await page.locator('.view-home').waitFor()
      assert.equal(await page.locator('.project-search').count(), 0)
      await btn('GitHub 项目').click()
      await rows.first().waitFor()
      assert.equal(await page.locator('.project-search').count(), 1)
      await checkRows(projects)
      if (live) {
        await page.keyboard.press('Control+r')
        await page.locator('button[aria-label="刷新项目"][disabled]').waitFor()
        await page.locator('button[aria-label="刷新项目"]:not([disabled])').waitFor({ timeout: 100000 })
        const updated = await library()
        console.log(
          'Live',
          updated.asOf,
          updated.projects.length,
          updated.notice,
          book.updated,
          updated.updated
        )
        assert.ok(updated.updated > book.updated)
        assert.ok(updated.projects.filter((p) => p.gain >= 2000).length > 0)
      }
    }
    assert.deepEqual(errors, [])
    console.log(
      restart
        ? 'PASS restart, saved filters, bookmarks, dark mode and compact layout'
        : 'PASS discovery, GEO, potential, paging, filters, classic, rising and charts'
    )
  } catch (e) {
    if (page && !page.isClosed())
      await page.screenshot({ path: path.join(dir, 'failure.png') }).catch(() => {})
    throw e
  } finally {
    await app.close().catch(() => {})
  }
}
await run(false)
await run(true)
