export const categories = {
  UI: 'UI 与动效',
  FN: '功能组件',
  SEO: 'SEO',
  GEO: 'GEO',
  DEV: '开发工具',
  AI: 'AI 开发',
  BE: '后端与数据',
  DESK: '桌面开发'
} as const
export type Category = keyof typeof categories
export const projectTypes = ['完整应用', '组件库', '工具', '插件', 'MCP', 'Skills', '教程'] as const
export type ProjectType = (typeof projectTypes)[number]
export type ProjectSort = 'relevance' | 'stars' | 'updated' | 'new' | 'asc' | 'gain' | 'rate' | 'curated'
export type ProjectSearch = {
  cat: Category | ''
  query: string
  min?: number
  max?: number
  created?: number
  pushed?: number
  languages: string[]
  license: string
  kind: ProjectType | ''
  sort: ProjectSort
}
export const MIN_GAIN = 2000
export const DAYS = 14
export const DAY_MS = 86_400_000
export const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10)
export const shiftDay = (date: string, days: number) => utcDate(Date.parse(date) + days * DAY_MS)
export type Project = {
  repo: string
  cat: Category[]
  tasks?: Partial<Record<Category, string[]>>
  summary: string
  description?: string
  topics?: string[]
  types?: ProjectType[]
  tip: string
  classic: boolean
  language: string
  license: string
  created: string
  pushed: string
  stars: number
  measured: string
  basis?: 'snapshot' | 'new'
  gain?: number
  trend?: (number | null)[]
}
export type Catalog = {
  asOf: string
  updated: number
  projects: Project[]
}
export type ProjectBook = Catalog & {
  saved: Project[]
  discovery?: Project[]
  search?: { added: number; received: number; total: number; page: number; hasMore: boolean; repos: string[] }
  notice?: string
}
export const validRepo = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[a-z0-9][\w-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(s) &&
  !/^\.{1,2}$/.test(s.split('/')[1])
export const projectUrl = (repo: string) => 'https://github.com/' + repo
export const growing = (p: Project) => (p.gain || 0) >= MIN_GAIN
export const byGain = (a: Project, b: Project) => (b.gain || 0) - (a.gain || 0) || b.stars - a.stars
