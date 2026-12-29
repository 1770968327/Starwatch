import { fontDefaults, type Typography } from './typography'
import { filterReason, relevanceBonus, isDigest, commercial } from './quality'
import { priorityLead, splitBrief } from './priority'
export { filterReason, canAlert } from './quality'

export const CHANNELS = ['desktop', 'server', 'wecom'] as const
export type Channel = (typeof CHANNELS)[number]
export type Secret = 'server' | 'wecom' | 'ai' | 'x'
export type Edition = 'morning' | 'weekly'
export type EventType = Edition | 'breaking' | 'manual' | 'test'
export const channelNames: Record<Channel, string> = {
  desktop: 'Windows 桌面',
  server: '微信 · Server酱',
  wecom: '企业微信群'
}
export const eventNames: Record<EventType, string> = {
  morning: '每日早报',
  weekly: '每周回顾',
  breaking: '重要快讯',
  manual: '手动分享',
  test: '通道测试'
}
export const TOPICS = [
  '大模型',
  '产品应用',
  '开源项目',
  '前沿研究',
  '算力硬件',
  '商业动态',
  '政策安全'
] as const
export type Topic = (typeof TOPICS)[number]
export type Source = {
  id: string
  name: string
  url: string
  lang: 'zh' | 'en'
  group: 'official' | 'media' | 'custom' | 'github' | 'twitter'
  filter?: boolean
  enabled: boolean
  lastSuccess?: number
  followedSince?: number
  xPriority?: boolean
  xPreset?: boolean
  xIndexAt?: number
  xPartial?: boolean
  failures?: number
  retryAt?: number
  route?: string
  partial?: string
  searchTerm?: string
  googleNews?: boolean
  lastCheck?: number
  error?: string
  count?: number
  etag?: string
  modified?: string
}
export type Story = {
  id: string
  title: string
  summary: string
  url: string
  source: string
  sourceName: string
  publisher?: string
  promotion?: boolean
  lang: 'zh' | 'en'
  published: number
  image?: string
  topic: Topic
  score: number
  reasons: string[]
  tags: string[]
  event: string
  coverage?: string
  xArticle?: boolean
  xReply?: { to?: string; context?: string; parentId?: string }
  xComments?: { handle: string; text: string; id: string }[]
  precision?: 'day' | 'unknown'
  firstSeen?: number
  readAt: number
  savedAt: number
  openedAt?: number
  translated?: string
  synopsis?: string
  translationKind?: 'ai' | 'local' | 'editor' | 'codex'
  translationModel?: string
  localFormat?: 'post' | 'original' | 'translated' | 'extract' | 'partial'
}
export type Cluster = Story & { related: Story[] }
export type SummaryProvider = 'api' | 'codex' | 'local'
export const validCodexModel = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value)
export interface Preferences extends Typography {
  theme: 'light' | 'dark' | 'system'
  motion: boolean
  xPublicIndex: boolean
  fastPriority: boolean
  redditDirect: boolean
  searches: string[]
  scoreFocus: 'balanced' | 'tools' | 'research'
  tray: boolean
  startup: boolean
  interval: number
  preference: 'mixed' | 'zh' | 'en'
  newsFilter: 'strict' | 'balanced' | 'all'
  mutedPublishers: string[]
  singleAlert: boolean
  blocked: string[]
  watches: string[]
  images: boolean
  morning: boolean
  weekly: boolean
  breaking: boolean
  morningAt: string
  weeklyAt: string
  threshold: number
  maxAlerts: number
  quiet: boolean
  quietFrom: string
  quietTo: string
  channels: Record<Channel, boolean>
  aiProvider: SummaryProvider
  codexModel: string
  codexAutoTranslate: boolean
  codexDaily: boolean
  aiUrl: string
  aiModel: string
  autoTranslate: boolean
}
export const defaults: Preferences = {
  theme: 'light',
  ...fontDefaults,
  motion: true,
  xPublicIndex: true,
  fastPriority: true,
  redditDirect: false,
  searches: [],
  scoreFocus: 'balanced',
  tray: false,
  startup: false,
  interval: 15,
  preference: 'mixed',
  newsFilter: 'strict',
  mutedPublishers: [],
  singleAlert: true,
  blocked: [],
  watches: [],
  images: true,
  morning: true,
  weekly: true,
  breaking: true,
  morningAt: '08:30',
  weeklyAt: '20:00',
  threshold: 88,
  maxAlerts: 3,
  quiet: true,
  quietFrom: '23:00',
  quietTo: '08:00',
  channels: { desktop: true, server: false, wecom: false },
  aiProvider: 'api',
  codexModel: '',
  codexAutoTranslate: false,
  codexDaily: true,
  aiUrl: 'https://api.deepseek.com/chat/completions',
  aiModel: 'deepseek-flash',
  autoTranslate: false
}
export interface ArchivedItem {
  id: string
  title: string
  url: string
  source: string
  sourceName: string
  summary: string
}
export interface Delivery {
  id: string
  type: EventType
  channel: Channel
  title: string
  time: number
  ok: boolean
  info: string
  storyId?: string
  priority?: boolean
  archive?: ArchivedItem[]
}
export interface CodexInfo {
  status: 'ready' | 'missing' | 'signed-out' | 'unsupported' | 'unavailable'
  version?: string
  login?: 'chatgpt' | 'api' | 'other'
  source?: 'cli' | 'cache' | 'bundled'
  models: { id: string; label: string }[]
  message?: string
}
export type ModelCheck = {
  elapsedMs?: number
  status: 'ready' | 'auth' | 'unknown' | 'model' | 'blocked' | 'balance'
  message: string
  time: number
}
export type CodexProbe = ModelCheck & { model: string; elapsedMs: number }
export type TranslationMode = 'auto' | 'local' | 'cloud'
export const cloudPaused = (check?: ModelCheck) =>
  check?.status === 'auth' || check?.status === 'blocked' || check?.status === 'balance'
