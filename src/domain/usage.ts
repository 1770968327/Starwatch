import { dateKey, validCodexModel, type Signal } from '../shared/model'
import {
  CREDIT_SCALE,
  RATE_DATE,
  maximums,
  metricKeys,
  metrics,
  pageSize,
  protection,
  purposes,
  outcomes,
  unlimited,
  type Limits,
  type Outcome,
  type Purpose,
  type TokenCounts,
  type Totals,
  type UsageQuery,
  type UsageReport,
  type UsageRow,
  type UsageToday
} from '../shared/usage'
import type { NewsStore } from './store'

// Standard speed, credits per 1M tokens, https://learn.chatgpt.com/docs/pricing
// Keep the rate revision & integer cost with each entry so past days never reprice.
const rates = new Map<string, [number, number, number]>([
  ['gpt-6.3-astra', [200, 10, 1000]],
  ['gpt-6.2-astra', [200, 10, 1000]],
  ['gpt-6-astra', [250, 25, 1250]],
  ['gpt-6.2-sol', [50, 2.5, 250]],
  ['gpt-6.1-sol', [50, 2.5, 250]],
  ['gpt-6.1-terra', [25, 1.25, 125]],
  ['gpt-6-sol', [50, 5, 250]],
  ['gpt-6-luna', [2.5, 0.25, 12.5]],
  ['gpt-5.6-sol', [125, 12.5, 750]],
  ['gpt-5.6-terra', [50, 5, 300]],
  ['gpt-5.6-luna', [5, 0.5, 30]]
])
type Login = UsageRow['login']
export function estimateUnits(model: string, login: Login, count?: TokenCounts) {
  const prices = rates.get(model)
  if (login !== 'chatgpt' || !prices || !count || count.cached === null) return null
  const [input, cached, output] = prices
  return (
    ((count.input - count.cached) * input + count.cached * cached + count.output * output) *
    (CREDIT_SCALE / 1_000_000)
  )
}
const validCount = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000
// One ephemeral exec per request. Never mine model-generated message text for usage.
// A repeated final event must not charge twice; a failed result can still be metered.
export function reportedTokens(stdout: string): TokenCounts | undefined {
  for (const line of stdout.split(/\r?\n/).reverse()) {
    if (!line.includes('"usage"')) continue
    try {
      const event = JSON.parse(line)
      if (event?.type !== 'turn.completed' && event?.type !== 'turn.failed') continue
      const raw = event.usage
      const input = raw?.input_tokens,
        output = raw?.output_tokens
      if (!validCount(input) || !validCount(output)) continue
      const cache = raw.cached_input_tokens,
        write = raw.cache_write_input_tokens,
        reasoning = raw.reasoning_output_tokens
      return {
        input,
        output,
        cached: validCount(cache) && cache <= input ? cache : null,
        cacheWrite: validCount(write) && write <= input ? write : null,
        reasoning: validCount(reasoning) && reasoning <= output ? reasoning : null
      }
    } catch {
      /* Ignore non-JSON diagnostics. */
    }
  }
}
export class UsageDenied extends Error {}
export type ConfirmUsage = (
  reason: string,
  purpose: Purpose,
  model: string,
  today: UsageToday
) => Promise<boolean>
export type UsageRequest = {
  purpose: Purpose
  continuation?: boolean
  model: string
  login: Login
  signal: AbortSignal
}
type Ticket = { id: number; model: string; login: Login; day: string; start: number }
const aggregate = `count(*) calls, count(*) filter(where outcome='running') pending,
  count(*) filter(where outcome='ok') ok, count(input) known,
  count(cached) withCache, count(cacheWrite) withWrite, count(reasoning) withReasoning, count(units) priced,
  coalesce(sum(cacheWrite),0) cacheWrite,
  coalesce(sum(input),0) input, coalesce(sum(cached),0) cached,
  coalesce(sum(output),0) output, coalesce(sum(reasoning),0) reasoning, coalesce(sum(units),0) units`
