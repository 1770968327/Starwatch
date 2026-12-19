import type { Story } from './model'
import { firstParty, isForum } from './channels'
import { isCompanyX, isExpertX } from './official'
import { splitBrief } from './priority'

export const lanes = [
  { label: 'X 官方与核心人物', percent: 50 },
  { label: '官方站点', percent: 30 },
  { label: '行业媒体', percent: 15 },
  { label: '社区与未证实消息', percent: 5 }
] as const
export type Lane = 0 | 1 | 2 | 3
export function lane(s: Story, tentative = false): Lane {
  if (tentative) return 3
  if (isCompanyX(s.source) || isExpertX(s.source)) return 0
  if (firstParty.has(s.source)) return 1
  if (isForum(s.source) || s.source.startsWith('rss-') || s.source.startsWith('x-')) return 3
  return 2
}
// Largest remainder keeps counts and displayed percentages consistent even on short issues.
export function allocate(weights: number[], size: number) {
  const total = weights.reduce((sum, n) => sum + n, 0)
  if (!total) return weights.map(() => 0)
  const parts = weights.map((weight, i) => ({
    i,
    count: Math.floor((size * weight) / total),
    rest: (size * weight) % total
  }))
  const left = size - parts.reduce((sum, p) => sum + p.count, 0)
  for (const p of [...parts].sort((a, b) => b.rest - a.rest || a.i - b.i).slice(0, left)) p.count++
  return parts.map((p) => p.count)
}
export function quotas(size: number) {
  return allocate(
    lanes.map((l) => l.percent),
    size
  )
}
export function leadBonus(s: Story) {
  if (lane(s) !== 0) return 0
  if (s.xReply) return 2
  return 1
}
// Select within each source tier. Retain editorial order except for important
// first-person replies. Missing inventory goes to primary sources first.
export function balance<T>(
  rows: T[],
  get: (r: T) => Story,
  limit: number,
  final: boolean,
  uncertain: (r: T) => boolean
) {
  const bins: T[][] = [[], [], [], []]
  const publishers = new Map<string, number>()
  const { priority, rest } = splitBrief(rows, get, uncertain)
  if (priority.length >= limit) return priority.slice(0, limit)
  const pinned = new Set(priority)
  for (const row of [...priority, ...rest]) {
    const s = get(row),
      group = lane(s, uncertain(row))
    const key = s.source.startsWith('status-') ? 'service-status' : s.source
    const cap = group === 2 ? 3 : group === 3 ? 2 : key === 'service-status' ? 1 : Infinity
    const n = publishers.get(key) || 0
    if (!pinned.has(row) && n >= (final ? cap : cap * 3)) continue
    publishers.set(key, n + 1)
    bins[group].push(row)
  }
  bins[0].sort(
    (a, b) => Number(pinned.has(b)) - Number(pinned.has(a)) || leadBonus(get(b)) - leadBonus(get(a))
  )
  const primary = bins[0].length + bins[1].length
  // A quiet day may have a shorter issue. Do not fill a 30-card paper with secondary news.
  let size = Math.min(
    limit,
    bins.reduce((n, b) => n + b.length, 0),
    final ? Math.max(12, priority.length, Math.round(primary / 0.8)) : limit
  )
  // Prefer the largest well-supplied edition (20–30). On a sparse day,
  // use available material rather than dropping all items from an active tier.
  if (final)
    for (let n = size; n >= Math.max(20, priority.length); n--) {
      if (quotas(n).every((q, i) => bins[i].length >= q || (i === 3 && bins[i].length === 0))) {
        size = n
        break
      }
    }
  const targets = quotas(size)
  const selected = new Set(priority)
  for (const [i, bin] of bins.entries())
    for (const row of bin.slice(0, targets[i])) {
      if (selected.size >= size) break
      selected.add(row)
    }
  for (const [i, bin] of bins.entries()) {
    if (final && i === 3) {
      if (selected.size < size && !targets[3] && bin.length) selected.add(bin[0])
      break
    }
    for (const row of bin) {
      if (selected.size >= size) break
      selected.add(row)
    }
  }
  const chosen = rest.filter((r) => selected.has(r))
  // Keep the model's ranking inside each priority class. A high-value reply
  // should be visible among the leads even with a crowded news day.
  const weight = (r: T) => (uncertain(r) ? -1 : leadBonus(get(r)) === 2 ? 1 : 0)
  return [...priority, ...chosen.sort((a, b) => weight(b) - weight(a))]
}
