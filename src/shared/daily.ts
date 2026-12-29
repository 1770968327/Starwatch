import {
  DAY,
  dateKey,
  selectTop,
  isChinese,
  titleOf,
  summaryOf,
  teaser,
  filterReason,
  matches,
  type Story,
  type Cluster,
  type Preferences
} from './model'
import { commercial, isDigest, secondaryNoise } from './quality'
import { isCompanyX, isExpertX, xHandle } from './official'
import { firstParty, isForum } from './channels'
import { balance, lane } from './mix'
import { overviewItems } from './overview'
import { briefEvent, briefPriority, priorityLead, splitBrief, tentativeReport } from './priority'

export const dailyFocusLimit = 6
export const sections = [
  'OpenAI 与 Codex',
  'Google 与 Gemini',
  'Anthropic 与 Claude',
  'DeepSeek 与国产模型',
  '编程与开发工具',
  'AI 产品',
  '模型与研究',
  '行业与算力',
  '价格、额度与可用性',
  '设计与创作',
  'MCP、Skills 与智能体',
  '社区观察'
] as const
export type Section = (typeof sections)[number]
export type Evidence = '官方确认' | '内部人员透露' | '社区发现' | '未经证实' | '媒体报道' | '本人发言'
export type DailyEntry = {
  aiScore?: number
  scoreReason?: string
  id: string
  section: Section
  title: string
  body: string
  mark: string
  evidence: Evidence
  original?: string
  replyIds?: string[]
}
export type DailyIssue = { at: number; model: string; cards: DailyEntry[] }
export type Card = DailyEntry & { story: Cluster; no: number; otherReplies?: Cluster[]; supplement?: boolean }
export type Paper = {
  at: number
  model: string
  focus: Card[]
  groups: { name: Section | '重置预告与新模型'; cards: Card[] }[]
  cards: Card[]
}

function sectionOf(s: Story): Section {
  const t = s.source + ' ' + s.title
  if (/额度|限额|配额|降价|涨价|套餐|\b(?:quota|limits?|pricing|price cuts?|outage)\b|status-/i.test(t))
    return sections[8]
  if (/figma|runwayml|midjourney|图像生成|文生视频|视频生成|UI 设计/i.test(t)) return sections[9]
  if (/\bmcp\b|\bskills?\b|langchain|model context protocol|智能体框架/i.test(t)) return sections[10]
  if (isForum(s.source)) return sections[11]
  if (/claude-code|copilot|devin|windsurf|cursor|\bcline\b/i.test(t)) return sections[4]
  if (/OpenAI|GPT|Codex|thsottiaux/i.test(t)) return sections[0]
  if (/Google|Gemini|DeepMind|谷歌|NotebookLM/i.test(t)) return sections[1]
  if (/Anthropic|Claude|克劳德/i.test(t)) return sections[2]
  if (/DeepSeek|Qwen|Kimi|GLM|智谱|通义|千问|豆包|MiniMax|月之暗面/i.test(t)) return sections[3]
  if (/开发|编程|代码|IDE\b|SDK\b|CLI\b|GitHub|Cursor|编译/.test(t)) return sections[4]
  if (s.topic === '大模型' || s.topic === '前沿研究') return sections[6]
  if (['算力硬件', '商业动态', '政策安全'].includes(s.topic)) return sections[7]
  return sections[5]
}

// A model can flag uncertainty, never grant an official badge to an unaffiliated publisher.
export function evidence(s: Story, official: Set<string>, tentative = false): Evidence {
  if (tentative || tentativeReport(s)) return '未经证实'
  if (official.has(s.source) || firstParty.has(s.source) || isCompanyX(s.source)) return '官方确认'
  if (s.source === 'x-thsottiaux') return '内部人员透露'
  if (isExpertX(s.source)) return '本人发言'
  if (isForum(s.source) || s.source.startsWith('x-') || s.source.startsWith('rss-')) return '社区发现'
  return '媒体报道'
}