export const codexPaused = (check?: ModelCheck) => cloudPaused(check) || check?.status === 'model'
export interface Snapshot {
  daily?: import('./daily').DailyIssue
  dailyBusy?: boolean
  dailyError?: string
  xReport?: { time: number; text: string }
  modelCheck?: ModelCheck
  codexCheck?: ModelCheck
  codexProbes?: CodexProbe[]
  testingCodex?: { model: string; started: number }
  entries: Story[]
  sources: Source[]
  prefs: Preferences
  deliveries: Delivery[]
  secrets: Record<Secret, boolean>
  lastSync: number
  lastAttempt: number
  version: string
  offlineSeed: number
  sync?: Progress
  lockWarning?: boolean
}
export interface Progress {
  total: number
  done: number
  added: number
  failed: number
  cached?: number
  status?: string
}
export interface Digest {
  headline: string
  text: string
  items: Cluster[]
  start: number
  end: number
}
export interface Changes {
  prefs: Partial<Preferences>
  keys?: Partial<Record<Secret, string>>
}
export type Appearance = Pick<Preferences, 'theme' | 'motion'>
export function onlyAppearance({ prefs, keys }: Changes) {
  if (keys || (prefs.theme === undefined && prefs.motion === undefined)) return false
  return Object.keys(prefs).every((name) => name === 'theme' || name === 'motion')
}
export type Navigation =
  | 'home'
  | 'timeline'
  | 'github'
  | 'brief'
  | 'saved'
  | 'history'
  | 'following'
  | 'settings'
  | 'sources'
  | 'twitter'
  | 'twitter-sources'
  | 'alerts'
  | 'search'
  | Topic
