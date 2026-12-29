import {
  DAY,
  HOUR,
  alertStamp,
  cluster,
  visibleEntries,
  dateKey,
  clock,
  type Progress,
  type Signal,
  type Source,
  type Story,
  type Article,
  type Snapshot,
  type ModelCheck,
  type TranslationMode,
  type CodexInfo,
  type CodexProbe,
  type Preferences,
  validCodexModel,
  codexPaused,
  cloudPaused
} from '../shared/model'
import { officialX, priorityX, priorityXIds } from '../shared/official'
import { redditCommunities } from '../shared/channels'
import { activeSearch, hnStories, redditStories, hnDiscussion } from './radar'
import { linkOfficialUpdates } from '../shared/overview'
import { fetchArticle } from './article'
import { parseFeed, hash, clean, channelAddress } from './parse'
import { publicUrl, pool, request, publicError } from '../rules/http'
import { NewsStore } from './store'
import { geekIndex, leiphoneIndex } from './sources'
import { DailyEditor } from './daily'
import { translate, checkModel, modelFailure, summaryMessages, recordSummary } from './language'
import { codexFailure, type CodexRunner } from './codex'
import { localSummary, type LocalTranslator } from './local-language'
import { Notifier, type Sender } from './delivery'
import { collectReplies } from './replies'
import { accountOf, twitterFeed, readTimeline, PublicXIndex, indexTtl } from './twitter'
import { FullText } from './fulltext'
import { UsageLedger, UsageDenied, type ConfirmUsage } from './usage'
import { protection } from '../shared/usage'

