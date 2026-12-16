import {
  type Project,
  type Category,
  type ProjectType,
  DAYS,
  DAY_MS,
  MIN_GAIN,
  utcDate,
  shiftDay,
  validRepo,
  growing
} from '../shared/projects'

export type Ranking = Map<string, number>
export type Meta = {
  full_name: string
  language: string | null
  description: string | null
  topics?: string[]
  license: { spdx_id: string } | null
  created_at: string
  pushed_at: string
  stargazers_count: number
  fork: boolean
  archived: boolean
  disabled?: boolean
  private?: boolean
  visibility?: string
}
export type Notes = Pick<Project, 'repo' | 'cat' | 'summary' | 'tip' | 'tasks' | 'classic'>
export const keyOf = (repo: string) => repo.toLowerCase()

// Only the fixed columns before the description are read. Descriptions may contain CSV quotes and commas.
export function parseRanking(input: string): Ranking {
  if (!input.trimStart().startsWith('rank,item,repo_name,stars,forks,language,repo_url,'))
    throw Error('星数快照格式有变')
  const counts: Ranking = new Map()
  for (const row of input.split(/\r?\n/)) {
    const [, , name, count, , , link] = row.split(',', 7)
    if (!link?.startsWith('https://github.com/') || !/^\d{1,9}$/.test(count)) continue
    const repo = link.slice(19)
    if (!validRepo(repo) || keyOf(name) !== keyOf(repo.split('/')[1])) continue
    counts.set(keyOf(repo), +count)
  }
  if (counts.size < 100) throw Error('星数快照不完整')
  return counts
}
const licenses = new Set([
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'MPL-2.0',
  'Unlicense',
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'EPL-2.0',
  'BSL-1.0'
])
function publicProject(m: Meta) {
  return (
    m &&
    validRepo(m.full_name) &&
    m.fork === false &&
    m.archived === false &&
    !m.disabled &&
    !m.private &&
    (!m.visibility || m.visibility === 'public') &&
    (m.language == null || typeof m.language === 'string') &&
    (m.license == null || typeof m.license.spdx_id === 'string') &&
    Number.isSafeInteger(m.stargazers_count) &&
    m.stargazers_count >= 0 &&
    typeof m.created_at === 'string' &&
    typeof m.pushed_at === 'string' &&
    Number.isFinite(Date.parse(m.created_at)) &&
    Number.isFinite(Date.parse(m.pushed_at))
  )
}
// The ranking retains its licence allowlist. Discovery can also show public
// repositories whose authors haven't supplied a recognised licence.
export function eligible(m: Meta) {
  return publicProject(m) && licenses.has(m.license?.spdx_id || '')
}
export function makeProject(m: Meta, note: Notes, at: number): Project {
  if (!eligible(m) || keyOf(m.full_name) !== keyOf(note.repo)) throw Error('仓库资料无效 ' + note.repo)
  return project(m, note, at)
}
function project(m: Meta, note: Notes, at: number): Project {
  const license = m.license?.spdx_id
  return {
    repo: m.full_name,
    cat: note.cat,
    tasks: note.tasks,
    summary: note.summary,
    tip: note.tip,
    classic: note.classic,
    language: m.language?.slice(0, 30) || '',
    license: license && license !== 'NOASSERTION' ? license.slice(0, 55) : '未标注',
    created: m.created_at,
    pushed: m.pushed_at,
    stars: m.stargazers_count,
    measured: utcDate(at)
  }
}
export function measure(
  p: Project,
  end: string,
  data: Map<string, Ranking>,
  at: number,
  liveMeta = false
): Project {
  const key = keyOf(p.repo)
  const start = shiftDay(end, -DAYS)
  const first = data.get(start)?.get(key),
    last = data.get(end)?.get(key)
  const result = { ...p }
  delete result.gain
  delete result.basis
  delete result.trend
  if (first != null && last != null) {
    result.stars = last
    result.measured = end
    result.gain = last - first
    result.basis = 'snapshot'
    const offset = (Date.parse(end) - Date.parse(p.measured)) / DAY_MS
    const points = Array.from({ length: DAYS + 1 }, (_, i) => {
      const date = shiftDay(start, i)
      if (data.has(date)) return data.get(date)?.get(key) ?? null
      return p.basis === 'snapshot' ? (p.trend?.[i + offset] ?? null) : null
    })
    if (points.filter((n) => n != null).length >= 5) result.trend = points
  } else if (
    liveMeta &&
    Date.parse(p.created) >= at - DAYS * DAY_MS &&
    Date.parse(p.created) <= at &&
    p.stars >= MIN_GAIN &&
    !p.classic
  ) {
    result.basis = 'new'
    result.gain = p.stars
  } else if (last != null) {
    result.stars = last
    result.measured = end
  }
  return result
}

