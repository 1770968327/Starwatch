import { sync, task, host, emit, Bytes, reply } from './bridge'
import { morningText, originalText, paperFrom } from '../shared/daily'
import { hash } from '../domain/parse'
import { accountOf } from '../domain/twitter'
import { NewsService } from '../domain/service'
import { translateExcerpt } from '../domain/local-language'
import { CodexCli } from '../domain/codex'
import { entryQuery, NewsStore } from '../domain/store'
import { ProjectLibrary } from '../domain/projects'
import { briefNotice, sender, storyNotice, testNotice, type Notice } from '../domain/delivery'
import {
  CHANNELS,
  clip,
  cluster,
  dateKey,
  digest,
  titleOf,
  onlyAppearance,
  type NewsApi,
  type Signal
} from '../shared/model'
import { publicError, publicUrl } from './http'
import { purposes, tokenCount, unknownCount, CREDIT_SCALE } from '../shared/usage'

// The packaged EXE can verify its renderer using a throwaway profile, without starting the scheduler.

type Action = Exclude<keyof NewsApi, 'onEvent' | 'initialView' | 'control'>
const actions = new Map<Action, (...args: any[]) => unknown>()
function handle<K extends Action>(key: K, fn: (...args: Parameters<NewsApi[K]>) => unknown) {
  actions.set(key, fn)
}
const broadcast = (event: Signal) => emit(event)
const desktop = async (msg: Notice) =>
  host('notify', { ...msg, title: clip(msg.title, 58), detail: clip(msg.detail, 220) })
