import { createHash } from '../rules/crypto'
import type { Article, FullTranslation, Story, SummaryProvider } from '../shared/model'
import { proper, type LocalTranslator } from './local-language'
import { dateZh, datePattern, labelZh, termValue, phraseSource, phraseZh } from './technical-terms'

type Run = string | number
export interface TranslationPlan {
  revision: string
  units: string[]
  layout: Run[][]
}
export interface SavedBody {
  provider: SummaryProvider
  model: string
  translated: (string | null)[]
  assisted?: number
}
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' })
const cjk = /[\u3400-\u9fff]/
const fixed = new RegExp(
  [
    datePattern.source,
    /\b(?:[a-zA-Z0-9_-]+\.)+(?:net|org|com|ai|io|dev|tech|co|app|cn|sh|xyz)\b(?:\/[a-zA-Z0-9_./?=&-]+)?/
      .source,
    /\b(?:Google Chrome|Chrome|Firefox|Safari|Hugging Face|GPULeaderboard|TensorRT|OpenRouter|AWS Lambda|GroqCloud|Vertex AI|TPU|ROCm|Whisper|LiteLLM)\b/
      .source,
    /--[A-Za-z][A-Za-z0-9_-]+|\b(?:deepseek|claude|kimi|gemini|oai|gpt|llama|qwen|openai)-[\w.-]+\b/.source,
    /\b(?:Artificial Analysis|Sail Research|Tenstorrent|Cohere|Reka AI|Particle AI|Pareto Inference|Together|Prime Intellect|LithosAI|Makora|Doubleword|Systalyze|Bitdeer AI|Databricks|Microsoft Foundry|AMD|Hopper|AWS|Arm|Nebius(?: Token Factory)?|GMI|Wafer|Relace|Inco|Modal|Morph|Parasail|Lambda|NeMo|Triton|Groq|Qovery|Engram|Fireworks AI|Replicate|Cloudflare|LiteLLM|SGLang|vLLM|Yotta Labs|NIM|SLA|TPU|UTC|SDK|MXFP4|FAST|ULTRA|CHAT|AA)\b(?: (?:Fast|High Speed))?/
      .source,
    /https?:\/\/[^\s<>]+|\x60[^\x60\n]+\x60|\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/.source,
    /\b(?:Moonshot(?: AI)?|OpenRouter|DeepInfra|Together AI|DigitalOcean|CoreWeave|SiliconFlow|Databricks|Amazon Bedrock|Nebius(?: Token Factory)?|AWS|Azure|Vertex AI|API|SDK|GPU|CPU|JSON|JWT|SQL|CLI|CSS|LLM|MCP|HTML|HTTP|URL|RAM|VRAM|MoE|CUDA|MIT|NLP|RAG|AI)s?\b/
      .source,
    /\b[a-zA-Z][\w.-]*\d[\w-]*(?:\.\d+)*(?: (?:Flash|Pro|Max|Mini|Instruct))?\b/.source,
    /\b\w+_\w+\b/.source,
    proper.source,
    /\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/.source,
    /[€$£¥~≈±<>]?[+-]?\d+(?:,\d{3})*(?:\.\d+)*(?:%|[x×]\b|[ \t]?(?:[kKMBTG]i?B?|[µμnm]s|s|tok\/s|TPS|[kKMGT]?Hz|[KMG]bps|[kKm]?W|kWh|[cCfF]ps|px)\b)?/
      .source
  ].join('|'),
  'g'
)
const localFixed = new RegExp(
  phraseSource.replace(/[a-z]/gi, (ch, i, str) =>
    str[i - 1] === '\\' ? ch : '[' + ch.toLowerCase() + ch.toUpperCase() + ']'
  ) +
    '|' +
    fixed.source,
  'g'
)
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()
export function requiresChinese(s: string) {
  const rest = s.replace(fixed, ' ')
  const foreign = (
    rest.match(/[a-zA-Z\u00c0-\u02af\u0370-\u052f\u0600-\u06ff\u3040-\u30ff\uac00-\ud7af]/g) || []
  ).length
  return foreign > 1 && (!cjk.test(rest) || foreign > (rest.match(/[\u3400-\u9fff]/g) || []).length * 2)
}
function chunks(line: string, limit: number) {
  if (line.length <= limit) return [line]
  const parts: string[] = []
  let buffer = ''
  for (const { segment } of sentences.segment(line)) {
    if (buffer && (buffer + segment).length > limit) {
      parts.push(buffer)
      buffer = ''
    }
    let part = segment
    while (part.length > limit) {
      const space = part.lastIndexOf(' ', limit - 1)
      let cut = space > limit / 3 ? space + 1 : limit
      if (/[\ud800-\udbff]/.test(part[cut - 1])) cut--
      parts.push(part.slice(0, cut))
      part = part.slice(cut)
    }
    buffer += part
  }
  if (buffer) parts.push(buffer)
  return parts
}