// Keep automatic additions focused on projects with a concrete use for building software.
const signals: Record<Category, RegExp> = {
  GEO: /\b(?:generative|answer)[- ](?:search[- ])?engine[- ]optimi[sz]ation|\b(?:ai[- ]search|ai|llms?)[- ](?:visibility|search[- ]optimi[sz]ation)|\bllms?[.-]txt\b|生成式(?:搜索)?引擎优化|(?:生成式搜索|答案引擎)优化|(?:AI|大模型)\s*搜索(?:曝光|提及|可见性|优化)/i,
  SEO: /\bseo\b|sitemap|web[- ]?vitals|search engine optim|schema\.org|lighthouse|搜索引擎优化|站点地图|搜索收录/i,
  UI: /\bui\b|\bux\b|webgl|react[- ]?components|css[- ]|design system|animation|frontend|front-end|设计系统|动效|组件库|前端/i,
  DESK: /desktop[- ](?:app|client)|\b(electron|tauri|winui|wpf|qt|maui|swiftui)\b|桌面(端|应用|客户端)/i,
  FN: /\b(pdf|markdown|ocr|editor|diagram|charts?|player|calendar|drag.and.drop|spreadsheet|file[- ]sync|rich[- ]text|state[- ]management|form[- ]validation)\b|编辑器|文件同步|流程图|图表|表单验证|状态管理/i,
  DEV: /\b(ide|cli|developer[- ]tools?|debugger|devtools?|compiler|linter|testing|formatter|build[- ]tool|coding[- ]agent|code[- ]editor|code[- ]review|unit[- ]tests?|git[- ]client)\b|开发工具|代码审查|编译器|代码编辑|自动化测试/i,
  BE: /\b(backend|sql|database|cache|postgresql|sqlite|orm|web framework|graphql|serverless|authentication|api gateway)\b|后端|数据库|数据管道/i,
  AI: /\b(mcp|llms?|ai|coding[- ]agents?|rag|inference engine|transformers|agentic|text-to-speech|machine[- ]learning|artificial[- ]intelligence)\b|智能体|大模型推理|模型部署/i
}
const avoid =
  /uncensored|exploit|malware|ransom|bypass|crack\b|hacking|phishing|penetration test|decompil|spoof|\b(adult|nsfw|vpn|crypto|trading|casino|proxy|payload|jailbreak|porn|gambli\w*)\b|arbitrage|free.ai.api|漏洞|破解|免付费|绕过|博彩|炒股|翻墙|代币|量化交易|无审查|成人内容|加群|返佣|限时优惠/i
