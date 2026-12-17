// Offline MT predates current AI terminology. Keep names literal and translate
// common technical phrases consistently across headings, tables and paragraphs.
const terms: Record<string, string> = {
  'inference platform': '推理平台',
  'inference platforms': '推理平台',
  'inference engine': '推理引擎',
  inference: '推理',
  'token price': '词元价格',
  'input tokens': '输入词元',
  'output tokens': '输出词元',
  'per token': '每个词元',
  'active per token': '每个词元的激活参数量',
  'cost per task': '单次任务成本',
  'agent task': '智能体任务',
  'agent tasks': '智能体任务',
  'agent workloads': '智能体工作负载',
  'agentic benchmarks': '智能体基准测试',
  'agentic benchmark': '智能体基准测试',
  agentic: '智能体',
  agent: '智能体',
  agents: '智能体',
  'machine learning': '机器学习',
  'deep learning': '深度学习',
  'open source': '开源',
  'open-source': '开源',
  'open-weight': '开放权重',
  'model weights': '模型权重',
  'model card': '模型卡',
  'model id': '模型 ID',
  'model catalog': '模型目录',
  models: '模型',
  model: '模型',
  causal: '因果',
  'encoder-decoder': '编码器与解码器',
  backbone: '主干网络',
  memory: '内存',
  architecture: '架构',
  expert: '专家',
  experts: '专家',
  active: '激活',
  shards: '分片',
  total: '总计',
  weights: '权重',
  update: '更新',
  tokens: '词元',
  token: '词元',
  'first answer token': '首个回复词元',
  'per task': '每项任务',
  'first-party': '官方',
  'third-party': '第三方',
  license: '许可证',
  licenses: '许可证',
  provider: '服务商',
  providers: '服务商',
  latency: '延迟',
  throughput: '吞吐量',
  'providers compared': '服务商对比',
  'cloud provider': '云服务商',
  'cloud providers': '云服务商',
  'enterprise cloud': '企业云',
  'GPU memory': 'GPU 显存',
  'GPU memory needed': '所需 GPU 显存',
  'GPU requirements': 'GPU 要求',
  'hardware requirements': '硬件要求',
  'data control': '数据控制',
  'inference server': '推理服务器',
  deployment: '部署',
  'deployment benchmarks': '部署基准测试',
  'self-hosting': '自行部署',
  'self-host': '自行部署',
  'self-hosted': '自行部署的',
  pricing: '定价',
  'pricing and speed': '价格和速度',
  'pricing explained': '定价说明',
  'peak-hour': '高峰时段',
  'use case': '使用场景',
  'use cases': '使用场景',
  benchmarks: '基准测试',
  benchmark: '基准测试',
  required: '必需',
  'high speed': '高速',
  available: '可用',
  highspeed: '高速版',
  input: '输入',
  output: '输出',
  'cache hit': '缓存命中',
  'cache miss': '缓存未命中',
  cached: '缓存',
  'input price': '输入价格',
  'output price': '输出价格',
  'off-peak': '非高峰时段',
  peak: '高峰时段',
  baseline: '基准配置',
  checkpoint: '模型检查点',
  config: '配置',
  configs: '配置',
  parsers: '解析器',
  parser: '解析器',
  recipe: '配置指南',
  recipes: '配置指南',
  alternatives: '替代方案',
  alternative: '替代方案',
  'verified configs': '已验证配置',
  'other supported hardware': '其他支持的硬件',
  'not recommended': '不推荐',
  options: '方案',
  'data center': '数据中心',
  'data control checklist': '数据控制清单',
  checklist: '检查清单',
  training: '训练',
  reasoning: '推理',
  'fine-tuning': '微调',
  'post-training': '后训练',
  text: '文本',
  image: '图像',
  release: '发布',
  launch: '发布',
  blog: '博客',
  'at a glance': '概览',
  'copy code': '复制代码',
  'measured throughput': '实测吞吐量',
  time: '时间',
  task: '任务',
  cost: '成本'
}
// Protect phrases whose meaning is different in the AI and software domains.
// Use long, unambiguous terms here. Ordinary words like 'release' go to MT in context.
const phrases: Record<string, string> = {
  'open-weight flagships': '开放权重旗舰模型',
  'open-weight models': '开放权重模型',
  'machine learning': '机器学习',
  'open weights': '开放权重',
  'large language model': '大语言模型',
  'large language models': '大语言模型',
  'model weights': '模型权重',
  'inference platforms': '推理平台',
  'inference platform': '推理平台',
  'inference costs': '推理成本',
  'inference latency': '推理延迟',
  'local inference': '本地推理',
  'open-source model': '开源模型',
  'open source models': '开源模型',
  'frontier models': '前沿模型',
  'coding agents': '编程智能体',
  'coding agent': '编程智能体',
  'AI agents': 'AI 智能体',
  'AI agent': 'AI 智能体',
  'agentic tasks': '智能体任务',
  'agent tasks': '智能体任务',
  'agent task': '智能体任务',
  'agent-task error rates': '智能体任务错误率',
  'agent-task': '智能体任务',
  'error rates': '错误率',
  'context window': '上下文窗口',
  'first answer token': '首个回复词元',
  'time per task': '每项任务耗时',
  'cost per task': '每项任务成本',
  'error rate': '错误率',
  'token usage': '词元用量',
  'prompt caching': '提示词缓存',
  'cached input': '缓存输入',
  'uncached input': '未缓存输入',
  'cache hits': '缓存命中',
  'input tokens': '输入词元',
  'output tokens': '输出词元',
  'per token': '每个词元',
  'system prompt': '系统提示词',
  'system prompts': '系统提示词',
  'model cards': '模型卡',
  'model card': '模型卡',
  'tool calling': '工具调用',
  'function calling': '函数调用',
  'prompt injection': '提示词注入',
  'measured performance': '实测性能',
  'list price': '标价',
  'live list price': '实时标价',
  'rate cards': '价目表',
  'price lists': '价目表',
  'pricing pages': '定价页面',
  'pricing page': '定价页面',
  'price per token': '每个词元的价格',
  'deployment recipes': '部署指南',
  'deployment options': '部署方案',
  'deployment guides': '部署指南',
  'browser extension': '浏览器扩展',
  'development environment': '开发环境',
  'command line': '命令行',
  'vector database': '向量数据库',
  'vector databases': '向量数据库',
  'structured outputs': '结构化输出',
  'cloud providers': '云服务商',
  'cloud provider': '云服务商',
  'provider benchmarks': '服务商基准测试',
  providers: '服务商',
  uptime: '可用率',
  throughput: '吞吐量',
  latency: '延迟',
  specs: '技术规格',
  'third-party hosts': '第三方服务商',
  'new features': '新功能',
  'release notes': '更新说明',
  'self-hosting': '自行部署',
  'fine-tuning': '微调',
  'open source': '开源',
  'open-source': '开源',
  'self-host': '自行部署',
  'memory-saving option': '节省内存方案',
  'tensor-parallel group': '张量并行组',
  'premium tiers': '高级套餐',
  'third-party providers': '第三方服务商',
  'per task': '每项任务',
  'per request': '每次请求',
  'pricing tiers': '定价档位',
  'provider listings': '服务商列表',
  'official pricing pages': '官方定价页面',
  'curated set of providers': '精选服务商',
  'selected providers': '精选服务商',
  'published data': '公开数据',
  'deployment configurations': '部署配置',
  'fails over': '自动切换到备用服务',
  'fault tolerance': '容错能力',
  'flat rates': '固定费率',
  'output price': '输出价格',
  'input price': '输入价格',
  'input pricing': '输入定价',
  'output pricing': '输出定价'
}
export const phraseSource =
  '\\b(?:' +
  Object.keys(phrases)
    .sort((a, b) => b.length - a.length)
    .join('|') +
  ')\\b'