// Each run either preserves exact source characters, or references one unique translation.
// Newlines, code, table cell boundaries and list indices never pass through a generative model.
export function planBody(story: Pick<Story, 'title' | 'source' | 'xArticle'>, doc: Article): TranslationPlan {
  const title = story.source.startsWith('x-') && !story.xArticle ? '' : story.title
  const units: string[] = [],
    seen = new Map<string, number>()
  const layout: Run[][] = []
  function parseLine(text: string, target: Run[]) {
    if (!requiresChinese(text)) {
      target.push(text)
      return
    }
    // Very long URLs and inline code must never be broken at a batch boundary.
    if (text.length > 160) {
      let cursor = 0
      for (const m of text.matchAll(/https?:\/\/[^\s<>]{150,}|\x60[^\x60\n]{150,}\x60/g)) {
        parseLine(text.slice(cursor, m.index), target)
        target.push(m[0])
        cursor = m.index + m[0].length
      }
      if (cursor) {
        parseLine(text.slice(cursor), target)
        return
      }
    }
    const prefix = text.match(/^\s*(?:\d{1,3}[.)、]\s+|[-•*]\s+)?/)?.[0] || ''
    if (prefix) target.push(prefix)
    for (const part of chunks(text.slice(prefix.length), 950)) {
      const value = part.trim()
      if (!value || !requiresChinese(value)) {
        target.push(part)
        continue
      }
      const start = part.indexOf(value)
      if (start) target.push(part.slice(0, start))
      let id = seen.get(value)
      if (id === undefined) {
        id = units.push(value) - 1
        seen.set(value, id)
      }
      target.push(id)
      const suffix = part.slice(start + value.length)
      if (suffix) target.push(suffix)
    }
  }
  const head: Run[] = []
  parseLine(title, head)
  layout.push(head)
  for (const block of doc.blocks) {
    const target: Run[] = []
    layout.push(target)
    if (['image', 'code'].includes(block.type)) {
      target.push(block.text)
      continue
    }
    const table = block.type === 'table'
    const rows = block.text.split('\n')
    const names =
      table &&
      /^(?:provider|platform|model|company|cloud|service|tool|library|vendor|product)\s*\|/i.test(rows[0])
    for (const [j, line] of rows.entries()) {
      if (j) target.push('\n')
      const cells = table ? line.split('|') : [line]
      for (const [k, cell] of cells.entries()) {
        if (k) target.push('|')
        if (names && j > 0 && k === 0 && cell.trim().split(/\s+/).length < 6) target.push(cell)
        else parseLine(cell, target)
      }
    }
  }
  const revision = createHash('sha256')
    .update(JSON.stringify([3, title, doc.blocks]))
    .digest('hex')
  return { revision, units, layout }
}
export function present(plan: TranslationPlan, cache?: SavedBody, issue?: string): FullTranslation {
  const total = plan.units.length
  const progress = { revision: plan.revision, total, done: 0 }
  if (!cache) return progress
  const { translated, provider, model } = cache
  const retained = translated.filter(
    (t, i) => t && (!cjk.test(t) || normalize(t) === normalize(plan.units[i]))
  ).length
  if (retained && !issue) issue = retained + ' 处文字或术语保留了原文，可切换双语核对。'
  const texts = plan.layout.map((runs) => {
    const ids = runs.filter((v): v is number => typeof v === 'number')
    if (!ids.length || !ids.some((i) => translated[i])) return null
    return runs.map((r) => (typeof r === 'string' ? r : translated[r] || plan.units[r])).join('')
  })
  return {
    ...progress,
    done: translated.filter(Boolean).length,
    provider,
    model,
    title: texts[0] || undefined,
    texts: texts.slice(1),
    assisted: cache.assisted,
    issue
  }
}
const glossary: Record<string, string> = {
  title: '标题',
  overview: '概述',
  introduction: '简介',
  summary: '摘要',
  'in this guide': '本指南内容',
  contents: '目录',
  'table of contents': '目录',
  results: '结果',
  conclusion: '结论',
  conclusions: '结论',
  references: '参考资料',
  sources: '资料来源',
  resources: '相关资源',
  limitations: '局限性',
  requirements: '要求',
  requirement: '要求',
  methodology: '研究方法',
  examples: '示例',
  example: '示例',
  notes: '说明',
  provider: '服务商',
  providers: '服务商',
  platform: '平台',
  platforms: '平台',
  model: '模型',
  'model id': '模型 ID',
  'model name': '模型名称',
  item: '项目',
  feature: '功能',
  features: '功能',
  price: '价格',
  pricing: '定价',
  performance: '性能',
  cost: '成本',
  metric: '指标',
  metrics: '指标',
  latency: '延迟',
  throughput: '吞吐量',
  uptime: '可用率',
  'error rate': '错误率',
  error: '错误',
  'first token latency': '首个词元延迟',
  developer: '开发方',
  released: '发布时间',
  'release date': '发布日期',
  architecture: '架构',
  parameters: '参数量',
  weights: '模型权重',
  'context window': '上下文窗口',
  'context length': '上下文长度',
  license: '许可证',
  licensing: '许可',
  documentation: '文档',
  input: '输入',
  output: '输出',
  inputs: '输入',
  outputs: '输出',
  cached: '缓存',
  'cache hit': '缓存命中',
  'cache miss': '缓存未命中',
  cloud: '云服务',
  time: '时间',
  speed: '速度',
  accuracy: '准确率',
  peak: '高峰时段',
  'off-peak': '非高峰时段',
  training: '训练',
  inference: '推理',
  'gpu memory': 'GPU 显存',
  memory: '内存',
  available: '可用',
  yes: '是',
  no: '否',
  none: '无',
  free: '免费',
  unknown: '未知',
  'model weights': '模型权重',
  'input tokens': '输入词元',
  'output tokens': '输出词元',
  date: '日期',
  faq: '常见问题',
  'frequently asked questions': '常见问题',
  'first-party': '第一方',
  standard: '标准',
  preview: '预览',
  comparison: '对比',
  benchmarks: '基准测试',
  benchmark: '基准测试',
  data: '数据',
  text: '文本',
  image: '图片',
  images: '图片',
  audio: '音频',
  video: '视频',
  description: '说明',
  details: '详情',
  download: '下载',
  'checkpoint size': '检查点大小',
  'open source': '开源',
  'open weights': '开放权重',
  installation: '安装',
  usage: '用法',
  'getting started': '快速入门',
  'source code': '源代码',
  'read more': '了解更多'
}
function dictionary(value: string) {
  const exact = glossary[value.toLowerCase()] || termValue(value)
  if (typeof exact === 'string') return exact
  const header =
    /^(input|output|cached|price|cost|time|latency|throughput|input tokens|output tokens|first token latency|error rate|uptime)\s*(\([^()]*\)|\/\s*[0-9]+[kKmMgGtT])$/.exec(
      value.toLowerCase()
    )
  if (header) return glossary[header[1]] + ' ' + value.slice(header[1].length).trim()
  const recommendation = /^best (.+?) for (.+?)(?:\s*\(([^()]+)\))?$/i.exec(value)
  if (recommendation) {
    const purpose = termValue(recommendation[1])
    const names = recommendation[2].replace(/\s+and\s+/gi, ' 和 ').replace(/\s+or\s+/gi, ' 或 ')
    if (purpose && !requiresChinese(names))
      return names + ' 的最佳' + purpose + (recommendation[3] ? '（' + dateZh(recommendation[3]) + '）' : '')
  }
  const imperative = /^how to call (?:the |both )?(.+)$/i.exec(value)
  if (imperative && (imperative[1].toLowerCase() === 'models' || !requiresChinese(imperative[1])))
    return (
      '如何调用' +
      (imperative[1].toLowerCase() === 'models'
        ? value.includes('both ')
          ? '这两个模型'
          : '模型'
        : ' ' + imperative[1].replace(' and ', ' 和 '))
    )
  return labelZh(value, fixed)
}
function formatLocal(s: string, original = '') {
  return s
    .trim()
    .replace(/[,，]\s*/g, '，')
    .replace(/:\s*/g, '：')
    .replace(/\?/g, '？')
    .replace(/!/g, '！')
    .replace(/\s+([。，、；：！？])/g, '$1')
    .replace(/([。！？])\s+/g, '$1')
    .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/推{2,}(?:论|理)?|推论/g, '推理')
    .replace(/语言模式/g, '语言模型')
    .replace(/云云|云层合同/g, (v) => (v === '云云' ? '云' : '云服务合同'))
    .replace(
      /(模型|许可证|智能体|成本|推理|专家|提供商|服务商|高速|配置|价格|数据|供应商|权重|费用|分级)\1+/g,
      '$1'
    )
    .replace(/代币|令牌|标记|象征性/g, (v) =>
      /tokens?\b/i.test(original) && /model|pricing|input|output|api|price|\d/i.test(original) ? '词元' : v
    )
    .replace(/毒剂|代理人?|特工/g, (v) => (/agent(ic|s)?\b/i.test(original) ? '智能体' : v))
    .replace(/模式/g, (v) => (/models?\b/i.test(original) ? '模型' : v))
    .replace(/检查站/g, (v) => (/checkpoint/i.test(original) ? '模型检查点' : v))
    .replace(/打开源/g, '开源')
    .replace(/推理平台平台/g, '推理平台')
    .replace(/开放重量级|开放重量|开放式重量/g, '开放权重')
    .replace(/智能体员/g, '智能体')
    .replace(/使用案例/g, '使用场景')
    .replace(/自我托管/g, '自行部署')
    .replace(/如何将这两种模型称为/g, '如何调用这两个模型')
    .replace(/东道主|供应商|提供者|宿主/g, (v) => (/hosts?|providers?/i.test(original) ? '服务商' : v))
    .replace(/发射/g, (v) =>
      /launch/i.test(original) && !/space|rocket|satellite/i.test(original) ? '发布' : v
    )
    .replace(/重量释放|加权数|重量/g, (v) => (/weights?\b/i.test(original) ? '权重' : v))
    .replace(/来排在([^，。]{1,30})级/g, (v, obj) =>
      /\bto rank\b/i.test(original) ? '对' + obj + '进行排名' : v
    )
    .replace(/旗旗舰/g, '旗舰')
    .replace(/(两|多)件产品/g, '$1款产品')
    .replace(/经包销的|经包罗的/g, (v) => (/curated/i.test(original) ? '精选的' : v))
    .replace(/快速快速/g, '快速')
    .replace(/延缓性/g, '延迟')
    .replace(/剂-任务/g, '智能体任务')
}
function spaced(s: string, local = false) {
  return s
    .trim()
    .split(/(https?:\/\/[^\s<>]+|\x60[^\x60\n]+\x60)/g)
    .map((part, i) => {
      if (i % 2) return part
      const normal = local
        ? part
            .replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, '$1')
            .replace(/(19\d\d|20\d\d) *([春夏秋冬]季)/g, '$1年$2')
            .replace(/\s+([。！？，、；：])/g, '$1')
        : part
      return normal
        .replace(/([\u3400-\u9fff])([A-Za-z\d$])/g, '$1 $2')
        .replace(/([a-zA-Z\d%])([\u3400-\u9fff])/g, '$1 $2')
    })
    .join('')
}
// Protect URLs, versions, currency, names and measurements. Refuse any dropped or duplicated token.
export function maskProse(source: string, local: boolean) {
  const slots = new Map<string, string>()
  let i = 0
  const input = source.replace(local ? localFixed : fixed, (token) => {
    let key
    do {
      key = local ? 'X' + (101 + i) : '⟦T' + i + '⟧'
      i++
    } while (source.includes(key))
    slots.set(key, local ? phraseZh(token) : dateZh(token))
    return key
  })
  const pattern = local ? /X\d{3,}/g : /⟦T\d+⟧/g
  // Let the online translator tell a price from a date or product, without
  // putting any untrusted article text inside the system instructions.
  const hints = local
    ? ''
    : Array.from(slots, ([tag, s]) => {
        const kind = /^https?:/i.test(s)
          ? '网址'
          : s.startsWith('\x60')
            ? '代码'
            : /^[€$£¥]/.test(s)
              ? '金额'
              : /^\d{4}年/.test(s)
                ? '日期'
                : /%$/.test(s)
                  ? '百分比'
                  : /^\d\d?:\d\d/.test(s)
                    ? '时间'
                    : /^[~≈±<>+-]?\d/.test(s)
                      ? '数值'
                      : '名称或标识'
        return tag + kind
      }).join(' ')
  return {
    input,
    hints,
    restore: (value: unknown) => {
      if (
        typeof value !== 'string' ||
        !value.trim() ||
        (!local && !cjk.test(value)) ||
        /[\u0000-\u001f\ue000-\uf8ff]/.test(value) ||
        value.length > source.length * 4 + 60 ||
        (!source.includes('|') && value.includes('|'))
      )
        return
      let result = local
        ? formatLocal(value, source).replace(/X\s*(\d{3,})(?:号)?/g, 'X$1')
        : value.trim().replace(/⟦\s*T\s*(\d+)\s*⟧/g, '⟦T$1⟧')
      const found = (result.match(pattern) || []).filter((t) => !source.includes(t))
      if (
        found.length !== slots.size ||
        new Set(found).size !== slots.size ||
        found.some((s) => !slots.has(s))
      )
        return
      if (/\d/.test(result.replace(pattern, ''))) return
      if (!/https?:\/\//i.test(input) && /https?:\/\//i.test(result)) return
      if (!cjk.test(result) && ![...slots.values()].some((v) => cjk.test(v))) return
      if (input.length > 100 && result.length < input.length * 0.1) return
      if (
        local &&
        (result.length > input.length * 1.15 + 12 || /([\u3400-\u9fff]{3,8})[、，。\s]*\1/.test(result))
      )
        return
      // Add spacing at the boundaries only. CJK slugs and inline code must round-trip intact.
      return spaced(
        result.replace(pattern, (key) => slots.get(key) ?? key),
        local
      )
    }
  }
}

const abortIfNeeded = (signal: AbortSignal) => {
  if (signal.aborted) throw Error('翻译已暂停')
}
async function predict(inputs: string[], translate: LocalTranslator, signal: AbortSignal) {
  const out: string[] = []
  for (let i = 0; i < inputs.length; i += 8) {
    abortIfNeeded(signal)
    const batch = inputs.slice(i, i + 8)
    const response = await translate(batch)
    abortIfNeeded(signal)
    if (response.length !== batch.length) throw Error('本地翻译结果不完整，请继续翻译。')
    out.push(...response)
  }
  return out
}
// A small translation model can occasionally drop a marker. Re-translate just the
// prose between fixed spans, keeping every literal in its original position.
async function localFragments(text: string, translate: LocalTranslator, signal: AbortSignal) {
  const skeleton: (string | number)[] = [],
    input: string[] = []
  const insert = (s: string) => {
    const t = s.trim()
    if (!requiresChinese(t)) {
      skeleton.push(s)
      return
    }
    const d = dictionary(t)
    if (d) {
      skeleton.push(' ' + d + ' ')
      return
    }
    skeleton.push(input.push(t) - 1)
  }
  let pos = 0
  for (const found of text.matchAll(localFixed)) {
    insert(text.slice(pos, found.index))
    skeleton.push(phraseZh(found[0]))
    pos = found.index + found[0].length
  }
  insert(text.slice(pos))
  const response = await predict(input, translate, signal)
  const translated = skeleton
    .map((piece) => {
      if (typeof piece === 'string') return piece
      const out = response[piece]?.trim()
      if (!out || /[\d|\n\ue000-\uf8ff]/.test(out) || !cjk.test(out)) return input[piece]
      return ' ' + formatLocal(out, input[piece]) + ' '
    })
    .join('')
    .replace(/ +/g, ' ')
    .replace(/\s+([。，、；：！？])/g, '$1')
  return spaced(translated, true)
}
export async function localBody(inputs: string[], translate: LocalTranslator, signal: AbortSignal) {
  const parts = inputs.map((line) => {
    const technical =
      /\b(?:models?|ai|llm|api|inference|open[- ]weights?|software|update|release|gpu|codex|deepseek|claude|gemini)\b/i.test(
        line
      )
    const normalized = line
      .split(/(https?:\/\/[^\s<>]+|\x60[^\x60\n]+\x60)/g)
      .map((part, idx) =>
        idx % 2
          ? part
          : part
              .replace(
                /\b(i|we|you|he|she|they)((?: (?:really|indeed|finally|already|had|have|has)){0,3}) locked in(?=[.!?]?\s*$)/i,
                '$1$2 focused completely'
              )
              .replace(/\blivestream\b/gi, 'live broadcast')
      )
      .join('')
    // Expand omitted predicates in short comparisons before segmenting sentences.
    // Otherwise "does not" becomes an incomplete standalone Chinese sentence.
    const explicit = normalized
      .replace(
        /\b([a-z][\w -]{1,42}) looks? (?:alike|similar)\. +([a-z][\w -]{1,42}) (?:does|do) not\./gi,
        '$1 look similar, but $2 is different.'
      )
      .replace(
        /\b(This (?:guide|report|study|analysis|review)|We) (?:ranks?|compares?|evaluates?) ([^.!?\n]{2,72}) using ([^.!?\n]{2,48}) only\./gi,
        (whole, actor, obj, data) =>
          actor +
          (/^we$/i.test(actor) ? ' use' : ' uses') +
          ' only ' +
          data +
          ' to ' +
          (/ ranks? /i.test(whole) ? 'rank' : / compares? /i.test(whole) ? 'compare' : 'evaluate') +
          ' ' +
          obj.replace(/^a (?:curated |selected )?set of /i, 'selected ') +
          '.'
      )
    const plain = technical
      ? explicit
          .split(/(https?:\/\/[^\s<>]+|\x60[^\x60\n]+\x60)/g)
          .map((part, idx) =>
            idx % 2
              ? part
              : part
                  .replace(/\b[Bb]oth shipped\b/g, 'These two products were launched')
                  .replace(
                    /\b[Bb]oth (now )?run on\b/g,
                    (_, now) => 'Both products ' + (now || '') + 'run on'
                  )
                  .replace(/\b(ship|ships) open weights\b/g, 'provide public model weights')
                  .replace(/\bchrome extension\b/gi, 'Chrome browser extension')
                  .replace(/\bcurated\b/gi, 'carefully selected')
          )
          .join('')
      : explicit
    return Array.from(sentences.segment(plain)).flatMap((s) => chunks(s.segment, 246))
  })
  const seen = new Map<string, string>()
  const jobs = []
  for (const line of new Set(parts.flat().map(normalize))) {
    const fixedTranslation = dictionary(line)
    if (fixedTranslation) seen.set(line, fixedTranslation)
    else if (!requiresChinese(line)) seen.set(line, line)
    else jobs.push({ line, ...maskProse(line, true) })
  }
  const outputs = await predict(
    jobs.map((job) => job.input),
    translate,
    signal
  )
  for (const [i, job] of jobs.entries()) {
    const result = job.restore(outputs[i]) || (await localFragments(job.line, translate, signal))
    // Some short declarative sentences lose their final stop in Marian.
    const punctuated =
      /[a-zA-Z]\.$/.test(job.line) && cjk.test(result) && !/\p{P}$/u.test(result) ? result + '。' : result
    seen.set(job.line, punctuated)
  }
  return parts.map((lines) =>
    lines
      .map((line) => seen.get(normalize(line)) || line)
      .join(' ')
      .replace(/([。！？]) +/g, '$1')
  )
}