// Geographic data and bibliographic citations are separate from AI search visibility.
function isGeo(text: string, seeded: boolean) {
  if (
    /geo[- ]?(locat|spatial|graph|cod|ip|json|hash)|\b(gis|coordinates?|latitude|longitude)\b|地理|经纬度|坐标/i.test(
      text
    )
  )
    return false
  if (
    /\b(academic|scholarly|thesis|zotero|arxiv|bibliography|literature[- ]review|local[- ]citations?)\b|文献|学术引用/i.test(
      text
    )
  )
    return false
  if (signals.GEO.test(text)) return true
  // The seed already supplies reviewed categories. Weaker combinations are
  // useful for live search, but should not override those editorial choices.
  if (seeded || /\b(pdf|rag|page[- ]aware)\b|论文|页码/i.test(text)) return false
  if (
    /\b(?:geo|aeo|llmo)\b/i.test(text) &&
    /\b(?:brand|citations?|visibility|ai[- ]search|chatgpt|perplexity)\b|\b(?:geo|aeo)\b[\s与和&/,-]+\b(?:seo|aeo)\b|\bseo\b[\s与和&/,-]+\b(?:geo|aeo)\b|品牌|引用|提及|生成式|搜索优化|站点诊断|内容优化/i.test(
      text
    )
  )
    return true
  return (
    /\b(?:ai|chatgpt|perplexity|gemini|llms?)\b|大模型/i.test(text) &&
    /track|monitor|brand|品牌|监测|追踪|曝光/i.test(text) &&
    /\b(?:citations?|mentions?|visibility)\b|提及|引用|可见性/i.test(text)
  )
}