export type SettingsSection = 'read' | 'notify' | 'translate' | 'about'
export type ArticleBlock = {
  type: 'p' | 'heading' | 'subheading' | 'quote' | 'code' | 'item' | 'image' | 'caption' | 'table'
  text: string
  src?: string
}
export type FullTranslation = {
  revision: string
  total: number
  done: number
  provider?: SummaryProvider
  model?: string
  title?: string
  // Undefined text denotes an untouched original, e.g. an image, code or a pending paragraph.
  texts?: (string | null)[]
  issue?: string
  assisted?: number
}
export type Article = {
  full?: FullTranslation
  kind: 'page' | 'post' | 'abstract' | 'feed' | 'partial' | 'issue'
  blocks: ArticleBlock[]
  note?: string
  cached?: boolean
  fetched?: number
}
export type NewsApi = {
  usageToday: () => Promise<import('./usage').UsageToday>
  usageReport: (query: import('./usage').UsageQuery) => Promise<import('./usage').UsageReport>
  exportUsage: (query: import('./usage').UsageQuery) => Promise<boolean>
  saveLimits: (limits: import('./usage').Limits) => Promise<import('./usage').UsageToday>
  translateBody: (
    id: string,
    revision: string,
    provider: SummaryProvider,
    continuation?: boolean
  ) => Promise<FullTranslation>
  pauseBody: (id: string) => Promise<void>
  projects: (refresh?: boolean) => Promise<import('./projects').ProjectBook>
  trending: () => Promise<import('./projects').ProjectBook>
  searchProjects: (
    q: import('./projects').ProjectSearch,
    more: boolean
  ) => Promise<import('./projects').ProjectBook>
  saveProject: (repo: string, value: boolean) => Promise<import('./projects').Project[]>
  openProject: (repo: string) => Promise<void>
  initialView: 'brief' | 'home' | 'github' | 'twitter'
  profile: (id: string) => Promise<void>
  snapshot: () => Promise<Snapshot>
  refresh: (scope?: 'search' | 'failed') => Promise<Progress>
  read: (ids: string[], value: boolean, openedId?: string) => Promise<void>
  clearHistory: () => Promise<void>
  save: (ids: string[], value: boolean) => Promise<void>
  source: (action: 'toggle' | 'add' | 'remove' | 'priority', payload: Partial<Source>) => Promise<void>
  configure: (changes: Changes) => Promise<void>
  checkModel: () => Promise<ModelCheck>
  codexInfo: (refresh?: boolean) => Promise<CodexInfo>
  testCodex: (model: string) => Promise<CodexProbe | null>
  cancelCodexTest: () => Promise<void>
  translate: (id: string, mode?: TranslationMode) => Promise<Story>
  translateExcerpt: (text: string, postId?: string) => Promise<{ text: string; partial: boolean }>
  detail: (id: string, force?: boolean) => Promise<Article>
  illustration: (id: string, index: number) => Promise<string>
  picture: (id: string) => Promise<string>
  open: (id: string) => Promise<void>
  test: (channel: Channel) => Promise<string>
  share: (channel: Channel, type: Edition | 'story', id?: string) => Promise<string>
  makeDaily: () => Promise<void>
  saveLongImage: (png: string, stamp: string) => Promise<boolean>
  export: (type: Edition | 'saved') => Promise<boolean>
  control: (
    op:
      | 'hide'
      | 'min'
      | 'max'
      | 'close'
      | 'quit'
      | 'status'
      | 'data'
      | 'licenses'
      | 'help'
      | 'sct'
      | 'wecom'
      | 'accountUsage'
  ) => Promise<boolean>
  onEvent: (fn: (signal: Signal) => void) => () => void
}
export interface Signal {
  kind: 'sync' | 'change' | 'max' | 'show' | 'notice' | 'refresh' | 'usage' | 'appearance'
  appearance?: Appearance
  progress?: Progress
  maximized?: boolean
  id?: string
  recordId?: string
  view?: Navigation
  message?: string
}
declare global {
  interface Window {
    tide: NewsApi
  }
}
export const HOUR = 3600000,
  DAY = 24 * HOUR
export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‐‑–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
export const searchable = (s: Story) =>
  norm([s.title, s.translated, s.synopsis, s.summary, s.sourceName, s.publisher, ...s.tags].join(' '))
