import { typography } from '../shared/typography'
import { DatabaseSync, type StatementSync, readSeed } from '../rules/database'
import { builtins } from './sources'
import { TitleIndex } from './similarity'
import { eventKey, publisherOf, hash } from './parse'
import { publicUrl } from '../rules/http'
import {
  DAY,
  CHANNELS,
  defaults,
  validCodexModel,
  type Story,
  type Article,
  type Source,
  type Delivery,
  type Preferences,
  type Secret,
  type Changes
} from '../shared/model'

export interface Vault {
  encrypt: (v: string) => string
  decrypt: (v: string) => string
}
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/
function keywords(input: string[]) {
  if (!Array.isArray(input)) throw Error('关键词格式无效')
  return [
    ...new Set(
      input
        .filter((w) => typeof w === 'string')
        .map((w) => w.trim().slice(0, 40))
        .filter(Boolean)
    )
  ].slice(0, 40)
}
export function preferences(raw: Partial<Preferences>): Preferences {
  const p = { ...defaults, ...raw }
  const bool = (v: any) => v === true
  const hour = (v: string) => {
    if (!clockPattern.test(v)) throw Error('时间格式无效')
    return v
  }
  const int = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.floor(Number(v) || 0)))
  const theme = ['light', 'dark', 'system'].includes(p.theme) ? p.theme : 'system'
  const preference = ['mixed', 'zh', 'en'].includes(p.preference) ? p.preference : 'mixed'
  const channels = { ...defaults.channels, ...p.channels }
  if (!['api', 'codex', 'local'].includes(p.aiProvider)) throw Error('请选择有效的摘要服务')
  if ((p.codexModel !== '' || p.aiProvider === 'codex') && !validCodexModel(p.codexModel))
    throw Error('请选择有效的 Codex 模型')
  const aiUrl = publicUrl(p.aiUrl || defaults.aiUrl)
  if (aiUrl.search || aiUrl.hash || !aiUrl.pathname.endsWith('/chat/completions'))
    throw Error('模型地址应以 /chat/completions 结尾，且不能包含密钥或参数')
  if (!/^[\w./:-]{1,120}$/.test(p.aiModel)) throw Error('请检查模型名')
  return {
    theme,
    preference,
    ...typography(raw),
    motion: bool(p.motion),
    xPublicIndex: bool(p.xPublicIndex),
    fastPriority: bool(p.fastPriority),
    redditDirect: bool(p.redditDirect),
    searches: keywords(p.searches)
      .filter((word) => keywords(p.watches).includes(word))
      .slice(0, 8),
    scoreFocus: p.scoreFocus === 'tools' || p.scoreFocus === 'research' ? p.scoreFocus : 'balanced',
    tray: bool(p.tray),
    startup: bool(p.startup),
    interval: [0, 5, 15, 30, 60, 120].includes(p.interval) ? p.interval : 15,
    newsFilter: p.newsFilter === 'all' || p.newsFilter === 'balanced' ? p.newsFilter : 'strict',
    singleAlert: bool(p.singleAlert),
    mutedPublishers: Array.from(
      new Set(
        (Array.isArray(p.mutedPublishers) ? p.mutedPublishers : [])
          .filter((s) => typeof s === 'string')
          .map((s) => s.trim().slice(0, 64))
          .filter(Boolean)
      )
    ).slice(0, 100),
    blocked: keywords(p.blocked),
    watches: keywords(p.watches),
    images: bool(p.images),
    morning: bool(p.morning),
    weekly: bool(p.weekly),
    breaking: bool(p.breaking),
    morningAt: hour(p.morningAt),
    weeklyAt: hour(p.weeklyAt),
    threshold: int(p.threshold, 65, 99),
    maxAlerts: int(p.maxAlerts, 1, 10),
    quiet: bool(p.quiet),
    quietFrom: hour(p.quietFrom),
    quietTo: hour(p.quietTo),
    channels: { desktop: bool(channels.desktop), server: bool(channels.server), wecom: bool(channels.wecom) },
    aiProvider: p.aiProvider,
    codexModel: p.codexModel,
    codexAutoTranslate: bool(p.codexAutoTranslate),
    codexDaily: bool(p.codexDaily),
    aiUrl: aiUrl.href,
    aiModel: p.aiModel,
    autoTranslate: bool(p.autoTranslate)
  }
}
export function validateKey(key: Secret, raw: string) {
  let token = raw.trim()
  if (!token) return ''
  if (key === 'server') {
    if (!/^SCT[A-Za-z0-9_-]{8,200}$/.test(token)) throw Error('请输入以 SCT 开头的 Server酱 Turbo SendKey')
  } else if (key === 'wecom') {
    let value = token
    if (/^https:/i.test(value)) {
      const url = publicUrl(value)
      if (url.hostname !== 'qyapi.weixin.qq.com' || url.pathname !== '/cgi-bin/webhook/send')
        throw Error('请输入企业微信群机器人的 Webhook 地址')
      value = url.searchParams.get('key') || ''
    }
    if (!/^[A-Za-z0-9_-]{12,128}$/.test(value)) throw Error('企业微信 Webhook 缺少有效的 key')
    return value
  } else if (key === 'x') {
    token = token.replace(/^Bearer\s+/i, '').trim()
    if (!/^[A-Za-z0-9._~+%/=-]{24,1024}$/.test(token)) throw Error('请输入有效的 X API Bearer Token')
  } else if (key === 'ai') {
    token = token
      .replace(/^Bearer\s+/i, '')
      .trim()
      .replace(/^(["'])(.+)\1$/, '$2')
    if (!/^[\x21-\x7e]{8,400}$/.test(token) || /(\*{3,}|\.{3,})/.test(token))
      throw Error('请输入完整的模型 API Key，不能使用带星号或省略号的密钥')
  } else throw Error('未知的通道')
  return token
}

// The native snapshot and the domain rules use the same window, order and saved items.
export const entryQuery =
  'SELECT payload,firstSeen,readAt,savedAt,openedAt,language FROM items WHERE id IN (SELECT id FROM items ORDER BY published DESC LIMIT 3200) OR savedAt>0 OR openedAt>0 ORDER BY published DESC'

type Row = {
  payload: string
  firstSeen: number
  readAt: number
  savedAt: number
  openedAt: number
  language: string | null
}
function fromRow(row: Row): Story {
  const data: Story = JSON.parse(row.payload)
  return {
    ...data,
    firstSeen: Number(row.firstSeen),
    readAt: Number(row.readAt),
    openedAt: Number(row.openedAt),
    savedAt: Number(row.savedAt),
    ...(row.language ? JSON.parse(row.language) : {})
  }
}
export class NewsStore {
  db: DatabaseSync
  vault: Vault
  lockWarning = false
  modelRevision = 0
  apiRevision = 0
  private stmts = new Map<string, StatementSync>()
  constructor(location: string, vault: Vault, seedPath?: string) {
    this.vault = vault
    this.db = new DatabaseSync(location)
    this.db.exec(
      'PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;PRAGMA busy_timeout=5000;PRAGMA foreign_keys=ON;' +
        'CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY,source TEXT NOT NULL,event TEXT NOT NULL,published INTEGER NOT NULL,firstSeen INTEGER NOT NULL,payload TEXT NOT NULL,readAt INTEGER NOT NULL DEFAULT 0,savedAt INTEGER NOT NULL DEFAULT 0,language TEXT,excerpt TEXT);' +
        'CREATE INDEX IF NOT EXISTS dateIndex ON items(published DESC);CREATE INDEX IF NOT EXISTS eventIndex ON items(event);' +
        'CREATE TABLE IF NOT EXISTS delivery(id TEXT PRIMARY KEY,stamp INTEGER NOT NULL,body TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, body TEXT, feed TEXT, stamp INTEGER NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS full_translations(article TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,revision TEXT NOT NULL,engine TEXT NOT NULL,stamp INTEGER NOT NULL,result TEXT NOT NULL,PRIMARY KEY(article,engine));' +
        'CREATE TABLE IF NOT EXISTS x_translations(post TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, revision TEXT NOT NULL, result TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS illustrations(key TEXT PRIMARY KEY,article TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,bytes BLOB NOT NULL,last INTEGER NOT NULL);' +
        'CREATE INDEX IF NOT EXISTS illustrationDate ON illustrations(last DESC);' +
        'CREATE TABLE IF NOT EXISTS images(id TEXT PRIMARY KEY,bytes BLOB,last INTEGER NOT NULL);'
    )
    if (
      !this.db
        .prepare('PRAGMA table_info(items)')
        .all()
        .some((column) => column.name === 'openedAt')
    ) {
      this.db.exec('ALTER TABLE items ADD COLUMN openedAt INTEGER NOT NULL DEFAULT 0')
    }
    if (!this.get('since', 0)) {
      this.transaction(() => {
        const seed = seedPath && readSeed(seedPath)
        if (seed) {
          if (Number.isFinite(seed.at) && seed.at > Date.now() - 14 * DAY && seed.at <= Date.now() + DAY) {
            this.ingest(seed.entries, seed.at)
            this.set('seed', seed.at)
          }
        }
        this.set('since', Date.now())
      })
    }
    // Legacy GitHub posts stay available in reading history and bookmarks only.
    if (this.get('groupVersion', 0) < 2) this.transaction(() => this.reindex())
  }
  // Rebuild cached event membership without rewriting saved/read flags or alert history.
  private reindex() {
    const items = this.stmt('SELECT payload FROM items ORDER BY published ASC,id').all()
    const index = new TitleIndex([])
    const write = this.stmt('UPDATE items SET payload=?,event=? WHERE id=?')
    const recent = new Set(this.get<string[]>('recent', []))
    const next = new Set<string>()
    for (const row of items) {
      const item = JSON.parse(row.payload as string) as Story
      const old = item.event
      if (old.startsWith('github:') || old.startsWith('x:')) {
        if (recent.has(old)) next.add(old)
        continue
      }
      const grouped = index.pick({ ...item, event: eventKey(item.title) })
      if (!grouped.publisher) grouped.publisher = publisherOf(grouped.summary)
      if (old !== grouped.event || grouped.publisher !== item.publisher)
        write.run(JSON.stringify(grouped), grouped.event, item.id)
      if (recent.has(old)) next.add(grouped.event)
    }
    // The journal still references old events. Keep their keys and index successes under new groups, too.
    const ledger = this.get<Record<string, { ok: boolean; stamp: number; attempts: number }>>('journal', {})
    const remember = (channel: string, kind: string, id: string, time: number) => {
      const event = this.story(id)?.event
      if (!event) return
      const key = [channel, kind, hash(event)].join('|')
      if (!ledger[key]?.ok) ledger[key] = { stamp: time, attempts: 1, ok: true }
    }
    for (const record of this.logs()) {
      if (!record.ok || record.time < Date.now() - 8 * DAY) continue
      if (record.type === 'breaking' && record.storyId)
        remember(record.channel, 'included', record.storyId, record.time)
      if (record.type === 'morning' || record.type === 'weekly')
        for (const item of record.archive || []) remember(record.channel, 'included', item.id, record.time)
    }
    this.set('journal', ledger)
    this.set('recent', [...next].slice(-400))
    this.set('groupVersion', 2)
  }
  private stmt(sql: string) {
    if (!this.stmts.has(sql)) this.stmts.set(sql, this.db.prepare(sql))
    return this.stmts.get(sql)!
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const ret = fn()
      this.db.exec('COMMIT')
      return ret
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  get<T>(k: string, fallback: T): T {
    const row = this.stmt('SELECT v FROM settings WHERE k=?').get(k)
    if (!row) return fallback
    try {
      return JSON.parse(row.v as string)
    } catch {
      return fallback
    }
  }
  set(k: string, val: any) {
    this.stmt('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, JSON.stringify(val))
  }
  prefs() {
    return preferences(this.get<Partial<Preferences>>('prefs', {}))
  }
  secret(name: Secret) {
    const val = this.get('secret.' + name, '')
    if (!val) return ''
    try {
      return this.vault.decrypt(val)
    } catch {
      this.lockWarning = true
      return ''
    }
  }
  keys() {
    return {
      wecom: !!this.secret('wecom'),
      server: !!this.secret('server'),
      ai: !!this.secret('ai'),
      x: !!this.secret('x')
    }
  }
  configure(input: Changes) {
    const old = this.prefs(),
      p = preferences({ ...old, ...input.prefs })
    const apiChanged = input.keys?.ai !== undefined || p.aiUrl !== old.aiUrl || p.aiModel !== old.aiModel
    const codexChanged = p.codexModel !== old.codexModel
    const modelChanged =
      p.aiProvider !== old.aiProvider || (p.aiProvider === 'codex' ? codexChanged : apiChanged)
    this.transaction(() => {
      if (
        new URL(p.aiUrl).origin !== new URL(old.aiUrl).origin &&
        input.keys?.ai === undefined &&
        this.secret('ai')
      )
        throw Error('更换模型服务商时，请重新输入密钥')
      for (const key of ['wecom', 'server', 'ai', 'x'] as const) {
        if (input.keys?.[key] === undefined) continue
        const value = validateKey(key, input.keys[key]!)
        this.set('secret.' + key, value ? this.vault.encrypt(value) : '')
      }
      for (const key of CHANNELS)
        if (key !== 'desktop' && p.channels[key] && !this.secret(key))
          throw Error('请先配置推送密钥，或关闭对应通道')
      if (p.aiProvider === 'api' && p.autoTranslate && !this.secret('ai')) throw Error('请先配置模型密钥')
      if (apiChanged) this.stmt("DELETE FROM settings WHERE k='ai.check'").run()
      if (input.keys?.x !== undefined)
        this.stmt("DELETE FROM settings WHERE k IN ('x.cursor','x.report','x.batchSince')").run()
      if (codexChanged) this.stmt("DELETE FROM settings WHERE k='codex.check'").run()
      this.set('prefs', p)
    })
    if (modelChanged) this.modelRevision++
    if (apiChanged) this.apiRevision++
    this.lockWarning = false
    return p
  }
  sources(): Source[] {
    const stored = this.get<Source[]>('sources', [])
    const queries: Source[] = this.prefs().searches.map((word) => ({
      id: 'rss-search-' + hash(word),
      searchTerm: word,
      group: 'media',
      url: 'https://news.google.com/rss/search?q=' + encodeURIComponent(word),
      name: '主动搜索 · ' + word,
      lang: 'zh',
      enabled: true
    }))
    return [
      ...[...builtins, ...queries]
        .filter((s) => s.searchTerm || !stored.some((x) => x.group === 'custom' && x.url === s.url))
        .map((s) => {
          const state = stored.find((x) => x.id === s.id)
          if (!state) return { ...s }
          if (s.group === 'twitter' && s.url !== state.url)
            return {
              ...s,
              enabled: state.enabled,
              xPriority: state.xPriority,
              followedSince: state.followedSince
            }
          // On a feed change, keep the subscription switch but discard the old
          // endpoint's ETag, Last-Modified, errors and rate-limit cooldown.
          if (s.group === 'media' && state.url !== s.url) return { ...s, enabled: state.enabled }
          return { ...state, ...s, enabled: state.enabled }
        }),
      ...stored.filter(
        (s) => s.group === 'custom' || (s.group === 'twitter' && !builtins.some((x) => x.id === s.id))
      )
    ]
  }
  setSource(s: Source) {
    const sources = this.sources().filter((item) => item.id !== s.id)
    this.set('sources', [...sources, s])
  }
  removeSource(id: string) {
    const all = this.sources()
    if (
      !all.some(
        (s) =>
          s.id === id &&
          (s.group === 'custom' || (s.group === 'twitter' && !builtins.some((x) => x.id === id)))
      )
    )
      throw Error('只能移除手动添加的来源')
    this.set(
      'sources',
      all.filter((s) => s.id !== id)
    )
  }
  ingest(stories: (Story & { feedText?: string })[], stamp = Date.now()): Story[] {
    const add = this.stmt(
      'INSERT OR IGNORE INTO items(id,source,event,published,firstSeen,payload) VALUES(?,?,?,?,?,?)'
    )
    const update = this.stmt(
      'UPDATE items SET payload=?, published=?,event=?,source=?,language=CASE WHEN ? THEN NULL ELSE language END,excerpt=CASE WHEN ? THEN NULL ELSE excerpt END WHERE id=?'
    )
    const inserted: Story[] = []
    let index: TitleIndex | undefined
    for (const { feedText, ...input } of stories) {
      const existing = this.story(input.id)
      let item = input
      if (existing && existing.title === input.title) {
        item = { ...input, event: existing.event, publisher: input.publisher || existing.publisher }
      } else if (input.event.startsWith('title:') && input.published >= stamp - 3 * DAY) {
        if (!index) {
          const recent = this.stmt(
            "SELECT id,event,published,json_extract(payload,'$.title') AS title, json_extract(payload,'$.summary') AS summary FROM items WHERE published>=? AND event LIKE 'title:%' ORDER BY published DESC LIMIT 1400"
          ).all(stamp - 5 * DAY)
          index = new TitleIndex(recent as unknown as Pick<Story, 'id' | 'event' | 'published' | 'title'>[])
        }
        item = index.pick(input)
      }
      const fresh = add.run(item.id, item.source, item.event, item.published, stamp, JSON.stringify(item))
      if (fresh.changes) {
        const state = this.stmt('SELECT MAX(readAt) AS readAt FROM items WHERE event=? AND id!=?').get(
          item.event,
          item.id
        )
        if (state?.readAt) this.stmt('UPDATE items SET readAt=? WHERE id=?').run(state.readAt, item.id)
        inserted.push({ ...item, firstSeen: stamp })
      } else {
        const prior = existing!
        const changed = Number(
          prior.title !== item.title ||
            (item.source.startsWith('x-') && !!item.summary && prior.summary !== item.summary)
        )
        const doc = { ...item, published: Math.min(prior.published, item.published) }
        if (!changed) {
          if (prior.xComments && !item.xComments) doc.xComments = prior.xComments
          if (prior.xReply?.context && !item.xReply?.context) doc.xReply = prior.xReply
          doc.summary = doc.summary || prior.summary
          doc.image = doc.image || prior.image
        }
        update.run(JSON.stringify(doc), doc.published, doc.event, doc.source, changed, changed, doc.id)
        if (changed || prior.url !== item.url) this.stmt('DELETE FROM documents WHERE id=?').run(item.id)
      }
      if (feedText)
        this.stmt(
          'INSERT INTO documents(id,feed,stamp) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET feed=excluded.feed'
        ).run(item.id, feedText, stamp)
    }
    return inserted
  }
  entries() {
    const rows = this.stmt(entryQuery).all()
    return rows.map((r) => fromRow(r as unknown as Row))
  }
  story(id: string): Story | undefined {
    const row = this.stmt(
      'SELECT payload,firstSeen,readAt,savedAt,openedAt,language FROM items WHERE id=?'
    ).get(id)
    return row ? fromRow(row as unknown as Row) : undefined
  }
  clearHistory() {
    this.stmt('UPDATE items SET openedAt=0 WHERE openedAt>0').run()
  }
  mark(ids: string[], field: 'readAt' | 'savedAt', value: boolean, openedId?: string) {
    if (
      !Array.isArray(ids) ||
      ids.length > 20000 ||
      !ids.every((v) => typeof v === 'string' && v.length <= 64)
    )
      throw Error('条目无效')
    const stmt = this.stmt('UPDATE items SET ' + field + '=? WHERE id=?'),
      ts = value ? Date.now() : 0
    this.transaction(() => {
      for (const id of new Set(ids)) stmt.run(ts, id)
      if (field === 'readAt' && value && openedId && ids.includes(openedId)) {
        this.stmt('UPDATE items SET openedAt=? WHERE id=?').run(ts, openedId)
      }
    })
  }
  setLanguage(
    id: string,
    translated: string,
    synopsis: string,
    translationKind: Story['translationKind'],
    localFormat?: Story['localFormat'],
    translationModel?: string
  ) {
    this.stmt('UPDATE items SET language=? WHERE id=?').run(
      JSON.stringify({ translated, synopsis, translationKind, localFormat, translationModel }),
      id
    )
  }
  // Keep list translations out of language (summaries) and full_translations
  // (reader progress). Reading the news snapshot never loads this cache.
  postTranslation(id: string, revision: string) {
    const row = this.stmt('SELECT result FROM x_translations WHERE post=? AND revision=?').get(id, revision)
    return typeof row?.result === 'string' ? row.result : undefined
  }
  savePostTranslation(id: string, revision: string, text: string) {
    this.transaction(() => {
      this.stmt('INSERT OR REPLACE INTO x_translations(post,revision,result) VALUES(?,?,?)').run(
        id,
        revision,
        text
      )
      // INSERT OR REPLACE assigns a fresh rowid. Keep at most 256 complete posts.
      this.stmt(
        'DELETE FROM x_translations WHERE rowid <= (SELECT rowid FROM x_translations ORDER BY rowid DESC LIMIT 1 OFFSET 256)'
      ).run()
    })
  }
  fullResult(id: string, revision: string, engine?: string) {
    const row = this.stmt(
      'SELECT result FROM full_translations WHERE article=? AND revision=? AND (? IS NULL OR engine=?) ORDER BY stamp DESC,rowid DESC LIMIT 1'
    ).get(id, revision, engine ?? null, engine ?? null)
    if (!row) return
    try {
      return JSON.parse(row.result as string) as unknown
    } catch {
      return
    }
  }
  saveFullResult(id: string, revision: string, engine: string, progress: unknown) {
    this.transaction(() => {
      this.stmt(
        'INSERT OR REPLACE INTO full_translations(article,revision,engine,stamp,result) VALUES(?,?,?,?,?)'
      ).run(id, revision, engine, Date.now(), JSON.stringify(progress))
      this.stmt(
        'DELETE FROM full_translations WHERE article=? AND (revision<>? OR rowid NOT IN (SELECT rowid FROM full_translations WHERE article=? ORDER BY stamp DESC,rowid DESC LIMIT 3))'
      ).run(id, revision, id)
    })
  }
  article(id: string): Article | undefined {
    const cached = this.stmt('SELECT body FROM documents WHERE id=?').get(id)
    if (!cached?.body) return
    try {
      return JSON.parse(cached.body as string) as Article
    } catch {
      return
    }
  }
  setArticle(id: string, doc: Article) {
    this.stmt(
      'INSERT INTO documents(id,body,stamp) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,stamp=excluded.stamp'
    ).run(id, JSON.stringify(doc), Date.now())
  }
  feedBody(id: string) {
    return String(this.stmt('SELECT feed FROM documents WHERE id=?').get(id)?.feed || '')
  }
  excerpt(id: string): string {
    const doc = this.article(id)
    if (doc)
      return doc.blocks
        .filter((b) => b.type !== 'image')
        .map((b) => b.text)
        .join('\n')
    return String(this.stmt('SELECT excerpt FROM items WHERE id=?').get(id)?.excerpt || '')
  }
  setExcerpt(id: string, body: string) {
    this.stmt('UPDATE items SET excerpt=? WHERE id=?').run(body, id)
  }
  image(id: string) {
    const row = this.stmt('SELECT bytes,last FROM images WHERE id=?').get(id)
    if (!row) return
    if (!row.bytes && Number(row.last) < Date.now() - 6 * 3600000) return
    return row.bytes ? Buffer.from(row.bytes as Uint8Array) : null
  }
  illustration(key: string) {
    const row = this.stmt('SELECT bytes FROM illustrations WHERE key=?').get(key)
    if (!row) return
    this.stmt('UPDATE illustrations SET last=? WHERE key=?').run(Date.now(), key)
    return Buffer.from(row.bytes as Uint8Array)
  }
  cacheIllustration(id: string, key: string, data: Buffer) {
    if (!data.byteLength || data.byteLength > 2 * 1024 * 1024) return
    this.transaction(() => {
      this.stmt(
        'INSERT OR REPLACE INTO illustrations(key,article,bytes,last) SELECT ?,id,?,? FROM documents WHERE id=? AND body IS NOT NULL'
      ).run(key, data, Date.now(), id)
      // Cap the separate full-size figure cache independently of the thumbnail cache.
      this.stmt(
        'DELETE FROM illustrations WHERE key IN (SELECT key FROM (SELECT key, SUM(length(bytes)) OVER (ORDER BY last DESC, rowid DESC) AS total, ROW_NUMBER() OVER (ORDER BY last DESC, rowid DESC) AS n FROM illustrations) WHERE total>? OR n>500)'
      ).run(64 * 1024 * 1024)
    })
  }
  setImage(id: string, bytes: Buffer | null) {
    this.stmt('INSERT OR REPLACE INTO images VALUES(?,?,?)').run(id, bytes, Date.now())
  }
  log(d: Delivery) {
    this.stmt('INSERT OR REPLACE INTO delivery VALUES (?,?,?)').run(d.id, d.time, JSON.stringify(d))
  }
  logs(): Delivery[] {
    return this.stmt('SELECT body FROM delivery ORDER BY stamp DESC LIMIT 120')
      .all()
      .map((x) => JSON.parse(x.body as string))
  }
  prune(now = Date.now()) {
    this.stmt('DELETE FROM items WHERE published<? AND savedAt=0 AND readAt<?').run(
      now - 45 * DAY,
      now - 45 * DAY
    )
    this.stmt(
      'DELETE FROM images WHERE last<? OR id NOT IN (SELECT id FROM items) OR id NOT IN (SELECT id FROM images ORDER BY last DESC LIMIT 900)'
    ).run(now - 21 * DAY)
    this.stmt('DELETE FROM delivery WHERE stamp<?').run(now - 60 * DAY)
  }
  close() {
    this.db.close()
  }
}