const phraseIndex = new Map(Object.entries(phrases).map(([key, v]) => [key.toLowerCase(), v]))
export function phraseZh(token: string) {
  return phraseIndex.get(token.toLowerCase()) || dateZh(token)
}
const joiners: Record<string, string> = {
  and: '和',
  or: '或',
  by: '按',
  via: '通过',
  per: '每',
  at: '在',
  in: '输入',
  out: '输出',
  the: '',
  of: '的',
  for: '面向'
}
const termsRE = new RegExp(
  '\\b(?:' +
    Object.keys(terms)
      .sort((a, b) => b.length - a.length)
      .join('|') +
    ')\\b',
  'gi'
)
const termIndex = new Map(Object.entries(terms).map(([key, v]) => [key.toLowerCase(), v]))
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export const datePattern =
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(?:\d\d?,?\s+)?(?:19|20)\d\d\b/i
export function dateZh(token: string) {
  if (datePattern.exec(token)?.[0] !== token) return token
  const month = months.indexOf(token.slice(0, 3).toLowerCase()) + 1
  const numbers = token.match(/\d+/g)!
  return numbers.at(-1) + '年' + month + '月' + (numbers.length > 1 ? numbers[0] + '日' : '')
}
export function termValue(s: string) {
  return termIndex.get(s.toLowerCase())
}
export function labelZh(s: string, protectedTerms: RegExp) {
  // Limit phrase substitution to labels. Narrative text needs normal sentence translation.
  if (s.length > 115 || /[.!?]$/.test(s.trim()) || s.includes('§')) return
  let matched = false
  const tokens: string[] = []
  const keep = (t: string) => '§' + (tokens.push(t) - 1) + '§'
  const mask = s.replace(protectedTerms, (t) => keep(dateZh(t)))
  if (!/[a-z]/i.test(mask)) return
  const priced = /[¥€£$]/.test(s)
  const label = mask
    .replace(termsRE, (t) => {
      matched = true
      return keep(termValue(t)!)
    })
    .replace(/\b[a-z]+\b/gi, (t) =>
      !priced && /^(in|out)$/i.test(t)
        ? t
        : Object.hasOwn(joiners, t.toLowerCase())
          ? joiners[t.toLowerCase()]
          : t
    )
  if ((!matched && !priced && !/\b(and|or)\b/i.test(mask)) || /[A-Za-z]/.test(label)) return
  return label
    .replace(/§(\d+)§/g, (_, k) => tokens[+k] || _)
    .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/, /g, '，')
}