const from = ' FROM codex_usage WHERE day BETWEEN ? AND ?'
function validatedLimits(limits: Limits): Limits {
  if (typeof limits?.hard !== 'boolean') throw Error('请选择有效的额度保护方式。')
  for (const key of metricKeys) {
    const v = limits[key]
    if (
      !Number.isFinite(v) ||
      v < 0 ||
      v > maximums[key] ||
      (key === 'credits' ? Number(v.toFixed(3)) !== v : !Number.isSafeInteger(v))
    )
      throw Error('请检查每日' + metrics[key] + '上限。')
  }
  return { calls: limits.calls, tokens: limits.tokens, credits: limits.credits, hard: limits.hard }
}
function dateRange(range: string, now: number) {
  const d = new Date(now)
  const today = dateKey(now)
  if (range === 'today') return { start: today, end: today }
  if (range === 'month') return { start: today.slice(0, 7) + '-01', end: today }
  if (range === 'week' || range === 'recent') {
    d.setDate(d.getDate() - (range === 'week' ? 6 : 29))
    return { start: dateKey(d.getTime()), end: today }
  }
  if (typeof range !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(range) || range > today.slice(0, 7))
    throw Error('请选择有效的统计时间。')
  const lastDay = dateKey(new Date(Number(range.slice(0, 4)), Number(range.slice(5)), 0).getTime())
  return { start: range + '-01', end: lastDay > today ? today : lastDay }
}

