import type { Cluster, Story } from './model'
import { firstParty } from './channels'
import { isCompanyX } from './official'

// Use only the author's words. A translation, a quoted parent or a generated
// headline must never turn a question into an announcement.
export function tentativeReport(s: Story) {
  return /据传|或将|传言|爆料|预计|疑似|尚未确认|传闻|rumou?r|allegedly|reportedly|unconfirmed|leak(?:ed|s)?\b/i.test(
    s.title + ' ' + s.summary.slice(0, 180)
  )
}

function resetNotice(text: string) {
  if (!/重置|\breset(?:s|ting)?\b/i.test(text)) return false
  if (
    /[?？]|密码|密钥|账户|账号|设置|取消|不会|没有|不再|已.{0,8}重置|重置了|希望|能否|\b(?:passwords?|keys?|accounts?|settings|cancelled|canceled|already|yesterday|earlier|no|not|never|please|wish|could|should|won['’]t|completed|done|git|ago)\b/i.test(
      text
    )
  )
    return false
  return (
    /预告|今天|今日|明天|明日|今晚|下周|即将|将.{0,16}重置|\b(?:today|tonight|tomorrow|soon|next week|coming|landing|scheduled|incoming|will|at \d|by \d)\b/i.test(
      text
    ) &&
    /额度|配额|限额|用量|次数|重置预告|\b(?:codex|usage|limits?|credits?|quota|caps?)\b|\breset (?:is )?(?:coming|landing|scheduled|incoming|tomorrow|today|tonight|at \d|by \d)/i.test(
      text
    )
  )
}

const namedModel =
  /\b(?:(?:deepseek|gemini|claude|gpt|codex)[ -]?(?:(?:opus|sonnet|haiku|live|image|realtime|audio|v|r|o)[ -]?)?\d+(?:\.\d+)*[a-z]?(?:[ -](?:pro|flash|lite|mini|nano|codex|opus|sonnet|haiku|preview|spark|max|astra|exp|\d{4,8}))*(?![a-z0-9])|(?:opus|sonnet|haiku)[ -]\d+(?:\.\d+)*\b)/i
const family = /\b(?:deepseek|gemini|claude|gpt|codex)\b|深度求索|克劳德/i
const launch =
  /发布|推出|上线|亮相|登场|开源|问世|\b(?:introduc(?:e[ds]?|ing)|launch(?:es|ed|ing)?|releas(?:e[sd]?|ing)|unveil(?:s|ed|ing)?|announc(?:e[ds]?|ing)|roll(?:s|ing|ed)? out|ship(?:s|ped|ping)?|meet|now available|is here|is out)\b/i
const newModel =
  /(?:全新|新一代|最新|新)(?:一款|的)?(?:旗舰|编程|推理|多模态|基础|语言|大|AI|\s){0,5}模型|\b(?:new(?:est)?|latest|next[- ]generation) (?:[\w.-]+ ){0,4}models?\b/i
const speculation =
  /[?？]|即将|有望|将于|计划|尚未|并未|未发布|没有发布|否认|将推出|将发布|或发布|预计|预测|预告|猜测|曝光|\b(?:will|might|could|may|would|expected|upcoming|soon|plans? to|preview of|not|never|no|fake|prediction|denies)\b/i
const productUpdate =
  /发布会|插件|教程|定价|价格|评测|测评|实测|接入|上架|客户端|发布说明|技术报告|系统卡|论文|语音助手|\b(?:cli|sdk|pricing|reviews?|benchmarks?|copilot|integrations?|release notes|system card|paper|tutorial|changelog)\b|claude code\b|(?:available|rolling out|launch(?:ed|es)?) (?:in|on|via|through|inside)\b/i
const beforeName =
  /(?:发布|推出|上线|开源)(?:了|其|首个|旗下|全新|新一代|新版|模型|新|大|旗舰|推理|编程|\s|[「“:：-]){0,12}$/i
const afterName =
  /^\s*(?:模型|大模型|新模型|今日|正式|现已|已|全球|全新|\s){0,10}(?:发布|推出|上线|亮相|登场|开源|问世|(?:is |has |has been )?(?:released|launched|rolling out|now available|here|out(?: now)?)\b)/i
const otherSubject =
  /^\s*(?:的|版)?\s*(?:API|功能|支持|工具|应用|配套|指南|使用|版|上线至|上线到|登陆|for\b|in\b|on\b|support\b|tools?\b|features?\b|app\b)/i
const comparison =
  /(?:基于|对标|超越|超过|支持|兼容|媲美|击败|优于|beats?|supports?|powered by|outperforms?|compared to|better than)\s*$/i

function launchName(text: string, source: string) {
  const verb = launch.exec(text)
  if (!verb || speculation.test(text) || productUpdate.test(text)) return ''
  const model = namedModel.exec(text)
  if (model) {
    const name = model[0]
    if (
      /^(?:opus|sonnet|haiku)/i.test(name) &&
      !/^(?:x-)?(?:anthropicai|anthropic|claudeai|claude)$/.test(source) &&
      !/anthropic|claude|克劳德/i.test(text)
    )
      return ''
    const before = text.slice(0, model.index)
    const after = text.slice(model.index + name.length)
    // The release verb must refer to this model, not a feature built on it.
    if (
      otherSubject.test(after) ||
      comparison.test(before) ||
      /(?:发布|推出|上线)(?:了|全新|新|\s)*(?:功能|工具|服务|应用|周年|一周年|更新|指南|插件|接口|报告)/.test(
        after
      )
    )
      return ''
    const direct =
      verb.index < model.index &&
      /^\s+(?:the |our |new |latest |model )*$/i.test(before.slice(verb.index + verb[0].length))
    if (beforeName.test(before) || direct || afterName.test(after)) return name
  }
  // Some launches use a codename instead of a number ("Gemini Helium,
  // our newest model, is rolling out ...").
  const brand = family.exec(text)
  if (
    !brand ||
    Math.abs(brand.index - verb.index) > 90 ||
    !newModel.test(text.replace(family, '')) ||
    comparison.test(text.slice(0, brand.index))
  )
    return ''
  const codename = /\b(?:Gemini|Claude|DeepSeek|GPT|Codex)[ -][A-Z][a-z]+(?=,\s*(?:our|the|a) )/.exec(text)
  return model?.[0] || codename?.[0] || brand[0]
}

// Headlines participate in both the daily and weekly selection. Reuse their
// classification across editions, including negative results.
const headlines = new WeakMap<Story, Pick<Story, 'source' | 'title' | 'summary'> & { event: string }>()
export function briefEvent(s: Story) {
  const last = headlines.get(s)
  const { source, title, summary } = s
  if (last && last.source === source && last.title === title && last.summary === summary) return last.event
  const event = classifyHeadline(s)
  headlines.set(s, { source, title, summary, event })
  return event
}
function classifyHeadline(s: Story) {
  if (tentativeReport(s)) return ''
  const clean = (t: string) =>
    t
      .slice(0, 360)
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[‐‑–]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
  const title = clean(s.title)
  const post = s.source.startsWith('x-') ? clean(s.summary) || title : title
  if (s.source === 'x-thsottiaux' && resetNotice(post)) return 'Tibo'
  // An announcement can be followed by pricing, integration or rollout
  // details. Check the leading claim separately from those details.
  const first = post.split(/[,，。；！!;]|\.\s/, 1)[0]
  if (speculation.test(first) || productUpdate.test(first)) return ''
  const headline = launchName(first, s.source) || (first === post ? '' : launchName(post, s.source))
  if (headline || !firstParty.has(s.source) || speculation.test(title) || productUpdate.test(title))
    return headline
  // Some release pages have just the model name as their headline.
  return namedModel.test(title) && title.length <= 45 ? launchName(clean(s.summary), s.source) : ''
}

export const briefPriority = (s: Story) => !!briefEvent(s)

// Prefer a primary announcement over reprints. Only fold a generic "new
// model" headline into a named release in the same short news cycle.
export function splitBrief<T>(rows: T[], get: (row: T) => Story, skip?: (row: T) => boolean) {
  const rest: T[] = []
  const hits = []
  for (const row of rows) {
    const story = get(row)
    const name = skip?.(row) ? '' : briefEvent(story)
    if (!name) {
      rest.push(row)
      continue
    }
    const key =
      name === 'Tibo'
        ? story.event
        : name
            .toLowerCase()
            .replace(/[ -]/g, '')
            .replace(/^(opus|sonnet|haiku)/, 'claude$1')
    const primary = isCompanyX(story.source) || firstParty.has(story.source)
    const generic = /^(?:gemini|deepseek|claude|codex|gpt)$/.test(key)
    hits.push({ row, key, generic, primary, at: story.published })
  }
  hits.sort(
    (a, b) => Number(a.generic) - Number(b.generic) || Number(b.primary) - Number(a.primary) || b.at - a.at
  )
  const distinct: typeof hits = []
  for (const hit of hits) {
    if (
      distinct.some((other) =>
        hit.generic
          ? other.key.startsWith(hit.key) && Math.abs(other.at - hit.at) <= 3 * 3600000
          : other.key === hit.key
      )
    )
      continue
    distinct.push(hit)
  }
  return { priority: distinct.sort((a, b) => b.at - a.at).map((hit) => hit.row), rest }
}

export function priorityLead(s: Cluster, allowed: (r: Story) => boolean) {
  if (!s.related.length) return s
  if (allowed(s) && briefPriority(s)) return s
  const match = s.related.find((r) => allowed(r) && briefPriority(r))
  if (!match) return s
  const { related, ...lead } = s
  return { ...match, related: [lead, ...related.filter((r) => r.id !== match.id)] }
}
