import { createHash } from '../rules/crypto'
import { DAY, norm, type Story } from '../shared/model'

type Key = Pick<Story, 'title' | 'published' | 'event' | 'id'> & Partial<Pick<Story, 'summary'>>
const uncertain =
  /传闻|据传|辟谣|否认|疑似|曝光|回应|不能|没有|不再|不会|未能|假消息|尚未|爆料|拟将|传言|传出|据称|消息称|将于|计划|有望|或将|预计|预告|即将|更正|澄清|纠正|取消|禁止|仍未|尚无|并非|rumou?r|reportedly|denies|\b(?:not|may|might|never|won't|plans?|could|expected|debunked|denied|unlikely)\b|correction/i
const roundup =
  /早报|日报|周报|周刊|周榜|晨报|晚报|早知道|；.+；|测评|实测|评测|对比|解读|体验报告|体验如何|教程|指南|如何使用|系统卡|system card|专访|访谈|\breview\b|how to |hands.on/i
const launch =
  /发布|推出|上线|开放|开源|问世|登场|首发|亮相|introduc\w+|launch\w*|unveils?|releases?|debuts?|announc\w*|available now|now available/i
const modelPattern =
  /(?:gpt|gemini|deepseek|claude[\s-]?(?:opus|sonnet|haiku)|qwen|kling|sensenova|pixverse|kimi[\s-]?k|llama|grok|seedance|nano banana|[a-z]{3,20}(?=[\s-]+v?\d+\.\d+))[\s-]*v?\d{1,3}(?:\.\d+)*(?:[\s-]*(?:pro|mini|turbo|nano|codex|astra|sol|flash|live|carbon|neon|hydrogen|preview|ultra|lite|plus|max|thinking|instruct|chat|base|vision|audio|exp|medium|small|large|instant|fast|thinking|a?\d+(?:\.\d+)?[bmt]|\d{4})(?![a-z0-9]))*/gi

// Only the launch of the named model itself belongs in its release group.
// A benchmark, rollout on another platform, correction or release of a system card does not.
export function patchedEventKey(title: string, fallback: string) {
  const t = norm(title).replace(
    /\b(deepseek|gemini|qwen|gpt|kling|seedance|kimi|sensenova|grok)\s*(正式)?(?:发布|上线|推出|更新至|升级至)\s*(?=v?\d+\.\d+)/gi,
    '发布 $1-'
  )
  const separate = () => 'title:' + createHash('sha256').update(t).digest('hex').slice(0, 28)
  if (fallback.startsWith('discovery:')) {
    return uncertain.test(t) || roundup.test(t) || /教授评|质疑|比.*猜想|勘误|撤回/.test(t)
      ? separate()
      : fallback
  }
  const original = fallback.startsWith('release:')
  if (
    /(?:在|^|\b)(?:openrouter|arena|hugging\s*face|阿里云|火山引擎|硅基流动)\s*(?:现已|首次|正式)?(?:支持|开放|接入|上架|上线)|(?:接入|上架|上线)\s*(?:openrouter|arena|hugging\s*face|阿里云|火山引擎|硅基流动)/.test(
      t
    )
  )
    return original ? separate() : fallback
  if (uncertain.test(t) || roundup.test(t)) return original ? separate() : fallback
  const release = t.match(
    /^(?:deepseek\s*[·:]\s*)?(deepseek[- ]?v?\d+\.\d+(?:[- ]?flash|[- ]?pro)?[- ]?\d{4})\s*(?:更新|升级|adds\b|introduces\b|上线|发布)/
  )
  if (
    release &&
    !/^\s*(?:openrouter|arena|hugging\s*face|阿里云|火山引擎|硅基流动)/.test(t.slice(release[0].length))
  )
    return 'release:' + release[1].replace(/[\s-]/g, '')
  if (!launch.test(t)) return original ? separate() : fallback
  for (const m of t.matchAll(modelPattern)) {
    const before = t.slice(0, m.index)
    const after = t.slice(m.index! + m[0].length)
    if (
      /^(?:for|version|supports?|release|over|in|at|by|to|and|the|from|with|up|more|than|on|of|now|over|costs?|across)\b/.test(
        m[0]
      )
    )
      continue
    if (
      /自部署|第三方|适配|新增支持|(?:上线|接入|上架)\s*(?:openrouter|arena)|支持[\s-]*$/.test(before) ||
      /^\s*(?:上线|接入|上架)\s*(?:openrouter|arena)|^\s*(?:系统卡|模型卡|的|API|SDK|功能|推理服务|评测|支持)/i.test(
        after
      )
    )
      continue
    if (
      !/(?:发布|推出|上线|首发|开源|发布了|推出了|开放)(?:全新|新款|视频|图像|语音|旗舰|推理|大模型|模型|系列|新一代|首个|首款|自研|\s|[:“「])*$|(?:introducing|releases?|launch(?:es)?|unveils?|announc(?:es|ing))\s+(?:the |new )*$/i.test(
        before
      ) &&
      !/^\s*(?:(?:今日|正式|重磅|全球)\s*)*(?:发布|推出|上线|开源|首发|问世|登场|亮相|is now available|debuts?)/.test(
        after
      )
    )
      continue
    const key = m[0].replace(/[\s-]/g, '')
    if (
      key.length < 4 ||
      (/^(?:gpt|gemini|deepseek|claude|qwen|kimi|kling|sensenova|pixverse|llama|grok|seedance|nanobanana)/.test(
        key
      ) === false &&
        !key.includes('.'))
    )
      continue
    if (
      /^[\s-]*(?:alpha|beta|test|rc\d*|experimental|dev|preview|beta版|测试版|预览版|体验版|[a-z]?\d+|[-a-z]+\s*v?\d+)/.test(
        after
      ) ||
      /\d+(?:\.\d+)?(?:亿美?元|万美?元|美元|元\/|%降价)/.test(after)
    )
      continue
    return 'release:' + key
  }
  return original ? separate() : fallback
}

const aliases: [RegExp, string][] = [
  [/英伟达/g, 'nvidia'],
  [/甲骨文/g, 'oracle'],
  [/微软/g, 'microsoft'],
  [/苹果/g, 'apple'],
  [/谷歌/g, 'google'],
  [/亚马逊/g, 'amazon'],
  [/阿里巴巴|阿里/g, 'alibaba'],
  [/深度求索/g, 'deepseek'],
  [/字节跳动/g, 'bytedance'],
  [/脸书/g, 'meta'],
  [/通义千问|千问/g, 'qwen'],
  [/马斯克/g, 'musk'],
  [/奥特曼/g, 'altman'],
  [/黄仁勋/g, 'huang'],
  [/英特尔/g, 'intel'],
  [/高通/g, 'qualcomm'],
  [/人工智能/g, 'ai'],
  [/智能体/g, 'agent'],
  [/可灵/g, 'kling'],
  [/在华|入华/g, 'china'],
  [/苹果智能|apple\s*(?:智能|intelligence)/g, 'apple intelligence'],
  [/小组件|widgets?/g, 'widget'],
  [/中国大陆/g, 'china'],
  [/在中国/g, 'china'],
  [/苹果手表/g, 'apple watch'],
  [/韩国/g, 'korea'],
  [/美国/g, 'usa'],
  [/中国/g, 'china'],
  [/语音/g, 'voice'],
  [/电脑/g, 'computer'],
  [/合并|整合|合为一体|统一体验|merges?|combines?/g, 'merge'],
  [/推迟|延迟|暂缓|延后|delays?|delaying|postpones?/g, 'delay'],
  [
    /官宣|正式宣布|宣布|今日|今晚|全新|正式|当地时间|刚刚|快讯|重磅|突发|最新消息|独家|消息|据悉|旗下|主打/g,
    ''
  ],
  [
    /发布了?|推出了?|上线|开放|首发|推出|面世|问世|登场|亮相|introducing|launches?|releases?|unveils?|announces?|debuts?|\bmeet\b/g,
    'launch'
  ],
  [/估值|valuation/g, 'valuation'],
  [/完成新一轮融资|完成融资|融资|raises?|funding/g, 'funding'],
  [/达成|签订|签下|合同|交易|大单|协议|合作|contract|agreement/g, 'deal'],
  [/下线|停用|关停|关闭|终止|停止|停售|discontinues?|shutdown/g, 'stop'],
  [/漏洞|vulnerabilities|vulnerability/g, 'flaw'],
  [/黑客攻击|网络攻击|cyberattack/g, 'attack'],
  [/个政府机构|政府机构/g, 'government'],
  [/加速卡|显卡/g, 'gpu'],
  [/本土|国产/g, '国内'],
  [/免费/g, 'free'],
  [/增加|新增|加入|adds?/g, 'add']
]
function normalized(input: string) {
  let t = norm(input)
    .replace(/\d{1,2}\s*月\s*\d{1,2}\s*日/g, ' ')
    .replace(/(\d)\s+(?=亿|万|千|%|美元|人民币|年|倍|秒)/g, '$1')
    .replace(/\$\s*(\d+(?:\.\d+)?)\s*(?:billion|b)\b/g, (_, n) => Number(n) * 10 + '亿美元')
  for (const [r, v] of aliases) t = t.replace(r, v ? ' ' + v + ' ' : '')
  return t
}
const stopWords = new Set(
  'the in its an and or of this to it for now with on is as from by unveils more can new has are how a 上线 版本 发布 首款 视频 模型'.split(
    ' '
  )
)
const common = new Set(
  'ai api app llm ceo cto cfo gpu agi agent agents openai apple microsoft deepseek nvidia google meta oracle amazon anthropic alibaba bytedance chatgpt gpt claude gemini qwen grok kimi llm china usa europe free ai launch funding valuation merge stop delay deal add smart voice computer government attack flaw 首款 最新 模型 大模 版本 生成 智能 科技 公司 全球 首次 用户 支持 功能 发布 全面 正式 升级 全新 行业 技术 超过 用于 企业 视频 数据 服务'.split(
    ' '
  )
)
function terms(s: string) {
  const out = new Set<string>()
  for (const [v] of s.matchAll(/[a-z]{2,}|[\u3400-\u9fff]+/g)) {
    if (stopWords.has(v)) continue
    if (/^[a-z]/.test(v)) out.add(v)
    else for (let i = 1; i < v.length; i++) out.add(v.slice(i - 1, i + 1))
  }
  return out
}
function pairs(a: Set<string>, b: Set<string>) {
  let n = 0
  for (const term of a) if (b.has(term)) n++
  return n
}
function dice(a: Set<string>, b: Set<string>) {
  return (2 * pairs(a, b)) / Math.max(1, a.size + b.size)
}
type Signature = {
  row: Key
  tokens: Set<string>
  hints: Set<string>
  details: Set<string>
  numbers: string
  amounts: string
  versions: string
  action: string
  names: Set<string>
}

function signature(row: Key): Signature | undefined {
  if (!row.event.startsWith('title:') || uncertain.test(row.title) || roundup.test(row.title)) return
  const title = normalized(row.title)
  const tokens = terms(title)
  if (tokens.size < 2) return
  const action =
    ['stop', 'delay', 'attack', 'merge', 'valuation', 'funding', 'deal', 'launch', 'add'].find((a) =>
      tokens.has(a)
    ) || ''
  const numbers = (title.match(/\d+(?:[.,]\d+)*(?:%|亿美元|亿元|亿|万美元|万元|万|千|[mbk])?/g) || [])
    .sort()
    .join('/')
  const amounts = (title.match(/\d+(?:[.,]\d+)*(?:%|亿美元|亿元|亿|万美元|万元|万|千|[mbk])/g) || [])
    .sort()
    .join('/')
  const versions = (norm(row.title).match(modelPattern) || [])
    .map((s) => s.replace(/[\s-]/g, ''))
    .sort()
    .join('/')
  const hints = new Set([...tokens].filter((t) => !common.has(t)))
  const names = new Set([...hints].filter((t) => /^[a-z]{3,}$/.test(t)))
  return {
    row,
    tokens,
    hints,
    numbers,
    amounts,
    versions,
    action,
    names,
    details: terms(normalized((row.summary || '').slice(0, 180)))
  }
}
function sharedFeature(a: Signature, b: Signature) {
  return [...a.names].some(
    (n) =>
      n.length >= 5 &&
      b.names.has(n) &&
      !/^(?:control|computer|assistant|users?|using|model|product|faster|phone|mobile|screen|desktop|features?|agentic|billing|prices?)$/.test(
        n
      )
  )
}
function confidence(a: Signature, b: Signature) {
  if (a.row.id === b.row.id || Math.abs(a.row.published - b.row.published) > 2 * DAY) return 0
  const left = a.tokens,
    right = b.tokens
  const both = (...words: string[]) => words.every((w) => left.has(w) && right.has(w))
  if (
    (a.versions && b.versions && a.versions !== b.versions) ||
    (a.amounts && b.amounts && a.amounts !== b.amounts)
  )
    return 0
  const sameVendor = [
    'openai',
    'chatgpt',
    'claude',
    'deepseek',
    'qwen',
    'apple',
    'anthropic',
    'google',
    'gemini',
    'grok',
    'kimi',
    'microsoft',
    'nvidia',
    'perplexity',
    'meta'
  ].some((v) => both(v))
  const hasAny = (a: Set<string>, ...values: string[]) => values.some((v) => a.has(v))
  // Match named features and roll-outs only with a common vendor/action. Keep billing and how-to coverage separate.
  const compatibleActions = !a.action || !b.action || a.action === b.action
  const priceChange =
    /价格|计费|监听|收费|漏洞|补丁|数据泄露|涨价|降价|定价|下架|如何|停止|禁止|隐私|费用|costs?\b|privacy|pricing|bug\b|vulnerability|banned|critic/i
  if (
    (compatibleActions || (['launch', 'add'].includes(a.action) && ['launch', 'add'].includes(b.action))) &&
    !priceChange.test(a.row.title + b.row.title)
  ) {
    if (both('apple', '智能', 'qwen') && (both('china') || both('launch'))) return 0.85
    if (both('apple', 'intelligence', 'qwen') && (both('china') || both('launch'))) return 0.85
    if (sameVendor && both('widget') && hasAny(left, 'launch', 'add') && hasAny(right, 'launch', 'add'))
      return 0.81
    if (
      both('work', 'chat', 'merge') &&
      hasAny(left, 'openai', 'chatgpt') &&
      hasAny(right, 'openai', 'chatgpt')
    )
      return 0.85
    if (
      (both('valuation') || both('funding')) &&
      pairs(a.names, b.names) > 0 &&
      a.amounts &&
      a.amounts === b.amounts &&
      [...a.names][0] === [...b.names][0]
    )
      return 0.92
    if (
      sameVendor &&
      pairs(a.names, b.names) &&
      both('computer') &&
      ((hasAny(left, 'voice', 'control', 'launch') && hasAny(right, 'voice', 'control', 'launch')) ||
        ((left.has('launch') || right.has('launch')) && sharedFeature(a, b))) &&
      a.versions === b.versions
    )
      return 0.8
    if (
      both('stop') &&
      pairs(a.hints, b.hints) >= 2 &&
      dice(a.details, b.details) > 0.35 &&
      a.versions === b.versions &&
      (!a.numbers || !b.numbers || a.numbers === b.numbers)
    )
      return 0.8
  }
  // Two amounts, version ids or claims pointing in different directions are incompatible.
  if (
    (a.amounts && b.amounts && a.amounts !== b.amounts) ||
    a.versions !== b.versions ||
    (a.action && b.action && a.action !== b.action) ||
    (a.numbers && b.numbers && a.numbers !== b.numbers)
  )
    return 0
  const sameFigures = a.numbers === b.numbers
  const score = dice(a.tokens, b.tokens)
  const shared = pairs(a.hints, b.hints)
  if (a.names.size && b.names.size && !pairs(a.names, b.names)) return 0
  if (sameFigures && score >= 0.88 && shared >= 4) return score
  if (!shared) return 0
  const names = pairs(a.names, b.names)
  const concepts = pairs(a.tokens, b.tokens)
  const sameAction = a.action && a.action === b.action
  if (sameFigures && shared >= 3 && score >= 0.73 && concepts >= 6) return score
  if (sameFigures && a.numbers && concepts >= 4 && (names || shared >= 3) && score >= 0.5) return score
  if (names >= 2 && sameAction && concepts >= 3 && score >= 0.45) return score
  if (names && sameAction && concepts >= 3 && score >= 0.54 && !a.amounts && !b.amounts) return score
  // A descriptive introduction such as "Meet <product>" can bridge languages
  // when a second headline announces that same named product.
  if (names && sameAction && a.action === 'launch' && (a.tokens.size === 2 || b.tokens.size === 2)) return 0.6
  if (concepts >= 3 && sameAction && shared >= 2 && score >= 0.43 && dice(a.details, b.details) >= 0.24)
    return score
  if (
    sameFigures &&
    score >= 0.35 &&
    shared >= 2 &&
    a.details.size > 9 &&
    b.details.size > 9 &&
    dice(a.details, b.details) >= 0.56
  )
    return score
  return 0
}
export class TitleIndex {
  private items: Signature[] = []
  constructor(history: Key[]) {
    for (const row of history) {
      const s = signature(row)
      if (s) this.items.push(s)
    }
  }
  private closest(current: Signature) {
    let best = 0,
      found = ''
    for (const s of this.items) {
      const score = confidence(current, s)
      if (score > best) {
        best = score
        found = s.row.event
      }
    }
    return found
  }
  similar(item: Key) {
    const current = signature(item)
    return !!current && !!this.closest(current)
  }
  pick<T extends Key>(item: T): T {
    const current = signature(item)
    if (!current) return item
    const found = this.closest(current)
    const picked = found ? { ...item, event: found } : item
    current.row = picked
    this.items.push(current)
    return picked
  }
}