const emptySet = new Set<string>()
export const uncertainStory = (s: Story) => evidence(s, emptySet) === '未经证实'
export function originalText(s: Story) {
  return (s.summary || s.title).trim() || s.title
}
// Consolidate only self-threads with a public parent ID. Different authors
// in the same discussion remain independent sources.
function selfParent(s: Story) {
  return s.xReply?.to?.toLowerCase() === xHandle(s.source) ? s.xReply?.parentId : undefined
}
export function selfReplies(s: Cluster) {
  const parent = selfParent(s)
  return parent ? s.related.filter((r) => r.source === s.source && selfParent(r) === parent) : []
}
function joinSelfThreads(rows: Cluster[]) {
  const threads = new Map<string, Cluster[]>()
  for (const row of rows) {
    const parent = selfParent(row)
    if (!parent) continue
    const key = row.source + '/' + parent
    const arr = threads.get(key) || []
    arr.push(row)
    threads.set(key, arr)
  }
  if (!threads.size) return rows
  const out: Cluster[] = []
  const seen = new Set<string>()
  for (const s of rows) {
    const parent = selfParent(s)
    const key = s.source + '/' + (parent || s.url.split('/').pop())
    const items = threads.get(key)
    if (!items) {
      out.push(s)
      continue
    }
    if (seen.has(key)) continue
    seen.add(key)
    const [lead, ...others] = items.sort((a, b) => b.score - a.score || b.published - a.published)
    const root = rows.find(
      (r) => !r.xReply && r.source === s.source && r.url.endsWith('/' + selfParent(lead))
    )
    out.push({
      ...lead,
      xReply: { ...lead.xReply, context: root?.summary || lead.xReply?.context },
      related: [...lead.related, ...others, ...(root ? [root] : [])]
    })
  }
  return out
}
// Optional for the desktop's immutable feed. Keep one cache per preferences
// snapshot and check the moving day boundary before consulting it.
export type DailyCandidates = { prefs: Preferences; rows: WeakMap<Cluster, Cluster | null> }
export function candidates(
  items: Cluster[],
  now: number,
  prefs: Preferences,
  limit = 72,
  final = false,
  index?: DailyCandidates
) {
  const cache = index?.prefs === prefs ? index.rows : undefined
  const recent = (s: Story) => s.published >= now - DAY && s.published <= now + 60000
  const eligible = (s: Story) =>
    recent(s) &&
    !s.source.startsWith('gh-') &&
    s.source !== 'github-picks' &&
    s.precision !== 'unknown' &&
    !secondaryNoise(s) &&
    !isDigest(s) &&
    !commercial(s) &&
    !(s.source === 'x-github' && !/(?:copilot|agent|\bmcp\b|skills?|\bAI\b|model)/i.test(s.summary)) &&
    !(
      s.source.startsWith('status-') &&
      !/claude|codex|chatgpt|\bAPI\b|tokens?|rate limits?|login|outage|billing|subscription/i.test(s.title)
    ) &&
    !filterReason(s, prefs) &&
    !matches(s, prefs.blocked) &&
    !/^这条帖文包含|^https?:\/\/\S+$/.test(s.summary || s.title) &&
    !(
      s.source.startsWith('x-') &&
      /(?:^|\s)(?:giveaway|airdrop|DM me|follow me|subscribe now)\b|返佣|拉群|加微信|代充/i.test(s.summary)
    )
  // Re-evaluate every member: the ordinary news list may have a translated
  // media headline on top while the primary English release sits underneath.
  const list: Cluster[] = []
  for (const item of items) {
    if (!item.related.length) {
      if (!recent(item)) continue
      const match = cache?.get(item)
      if (match !== undefined) {
        if (match) list.push(match)
      } else if (eligible(item)) {
        const { related, ...lead } = item
        const row = { ...lead, related }
        list.push(row)
        cache?.set(item, row)
      } else cache?.set(item, null)
      continue
    }
    const { related, ...lead } = item
    const members = [lead, ...related].filter(eligible)
    if (!members.length) continue
    const quality = (s: Story) => lane(s, uncertainStory(s)) * 4 + (s.lang === 'en' ? 0 : 1)
    members.sort((a, b) => quality(a) - quality(b))
    list.push({ ...members[0], related: members.slice(1) })
  }
  const merged = joinSelfThreads(overviewItems(list, now)).map((s) => priorityLead(s, () => true))
  const unique = new Set<string>()
  const lanes: Cluster[][] = [[], [], [], []]
  for (const story of merged) lanes[lane(story, uncertainStory(story))].push(story)
  const sorted = lanes
    .flatMap((entries, group) => {
      if (group === 0) entries.sort((a, b) => Number(!!b.xReply) - Number(!!a.xReply))
      const { priority, rest } = splitBrief(entries, (s) => s)
      const ranked = selectTop(rest, limit + 8, now, prefs)
      if (group === 0) for (const s of rest) if (s.xReply && !ranked.includes(s)) ranked.push(s)
      return [...priority, ...ranked]
    })
    .filter((s) => {
      const key = (s.xReply ? s.summary : s.title).toLowerCase().replace(/[\s\p{P}]/gu, '')
      if (key.length < 10) return true
      if (unique.has(key)) return false
      unique.add(key)
      return true
    })
  return balance(sorted, (s) => s, limit, final, uncertainStory)
}
export const two = (n: number) => String(n).padStart(2, '0')
export const issueNumber = (at: number) => dateKey(at).replace(/-/g, '')