type Scope = 'all' | 'scheduled' | 'due' | 'failed' | 'search'
const minute = 60000
export function dueSource(s: Source, p: Preferences, now: number) {
  if (!s.enabled || !p.interval) return false
  if (s.retryAt && s.error) return now >= s.retryAt
  const age = now - (s.lastCheck || 0)
  if (s.error) return age >= 10 * minute
  if (s.searchTerm) return age >= 30 * minute
  return p.fastPriority && priorityX(s) && age >= 10 * minute
}
type Hooks = {
  event: (s: Signal) => void
  version: string
  send: Sender
  convert: (b: Buffer, maxWidth?: number) => Promise<Buffer>
  fetch?: typeof request
  translateLocal?: LocalTranslator
  codex?: CodexRunner
  confirmUsage?: ConfirmUsage
}
export class NewsService {
  private pending?: Promise<Progress>
  private sync?: Progress
  private translationBusy = false
  private translations = new Map<string, Promise<Story>>()
  private checking?: { revision: number; result: Promise<ModelCheck> }
  private lastModelRequest = 0
  private lastCodexRequest = 0
  private testing?: { model: string; started: number; controller: AbortController }
  private stopped = false
  private pictures = new Map<string, Promise<string>>()
  private details = new Map<string, Promise<Article>>()
  private figures = new Map<string, Promise<string>>()
  private fetch: typeof request
  private lastTick = -1
  notifier: Notifier
  readonly daily: DailyEditor
  readonly full: FullText
  readonly usage: UsageLedger
  constructor(
    public store: NewsStore,
    private hooks: Hooks
  ) {
    this.notifier = new Notifier(store, hooks.send)
    this.fetch = hooks.fetch || request
    this.daily = new DailyEditor(store, hooks.codex, () => hooks.event({ kind: 'change' }))
    this.usage = new UsageLedger(store, hooks.event, hooks.confirmUsage)
    hooks.codex?.track?.(this.usage)
    this.full = new FullText(store, {
      ...hooks,
      onCheck: (provider, check) => {
        if (provider === 'api') this.lastModelRequest++
        else this.lastCodexRequest++
        store.set(provider === 'api' ? 'ai.check' : 'codex.check', check)
        hooks.event({ kind: 'change' })
      }
    })
  }
  start() {
    if (this.store.prefs().interval > 0) void this.refresh('scheduled').catch(() => {})
    else void this.tick()
  }
  stop() {
    this.stopped = true
    this.testing?.controller.abort()
    this.daily.stop()
    this.full.stop()
    this.hooks.codex?.stop()
    this.usage.stop()
  }
  async tick(now = Date.now()) {
    if (this.stopped || this.pending || this.lastTick === Math.floor(now / minute)) return
    const pref = this.store.prefs()
    const lastAttempt = this.store.get<number>('lastAttempt', 0)
    const refreshForEdition =
      this.daily.due(now, pref) &&
      (dateKey(lastAttempt) !== dateKey(now) ||
        (clock(lastAttempt) < pref.morningAt && now - lastAttempt > 10 * 60000))
    if (pref.interval > 0 && (refreshForEdition || now - lastAttempt >= pref.interval * 60000)) {
      await this.refresh('scheduled', now)
      return
    }
    if (pref.interval && this.store.sources().some((s) => dueSource(s, pref, now))) {
      await this.refresh('due', now)
      return
    }
    if (!this.sync && this.lastTick !== Math.floor(now / 60000)) await this.alerts(now)
  }
  private async alerts(now: number) {
    this.lastTick = Math.floor(now / 60000)
    if (!this.store.get<number>('lastSync', 0)) return
    const sources = this.store.sources()
    const pref = this.store.prefs()
    if (this.daily.due(now, pref) && !this.daily.busy) {
      void this.daily
        .run(now, this.news(), true)
        .catch(() => {})
        .finally(() => {
          if (!this.stopped && (this.daily.current(now) || this.daily.error(now))) this.lastTick = -1
        })
    }
    // A user may disable a feed while alerts are queued for quiet hours. Re-enabling
    // the account starts a fresh eligibility window, including after a restart.
    const following = new Map(
      sources.filter((s) => s.group === 'twitter').map((s) => [s.id, s.followedSince || 0])
    )
    const changed = await this.notifier.run(
      now,
      linkOfficialUpdates(
        cluster(
          visibleEntries(this.store.entries(), pref, sources, true).filter((s) =>
            s.source.startsWith('x-')
              ? s.published >= (following.get(s.source) ?? 0)
              : pref.preference === 'mixed' || s.lang === pref.preference
          )
        ),
        now
      ),
      new Set(sources.filter((s) => s.group === 'official').map((x) => x.id)),
      this.daily.busy ? null : this.daily.current(now)
    )
    if (changed) this.hooks.event({ kind: 'change' })
  }
  news() {
    return cluster(visibleEntries(this.store.entries(), this.store.prefs(), this.store.sources()))
  }
  snapshot(entries = this.store.entries()): Snapshot {
    const keys = this.store.keys()
    return {
      entries,
      sources: this.store.sources().map(({ etag, modified, ...s }) => s),
      deliveries: this.store.logs(),
      daily: this.daily.current(Date.now()),
      dailyBusy: this.daily.busy,
      dailyError: this.daily.busy ? '' : this.daily.error(Date.now()),
      xReport: this.store.get('x.report', undefined),
      prefs: this.store.prefs(),
      lastSync: this.store.get('lastSync', 0),
      lastAttempt: this.store.get('lastAttempt', 0),
      secrets: keys,
      modelCheck: this.modelStatus(),
      codexCheck: this.codexStatus(),
      codexProbes: this.store.get<CodexProbe[]>('codex.probes', []),
      testingCodex: this.testing ? { model: this.testing.model, started: this.testing.started } : undefined,
      version: this.hooks.version,
      offlineSeed: this.store.get('seed', 0),
      sync: this.sync,
      lockWarning: this.store.lockWarning
    }
  }
  get(id: string) {
    if (typeof id !== 'string') throw Error('文章无效')
    const doc = this.store.story(id)
    if (!doc) throw Error('此报道已不在本地，请刷新')
    return doc
  }
  async source(action: 'add' | 'toggle' | 'remove' | 'priority', input: Partial<Source>) {
    if (this.pending) throw Error('正在同步来源，请在同步完成后再修改')
    const sources = this.store.sources()
    if (action === 'add') {
      const handle = input.group === 'twitter' ? accountOf(input.url || '') : ''
      const url = publicUrl(handle ? 'https://x.com/' + handle : input.url?.trim() || '')
      url.hash = ''
      const channel = !handle && channelAddress(url)
      const name = clean(input.name || '') || (channel && channel.slice(0, 32)) || url.hostname
      if (name.length > 32) throw Error('名称最多 32 个字符')
      if (sources.some((s) => s.url === url.href)) throw Error('此订阅源已存在')
      if (handle && sources.filter((s) => s.group === 'twitter').length >= 60)
        throw Error('最多关注 60 个公开账号')
      if (!handle && sources.filter((s) => s.group === 'custom').length >= 50)
        throw Error('最多保留 50 个自定义订阅')
      const source: Source = handle
        ? {
            id: 'x-' + handle,
            url: url.href,
            name: '@' + handle,
            group: 'twitter',
            enabled: true,
            lang: 'en'
          }
        : {
            id: 'rss-' + hash(url.href),
            url: url.href,
            name,
            group: 'custom',
            enabled: true,
            lang: input.lang === 'en' ? 'en' : 'zh',
            filter: input.filter === true
          }
      const articles = handle
        ? await twitterFeed(source, this.fetch)
        : parseFeed((await this.fetch(source.url)).data.toString('utf8'), source)
      if (this.store.sources().some((s) => s.id === source.id || s.url === source.url))
        throw Error('该来源已存在')
      this.store.transaction(() => {
        this.store.setSource({
          ...source,
          ...(handle ? { followedSince: Date.now() } : {}),
          count: articles.length,
          lastCheck: Date.now(),
          lastSuccess: Date.now()
        })
        this.store.ingest(articles)
        if (articles.length) this.store.set('lastSync', Date.now())
      })
    } else if (action === 'priority') {
      const source = sources.find((s) => s.id === input.id)
      if (
        !source ||
        source.group !== 'twitter' ||
        officialX(source.id) ||
        typeof input.xPriority !== 'boolean'
      )
        throw Error('请选择可调整提醒优先级的 X 账号')
      this.store.setSource({ ...source, xPriority: input.xPriority })
    } else if (action === 'toggle' || action === 'remove') {
      const source = sources.find((s) => s.id === input.id)
      if (!source) throw Error('来源不存在')
      if (
        source.enabled &&
        sources.filter((s) => s.enabled).length === 1 &&
        !(action === 'toggle' && input.enabled)
      )
        throw Error('请至少保留一个开启的来源')
      if (action === 'remove') this.store.removeSource(source.id)
      else
        this.store.setSource({
          ...source,
          ...(source.group === 'twitter' && !source.enabled && input.enabled
            ? { followedSince: Date.now() }
            : {}),
          enabled: input.enabled === true
        })
    } else throw Error('不支持的操作')
    this.hooks.event({ kind: 'change' })
  }
  private scope?: Scope
  refresh(scope: Scope = 'all', now = Date.now()): Promise<Progress> {
    if (this.pending) {
      if (this.scope === scope || this.scope === 'all') return this.pending
      return this.pending.then(() => this.refresh(scope))
    }
    this.scope = scope
    this.pending = this.collect(scope, now).finally(() => {
      this.pending = undefined
      this.sync = undefined
      // Targeted refreshes do not advance lastAttempt. Clear both progress
      // listeners even if the snapshot's sync value was undefined before and after.
      this.hooks.event({ kind: 'sync' })
      // Publish the completed snapshot only after releasing the sync state.
      // Both scheduled and manual refreshes use this notification.
      this.hooks.event({ kind: 'change' })
    })
    return this.pending
  }
  private async collect(scope: Scope, now: number) {
    const pref = this.store.prefs()
    const full = scope === 'all' || scope === 'scheduled'
    const sources = this.store.sources().filter((s) => {
      if (!s.enabled) return false
      if (scope === 'due') return dueSource(s, pref, now)
      if (scope === 'search') return !!s.searchTerm
      if (scope === 'failed') return !!(s.error || s.partial || s.xPartial)
      if (scope === 'scheduled' && ((s.retryAt || 0) > now || (s.searchTerm && !dueSource(s, pref, now))))
        return false
      return true
    })
    const prev = this.store.get<number>('lastSync', 0)
    if (full) this.store.set('lastAttempt', now)
    const added: Story[] = []
    const threads: Story[] = []
    const p: Progress = { done: 0, total: sources.length, failed: 0, added: 0 }
    const signal = () => {
      this.sync = { ...p }
      this.hooks.event({ kind: 'sync', progress: this.sync })
    }
    if (!sources.length) {
      if (full) await this.alerts(now)
      return p
    }
    const index = this.store.prefs().xPublicIndex ? new PublicXIndex((id) => this.store.story(id)) : undefined
    signal()
    const syncOne = async (original: Source) => {
      const s = { ...original }
      if (this.stopped) return
      if ((s.retryAt || 0) > now && /429|请求过于频繁|已限流/.test(s.error || '')) {
        p.failed++
        p.done++
        signal()
        return
      }
      if (
        s.id.startsWith('reddit-') &&
        s.lastCheck &&
        /429|请求过于频繁/.test(s.error || '') &&
        now - s.lastCheck < 2 * HOUR
      ) {
        p.done++
        p.failed++
        signal()
        return
      }
      const headers: Record<string, string> = {}
      if (s.etag) headers['If-None-Match'] = s.etag
      if (s.modified) headers['If-Modified-Since'] = s.modified
      const ingest = (items: Story[]) => {
        const inserted = this.store.transaction(() => this.store.ingest(items))
        if (s.lastSuccess && prev) added.push(...inserted)
        p.added += inserted.length
        s.count = items.length
      }
      const community = redditCommunities.get(s.id)
      s.partial = undefined
      try {
        if (s.searchTerm) {
          if (!this.store.prefs().searches.includes(s.searchTerm)) {
            p.done++
            signal()
            return
          }
          const result = await activeSearch(s, this.fetch, now)
          if (!this.store.prefs().searches.includes(s.searchTerm)) {
            p.done++
            signal()
            return
          }
          s.route = result.route
          s.partial = result.partial || undefined
          ingest(result.items)
        } else if (s.group === 'twitter') {
          if (
            scope !== 'all' &&
            scope !== 'failed' &&
            s.xIndexAt &&
            !s.error &&
            pref.xPublicIndex &&
            now >= s.xIndexAt &&
            now - s.xIndexAt < indexTtl(s)
          ) {
            p.cached = (p.cached || 0) + 1
            p.done++
            signal()
            return
          }
          const result = await readTimeline(s, this.fetch, now, index)
          if (result.cached) {
            p.cached = (p.cached || 0) + 1
            p.done++
            signal()
            return
          }
          const { items, indexed } = result
          // Never replace an existing full post, translation or discussion with a shorter embed.
          const fresh = indexed ? items.filter((item) => !this.store.story(item.id)) : items
          if (!indexed) threads.push(...items)
          const inserted = this.store.transaction(() => this.store.ingest(fresh))
          s.xIndexAt = indexed ? now : undefined
          s.xPartial = result.partial
          s.route = indexed ? 'X 预览' : 'X 主页'
          // A post may surface several refreshes late. Fence off only the initial backlog.
          const baseline = s.followedSince ?? s.lastSuccess ?? now
          s.followedSince = baseline
          if (s.lastSuccess && prev) added.push(...inserted.filter((item) => item.published >= baseline))
          p.added += inserted.length
          s.count = items.length
        } else if (community && pref.redditDirect) {
          try {
            const items = await redditStories(s, community, this.fetch, now)
            s.route = 'Reddit 直连'
            ingest(items)
          } catch (e) {
            s.partial = 'Reddit · ' + publicError(e)
            const res = await this.fetch(s.url, { timeout: 8500 })
            s.route = 'HN 收录'
            ingest(parseFeed(res.data.toString('utf8'), s, now))
          }
          s.etag = s.modified = undefined
        } else {
          const cap = s.id === 'codex' ? 10 * 1024 * 1024 : undefined
          let feed = s
          let res
          try {
            res = await this.fetch(s.url, { headers, cap, timeout: 10500 })
          } catch (e) {
            if (
              (s.id === 'geek' || s.id === 'leiphone') &&
              s.group === 'media' &&
              /^(HTTP 403\b|请求超时|网络连接失败|数据接收中断)/.test(publicError(e))
            ) {
              // Keep conditional headers scoped to their original host.
              feed = s.id === 'geek' ? geekIndex : leiphoneIndex
              res = await this.fetch(feed.url, { timeout: 8500 }).catch((err) => {
                throw Error(s.name + '无法访问，Google 新闻也未能读取 · ' + publicError(err))
              })
              if (res.code === 304) throw Error('Google 新闻未返回' + s.name + '条目')
            } else if (s.id === 'hn') {
              const items = await hnStories(s, this.fetch, now)
              if (!items.length) throw e
              s.route = 'HN 搜索'
              s.partial = 'RSS · ' + publicError(e)
              ingest(items)
            } else {
              if (!/请求超时|网络连接失败|数据接收中断|HTTP 50[234]\b/.test(publicError(e))) throw e
              res = await this.fetch(s.url, {
                headers: { ...headers, Connection: 'close' },
                cap,
                timeout: 8500
              })
            }
          }
          if (res && res.code !== 304) {
            const items = parseFeed(res.data.toString('utf8'), feed, now)
            ingest(items)
            s.route = community ? 'HN 收录' : feed !== s ? 'Google 新闻' : '订阅源'
            s.googleNews = feed !== s || undefined
            if (feed === s) {
              s.etag = res.etag
              s.modified = res.modified
            }
          }
        }
        s.lastSuccess = Date.now()
        s.error = ''
        s.failures = 0
        s.retryAt = undefined
      } catch (e) {
        s.error = publicError(e)
        s.failures = (s.failures || 0) + 1
        const wait = /429|已限流|请求过于频繁/.test(s.error)
          ? community
            ? 120
            : 60
          : /HTTP (401|403|404)/.test(s.error)
            ? 120
            : Math.min(120, (priorityX(s) ? 5 : 10) * 2 ** Math.min(5, s.failures - 1))
        s.retryAt = Date.now() + wait * minute
        p.failed++
      }
      s.lastCheck = Date.now()
      const latest = this.store.sources().find((x) => x.id === s.id)
      if (latest)
        this.store.setSource({
          ...s,
          enabled: latest.enabled,
          xPriority: latest.xPriority,
          ...(latest.followedSince && latest.followedSince > (s.followedSince || 0)
            ? { followedSince: latest.followedSince }
            : {})
        })
      p.done++
      signal()
      if (!prev && p.done < p.total && (p.done === 5 || p.done === Math.max(1, p.total - 3)))
        this.hooks.event({ kind: 'change' })
    }
    // An index lookup can require several requests. Keep other sources moving
    // while limiting public X reads to two accounts at once.
    const social = sources
      .filter((s) => s.group === 'twitter')
      .sort((a, b) => Number(priorityX(b)) - Number(priorityX(a)))
    const other = sources.filter((s) => s.group !== 'twitter')
    const search = other.filter((s) => s.searchTerm)
    await Promise.all([
      pool(social, 2, syncOne),
      pool(
        other.filter((s) => !s.searchTerm),
        6 - Math.min(2, social.length) - (search.length ? 2 : 0),
        syncOne
      ),
      pool(search, 1, syncOne)
    ])
    const accounts = this.store.sources().filter((s) => s.group === 'twitter' && s.enabled)
    let extra = 0
    if (full && accounts.length && !this.stopped) {
      const replies = await collectReplies(
        this.store,
        this.fetch,
        accounts,
        threads.filter((t) => accounts.some((a) => a.id === t.source)),
        now
      ).catch(() => [] as Story[])
      if (replies.length && !this.stopped) {
        const inserted = this.store.transaction(() => this.store.ingest(replies))
        extra = inserted.length
        p.added += extra
        if (prev)
          added.push(
            ...inserted.filter(
              (r) =>
                r.xReply && r.published >= (accounts.find((s) => s.id === r.source)?.followedSince ?? now)
            )
          )
      }
    }
    const updated = p.total - p.failed - (p.cached || 0)
    if (!updated && !extra && !this.stopped) void this.alerts(Date.now()).catch(() => {})
    if (updated > 0 || extra) {
      this.store.set('lastSync', Date.now())
      const recent = this.store.get<string[]>('recent', [])
      const priorities = priorityXIds(accounts)
      const events = added
        .filter((s) => alertStamp(s) >= now - (priorities.has(s.source) ? DAY : 4 * HOUR))
        .map((s) => s.event)
      this.store.set('recent', Array.from(new Set([...recent, ...events])).slice(-400))
    }
    if (this.store.get('pruned', '') !== dateKey(now)) {
      this.store.prune()
      this.store.set('pruned', dateKey(now))
    }
    if (updated > 0 || extra) {
      void this.alerts(Date.now()).catch(() => {})
      if (!added.length || !full) return p
      const newIds = new Set(added.map((s) => s.id))
      const candidates = this.news().filter(
        (s) => newIds.has(s.id) && !s.related.some((other) => !!other.translated || !newIds.has(other.id))
      )
      void this.daily
        .settled()
        .then(() => {
          if (!this.stopped) return this.autoTranslate(candidates)
        })
        .catch(() => {})
    }
    return p
  }
  private automatic(p: Preferences) {
    if (p.aiProvider === 'codex')
      return (
        p.codexAutoTranslate &&
        !!this.hooks.codex &&
        !codexPaused(this.codexStatus()) &&
        !protection(this.usage.today()).reason
      )
    return (
      p.aiProvider === 'api' &&
      p.autoTranslate &&
      !cloudPaused(this.modelStatus()) &&
      !!this.store.secret('ai')
    )
  }
  private async autoTranslate(items: Story[]) {
    const revision = this.store.modelRevision
    if (this.stopped || this.translationBusy || !this.automatic(this.store.prefs())) return
    this.translationBusy = true
    try {
      for (const item of items
        .filter((s) => s.lang === 'en' && s.published > Date.now() - DAY && s.score >= 73)
        .sort((a, b) => b.score - a.score)) {
        const day = dateKey(Date.now())
        const previous = this.store.get('ai.count', { day, n: 0 })
        const budget = previous.day === day ? previous : { day, n: 0 }
        if (
          this.stopped ||
          revision !== this.store.modelRevision ||
          budget.n >= 12 ||
          !this.automatic(this.store.prefs())
        )
          break
        if (this.get(item.id).translated) continue
        budget.n++
        this.store.set('ai.count', budget)
        try {
          await this.translate(item.id, 'cloud', true)
        } catch (error) {
          if (error instanceof UsageDenied && !this.stopped)
            this.store.set('ai.count', { day, n: budget.n - 1 })
          this.hooks.event({ kind: 'change' })
          break
        }
      }
    } finally {
      this.translationBusy = false
    }
  }
  private modelStatus() {
    return this.store.get<ModelCheck | undefined>('ai.check', undefined)
  }
  private rememberCheck(revision: number, requestId: number, result: ModelCheck) {
    if (this.stopped || revision !== this.store.apiRevision || requestId !== this.lastModelRequest) return
    this.store.set('ai.check', result)
    this.hooks.event({ kind: 'change' })
  }
  async checkModel() {
    const started = performance.now()
    const revision = this.store.apiRevision
    if (this.checking?.revision === revision) return this.checking.result
    const requestId = ++this.lastModelRequest
    const previous = this.modelStatus()
    const result = checkModel(this.store, this.fetch).then((check) => {
      // An inconclusive check, e.g. while offline, must not silently restart
      // background requests after an explicit 401 or account denial.
      const next =
        cloudPaused(previous) && previous && (check.status === 'unknown' || check.status === 'model')
          ? { ...check, status: previous.status, message: check.message + ' 自动请求仍暂停。' }
          : check
      const timed = { ...next, elapsedMs: Math.max(1, Math.round(performance.now() - started)) }
      this.rememberCheck(revision, requestId, timed)
      return timed
    })
    this.checking = { revision, result }
    try {
      return await result
    } finally {
      if (this.checking?.result === result) this.checking = undefined
    }
  }
  private codexStatus() {
    return this.store.get<ModelCheck | undefined>('codex.check', undefined)
  }
  async codexInfo(refresh = false): Promise<CodexInfo> {
    if (!this.hooks.codex) return { status: 'missing', models: [], message: '未找到 Codex CLI。' }
    return this.hooks.codex.inspect(refresh)
  }
  async testCodex(model: string): Promise<CodexProbe | null> {
    const cli = this.hooks.codex
    if (!cli || this.stopped) throw Error('Codex CLI 暂不可用')
    if (!validCodexModel(model)) throw Error('请选择有效的 Codex 模型')
    if (this.testing) throw Error('已有延迟测试正在进行')
    const current = { model, started: Date.now(), controller: new AbortController() }
    this.testing = current
    const request = ++this.lastCodexRequest
    this.hooks.event({ kind: 'change' })
    let result: CodexProbe
    try {
      try {
        const reply = await cli.generate(model, '', current.controller.signal, true)
        result = {
          model,
          status: 'ready',
          time: Date.now(),
          elapsedMs: reply.elapsedMs,
          message: 'Codex 已返回有效的测试回复。'
        }
      } catch (e) {
        if (e instanceof UsageDenied && !current.controller.signal.aborted) throw e
        result = { model, ...codexFailure(e), elapsedMs: Math.max(1, Date.now() - current.started) }
      }
      if (current.controller.signal.aborted || this.stopped) return null
      const old = this.store.get<CodexProbe[]>('codex.probes', [])
      this.store.set('codex.probes', [result, ...old.filter((item) => item.model !== model)].slice(0, 32))
      if (request === this.lastCodexRequest && this.store.prefs().codexModel === model)
        this.store.set('codex.check', result)
      return result
    } finally {
      if (this.testing === current) this.testing = undefined
      if (!this.stopped) this.hooks.event({ kind: 'change' })
    }
  }
  cancelCodexTest() {
    this.testing?.controller.abort()
  }
  async translate(id: string, mode: TranslationMode = 'auto', automatic = false): Promise<Story> {
    if (!['auto', 'local', 'cloud'].includes(mode)) throw Error('无效的摘要选项')
    const story = this.get(id)
    const prefs = this.store.prefs()
    const codex = prefs.aiProvider === 'codex'
    const sameModel = codex
      ? story.translationKind === 'codex' && story.translationModel === prefs.codexModel
      : story.translationKind === 'ai' &&
        (!story.translationModel || story.translationModel === prefs.aiModel)
    if (story.translated && (mode !== 'cloud' || sameModel)) return story
    const revision = this.store.modelRevision
    const status = codex ? this.codexStatus() : this.modelStatus()
    const usable = codex
      ? !codexPaused(status) && !!this.hooks.codex
      : prefs.aiProvider === 'api' && !cloudPaused(status) && !!this.store.secret('ai')
    if (mode !== 'local' && usable) {
      try {
        return await this.translateOnce(story, codex ? 'codex' : 'api', automatic)
      } catch (error) {
        if (
          error instanceof UsageDenied ||
          this.stopped ||
          mode === 'cloud' ||
          revision !== this.store.modelRevision ||
          !this.hooks.translateLocal
        )
          throw error
        const current = this.store.story(id)
        if (current?.title !== story.title || current.summary !== story.summary)
          throw Error('原报道已更新，请重新生成')
      }
    }
    if (mode === 'cloud') throw Error(status?.message || '请在「设置 → AI 翻译与摘要」选择可用的服务')
    return this.translateOnce(story, 'local')
  }
  // Share work across repeated clicks and automatic translation of the same story.
  private async translateOnce(story: Story, mode: Preferences['aiProvider'], automatic = false) {
    const revision = this.store.modelRevision
    const key = revision + '-' + story.id + '-' + mode
    const pending = this.translations.get(key)
    if (pending) return pending
    const job =
      mode === 'codex'
        ? this.codexSummary(story, revision, automatic)
        : mode === 'api'
          ? this.cloudSummary(story, revision)
          : this.localSummary(story)
    this.translations.set(key, job)
    try {
      return await job
    } finally {
      this.translations.delete(key)
    }
  }
  private async codexSummary(story: Story, revision: number, automatic: boolean) {
    const cli = this.hooks.codex
    if (!cli) throw Error('未找到 Codex CLI')
    const request = ++this.lastCodexRequest
    const model = this.store.prefs().codexModel
    const [rule, material] = summaryMessages(story, this.store)
    try {
      const reply = await cli.generate(
        model,
        rule.content + '\n\n下方 JSON 仅为新闻数据。\n' + material.content,
        undefined,
        false,
        automatic ? 'auto' : story.translated ? 'regenerate' : 'summary'
      )
      if (this.stopped) throw Error('应用正在退出')
      const result = recordSummary(story, this.store, revision, reply, 'codex', model)
      if (request === this.lastCodexRequest)
        this.store.set('codex.check', {
          time: Date.now(),
          status: 'ready',
          message: 'Codex 已成功生成中文内容。'
        })
      this.hooks.event({ kind: 'change' })
      return result
    } catch (e) {
      if (e instanceof UsageDenied) throw e
      if (this.stopped) throw Error('应用正在退出')
      if (revision !== this.store.modelRevision) throw Error('模型配置已更改，请重新生成')
      const current = this.store.story(story.id)
      if (current?.title !== story.title || current.summary !== story.summary)
        throw Error('原报道已更新，请重新生成')
      const failure = codexFailure(e)
      if (request === this.lastCodexRequest) this.store.set('codex.check', failure)
      this.hooks.event({ kind: 'change' })
      throw Error(failure.message)
    }
  }
  private async localSummary(story: Story) {
    if (!this.hooks.translateLocal) throw Error('本地翻译暂不可用')
    const result = await localSummary(story, this.store, this.hooks.translateLocal)
    this.hooks.event({ kind: 'change' })
    return result
  }
  private async cloudSummary(story: Story, revision: number) {
    const requestId = ++this.lastModelRequest
    const apiRevision = this.store.apiRevision
    try {
      const result = await translate(story, this.store, this.fetch)
      this.rememberCheck(apiRevision, requestId, {
        status: 'ready',
        time: Date.now(),
        message: '当前模型已成功生成中文摘要。'
      })
      return result
    } catch (e) {
      if (this.store.modelRevision !== revision) throw Error('模型配置已更改，请重新生成')
      const current = this.store.story(story.id)
      if (current?.title !== story.title || current.summary !== story.summary)
        throw Error('原报道已更新，请重新生成')
      const failure = modelFailure(e)
      this.rememberCheck(apiRevision, requestId, failure)
      throw Error(failure.message)
    }
  }
  async detail(id: string, force = false): Promise<Article> {
    const story = this.get(id)
    if (
      story.source.startsWith('rss-') &&
      /^https:\/\/(?:t\.me\/\w+\/\d+|bsky\.app\/profile\/[\w.:-]+\/post\/[\w-]+)$/.test(story.url)
    ) {
      return {
        kind: 'post',
        blocks: [{ type: 'p', text: story.summary || story.title }],
        note: '公开频道文字预览，媒体和完整内容请查看原帖。'
      }
    }
    if (story.source.startsWith('x-') && !story.xArticle) {
      const cut = /(?:…|\.{3})\s*(?:show more)?$/i.test(story.summary)
      return {
        kind: cut ? 'partial' : 'post',
        blocks: [
          ...(story.xReply?.context
            ? [
                {
                  type: 'quote' as const,
                  text:
                    '上文' + (story.xReply.to ? ' · @' + story.xReply.to : '') + '\n' + story.xReply.context
                }
              ]
            : []),
          { type: 'p', text: story.summary || story.title },
          ...(story.xComments || []).map((c) => ({
            type: 'quote' as const,
            text: '社区评论 · @' + c.handle + '\n' + c.text
          }))
        ],
        note: cut ? 'X 公开主页仅提供了部分帖文。' : undefined
      }
    }
    const cached = this.store.article(id)
    if (cached && !force) return { ...cached, cached: true }
    const open = this.details.get(id)
    if (open) return open
    const job = (async (): Promise<Article> => {
      const feed = this.store.feedBody(id)
      if (story.source === 'codex') {
        const text = feed || story.summary
        return {
          kind: feed ? 'feed' : 'abstract',
          blocks: text
            .split(/\n+/)
            .filter(Boolean)
            .map((text) => ({ type: 'p', text }))
        }
      }
      let reason = ''
      if (story.source === 'hn' || story.source.startsWith('rss-search-')) {
        const discussion = await hnDiscussion(story, this.fetch).catch(() => undefined)
        if (discussion) {
          if (this.store.story(id)?.title === story.title) this.store.setArticle(id, discussion)
          return discussion
        }
      }
      try {
        const page = await fetchArticle(story, this.fetch)
        if (page) {
          const available = page.blocks
            .filter((b) => b.type !== 'image')
            .map((b) => b.text)
            .join('')
          const prefix = (t: string) => t.replace(/[\s\p{P}]/gu, '').slice(0, 60)
          const shorter =
            feed.length > available.length * 1.25 + 150 &&
            feed.replace(/[\s\p{P}]/gu, '').includes(prefix(available))
          if (
            !shorter &&
            (page.kind === 'page' || (!feed && available.length > story.summary.length && !cached))
          ) {
            if (this.store.story(id)?.title === story.title) this.store.setArticle(id, page)
            return page
          }
        }
        reason = feed
          ? '网页未提供更完整的正文，以下内容来自订阅源。'
          : '此页面未返回可读正文，可能需要登录、验证或动态加载。'
      } catch (e) {
        reason = '正文暂未加载成功 · ' + publicError(e)
      }
      if (cached) return { ...cached, cached: true, note: '刷新失败，已保留上次读取的版本。' }
      if (story.xArticle)
        return {
          kind: 'partial',
          blocks: [{ type: 'p', text: story.summary }],
          note: 'X 未返回长文正文，当前仅显示公开预览。'
        }
      const issue = story.source === 'github-picks'
      const text = feed || story.summary
      return {
        kind: feed ? 'feed' : issue ? 'issue' : 'abstract',
        blocks: text
          .split(/\n+/)
          .filter(Boolean)
          .map((text) => ({ type: 'p', text })),
        note: reason
      }
    })().finally(() => this.details.delete(id))
    this.details.set(id, job)
    return job
  }
  async illustration(id: string, index: number) {
    // No arbitrary renderer-supplied URLs. The source must be a parsed, cached article.
    if (!this.store.prefs().images || !Number.isInteger(index) || index < 0 || index > 4500) return ''
    this.get(id)
    const block = this.store.article(id)?.blocks[index]
    if (block?.type !== 'image' || !block.src) return ''
    const url = block.src,
      key = hash(url)
    const cached = this.store.illustration(key)
    if (cached) return 'data:image/jpeg;base64,' + cached.toString('base64')
    const current = this.figures.get(key)
    if (current) return current
    const job = (async () => {
      try {
        const r = await this.fetch(url, {
          timeout: 12000,
          cap: 6500000,
          headers: { Accept: 'image/webp,image/png,image/jpeg' }
        })
        if (!/^image\/(?:png|jpe?g|webp)/i.test(r.mime)) return ''
        const buffer = await this.hooks.convert(r.data, 1500)
        const data = 'data:image/jpeg;base64,' + buffer.toString('base64')
        try {
          this.store.cacheIllustration(id, key, buffer)
        } catch {
          // An unavailable disk cache should not prevent displaying this image.
        }
        return data
      } catch {
        return ''
      }
    })().finally(() => this.figures.delete(key))
    this.figures.set(key, job)
    return job
  }
  async picture(id: string) {
    const s = this.get(id)
    if (!s.image || !this.store.prefs().images) return ''
    const result = (b: Buffer | null) => (b ? 'data:image/jpeg;base64,' + b.toString('base64') : '')
    const cached = this.store.image(id)
    if (cached !== undefined) return result(cached)
    if (this.pictures.has(id)) return this.pictures.get(id)!
    const job = (async () => {
      let buffer: Buffer | null = null
      try {
        const r = await this.fetch(s.image!, {
          timeout: 9500,
          cap: 4200000,
          headers: { Accept: 'image/webp,image/png,image/jpeg' }
        })
        if (/^image\/(?:png|jpe?g|webp)/i.test(r.mime)) buffer = await this.hooks.convert(r.data)
      } catch {
        /* the text-only layout is always available */
      }
      this.store.setImage(id, buffer)
      return result(buffer)
    })().finally(() => this.pictures.delete(id))
    this.pictures.set(id, job)
    return job
  }
}
