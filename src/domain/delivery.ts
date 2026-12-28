import { randomUUID } from '../rules/crypto'
import { dailyFocusLimit, paperFrom, type DailyIssue } from '../shared/daily'
import { officialX, isCompanyX, isExpertX, priorityXIds } from '../shared/official'
import {
  CHANNELS,
  DAY,
  HOUR,
  alertStamp,
  canAlert,
  clip,
  clock,
  dateKey,
  digest,
  eventNames,
  matches,
  summaryOf,
  teaser,
  titleOf,
  type Channel,
  type Cluster,
  type EventType,
  type Preferences,
  type Story
} from '../shared/model'
import type { NewsStore } from './store'
import { request, publicError } from '../rules/http'
import { hash, clean } from './parse'

export type Notice = {
  type: EventType
  priority?: boolean
  title: string
  detail: string
  items: Story[]
  storyId?: string
  deliveryId?: string
}
export type Task = { key: string; channel: Channel; msg: Notice; at: number }
export type Sender = (ch: Channel, msg: Notice) => Promise<string>
export function storyNotice(item: Story, type: 'breaking' | 'manual'): Notice {
  return {
    type,
    title:
      (type === 'breaking'
        ? item.source.startsWith('x-')
          ? (officialX(item.source) ? 'X 官方 · ' : '') +
            item.sourceName +
            (item.xReply ? ' 回复 · ' : ' 发布新帖 · ')
          : '重要快讯 · '
        : '速览 · ') + titleOf(item),
    detail: teaser(summaryOf(item), 135) || item.sourceName,
    items: [item],
    storyId: item.id
  }
}
export function briefNotice(
  type: 'morning' | 'weekly',
  items: Cluster[],
  now: number,
  prefs: Preferences,
  issue?: DailyIssue
): Notice {
  let { headline, items: top } = digest(type, items, now, prefs)
  if (type === 'morning' && issue && dateKey(issue.at) === dateKey(now)) {
    const paper = paperFrom(issue, items, now, prefs, new Set())
    const ordered = [...new Set([...paper.focus, ...paper.cards])]
    top = ordered.map((c) => ({ ...c.story, translated: c.title, synopsis: c.body }))
    if (top.length) headline = '速览 AI 早报 · ' + titleOf(top[0])
  }
  return {
    type,
    title: headline,
    detail:
      '精选 ' +
      top.length +
      ' 条 · ' +
      top
        .slice(0, type === 'morning' ? dailyFocusLimit : 3)
        .map((s) => clip(titleOf(s), 28))
        .join('  /  '),
    items: top
  }
}
export function quietAt(prefs: Preferences, now: number) {
  if (!prefs.quiet) return false
  const a = prefs.quietFrom,
    b = prefs.quietTo,
    t = clock(now)
  return a < b ? t >= a && t < b : a === b || t >= a || t < b
}
function scheduled(time: string, now: number) {
  const at = new Date(now)
  const [hh, mm] = time.split(':').map(Number)
  at.setHours(hh, mm, 0, 0)
  return now >= +at && now - Number(at) < 6 * HOUR
}
export interface Journal {
  [key: string]: { stamp: number; ok: boolean; attempts: number; priority?: boolean }
}
export function plan(
  now: number,
  p: Preferences,
  items: Cluster[],
  recent: Set<string>,
  journal: Journal,
  official: Set<string>,
  issue?: DailyIssue | null,
  priorityAccounts: ReadonlySet<string> = new Set()
) {
  if (quietAt(p, now)) return []
  const day = dateKey(now),
    all: Task[] = []
  const ready = (key: string) => {
    const last = journal[key]
    return !last || (!last.ok && last.attempts < 2 && now - last.stamp >= 15 * 60000)
  }
  const priority = (['wecom', 'server', 'desktop'] as const).find((c) => p.channels[c])
  const followed = (s: Story) => s.source.startsWith('x-')
  const highPriority = (s: Story) => !!officialX(s.source) || priorityAccounts.has(s.source)
  const urgent = p.breaking
    ? items
        .filter(
          (s) =>
            highPriority(s) &&
            recent.has(s.event) &&
            !s.readAt &&
            !matches(s, p.blocked) &&
            s.published > now - DAY &&
            s.published <= now + 60000
        )
        .sort((a, b) => b.published - a.published)
    : []
  const reserved = new Set(urgent.flatMap((s) => (s.coverage ? [s.event, s.coverage] : [s.event])))
  const keyReply = (s: Story) => Number(!!s.xReply && (isExpertX(s.source) || isCompanyX(s.source)))
  const breaking = items
    .filter(
      (s) =>
        !highPriority(s) &&
        !reserved.has(s.event) &&
        recent.has(s.event) &&
        alertStamp(s) > now - 4 * HOUR &&
        s.published <= now + 60000 &&
        !s.readAt &&
        canAlert(s, p) &&
        (followed(s) || s.score >= p.threshold || matches(s, p.watches)) &&
        (followed(s) ||
          official.has(s.source) ||
          s.related.some(
            (o) =>
              official.has(o.source) ||
              (o.source !== s.source && (o.publisher || o.sourceName) !== (s.publisher || s.sourceName))
          ) ||
          matches(s, p.watches)) &&
        !/传闻|传言|爆料|未经证实|疑似|据传|reportedly|rumou?r/i.test(s.title)
    )
    .sort(
      (a, b) =>
        keyReply(b) - keyReply(a) ||
        Number(followed(b)) - Number(followed(a)) ||
        Number(matches(b, p.watches)) - Number(matches(a, p.watches)) ||
        b.score - a.score ||
        b.published - a.published
    )
  for (const channel of CHANNELS) {
    if (!p.channels[channel] || (p.singleAlert && channel !== priority)) continue
    // Reserve priority X posts before planning any digest, even if the ordinary
    // quota is spent. Drain one per channel per tick to avoid a burst after quiet hours.
    const channels = p.singleAlert ? CHANNELS : [channel]
    const announced = (event: string) =>
      channels.some((c) =>
        ['included', 'breaking'].some((kind) => journal[[c, kind, hash(event)].join('|')]?.ok)
      )
    let queued = false
    for (const story of urgent) {
      const key = [channel, 'breaking', hash(story.event)].join('|')
      if (!ready(key) || announced(story.event) || (story.coverage && announced(story.coverage))) continue
      all.push({ key, channel, msg: { ...storyNotice(story, 'breaking'), priority: true }, at: now })
      queued = true
      break
    }
    for (const type of ['morning', 'weekly'] as const) {
      if (type === 'morning' && issue === null) continue
      if (!p[type] || !scheduled(p[type === 'morning' ? 'morningAt' : 'weeklyAt'], now)) continue
      if (type === 'weekly' && new Date(now).getDay() !== 0) continue
      const key = [channel, type, day].join('|')
      if (!ready(key) || (p.singleAlert && CHANNELS.some((c) => journal[[c, type, day].join('|')]?.ok)))
        continue
      const fresh = items.filter((s) => {
        if (reserved.has(s.event) || (followed(s) && !recent.has(s.event))) return false
        const sent = channels.some((c) =>
          ['breaking', 'included'].some((kind) => {
            const hit = journal[[c, kind, hash(s.event)].join('|')]
            return hit?.ok && (type === 'morning' ? now - hit.stamp < DAY : dateKey(hit.stamp) === day)
          })
        )
        return (
          !sent &&
          !all.some((task) => task.channel === channel && task.msg.items.some((i) => i.event === s.event))
        )
      })
      const msg = briefNotice(type, fresh, now, p, issue || undefined)
      if (channel === 'wecom') msg.items = fitNotice(msg, 4030)
      if (msg.items.length) all.push({ key, msg, channel, at: now })
    }
    if (!p.breaking || queued) continue
    const used = Object.entries(journal).filter(
      ([k, row]) =>
        row.ok &&
        !row.priority &&
        (p.singleAlert ? k.includes('|breaking|') : k.startsWith(channel + '|breaking|')) &&
        dateKey(row.stamp) === day
    ).length
    if (used >= p.maxAlerts) continue
    const covered = new Set(
      all.filter((a) => a.channel === channel).flatMap((a) => a.msg.items.map((s) => s.event))
    )
    for (const s of breaking) {
      const key = [channel, 'breaking', hash(s.event)].join('|')
      const prior = (p.singleAlert ? CHANNELS : [channel]).some((c) =>
        ['included', 'breaking'].some((kind) => journal[[c, kind, hash(s.event)].join('|')]?.ok)
      )
      if (!ready(key) || covered.has(s.event) || prior) continue
      all.push({ key, msg: storyNotice(s, 'breaking'), channel, at: now })
      break
    }
  }
  return all
}
function plain(s: string) {
  return clean(s)
    .replace(/[<>\[\]\x60*#\\]/g, '')
    .replace(/@/g, '＠')
}
function link(s: Story) {
  return s.url.replace(/\(/g, '%28').replace(/\)/g, '%29')
}
function fitNotice(msg: Notice, limit: number) {
  let remaining = limit - Buffer.byteLength('**' + plain(clip(msg.title, 95)) + '**')
  return msg.items.filter((item, i) => {
    const size = Buffer.byteLength(
      '\n\n' + (i + 1) + '. ' + plain(clip(titleOf(item), 76)) + ' · ' + plain(clip(item.sourceName, 24))
    )
    if (size > remaining) return false
    remaining -= size
    return true
  })
}
export function markdown(msg: Notice, limit: number) {
  const body = '**' + plain(clip(msg.title, 95)) + '**'
  if (!msg.items.length) return body + '\n\n' + plain(msg.detail)
  const oneStory = !!msg.storyId && msg.items.length === 1
  const rows = (oneStory ? msg.items : fitNotice(msg, limit)).map((item, i) => {
    const name = plain(clip(item.sourceName, 24))
    const text = oneStory ? '查看原文' : plain(clip(titleOf(item), 76))
    const start = '\n\n' + (oneStory ? '' : i + 1 + '. '),
      end = ' · ' + name
    const url = link(item)
    return {
      base: start + text + end,
      linked: start + '[' + text + '](' + url + ')' + end,
      detail: plain(teaser(summaryOf(item), oneStory ? 260 : 75))
    }
  })
  // Reserve every headline first, then links, then optional summaries.
  let free = limit - Buffer.byteLength(body + rows.map((r) => r.base).join(''))
  for (const row of rows) {
    const cost = Buffer.byteLength(row.linked) - Buffer.byteLength(row.base)
    if (cost <= free && cost <= (oneStory ? 1800 : 430)) {
      row.base = row.linked
      free -= cost
    }
  }
  for (const row of rows) {
    const cost = Buffer.byteLength('\n' + row.detail)
    if (row.detail && cost <= free) {
      row.base += '\n' + row.detail
      free -= cost
    }
  }
  return body + rows.map((r) => r.base).join('')
}
export function sender(
  store: NewsStore,
  desktop: (n: Notice) => Promise<string>,
  post: typeof request = request
): Sender {
  return async (channel, msg) => {
    if (channel === 'desktop') return desktop(msg)
    if (channel !== 'server' && channel !== 'wecom') throw Error('推送通道无效')
    const key = store.secret(channel)
    if (!key) throw Error('请在推送设置中填写并保存密钥')
    const wecom = channel === 'wecom'
    const endpoint = wecom
      ? 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=' + encodeURIComponent(key)
      : 'https://sctapi.ftqq.com/' + encodeURIComponent(key) + '.send'
    const body = wecom
      ? JSON.stringify({ msgtype: 'markdown', markdown: { content: markdown(msg, 4030) } })
      : new URLSearchParams({ title: plain(clip(msg.title, 30)), desp: markdown(msg, 12000) }).toString()
    const res = await post(endpoint, {
      timeout: 12000,
      cap: 64000,
      body,
      headers: {
        'Content-Type': wecom ? 'application/json; charset=utf-8' : 'application/x-www-form-urlencoded'
      }
    })
    let obj: any
    try {
      obj = JSON.parse(res.data.toString())
    } catch {
      throw Error('推送服务未返回有效确认')
    }
    const code = wecom
      ? obj?.errcode
      : (obj?.code === 0 || obj?.code === '0') && obj?.data?.errno != null
        ? obj.data.errno
        : obj?.code
    if (!(code === 0 || code === '0'))
      throw Error(
        (wecom ? '企业微信' : 'Server酱') +
          ' 未接受请求' +
          (/^-?\d+$/.test(String(code)) ? '（' + code + '）' : '') +
          '，请检查密钥和配额'
      )
    return '推送服务已接收请求'
  }
}
export class Notifier {
  private busy = false
  constructor(
    private store: NewsStore,
    private send: Sender
  ) {}
  async dispatch(channel: Channel, msg: Notice) {
    if (!CHANNELS.includes(channel)) throw Error('通道不存在')
    const archive =
      msg.items.length && !msg.storyId
        ? msg.items.map((item) => ({
            id: item.id,
            title: titleOf(item),
            summary: teaser(summaryOf(item), 180),
            url: item.url,
            source: item.source,
            sourceName: item.sourceName
          }))
        : undefined
    const record = {
      id: randomUUID(),
      type: msg.type,
      channel,
      title: msg.title,
      time: Date.now(),
      storyId: msg.storyId,
      ...(msg.type === 'breaking' && msg.priority ? { priority: true } : {}),
      archive
    }
    try {
      const info = await this.send(channel, { ...msg, deliveryId: record.id })
      this.store.log({ ...record, ok: true, info })
      return info
    } catch (err) {
      const info = publicError(err)
      this.store.log({ ...record, ok: false, info })
      throw Error(info)
    }
  }
  async run(now: number, stories: Cluster[], official: Set<string>, issue?: DailyIssue | null) {
    if (this.busy) return false
    this.busy = true
    try {
      const p = this.store.prefs()
      const recent = new Set(this.store.get<string[]>('recent', []))
      const history = this.store.get<Journal>('journal', {})
      for (const [k, v] of Object.entries(history)) if (now - v.stamp > 8 * DAY) delete history[k]
      const tasks = plan(
        now,
        p,
        stories,
        recent,
        history,
        official,
        issue,
        priorityXIds(this.store.sources())
      )
      for (const { key, msg, channel } of tasks) {
        if (!this.store.prefs().channels[channel]) continue
        const priority = msg.type === 'breaking' && msg.priority === true
        const row = {
          stamp: now,
          ok: false,
          attempts: 1 + (history[key]?.attempts || 0),
          ...(priority ? { priority: true } : {})
        }
        history[key] = row
        this.store.set('journal', history)
        try {
          await this.dispatch(channel, msg)
          row.ok = true
          if (priority && msg.items[0].coverage)
            history[[channel, 'included', hash(msg.items[0].coverage)].join('|')] = { ...row }
          if (msg.type === 'morning' || msg.type === 'weekly') {
            for (const story of msg.items)
              history[[channel, 'included', hash(story.event)].join('|')] = { ...row }
          }
        } catch {
          /* shown in delivery history */
        }
        this.store.set('journal', history)
      }
      return tasks.length > 0
    } finally {
      this.busy = false
    }
  }
}
export function testNotice(): Notice {
  return {
    type: 'test',
    title: '速览 · ' + eventNames.test,
    detail: '这是一条测试通知。收到此消息表示通道可以使用。',
    items: []
  }
}