export const titleOf = (s: Story) => s.translated || s.title
export const summaryOf = (s: Story) => s.synopsis || s.summary
export function matches(s: Story, words: string[]) {
  if (!words.length) return false
  const all = searchable(s)
  return words.some((w) => w && all.includes(norm(w)))
}
export function pad(n: number) {
  return String(n).padStart(2, '0')
}
export function clock(ts: number) {
  const d = new Date(ts)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
export function dateKey(ts: number) {
  const d = new Date(ts)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
export function dateLabel(ts: number, weekday = false) {
  const d = new Date(ts)
  return (
    d.getMonth() + 1 + '月' + d.getDate() + '日' + (weekday ? '  星期' + '日一二三四五六'[d.getDay()] : '')
  )
}
export function ago(ts: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - ts) / 60000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前'
  if (minutes < 4320) return Math.floor(minutes / 1440) + ' 天前'
  return dateLabel(ts)
}
export function clip(s: string, n: number) {
  if (s.length <= n) return s
  const edge = n > 0 && /[\ud800-\udbff]/.test(s[n - 1]) ? n - 1 : n
  return s.slice(0, Math.max(0, edge)).trimEnd() + '…'
}
export function teaser(text: string, limit: number) {
  if (text.length <= limit) return text
  const head = text.slice(0, limit + 1)
  const ends = [...head.matchAll(/(?:[。！？]|[.!?](?=\s))["”」』]?/g)]
  const complete = ends.filter((m) => m.index + m[0].length <= limit).pop()
  if (complete && complete.index + 1 >= Math.min(34, Math.floor(limit * 0.35)))
    return text.slice(0, complete.index + complete[0].length)
  const end = head.slice(0, limit).search(/\s[\p{L}\p{N}-]{1,16}$/u)
  return clip(text, end > limit * 0.72 && /[a-z]/i.test(head.slice(end)) ? end : limit)
}
export const isChinese = (s: string) => /[\u3400-\u9fff]/.test(s)
export function alertStamp(s: Story) {
  if (s.precision === 'unknown') return 0
  if (s.precision === 'day' && s.firstSeen && Math.abs(s.firstSeen - s.published) < DAY) return s.firstSeen
  return s.published
}
export function timeLabel(s: Story, now: number) {
  return s.precision === 'day'
    ? dateLabel(s.published)
    : ago(s.published, now) + (s.precision === 'unknown' ? '收录' : '')
}
export function cluster(
  stories: Story[],
  preferChinese = true,
  singletons?: WeakMap<Story, Cluster>
): Cluster[] {
  // Most events have a single source. Allocate a list only for events with
  // alternatives and preserve the first occurrence order of both cases.
  const groups = new Map<string, Story | Story[]>()
  for (const s of stories) {
    const current = groups.get(s.event)
    if (!current) groups.set(s.event, s)
    else if (Array.isArray(current)) current.push(s)
    else groups.set(s.event, [current, s])
  }
  const result: Cluster[] = []
  const rank = (a: Story) =>
    a.score + relevanceBonus(a) + (preferChinese && isChinese(titleOf(a)) ? 16 : 0) + (a.summary ? 2 : 0)
  for (const list of groups.values()) {
    if (!Array.isArray(list)) {
      let entry = singletons?.get(list)
      if (!entry) {
        entry = {
          ...list,
          related: [],
          score: Math.min(99, list.score),
          readAt: list.readAt,
          savedAt: list.savedAt,
          openedAt: list.openedAt || 0,
          tags: Array.from(new Set(list.tags)).slice(0, 7)
        }
        singletons?.set(list, entry)
      }
      result.push(entry)
      continue
    }
    list.sort((a, b) => rank(b) - rank(a) || b.published - a.published)
    const [top, ...related] = list
    result.push({
      ...top,
      related,
      score: Math.min(
        99,
        Math.max(...list.map((s) => s.score)) +
          (new Set(list.map((s) => s.publisher || s.sourceName)).size > 1 ? 4 : 0)
      ),
      readAt: Math.max(...list.map((s) => s.readAt)),
      savedAt: Math.max(...list.map((s) => s.savedAt)),
      openedAt: Math.max(...list.map((s) => s.openedAt || 0)),
      tags: Array.from(new Set(list.flatMap((s) => s.tags))).slice(0, 7)
    })
  }
  return result
}
export function visibleEntries(
  stories: Story[],
  prefs: Preferences,
  sources: Source[],
  allLanguages = false
) {
  const enabled = new Set(sources.filter((s) => s.enabled).map((s) => s.id))
  return stories.filter(
    (s) =>
      enabled.has(s.source) &&
      !matches(s, prefs.blocked) &&
      !filterReason(s, prefs) &&
      (allLanguages || prefs.preference === 'mixed' || s.lang === prefs.preference)
  )
}
export function rank(s: Cluster, now: number, prefs: Preferences) {
  const hours = Math.max(0, (now - s.published) / HOUR)
  return (
    s.score +
    relevanceBonus(s) +
    (s.related.length
      ? Math.min(6, new Set(s.related.map((r) => r.publisher || r.sourceName)).size * 2)
      : 0) +
    (matches(s, prefs.watches) ? 12 : 0) +
    (isChinese(titleOf(s)) ? 7 : 0) -
    (hours < 24 ? hours * 0.39 : 9.36 + Math.log2(hours / 24) * 10)
  )
}
export function selectTop(stories: Cluster[], limit: number, now: number, prefs: Preferences) {
  if (limit <= 0) return []
  const pool = stories
    .map((s) => ({ s, score: rank(s, now, prefs) }))
    .sort((a, b) => b.score - a.score || b.s.published - a.s.published)
  const result: Cluster[] = [],
    counts = new Map<string, number>()
  const topics = new Map<string, number>()
  while (pool.length && result.length < limit) {
    const weighed = (i: (typeof pool)[number]) =>
      i.score - 9 * (counts.get(i.s.source) || 0) - 3 * (topics.get(i.s.topic) || 0)
    let best = 0,
      bestScore = weighed(pool[0])
    // Sorted by unpenalized score. Subsequent penalties only subtract points,
    // and ties keep the earlier row, so the rest cannot beat the leader.
    for (let j = 1; j < pool.length && pool[j].score > bestScore; j++) {
      const score = weighed(pool[j])
      if (score > bestScore) {
        best = j
        bestScore = score
      }
    }
    const { s } = pool.splice(best, 1)[0]
    result.push(s)
    counts.set(s.source, (counts.get(s.source) || 0) + 1)
    topics.set(s.topic, (topics.get(s.topic) || 0) + 1)
  }
  return result
}
export function digest(type: Edition, source: Cluster[], now: number, prefs: Preferences): Digest {
  const week = type === 'weekly',
    start = now - (week ? 7 : 1) * DAY
  const eligible = (s: Story) =>
    s.published >= start &&
    s.published <= now + 60000 &&
    !isDigest(s) &&
    !commercial(s) &&
    !filterReason(s, prefs) &&
    !matches(s, prefs.blocked)
  const news = source.map((s) => priorityLead(s, eligible)).filter(eligible)
  const { priority, rest } = splitBrief(news, (s) => s)
  const limit = week ? 10 : 6
  const items = [
    ...priority.slice(0, limit),
    ...selectTop(rest, Math.max(0, limit - priority.length), now, prefs)
  ]
  const headline = '速览 · ' + eventNames[type] + ' ' + dateLabel(now)
  const text =
    [week ? '近 7 天' : '近 24 小时', '共 ' + news.length + ' 个事件，精选 ' + items.length + ' 条'].join(
      '，'
    ) +
    '\n\n' +
    items
      .map(
        (s, i) =>
          i +
          1 +
          '. [' +
          titleOf(s).replace(/[[\]]/g, '') +
          '](' +
          s.url.replace(/\(/g, '%28').replace(/\)/g, '%29') +
          ')\n' +
          s.sourceName +
          ' · ' +
          s.topic +
          (summaryOf(s) ? '\n' + teaser(summaryOf(s), 85) : '')
      )
      .join('\n\n')
  return { headline, text, items, start, end: now }
}