export class UsageLedger {
  private readonly since: number
  private confirming = false
  private stopped = false
  constructor(
    private store: NewsStore,
    private emit: (event: Signal) => void,
    private confirm?: ConfirmUsage,
    private now: () => number = Date.now
  ) {
    store.db.exec(`CREATE TABLE IF NOT EXISTS codex_usage(
      id INTEGER PRIMARY KEY, day TEXT NOT NULL, start INTEGER NOT NULL, elapsed INTEGER,
      purpose TEXT NOT NULL, model TEXT NOT NULL, login TEXT NOT NULL,
      outcome TEXT NOT NULL, approved INTEGER NOT NULL,
      input INTEGER, cached INTEGER, cacheWrite INTEGER, output INTEGER, reasoning INTEGER, units INTEGER, rate TEXT);
      CREATE INDEX IF NOT EXISTS codex_day ON codex_usage(day, start);
      CREATE INDEX IF NOT EXISTS codex_inflight ON codex_usage(outcome) WHERE outcome='running';`)
    if (
      !store.db
        .prepare('PRAGMA table_info(codex_usage)')
        .all()
        .some((column) => column.name === 'cacheWrite')
    )
      store.db.exec('ALTER TABLE codex_usage ADD COLUMN cacheWrite INTEGER')
    // The single-instance lock is acquired before opening this database.
    this.interrupt()
    this.since = store.get('codex.since', 0) || now()
    if (!store.get('codex.since', 0)) store.set('codex.since', this.since)
  }
  private interrupt() {
    this.store.db.exec("UPDATE codex_usage SET outcome='interrupted' WHERE outcome='running'")
  }
  stop() {
    this.stopped = true
    this.interrupt()
  }
  today(now = this.now()): UsageToday {
    const day = dateKey(now)
    const totals = this.store.db
      .prepare('SELECT ' + aggregate + ' FROM codex_usage WHERE day=?')
      .get(day) as Totals
    const row = this.store.db.prepare("SELECT v FROM settings WHERE k='codex.limits'").get()
    try {
      const limits = row ? validatedLimits(JSON.parse(String(row.v))) : unlimited
      return { day, since: this.since, totals, limits }
    } catch {
      // Existing but corrupt policy data must never turn a cap into unlimited usage.
      return { day, since: this.since, totals, limits: { ...unlimited, hard: true }, invalidLimits: true }
    }
  }
  save(limits: Limits) {
    this.store.set('codex.limits', validatedLimits(limits))
    this.changed()
    return this.today()
  }
  private changed(announce = true) {
    this.emit({ kind: 'usage' })
    if (!announce) return
    const today = this.today()
    const { near, reason } = protection(today)
    const warning =
      reason || (near.length ? '今日' + near.map((k) => metrics[k]).join('、') + '已达上限的 80%' : '')
    const key = warning && today.day + warning
    if (key === this.store.get('codex.warning', '')) return
    this.store.set('codex.warning', key)
    if (warning)
      this.emit({
        kind: 'notice',
        message:
          'Codex · ' +
          warning +
          (reason ? (today.limits.hard ? '，已暂停新请求。' : '，自动调用已暂停。') : '。')
      })
  }
  private blocked(request: UsageRequest, state: UsageToday) {
    const { limits } = state
    if (
      (limits.tokens || limits.credits) &&
      this.store.db.prepare("SELECT 1 FROM codex_usage WHERE outcome='running' LIMIT 1").get()
    )
      throw new UsageDenied('额度保护已开启，请等上一笔 Codex 调用结算后再试。')
    return (
      protection(state).reason ||
      (limits.credits && (request.login !== 'chatgpt' || !rates.has(request.model))
        ? '当前登录方式或模型无法估算积分'
        : '')
    )
  }
  async begin(request: UsageRequest): Promise<Ticket> {
    try {
      return await this.admit(request)
    } catch (error) {
      if (error instanceof UsageDenied) throw error
      throw new UsageDenied('无法核对本机用量，本次未调用 Codex。请检查存储空间后重试。')
    }
  }
  private async admit(request: UsageRequest): Promise<Ticket> {
    const { model, purpose, login, signal } = request
    const check = () => {
      if (signal.aborted || this.stopped) throw new UsageDenied('本次已取消。')
      if (purpose === 'dailyAuto') {
        const p = this.store.prefs()
        if (p.aiProvider !== 'codex' || !p.codexDaily || p.codexModel !== model)
          throw new UsageDenied('自动早报配置已更改。')
      }
      if (purpose === 'auto') {
        const prefs = this.store.prefs()
        if (prefs.aiProvider !== 'codex' || !prefs.codexAutoTranslate)
          throw new UsageDenied('Codex 自动摘要已关闭。')
      }
    }
    check()
    const today = this.today()
    const reason = this.blocked(request, today)
    let approved = false
    if (reason) {
      if (
        today.limits.hard ||
        purpose === 'auto' ||
        purpose === 'dailyAuto' ||
        request.continuation ||
        !this.confirm
      )
        throw new UsageDenied(
          'Codex · ' +
            reason +
            (request.continuation && !today.limits.hard
              ? '。已保存进度，点「继续翻译」可确认下一批。'
              : '。请在设置中查看额度保护。')
        )
      if (this.confirming) throw new UsageDenied('已有请求等待额度确认。')
      this.confirming = true
      try {
        approved = await this.confirm(reason, purpose, model, today)
      } finally {
        this.confirming = false
      }
      if (!approved) throw new UsageDenied('已取消，本次未调用 Codex。')
    }
    check()
    // Never hold a SQLite transaction across a user prompt. Recheck the limit
    // and reserve a slot atomically, including other in-flight calls.
    const ticket = this.store.transaction(() => {
      const start = this.now()
      const current = this.today(start)
      const block = this.blocked(request, current)
      if (
        block &&
        (!approved ||
          block !== reason ||
          current.limits.hard ||
          JSON.stringify(current) !== JSON.stringify(today))
      )
        throw new UsageDenied('Codex 用量或上限已变更，请重新确认。')
      const result = this.store.db
        .prepare(
          `INSERT INTO codex_usage
        (day,start,purpose,model,login,outcome,approved) VALUES(?,?,?,?,?,'running',?)`
        )
        .run(current.day, start, purpose, model, login, block && approved ? 1 : 0)
      return { id: Number(result.lastInsertRowid), start, day: current.day, model, login }
    })
    this.changed(false)
    return ticket
  }
  finish(ticket: Ticket, outcome: Exclude<Outcome, 'running'> | 'not-started', tokens?: TokenCounts) {
    if (this.stopped) return
    try {
      if (outcome === 'not-started') {
        this.store.db.prepare("DELETE FROM codex_usage WHERE id=? AND outcome='running'").run(ticket.id)
      } else {
        const units = estimateUnits(ticket.model, ticket.login, tokens)
        this.store.db
          .prepare(
            `UPDATE codex_usage SET outcome=?,elapsed=?,input=?,cached=?,cacheWrite=?,output=?,
          reasoning=?,units=?,rate=? WHERE id=? AND outcome='running'`
          )
          .run(
            outcome,
            Math.max(1, this.now() - ticket.start),
            tokens?.input ?? null,
            tokens?.cached ?? null,
            tokens?.cacheWrite ?? null,
            tokens?.output ?? null,
            tokens?.reasoning ?? null,
            units,
            units === null ? null : RATE_DATE,
            ticket.id
          )
      }
      this.changed(outcome !== 'not-started')
    } catch {
      // Keep the reservation on disk even if the completion could not be saved.
      // A disk problem must not trigger another (potentially paid) attempt.
      this.emit({ kind: 'notice', message: 'Codex 用量未能完整保存，请检查存储空间。' })
    }
  }
  private selection(query: UsageQuery) {
    const { range, page, purpose, model, filter, day } = query || {}
    const { start, end } = dateRange(range, this.now())
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      (day !== undefined &&
        (typeof day !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
          day < start ||
          day > end ||
          dateKey(new Date(day + 'T12:00:00').getTime()) !== day)) ||
      (purpose !== undefined && (typeof purpose !== 'string' || !Object.hasOwn(purposes, purpose))) ||
      (model !== undefined && !validCodexModel(model)) ||
      (filter !== undefined && !['unknown', 'issues', 'approved'].includes(filter))
    )
      throw Error('用量筛选条件无效。')
    const dates = [start, end]
    let where = from
    const values = [...dates]
    if (day) {
      where += ' AND day=?'
      values.push(day)
    }
    if (model) {
      where += ' AND model=?'
      values.push(model)
    }
    if (purpose) {
      where += ' AND purpose=?'
      values.push(purpose)
    }
    if (filter === 'unknown') where += " AND input IS NULL AND outcome!='running'"
    if (filter === 'issues') where += " AND outcome NOT IN ('running','ok')"
    if (filter === 'approved') where += ' AND approved=1'
    return { start, end, dates, where, values, page }
  }
  csv(query: UsageQuery) {
    const { start, end, where, values } = this.selection(query)
    const rows = this.store.db.prepare('SELECT *' + where + ' ORDER BY start DESC,id DESC').iterate(...values)
    const lines = [
      '序号,记账日,开始时间,用途,模型,登录方式,CLI 状态,耗时毫秒,输入 Tokens,缓存读取,缓存写入,输出 Tokens,其中推理,总 Tokens,预估积分,费率日期,手动放行'
    ]
    const cell = (v: unknown) => {
      if (v == null) return ''
      const text = String(v)
      const safe = /^[\s=+@-]/.test(text) ? "'" + text : text
      return '"' + safe.replaceAll('"', '""') + '"'
    }
    for (const row of rows) {
      const r = row as UsageRow
      const time = new Date(r.start).toLocaleTimeString('zh-CN', { hour12: false })
      const sum = r.input === null || r.output === null ? null : r.input + r.output
      const units = r.units === null ? null : (r.units / CREDIT_SCALE).toFixed(8)
      lines.push(
        [
          r.id,
          r.day,
          time,
          purposes[r.purpose],
          r.model,
          r.login,
          outcomes[r.outcome],
          r.elapsed,
          r.input,
          r.cached,
          r.cacheWrite,
          r.output,
          r.reasoning,
          sum,
          units,
          r.rate,
          r.approved ? '是' : '否'
        ]
          .map(cell)
          .join(',')
      )
    }
    if (lines.length === 1) throw Error('筛选范围内没有可导出的调用。')
    const period = query.day || (start === end ? start : start + '_' + end)
    return { name: '巡星-Codex用量-' + period + '.csv', data: '\uFEFF' + lines.join('\r\n') + '\r\n' }
  }
  report(query: UsageQuery): UsageReport {
    const { start, end, dates, where, values, page } = this.selection(query)
    const db = this.store.db
    const groups = (field: 'model' | 'purpose' | 'day') =>
      db
        .prepare(
          'SELECT ' +
            field +
            ', ' +
            aggregate +
            from +
            ' GROUP BY ' +
            field +
            ' ORDER BY ' +
            (field === 'day' ? 'day' : 'sum(input + output) DESC, calls DESC, ' + field)
        )
        .all(...dates)
    const total = db.prepare('SELECT ' + aggregate + from).get(...dates) as Totals
    const filtered =
      where === from ? total : (db.prepare('SELECT ' + aggregate + where).get(...values) as Totals)
    const matches = filtered.calls
    const actual = Math.max(1, Math.min(page, Math.ceil(matches / pageSize)))
    const rows = db
      .prepare('SELECT *' + where + ' ORDER BY start DESC,id DESC LIMIT ? OFFSET ?')
      .all(...values, pageSize, (actual - 1) * pageSize) as UsageRow[]
    const months = db
      .prepare('SELECT DISTINCT substr(day,1,7) m FROM codex_usage WHERE day<? ORDER BY m DESC')
      .all(dateKey(this.now()).slice(0, 7) + '-01')
      .map((r) => String(r.m))
    return {
      start,
      end,
      months,
      total,
      filtered,
      matches,
      page: actual,
      rows,
      purposes: groups('purpose') as UsageReport['purposes'],
      models: groups('model') as UsageReport['models'],
      daily: groups('day') as UsageReport['daily']
    }
  }
}
