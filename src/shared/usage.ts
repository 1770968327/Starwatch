// Token counts include their cached / reasoning subsets. One credit has 4M units
// so a quarter credit per million tokens can be accumulated without rounding.
export const CREDIT_SCALE = 4_000_000
export const RATE_DATE = '2026-12-15'
export const purposes = {
  summary: '手动摘要',
  auto: '自动摘要',
  daily: '图文早报',
  dailyAuto: '自动早报',
  regenerate: '重新生成',
  body: '全文翻译',
  probe: '延迟测试'
} as const
export type Purpose = keyof typeof purposes
export const outcomes = {
  running: '进行中',
  ok: '成功',
  failed: '失败',
  cancelled: '已取消',
  timeout: '超时',
  interrupted: '中断'
} as const
export type Outcome = keyof typeof outcomes
export type Limits = { calls: number; tokens: number; credits: number; hard: boolean }
export const unlimited: Limits = { calls: 0, tokens: 0, credits: 0, hard: false }
export const maximums = { calls: 1_000_000, tokens: 10_000_000_000, credits: 1_000_000 }
export const metrics = { calls: '调用次数', tokens: '总 Tokens', credits: '预估积分' } as const
export type Metric = keyof typeof metrics
export const metricKeys = Object.keys(metrics) as Metric[]
export type TokenCounts = {
  input: number
  cached: number | null
  cacheWrite: number | null
  output: number
  reasoning: number | null
}
export type UsageRow = {
  id: number
  day: string
  start: number
  elapsed: number | null
  model: string
  purpose: Purpose
  outcome: Outcome
  login: 'chatgpt' | 'api' | 'other'
  approved: number
  input: number | null
  cached: number | null
  cacheWrite: number | null
  output: number | null
  reasoning: number | null
  units: number | null
  rate: string | null
}
export type Totals = {
  calls: number
  pending: number
  ok: number
  known: number
  withCache: number
  withWrite: number
  withReasoning: number
  priced: number
  input: number
  cached: number
  cacheWrite: number
  output: number
  reasoning: number
  units: number
}
export type UsageToday = {
  day: string
  since: number
  totals: Totals
  limits: Limits
  invalidLimits?: boolean
}
export type UsageQuery = {
  range: string
  page: number
  day?: string
  model?: string
  purpose?: Purpose
  filter?: 'unknown' | 'issues' | 'approved'
}
export type UsageReport = {
  start: string
  end: string
  months: string[]
  total: Totals
  models: (Totals & { model: string })[]
  purposes: (Totals & { purpose: Purpose })[]
  daily: (Totals & { day: string })[]
  matches: number
  filtered: Totals
  page: number
  rows: UsageRow[]
}
export const pageSize = 10
export const unknownCount = (v: Totals) => v.calls - v.known - v.pending
export const tokenCount = (v: Totals) => v.input + v.output
export function spending(v: Totals) {
  return { calls: v.calls, tokens: tokenCount(v), credits: v.units / CREDIT_SCALE }
}
export function budgetPercent(v: Totals, limits: Limits, key: Metric) {
  const cap = key === 'credits' ? Math.round(limits.credits * CREDIT_SCALE) : limits[key]
  const value = key === 'credits' ? v.units : spending(v)[key]
  return cap ? Math.floor((value * 100) / cap) : 0
}
export function protection({ totals, limits, invalidLimits }: UsageToday) {
  const used = spending(totals)
  const near = metricKeys.filter((k) => budgetPercent(totals, limits, k) >= 80)
  const hit = near.filter((k) => budgetPercent(totals, limits, k) >= 100)
  const unknown =
    (limits.tokens > 0 && unknownCount(totals) > 0) ||
    (limits.credits > 0 && totals.priced + totals.pending < totals.calls)
  const reason = invalidLimits
    ? '请重新保存额度保护设置'
    : hit.length
      ? '今日' + hit.map((k) => metrics[k]).join('、') + '已达上限'
      : unknown
        ? '今日有未能计量的' + (limits.tokens && unknownCount(totals) ? ' Token 用量' : '积分')
        : ''
  return { used, near, hit, unknown, reason }
}