function localCard(story: Cluster, official: Set<string>, supplement: boolean): Card {
  const event = briefEvent(story)
  const original = titleOf(story)
  const title =
    event === 'Tibo'
      ? 'Tibo 预告额度重置'
      : event && !isChinese(original)
        ? event + ' 新模型发布'
        : teaser(original, isChinese(original) ? 44 : 92)
  return {
    story,
    no: 0,
    id: story.id,
    supplement,
    otherReplies: selfReplies(story).map((r) => ({ ...r, related: [] })),
    title,
    body: teaser(summaryOf(story) || story.title, 290),
    mark: '',
    evidence: evidence(story, official),
    section: sectionOf(story)
  }
}

export function paperFrom(
  issue: DailyIssue | undefined,
  items: Cluster[],
  now: number,
  prefs: Preferences,
  official: Set<string>,
  cache?: DailyCandidates
): Paper {
  const current = issue && dateKey(issue.at) === dateKey(now) ? issue : undefined
  const day = current?.at || now
  const rows: Card[] = []
  if (current) {
    const visible = new Map<string, Cluster>()
    for (const s of items) {
      visible.set(s.id, s)
      for (const r of s.related) visible.set(r.id, { ...r, related: [] })
    }
    for (const entry of current.cards) {
      const story = visible.get(entry.id)
      if (story && !filterReason(story, prefs) && !matches(story, prefs.blocked))
        rows.push({
          ...entry,
          story,
          no: 0,
          otherReplies: entry.replyIds
            ?.map((id) => visible.get(id))
            .filter(
              (r): r is Cluster =>
                !!r && r.source === story.source && !!r.xReply && !matches(r, prefs.blocked)
            )
        })
    }
  }
  // Refresh only the priority items in an edited issue. Never rewrite saved
  // copy, retry a paid request, or promote an item the editor flagged.
  const recentPriority = (s: Story) =>
    s.published >= now - DAY && s.published <= now + 60000 && briefPriority(s)
  const pool = current ? items.filter((s) => recentPriority(s) || s.related.some(recentPriority)) : items
  const leads = new Map<Card, Story>()
  for (const story of candidates(pool, now, prefs, 30, true, cache)) {
    if (current) {
      if (!briefPriority(story)) continue
      const saved = rows.find(
        (c) =>
          c.id === story.id ||
          c.story.event === story.event ||
          c.replyIds?.includes(story.id) ||
          story.related.some((r) => r.id === c.id)
      )
      if (saved) {
        leads.set(saved, story)
        continue
      }
    }
    rows.push(localCard(story, official, !!current))
  }
  const { priority, rest } = splitBrief(
    rows,
    (c) => leads.get(c) || c.story,
    (c) => c.evidence === '未经证实'
  )
  const ordered = [...priority, ...rest].slice(0, 30)
  const grouped = new Map<Paper['groups'][number]['name'], Card[]>()
  for (const [i, entry] of ordered.entries()) {
    const section = i < priority.length ? '重置预告与新模型' : entry.section
    if (!grouped.has(section)) grouped.set(section, [])
    grouped.get(section)!.push(entry)
  }
  const groups = [...grouped].map(([name, cards]) => ({ name, cards }))
  const cards = groups.flatMap((group) => group.cards)
  cards.forEach((card, i) => (card.no = i + 1))
  return { at: day, model: current?.model || '', focus: ordered.slice(0, dailyFocusLimit), groups, cards }
}
export function morningText(paper: Paper) {
  const safe = (s: string) => s.replace(/[\x60*[\]<>\\]/g, '')
  return [
    '# 速览 AI 早报 · ' + dateKey(paper.at),
    '## 今日重点',
    ...paper.focus.map((c) => '- ' + safe(c.title)),
    ...paper.groups.flatMap((g) => [
      '## ' + g.name,
      ...g.cards.map(
        (c) =>
          '### ' +
          two(c.no) +
          ' ' +
          safe(c.title) +
          '\n\n' +
          safe(c.body) +
          (c.aiScore != null
            ? '\n\nAI ' + c.aiScore + '/10' + (c.scoreReason ? ' · ' + safe(c.scoreReason) : '')
            : '') +
          '\n\n> ' +
          safe(c.original || originalText(c.story)).replace(/\s+/g, ' ') +
          '\n\n' +
          (c.otherReplies || [])
            .map((r) => '> 本人补充 · ' + safe(originalText(r)).replace(/\s+/g, ' ') + '\n\n')
            .join('') +
          c.evidence +
          (c.supplement ? ' · 本地补充' : '') +
          ' · [' +
          safe(c.story.sourceName) +
          '](' +
          c.story.url.replace(/\(/g, '%28').replace(/\)/g, '%29') +
          ')'
      )
    ]),
    paper.model ? '由 Codex 整理，请以原始来源为准。' : '本地选编'
  ].join('\n\n')
}