// Use the same labels as the editorial collection so one filter works across sources.
const uses: Record<Category, Record<string, RegExp>> = {
  GEO: {
    'AI 提及与引用': /citation|mention|visibility|brand|track|monitor|提及|引用|可见性|曝光|监测|品牌/i,
    站点诊断:
      /audit|check|analy[sz]|crawl|llms?[.-]txt|sitemap|robots\.txt|website|站点|网站|巡检|诊断|抓取/i,
    内容优化: /content|writing|article|copywriting|markdown|内容|写作|文案|文章/i,
    研究与指南: /guide|paper|research|awesome|benchmark|handbook|tutorial|study|研究|指南|论文|教程|原理/i,
    其他工具: /./
  },
  UI: {
    '动效与 3D': /animation|motion|webgl|three\.?js|3d|动效|动画/i,
    设计与排版: /css|typograph|layout|font|design|排版|设计|字体/i,
    图表与编辑: /chart|editor|diagram|visuali[sz]|图表|编辑|可视化/i,
    跨端界面: /mobile|ios|android|flutter|react[- ]native|跨端|跨平台/i,
    组件库: /./
  },
  FN: {
    表格与图表: /table|chart|diagram|spreadsheet|图表|表格|流程图/i,
    文档与文件: /document|pdf|file|markdown|editor|ocr|文档|文件|编辑器/i,
    表单与登录: /form\b|auth|login|表单|登录/i,
    图像与音视频: /image|media|audio|video|player|图像|音频|视频/i,
    数据与状态: /state|data|storage|数据|状态/i,
    网页交互: /./
  },
  SEO: {
    性能与巡检: /vitals|lighthouse|audit|performance|check|性能|巡检/i,
    结构化数据: /schema|structured[- ]data|json-?ld|结构化/i,
    页面元数据: /meta|open[- ]?graph|元数据/i,
    站点地图与收录: /sitemap|indexing|robots\.txt|站点地图|收录/i,
    抓取与渲染: /crawl|scrap|render|抓取|爬虫|渲染/i,
    流量与内容: /./
  },
  DEV: {
    测试与调试: /test|debug|测试|调试/i,
    构建与发布: /build|deploy|release|ci[- /]cd|构建|发布/i,
    代码质量: /lint|format|review|代码审查|质量/i,
    编程助手: /assistant|agent|copilot|助手/i,
    架构与文档: /architect|document|架构|文档/i,
    编辑器与命令行: /./
  },
  AI: {
    'SEO 与营销': /\b(?:seo|geo|aeo)\b|marketing|营销/i,
    编程工具: /cod(e|ing)|programming|编程|代码/i,
    模型与推理: /inference|model|training|transformer|推理|模型|训练/i,
    '智能体与 MCP': /agent|mcp|skill|智能体/i,
    界面与创作: /image|audio|video|\bui\b|图像|音频|视频|创作|界面/i,
    知识与办公: /./
  },
  BE: {
    数据库与认证: /database|auth|sql|orm\b|数据库|认证/i,
    'AI 服务': /\bai\b|llm|mcp|推理|模型/i,
    'API 框架': /api|graphql|framework|框架/i,
    数据处理: /./
  },
  DESK: {
    '本地 AI': /\bai\b|llm|模型|智能/i,
    桌面框架: /framework|boilerplate|template|框架|模板/i,
    打包与发布: /packag|build|updater|installer|打包|发布/i,
    效率工具: /./
  }
}
function tasksFor(cat: Category, context: string) {
  const entries = Object.entries(uses[cat])
  const [fallback] = entries.pop()!
  const matched = entries.filter(([, re]) => re.test(context)).map(([label]) => label)
  return matched.length ? matched : [fallback]
}
const kinds: [ProjectType, RegExp][] = [
  ['MCP', /\bmcp\b|model context protocol/i],
  ['Skills', /\bskills?\b|技能包/i],
  ['插件', /\b(?:plugins?|extensions?|addons?|add-ons?)\b|插件|扩展程序/i],
  ['组件库', /components?|libraries|\blibrary\b|\bsdk\b|framework|design[- ]system|组件|框架|函数库/i],
  ['教程', /awesome|tutorial|guide|examples?|handbook|course|learn[- ]|论文|教程|指南|示例|学习/i],
  [
    '完整应用',
    /\b(?:apps?|application|desktop|client|dashboard|self-hosted|platform)\b|应用|客户端|平台|桌面端|仪表盘/i
  ],
  ['工具', /\b(?:tools?|cli|utility|utilities|toolkit|generator)\b|工具|命令行|生成器/i]
]
function typesFor(context: string): ProjectType[] {
  const types = kinds.filter(([, re]) => re.test(context)).map(([type]) => type)
  return types.length ? types : ['工具']
}
export function withTypes(p: Project): Project {
  return p.types ? p : { ...p, types: typesFor([p.repo, p.summary, ...(p.topics || [])].join(' ')) }
}
type SeedNotes = {
  seedCategory: Category[]
  seedTasks?: string[]
  seedSummary?: string
}
export type SeedMeta = Meta & SeedNotes
export function candidate(m: Meta, at: number, seed?: SeedNotes): Project | undefined {
  if (!publicProject(m)) return
  const summary = (typeof m.description === 'string' ? m.description.slice(0, 1200) : '')
    .replace(/https?:\/\/\S+|[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const topics = Array.isArray(m.topics)
    ? m.topics.filter((t) => typeof t === 'string' && /^[a-z0-9-]{1,50}$/i.test(t)).slice(0, 20)
    : []
  const context = [m.full_name, summary, ...topics].join(' ')
  if (avoid.test(context)) return
  const inferred = (Object.keys(signals) as Category[]).filter((c) =>
    c === 'GEO' ? isGeo(context, !!seed) : signals[c].test(context)
  )
  const cat = [...new Set([...(seed?.seedCategory || []), ...inferred])]
  const tasks: Project['tasks'] = {}
  for (const c of cat)
    tasks[c] = c === 'GEO' && seed?.seedTasks?.length ? seed.seedTasks : tasksFor(c, context)
  const description = seed?.seedSummary || summary || topics.join(' · ') || '仓库暂未提供简介。'
  const result: Project = {
    ...project(
      m,
      {
        repo: m.full_name,
        cat,
        tasks,
        summary: description.length > 200 ? description.slice(0, 199) + '…' : description,
        tip: '',
        classic: false
      },
      at
    ),
    description: summary.slice(0, 500),
    topics,
    types: typesFor(context)
  }
  // A repository that did not exist at the start of the window has a
  // known zero baseline. A partial date is not a creation timestamp.
  const created = Date.parse(m.created_at)
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(m.created_at) &&
    created >= at - DAYS * DAY_MS &&
    created <= at
  ) {
    result.basis = 'new'
    result.gain = result.stars
  }
  return result
}
export function discover(m: Meta, end: string, data: Map<string, Ranking>, at: number) {
  if (!eligible(m) || typeof m.description !== 'string') return
  const p = candidate(m, at)
  if (!p?.cat.length || (p.description?.length ?? 0) < 12) return
  const measured = measure(p, end, data, at, true)
  if (growing(measured)) return measured
}