let store: NewsStore
let svc: NewsService
function boot(version: string, selfCheck: boolean) {
  store = new NewsStore(
    'news.sqlite',
    { encrypt: (text) => sync('encrypt', text), decrypt: (text) => sync('decrypt', text) },
    'seed'
  )
  if (selfCheck)
    store.set('prefs', {
      ...store.prefs(),
      interval: 0,
      images: false,
      autoTranslate: false,
      codexAutoTranslate: false,
      codexDaily: false,
      morning: false,
      weekly: false,
      breaking: false,
      channels: { desktop: false, wecom: false, server: false }
    })

  svc = new NewsService(store, {
    translateLocal: (lines) => task('translate', lines),
    codex: new CodexCli(),
    confirmUsage: async (reason, purpose, model, { totals }) => {
      const unknown = unknownCount(totals)
      const cost = totals.priced
        ? ' · 已估算 ' +
          totals.priced +
          ' 次，共 ' +
          Number((totals.units / CREDIT_SCALE).toFixed(8)) +
          ' 积分'
        : ''
      const scope = purpose === 'body' ? '仅翻译下一批' : '仅允许本次'

      return host('confirm', {
        scope,
        message: reason + '，仍要继续吗？',
        detail:
          '速览今日已调用 ' +
          totals.calls +
          ' 次，已知 ' +
          tokenCount(totals).toLocaleString('zh-CN') +
          ' Tokens' +
          cost +
          (unknown ? '，另有 ' + unknown + ' 次用量未知' : '') +
          '。\n\n' +
          model +
          ' · ' +
          purposes[purpose] +
          '将额外调用一次 Codex，可能消耗额度。' +
          '本次确认不会提高每日上限。'
      })
    },
    event: broadcast,
    send: sender(store, desktop),
    version,
    convert: async (b, maxWidth = 480) => new Bytes(await task('convert', [b, maxWidth])) as unknown as Buffer
  })
  const library = new ProjectLibrary(store)
  handle('projects', (refresh) => (refresh === true ? library.refresh() : library.current()))
  handle('trending', () => library.trending())
  handle('searchProjects', (q, more) => library.search(q, more === true))
  handle('saveProject', (repo, value) => library.save(repo, value === true))
  handle('openProject', (repo) => host('link', library.url(repo)))
  handle('profile', (id) => {
    const s = store.sources().find((x) => x.id === id && x.group === 'twitter')
    if (!s) throw Error('该账号未订阅')
    return host('link', 'https://x.com/' + accountOf(s.url))
  })
  handle('makeDaily', () => svc.daily.run(Date.now(), svc.news()))
  handle('refresh', (scope) => svc.refresh(scope === 'search' || scope === 'failed' ? scope : undefined))
  handle('read', (ids, v, openedId) => store.mark(ids, 'readAt', v === true, openedId))
  handle('clearHistory', () => store.clearHistory())
  handle('save', (ids, v) => store.mark(ids, 'savedAt', v === true))
  handle('source', (action, payload) => svc.source(action, payload))
  handle('configure', async (changes) => {
    const old = store.prefs()
    const next = store.configure(changes)
    if (onlyAppearance(changes)) {
      // A palette change shouldn't make every window fetch the story archive.
      broadcast({ kind: 'appearance', appearance: { theme: next.theme, motion: next.motion } })
      return
    }
    if (next.startup !== old.startup) {
      try {
        await host('startup', next.startup)
      } catch (error) {
        store.set('prefs', { ...store.prefs(), startup: old.startup })
        throw error
      }
    }
    broadcast({ kind: 'change' })
  })
  handle('checkModel', () => svc.checkModel())
  handle('codexInfo', (refresh) => svc.codexInfo(refresh === true))
  handle('usageToday', () => svc.usage.today())
  handle('usageReport', (query) => svc.usage.report(query))
  handle('exportUsage', async (query) => {
    const csv = svc.usage.csv(query)
    return host('save', { name: csv.name, content: csv.data })
  })
  handle('saveLimits', (limits) => svc.usage.save(limits))
  handle('testCodex', (model) => svc.testCodex(model))
  handle('cancelCodexTest', () => svc.cancelCodexTest())
  handle('translate', (id, mode) => svc.translate(id, mode))
  handle('translateExcerpt', async (text, postId) => {
    const local = () => translateExcerpt(text, (lines) => task('translate', lines), !!postId)
    if (typeof postId !== 'string' || !postId || postId.length > 128) return local()
    const story = store.story(postId)
    if (!story?.source.startsWith('x-') || story.lang !== 'en' || originalText(story) !== text) return local()
    const revision = hash('opus-en-zh-v1\n' + text)
    const cached = store.postTranslation(postId, revision)
    if (cached) return { text: cached, partial: false }
    const result = await local()
    if (!result.partial && result.text.length <= 12000) {
      const current = store.story(postId)
      if (current && originalText(current) === text) {
        try {
          store.savePostTranslation(postId, revision, result.text)
        } catch {
          // A full disk must not discard a translation the reader can already use.
        }
      }
    }
    return result
  })
  handle('detail', async (id, force) => svc.full.attach(id, await svc.detail(id, force === true)))
  handle('translateBody', (id, rev, provider, continuation) =>
    svc.full.step(id, rev, provider, continuation === true)
  )
  handle('pauseBody', (id) => svc.full.pause(id))
  handle('illustration', (id, index) => svc.illustration(id, index))
  handle('picture', (id) => svc.picture(id))
  handle('open', (id) => host('link', publicUrl(svc.get(id).url).href))
  handle('test', async (ch) => {
    try {
      return await svc.notifier.dispatch(ch, testNotice())
    } finally {
      broadcast({ kind: 'change' })
    }
  })
  handle('share', async (ch, type, id) => {
    if (!CHANNELS.includes(ch) || !['story', 'morning', 'weekly'].includes(type)) throw Error('不支持的内容')
    const n =
      type === 'story'
        ? storyNotice(svc.get(id!), 'manual')
        : briefNotice(type, svc.news(), Date.now(), store.prefs(), svc.daily.current(Date.now()))
    if (!n.items.length) throw Error('本期没有新闻')
    try {
      return await svc.notifier.dispatch(ch, { ...n, type: 'manual' })
    } finally {
      broadcast({ kind: 'change' })
    }
  })
  handle('export', async (type) => {
    const now = Date.now()
    if (!['saved', 'morning', 'weekly'].includes(type)) throw Error('不支持的格式')
    let md = ''
    if (type === 'saved') {
      const items = cluster(store.entries().filter((s) => s.savedAt)).sort((a, b) => b.savedAt - a.savedAt)
      if (!items.length) throw Error('暂无收藏')
      md =
        '# 速览 · 我的收藏\n\n' +
        items
          .map(
            (s) => '## ' + titleOf(s) + '\n\n' + s.sourceName + ' · ' + dateKey(s.published) + '\n\n' + s.url
          )
          .join('\n\n')
    } else if (type === 'morning') {
      const paper = paperFrom(
        svc.daily.current(now),
        svc.news(),
        now,
        store.prefs(),
        new Set(
          store
            .sources()
            .filter((s) => s.group === 'official')
            .map((s) => s.id)
        )
      )
      if (!paper.cards.length) throw Error('本期没有新闻')
      md = morningText(paper)
    } else {
      const brief = digest(type, svc.news(), now, store.prefs())
      if (!brief.items.length) throw Error('本期没有新闻')
      md = '# ' + brief.headline + '\n\n' + brief.text
    }
    const name =
      '速览-' +
      (type === 'saved' ? '收藏' : type === 'morning' ? '早报' : '周报') +
      '-' +
      dateKey(now) +
      '.md'
    return host('save', { name, content: '\ufeff' + md + '\n' })
  })

  return JSON.stringify(store.get('window', { width: 1392, height: 890, max: false }))
}
Object.assign(globalThis, {
  boot,
  entryQuery,
  // The Rust owner reads the entries on this same turn, without a JSON trip through QuickJS.
  snapshotMeta: () => JSON.stringify(svc.snapshot([])),
  start: () => svc.start(),
  tick: () =>
    void svc.tick().catch(() => broadcast({ kind: 'notice', message: '自动更新遇到问题，请稍后刷新' })),
  stop: () => {
    svc.stop()
    store.close()
  },
  bounds: (data: string) => store.set('window', JSON.parse(data)),
  async dispatch(id: number, op: Action, raw: string) {
    try {
      const fn = actions.get(op)
      if (!fn) throw Error('未知操作')
      const data = await fn(...JSON.parse(raw))
      reply(id, { ok: true, data })
    } catch (e) {
      reply(id, { ok: false, error: publicError(e), data: null })
    }
  }
})
