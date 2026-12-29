import { redditCommunities, releasesWithAnchors } from '../shared/channels'
import { geekIndex, leiphoneIndex } from './sources'
import { createHash } from '../rules/crypto'
import { load } from 'cheerio/slim'
import { DAY, HOUR, clip, isChinese, norm, type Story, type Source, type Topic } from '../shared/model'
import { httpLink } from '../rules/http'
import { feedArticle } from './article'
import { patchedEventKey } from './similarity'

export const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 28)
export function canonical(link: string) {
  const cleaned = httpLink(link)
  if (!cleaned) return ''
  const url = new URL(cleaned)
  for (const k of Array.from(url.searchParams.keys()))
    if (/^(?:utm_|fbclid|gclid|mc_cid|mc_eid|spm|rss_)/i.test(k)) url.searchParams.delete(k)
  url.hash = ''
  url.searchParams.sort()
  return url.href
}
export const clean = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
function textOf(html: string, skip?: string) {
  const $ = load(html.slice(0, 65000))
  $('script,style,iframe,noscript,svg,nav,form').remove()
  if (skip) $(skip).remove()
  $('br,p,li,h1,h2,h3,h4,div').append(' ')
  return clean($.root().text())
}
function summary(html: string) {
  return clip(
    textOf(html)
      .replace(/^[（(]本文作者为\s*[^，,()（）]{1,70}[，,]\s*钛媒体经授权发布[)）]\s*/, '')
      .replace(/^文\s*[|｜丨]\s*[^\s，。]{1,25}\s+/, '')
      .replace(
        /(?:#?欢迎关注爱范儿官方微信公众号|点击查看原文|点击阅读原文|本文来自微信公众号|本文来自：|点击这里查看|read more(?:\s*→)?|the post .+ appeared first on|continue reading).*/i,
        ''
      )
      .replace(/^(IT之家\s*\d{1,2}\s*月\s*\d{1,2}\s*日(?:消息|讯)[，,：:]|据悉[，,])/, '')
      .trim(),
    450
  )
}
function extractImage(html: string, link: string) {
  const $ = load(html.slice(0, 36000))
  let pic = ''
  $('img').each((_, node) => {
    if (pic) return
    const img = $(node)
    const raw = img.attr('data-original') || img.attr('data-src') || img.attr('src') || ''
    if (/\.gif|emoji|icon|avatar|tracking|[?&]pixel|headlogo|qr(code)?[_.-]/i.test(raw)) return
    pic = httpLink(raw, link)
  })
  return pic
}
const aiPattern =
  /人工智能|大模型|机器学习|深度学习|算力|具身智能|人形机器人|智能体|神经网络|图像生成|智能眼镜|加速卡|昇腾|智能驾驶|自动驾驶|AI芯片|推理模型|智谱|月之暗面|阶跃星辰|百川智能|阿里千问|通义|豆包|硅基流动|文心一言|文心大模型|阿里云百炼|寒武纪|摩尔线程|壁仞|英伟达|(^|[^a-z])(?:ai(?:gc|con|native|ops|pc)?|llms?|mlops|rag|mcp|agent skills?|claude code|cursor|cline|langchain|ag[i]|gpu|tpu|npu|copilot|codex|agents?|llama|kimi|gemma|dall-e)(?=$|[^a-z])|openai|chatgpt|gpt[- ]?\d|deepseek|qwen|deepmind|gemini|claude|anthropic|alphafold|nvidia|nano banana|hugging face|transformer|midjourney|stable diffusion|minimax|grok|perplexity|mistral|seedance|xai|mimo-|multimodal|diffusion model|llm|machine learning|language model|generative ai/i
const tagsConfig: [string, RegExp][] = [
  ['OpenAI', /open\s?ai|chatgpt|\bgpt[- ‑]?\d|codex|sora\b/i],
  ['Google', /谷歌|google|gemini|deepmind|nano banana|alphafold/i],
  ['Anthropic', /anthropic|claude/i],
  ['DeepSeek', /deepseek|深度求索/i],
  ['NVIDIA', /nvidia|英伟达|黄仁勋/i],
  ['阿里千问', /qwen|通义|千问/i],
  ['字节跳动', /字节|bytedance|豆包|seedance/i],
  ['Meta', /\bmeta\b|llama/i],
  ['微软', /微软|microsoft|copilot/i],
  ['苹果', /苹果|apple|iphone|siri\b/i],
  ['华为', /华为|昇腾|huawei/i],
  ['百度', /百度|文心|baidu/i],
  ['腾讯', /腾讯|混元|tencent/i],
  ['Kimi', /kimi|月之暗面/i],
  ['智谱', /智谱|glm[- ]?\d/i],
  ['xAI', /\bxai\b|grok/i],
  ['MiniMax', /minimax/i],
  ['Hugging Face', /hugging ?face/i],
  ['Mistral', /mistral/i],
  ['ChatGPT', /chatgpt/i],
  ['Gemini', /gemini/i],
  ['Claude', /claude/i],
  ['Codex', /codex/i],
  ['AI 编程', /编程|写代码|coding|code agent|软件开发/i],
  ['AI 智能体', /智能体|\bagents?\b|agentic/i],
  ['多模态', /多模态|multimodal|图像生成|视频生成|文生图|生成视频/i],
  ['机器人', /机器人|具身|robotic/i],
  ['芯片', /gpu|tpu|芯片|加速卡|chipmaker/i],
  ['AI 安全', /模型安全|ai安全|ai 安全|ai safety|ai security/i],
  ['开源', /开源|open.source|open.weight|github/i],
  ['融资', /融资|募资|投资|funding|raise[s|d]? \$/i]
]
export function identifyTopic(text: string, src = ''): Topic {
  if (
    /监管|法院|诉讼|安全|隐私|合规|版权|政策|法规|草案|法案|治理|禁令|侵权|诈骗|漏洞|起诉|风险|封禁|privacy|regulat|legislat|government|copyright|safety|security|abuse|lawsuit|senate|attack|crypto|fraud|rights|policy/i.test(
      text
    )
  )
    return '政策安全'
  if (
    /融资|股票|营收|估值|财报|收购|兼并|裁员|上市|离职|入职|人事|投资|市值|亿美[元金]|并购|合并|收入|合资|任命|商业化|成交额|revenues?|valuation|raises? \$|funding|billion|million|merger|launches ipo|acqui[rs]|invest|partners? with/i.test(
      text
    )
  )
    return '商业动态'
  if (
    /算力|显卡|芯片|数据中心|基础设施|处理器|光模块|服务器|gpu|npu|tpu|架构卡|人形机器人|具身智能|智能眼镜|硬件|accelerat(ed computing|or)|infrastructure|datacent|data cent|hardware|chips?\b|robotics|semiconductor/i.test(
      text
    )
  )
    return '算力硬件'
  if (
    /开源|开放权重|github|open.source|open.weights?|open model|apache 2|ollama|llama.cpp|hugging face|open data/i.test(
      text
    )
  )
    return '开源项目'
  if (
    /论文|数[学论]|科学家|猜想|定理|研究|实验|算法|学术|量子|首次证明|评测基准|突破|research|experiment|scientist|biolog|benchmark|proof |theorem|alpha[fF]old|kinome|breakthrough|quantum|paper\b/i.test(
      text
    )
  )
    return '前沿研究'
  if (
    /大模型|推理模型|语言模型|基础模型|模型发布|模型开|多模态模型|claude (opus|sonnet|haiku)|gpt[ ‑-]?\d|gemini.?[1-9]|deepseek[\s-]?v\d|qwen.?[1-9]|llms?|language model|model(s?)\b|frontier|diffusion/i.test(
      text
    )
  )
    return '大模型'
  if (src === 'hf') return '开源项目'
  if (src === 'deepmind') return '前沿研究'
  return '产品应用'
}
export function classify(title: string, desc: string, source: Source) {
  const titleNorm = norm(title),
    material = titleNorm + ' ' + norm(desc.slice(0, 145))
  const tags = tagsConfig.filter(([, r]) => r.test(titleNorm)).map(([k]) => k)
  if (!tags.length)
    tags.push(
      ...tagsConfig
        .filter(([, r]) => r.test(material))
        .map(([k]) => k)
        .slice(0, 3)
    )
  const product = ({ codex: 'Codex', gemini: 'Gemini', claude: 'Claude' } as Record<string, string>)[
    source.id
  ]
  if (product && !tags.includes(product)) tags.unshift(product)
  if (['openai', 'codex'].includes(source.id) && !tags.includes('OpenAI')) tags.unshift('OpenAI')
  if (['anthropic', 'claude'].includes(source.id) && !tags.includes('Anthropic')) tags.unshift('Anthropic')
  if (source.id === 'deepseek' && !tags.includes('DeepSeek')) tags.unshift('DeepSeek')
  if (['deepmind', 'google', 'gemini'].includes(source.id) && !tags.includes('Google')) tags.unshift('Google')
  if (source.id === 'hf' && !tags.includes('Hugging Face')) tags.unshift('Hugging Face')
  if (source.id === 'nvidia' && !tags.includes('NVIDIA')) tags.unshift('NVIDIA')
  const topic = identifyTopic(titleNorm, source.id)
  const official = source.group === 'official',
    reasons: string[] = []
  let score = official ? 70 : source.group === 'custom' ? 52 : 59
  if (official) reasons.push('官方来源')
  if (
    tags.some((tag) =>
      [
        'OpenAI',
        'Google',
        'NVIDIA',
        'DeepSeek',
        'Anthropic',
        '阿里千问',
        '字节跳动',
        'Meta',
        '苹果',
        '智谱',
        '微软',
        'Kimi',
        'MiniMax',
        '华为',
        'xAI',
        'Mistral'
      ].includes(tag)
    )
  ) {
    score += 9
    reasons.push('主要厂商')
  }
  if (
    /正式(?:发布|上线|推出|开放)|发布|首发|推出|上线|开源|降价|涨价|launch|introduc|unveils?|releases?|debuts?|open.sourc|rolls out|general availability/.test(
      titleNorm
    )
  ) {
    score += 12
    reasons.push('产品或技术更新')
  }
  if (
    /里程碑|首次|重大|突破|证明|攻克|并购|收购|融资|法案|新规|全面开放|停用|下线|亿美[元金]|breakthrough|milestone|new flagship|acquires?|raises? \$|billion|discontinues?|deprecat/.test(
      material
    )
  ) {
    score += 10
    reasons.push('关键进展')
  }
  if (topic === '大模型' || topic === '前沿研究' || topic === '开源项目') {
    score += 5
    reasons.push('技术进展')
  }
  if (/gpt[- ]?\d|claude (opus|sonnet)|gemini[ -]?\d|deepseek[- ]?v\d|qwen[ -]?\d/.test(titleNorm)) score += 5
  if (/曝光|网传|据传|传闻|有望|或将|可能|rumou?r|reportedly|might |may have|leaked|alleged/i.test(title)) {
    score = Math.min(score - 10, 76)
    reasons.push('消息尚待确认')
  }
  if (
    /早报|晚报|早知道|日报|周报|抢先实测|教程|手把手|how to |tutorial|盘点|指南|大会报名|转发|报名|抽奖|直播预告|限时|实测|专访/.test(
      titleNorm
    )
  ) {
    score -= 11
    reasons.push('解读或综述')
  }
  if (!reasons.length) reasons.push('行业资讯')
  if (
    /早报|晚报|早知道|日报|周报|抢先实测|教程|手把手|how to |tutorial|盘点|指南|大会报名|转发|报名|抽奖|直播预告|限时|实测|专访/.test(
      titleNorm
    )
  )
    score = Math.min(score, 68)
  if (/@meet|；.{2,}；|议程|大会闭幕|经济工作|论坛举办/i.test(title)) score = Math.min(score, 62)
  return { score: Math.min(98, Math.max(20, score)), tags: tags.slice(0, 6), topic, reasons }
}
export function publisherOf(summary: string, supplied = '') {
  const byline = summary.match(
    /^(?:本文(?:来自|转载自)(?:微信公众号)?|转载自|文章来源|内容来源|稿件来源|来源|出品方?|文\s*[|｜])\s*[:：]?\s*[「“【]?([^【】「」”。，,|｜\s:：]{2,35})/
  )?.[1]
  const name = clean(supplied || byline || '')
    .replace(/^(?:微信公众号|公众号)[:：\s]*/, '')
    .replace(/[。】」”]$/, '')
  return name && name.length <= 64 && !/(https?:|\.com\/|@|^[0-9]+$|[<>])/i.test(name) ? name : undefined
}

export function eventKey(title: string) {
  return patchedEventKey(title, baseEventKey(title))
}
function baseEventKey(title: string) {
  const t = norm(title)
  if (!/早报|早知道|周报|；.*；|测评|实测|对比|辟谣|争议|回应|否认/.test(t)) {
    const landmark = t.match(
      /(?:黎曼猜想|riemann hypothesis|alphafold kinome|synthid detector|π与e代数独立|p与np问题)/
    )
    if (landmark) return 'discovery:' + landmark[0].replace('riemann hypothesis', '黎曼猜想')
  }
  const version = t.match(
    /(?:gpt-?\s?\d{1,2}(?:\.\d+)?(?:\s?[-]?(?:mini|pro|turbo|nano|codex))?|claude[- ]?(?:opus|sonnet|haiku)[- ]?\d+(?:\.\d+)?|gemini[- ]?\d+(?:\.\d+)?(?:[- ]?(?:flash|pro|ultra))?|deepseek[- ]?v\d+(?:\.\d+)?(?:[- ]?(?:pro|flash))?|qwen[- ]?\d+(?:\.\d+)?(?:[- ]?\d+b)?|nano banana ?\d+)/i
  )?.[0]
  if (
    version &&
    /发布|问世|上线|开源|首发|来了|推出|登场|introduc|unveil|launch|releases?|announc|debuts?|available now|now available/.test(
      t
    ) &&
    !/早报|早知道|周报|;.*;|测评|实测|对比|体验|传闻|否认|辟谣|不会|未发布|尚未|猜测|预计|有望|或将|直击|supports?|支持|课程|如何|not yet|rumou?r|reportedly/.test(
      t
    )
  )
    return 'release:' + version.replace(/[\s-]/g, '')
  return (
    'title:' +
    hash(t.replace(/^(?:刚刚|快讯|重磅|独家)[，:!！|｜丨 ]+/, '').replace(/[\s\p{P}\p{S}]+/gu, '') || title)
  )
}
function listing(source: Source, html: string) {
  const $ = load(html)
  const articles: string[] = []
  const wrap = (s: string) => '<![CDATA[' + s.replace(/\]\]>/g, '] ] >') + ']]>'
  const emit = (title: string, link: string, when: string, desc: string, img = '') => {
    const ts = Date.parse(when)
    if (!title || !link || !Number.isFinite(ts)) return
    articles.push(
      '<item><title>' +
        wrap(title) +
        '</title><link>' +
        wrap(link) +
        '</link><pubDate>' +
        new Date(ts).toUTCString() +
        '</pubDate><description>' +
        wrap(desc) +
        '</description><image>' +
        wrap(img) +
        '</image></item>'
    )
  }
  if (source.id === 'aibase') {
    const dates = new Map<string, string>()
    const script = html.replace(/\\"/g, '"')
    for (const record of script.split('{"Id":').slice(1, 80)) {
      const id = record.match(/^\d+/)?.[0],
        date = record.match(/"addtime":"(\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d)"/)?.[1]
      if (id && date) dates.set(id, date.replace(' ', 'T') + '+08:00')
    }
    $('a[href^="/news/"]').each((_, el) => {
      const row = $(el),
        link = row.attr('href') || '',
        id = link.split('/').pop()!
      emit(
        row.find('h3').text().trim(),
        link,
        dates.get(id) || '',
        row.find('div.line-clamp-2').first().text(),
        row.find('img').attr('src')
      )
    })
  } else if (source.id === 'anthropic') {
    $('time').each((_, el) => {
      const row = $(el).parent().parent(),
        title = row.find('h2,h3').first()
      const link = title.closest('a').attr('href')
      if (link)
        emit(
          title.text(),
          link,
          $(el).text().trim() + ' 00:00:00 GMT',
          row.find('p').first().text(),
          row.find('img').first().attr('src')
        )
    })
  } else if (source.id === 'claude') {
    $('article[data-post]').each((_, el) => {
      const row = $(el)
      const a = row.find('h2 a[href^="/changelog/"],h3 a[href^="/changelog/"]').first()
      const date = row
        .find('time,span')
        .toArray()
        .map((n) => clean($(n).text()))
        .find((v) => /^[a-z]{3,9} \d{1,2}, \d{4}$/i.test(v))
      const link = a.attr('href')
      if (date && link && /^\/changelog\/[a-z0-9-]+\/?$/i.test(link))
        emit(clean(a.text()), link, date + ' 00:00:00 GMT', row.find('p').first().text())
    })
  } else if (source.id === 'deepseek') {
    $('article h2').each((_, el) => {
      const head = $(el),
        date = head.text().match(/\d{4}-\d\d-\d\d/)?.[0]
      const sections = head.nextUntil('h2')
      if (date)
        emit(
          'DeepSeek · ' + clean(sections.filter('h3').first().text()),
          source.url + '#' + encodeURIComponent(head.attr('id') || date),
          date + 'T00:00:00+08:00',
          sections.filter('p').first().text()
        )
    })
  }
  if (!articles.length) throw Error('未读取到新闻目录，页面结构可能有变更')
  return '<rss version="2.0"><channel>' + articles.join('') + '</channel></rss>'
}
// GitHub Atom contains releases from several packages, including preview and rolling builds.
function releaseTitle(source: Source, url: string, raw: string) {
  const base = source.url.replace(/\/releases\.atom$/i, '/releases/tag/')
  if (!url.toLowerCase().startsWith(base.toLowerCase())) return ''
  let tag: string
  try {
    tag = clean(decodeURIComponent(url.slice(base.length)))
  } catch {
    return ''
  }
  const preview =
    /(?:^|[^a-z])(?:alpha|beta|canary|nightly|preview|rc|dev|snapshot|pre(?:-?release)?|insiders?|[ab](?=\d))(?![a-z])|预览版|测试版|候选版/i
  const version = tag.match(/\d+(?:\.\d+)+/)?.[0]
  if (!version || preview.test(tag) || preview.test(raw.split(/[:：—]/, 1)[0])) return ''
  const label = raw
    .replace(/^release\s+/i, '')
    .replace(/\brelease (?=v?\d)/i, '')
    .trim()
  const detail = label.toLowerCase().startsWith(source.name.toLowerCase())
    ? label.slice(source.name.length).trim()
    : label
  return clip(
    clean(
      source.name + ' ' + (detail.includes(version) ? detail : [tag, detail].filter(Boolean).join(' · '))
    ),
    230
  )
}

function releaseSummary(html: string) {
  return clip(
    textOf(html, 'table,pre')
      .replace(/^Changelog Full Changelog:\s*/i, '版本差异 · ')
      .replace(/^Downloads?\b.*?Release Notes\s+/i, '')
      .replace(/^(?:What['’]s changed|Highlights)\s+/i, '')
      .replace(/ by @[\w-]+ in (?:https:\/\/github\.com\/\S+|#\d+)/gi, '')
      .replace(/\s*\((?:#[\d, #]+|[0-9a-f]{7,40})\)/gi, '')
      .replace(/(?:Full Changelog|New Contributors)\s*:?.*$/i, '')
      .trim(),
    450
  )
}

// The official changelog contains Markdown product entries and HTML CLI releases.
// Their URLs point to anchors on a single long page. Keep each item's own text.
function codexNotes(markup: string, title: string) {
  const plain = /^\s*</.test(markup)
    ? feedArticle(markup)
    : markup
        .replace(/!\[[^\]\n]*\]\([^\n)]*\)/g, '')
        .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*|`/g, '')
        .replace(/\n {2,}(?=\S)/g, ' ')
  const rows = plain.split(/\n+/).map(clean).filter(Boolean)
  if (rows[0] === title) rows.shift()
  return clip(rows.join('\n'), 60000)
}

function redditIndex(raw: string, source: Source, community: string, now: number): Story[] {
  let hits: unknown
  try {
    hits = JSON.parse(raw)?.hits
  } catch {
    throw Error('HN 未返回可读取的收录记录')
  }
  if (!Array.isArray(hits)) throw Error('HN 未返回可读取的收录记录')
  const items = new Map<string, Story>()
  for (const hit of hits.slice(0, 50)) {
    if (typeof hit?.url !== 'string' || typeof hit.title !== 'string' || typeof hit.created_at !== 'string')
      continue
    // Search can return another community, an external website or a comment.
    const match =
      /^https:\/\/(?:www\.)?reddit\.com\/r\/(\w+)\/(comments\/[a-z0-9]+(?:\/[\w-]+)?|s\/[a-z0-9]+)\/?(?:[?#].*)?$/i.exec(
        hit.url
      )
    if (match?.[1].toLowerCase() !== community.toLowerCase()) continue
    const published = Date.parse(hit.created_at)
    if (!Number.isFinite(published) || published > now + 60000 || published < now - 45 * DAY) continue
    const title = clip(clean(hit.title), 230)
    const key = match[2].split('/').slice(0, 2).join('/')
    const url = 'https://www.reddit.com/r/' + community + '/' + match[2] + (key.startsWith('s/') ? '' : '/')
    if (title.length < 2 || items.has(key)) continue
    items.set(key, {
      id: hash(url),
      source: source.id,
      sourceName: source.name,
      url,
      title,
      // HN exposes submission time only. The UI labels this as collection time
      // and alertStamp excludes it from breaking news.
      published,
      precision: 'unknown',
      lang: isChinese(title) ? 'zh' : source.lang,
      summary: '',
      readAt: 0,
      savedAt: 0,
      event: eventKey(title),
      ...classify(title, '', source)
    })
  }
  if (!items.size) throw Error('HN 近 45 天未收录该版块的可读帖子')
  return Array.from(items.values()).sort((a, b) => b.published - a.published)
}

export function channelAddress(url: URL) {
  const tg = /^\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,31})\/?$/.exec(url.pathname)
  if (url.hostname === 't.me' && tg && !url.search) {
    url.pathname = '/s/' + tg[1].toLowerCase()
    return 'Telegram · ' + tg[1]
  }
  const sky = /^\/profile\/([a-z0-9.:-]+)(?:\/rss)?\/?$/i.exec(url.pathname)
  if (url.hostname === 'bsky.app' && sky && !url.search) {
    url.pathname = '/profile/' + sky[1] + '/rss'
    return 'Bluesky · ' + sky[1]
  }
  return ''
}
function telegram(html: string, source: Source, channel: string, now: number) {
  const $ = load(html)
  const posts = new Map<string, Story>()
  let found = false
  for (const el of $('.tgme_widget_message[data-post]').slice(-40).toArray()) {
    const node = $(el)
    const path = node.attr('data-post') || ''
    const match = /^([\w]+)\/(\d+)$/.exec(path)
    if (!match || match[1].toLowerCase() !== channel.toLowerCase()) continue
    const text = clip(textOf(node.find('.tgme_widget_message_text').last().html() || ''), 3200)
    const published = Date.parse(node.find('time[datetime]').last().attr('datetime') || '')
    if (!text || !Number.isFinite(published) || published > now + 60000) continue
    found = true
    if (published < now - 45 * DAY || (source.filter && !aiPattern.test(text))) continue
    const url = 'https://t.me/' + channel.toLowerCase() + '/' + match[2]
    const title = clip(text, 100)
    posts.set(url, {
      id: hash(url),
      source: source.id,
      sourceName: source.name,
      title,
      summary: text,
      url,
      published,
      lang: isChinese(text) ? 'zh' : 'en',
      event: eventKey(title),
      readAt: 0,
      savedAt: 0,
      ...classify(title, text, source)
    })
  }
  if (!found) throw Error('没有读到该 Telegram 公开频道的文字消息')
  return [...posts.values()].sort((a, b) => b.published - a.published)
}
export function parseFeed(xml: string, source: Source, now = Date.now()): Story[] {
  const channel = source.group === 'custom' && /^https:\/\/t\.me\/s\/(\w+)$/i.exec(source.url)
  if (channel) return telegram(xml, source, channel[1], now)
  const bluesky =
    source.group === 'custom' && /^https:\/\/bsky\.app\/profile\/[\w.:-]+\/rss$/i.test(source.url)
  const community = redditCommunities.get(source.id)
  if (community && source.group === 'media') return redditIndex(xml, source, community, now)
  const indexedSite =
    source.id === geekIndex.id && source.url === geekIndex.url
      ? { label: '极客公园', host: /^https?:\/\/(?:www\.)?geekpark\.net\/?$/i }
      : source.id === leiphoneIndex.id && source.url === leiphoneIndex.url
        ? { label: '雷峰网', host: /^https?:\/\/(?:www\.)?leiphone\.com\/?$/i }
        : undefined
  const release = source.group === 'github'
  const codex = source.id === 'codex'
  if (['aibase', 'deepseek', 'anthropic', 'claude'].includes(source.id)) xml = listing(source, xml)
  const isFeed = /<(?:rss|feed|rdf:rdf)(?:\s|>)/i.test(xml.slice(0, 1300))
  if (!isFeed || /<!DOCTYPE|<!ENTITY/i.test(xml.slice(0, 1400))) throw Error('订阅地址未返回 RSS 或 Atom')
  const $ = load(xml, { xml: { decodeEntities: true } })
  const rows = $('item,entry').slice(0, 110)
  if (!rows.length) throw Error('订阅源没有可读条目')
  let valid = 0
  const result = new Map<string, Story>()
  rows.each((_, el) => {
    const row = $(el)
    const get = (tag: string) => row.children(tag).first().text().trim()
    const href = row
      .children('link')
      .filter((_, n) => !$(n).attr('rel') || $(n).attr('rel') === 'alternate')
      .first()
    // A forum entry must never overwrite the publisher's story at the submitted URL.
    const discussion = source.id === 'hn' ? get('comments') : ''
    if (source.id === 'hn' && !/^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/.test(discussion)) return
    const rawUrl = httpLink(
      discussion || href.attr('href') || href.text().trim() || get('guid') || get('id'),
      source.url
    )
    const versioned = releasesWithAnchors.has(source.id)
    const url = source.id === 'deepseek' || codex || versioned ? rawUrl : canonical(rawUrl)
    if (
      codex &&
      !/^https:\/\/(?:developers\.openai\.com\/codex|learn\.chatgpt\.com\/docs)\/changelog\/?#[a-z0-9._-]+$/i.test(
        url
      )
    )
      return
    let title = clip(textOf(get('title')), 230)
    if (bluesky) {
      if (!/^https:\/\/bsky\.app\/profile\/[\w.:-]+\/post\/[\w-]+$/.test(url)) return
      if (!title) title = clip(textOf(get('description')), 100)
    }
    if (indexedSite) {
      const publisher = row.children('source').first().attr('url') || ''
      if (
        !indexedSite.host.test(publisher) ||
        get('source') !== indexedSite.label ||
        !/^https:\/\/news\.google\.com\/rss\/articles\/[\w-]+(?:\?oc=\d+)?$/.test(url) ||
        !Number.isFinite(Date.parse(get('pubDate')))
      )
        return
      title = title.replace(/\s*-\s*(?:极客公园|雷峰网)$/, '')
    }
    if (!url || title.length < 2 || result.has(url)) return
    valid++
    if (release) {
      title = releaseTitle(source, url, title)
      if (!title) return
    }
    const originalDate = get('published') || get('pubDate')
    const rawDate = originalDate || get('updated') || get('dc\\:date') || get('date')
    let published = Date.parse(rawDate)
    // Atom's updated timestamp can reflect edits to old notes. Never raise breaking alerts on it.
    const precision: Story['precision'] =
      !Number.isFinite(published) || (release && !originalDate)
        ? 'unknown'
        : codex ||
            source.id === 'claude' ||
            source.id === 'anthropic' ||
            source.id === 'deepseek' ||
            /^\d{4}-\d\d-\d\d$/.test(rawDate)
          ? 'day'
          : undefined
    if (!Number.isFinite(published)) published = now
    if (published > now + 6 * HOUR || published < now - 45 * DAY) return
    if (published > now) published = now
    const desc = indexedSite ? '' : get('description') || get('summary')
    const full = indexedSite ? '' : get('content\\:encoded') || get('content')
    let body = release ? releaseSummary(full || desc) || summary(desc) : summary(desc)
    if (!release && body.length < 50 && full) {
      const longer = summary(full)
      if (longer.length > body.length) body = longer
    }
    if (source.id === 'hn') body = ''
    if (source.id === 'copilot' && !/copilot|coding agent|agent skills|\bmcp\b/i.test(title + ' ' + body))
      return
    if (versioned) title = source.name.replace(/\s*更新日志$/, '') + ' · ' + title
    let notes = ''
    if (codex) {
      notes = codexNotes(full, title)
      if (!/\bcodex\b/i.test(title + ' ' + notes) && !/\/codex\/features\//.test(full)) return
      if (/^codex cli release:/i.test(title) && /^changelog\s+full changelog:\s*\S+$/i.test(clean(notes)))
        return
      if (/^(codex app|chatgpt for \w+)$/i.test(title))
        title += ' · ' + new Date(published).toISOString().slice(0, 10)
      body = clip(clean(notes), 450)
    }
    if (body === title) body = ''
    if (source.filter && !aiPattern.test(title) && !aiPattern.test(body.slice(0, 55))) return
    const promotionalTitle =
      /(?:优惠券|领券|限时优惠|有奖征集|邀您参加|点击报名|活动预告|购票通道|早鸟票|特价促销|报名开启|优惠码|sponsored content)/i.test(
        title
      )
    if (
      source.id === 'openai' &&
      /^(?:additional privacy|privacy policy|terms of |usage policies for|honoring |investing in san francisco)/i.test(
        title
      )
    )
      return
    const media = row
      .children('media\\:content,media\\:thumbnail,enclosure,image')
      .filter((_, n) => !/^video|audio/i.test($(n).attr('type') || ''))
      .first()
    const pic = release
      ? ''
      : httpLink(media.attr('url') || media.find('url').text() || media.text(), url) ||
        extractImage(desc || full, url) ||
        extractImage(full, url)
    const extra = classify(title, body, source)
    const publisher =
      source.group === 'media' || source.group === 'custom'
        ? publisherOf(
            textOf(desc || full).slice(0, 180),
            get('source') ||
              get('dc\\:publisher') ||
              get('publisher') ||
              (source.id === 'aihot' ? get('author').match(/\(([^)]+)\)\s*$/)?.[1] : '')
          )
        : undefined
    const promotion =
      promotionalTitle ||
      row
        .children('category')
        .toArray()
        .some((n) =>
          /^(?:广告|推广|商业合作|厂商供稿|企业稿|赞助|sponsored(?: content)?|press releases?|partner content|advertorial)$/i.test(
            ($(n).attr('term') || $(n).text()).trim()
          )
        ) ||
      /(?:本文(?:为|系).{0,30}(?:供稿|赞助|付费推广|商业合作)|\[(?:sponsored|advertorial)\]|paid partnership|广告声明[:：]本(?:篇|文)由)/i.test(
        (desc + ' ' + full).slice(0, 24000)
      )
    if (release) {
      extra.topic = '开源项目'
      extra.tags = [...new Set(['GitHub', '版本发布', source.name, ...extra.tags])].slice(0, 6)
    }
    const id = hash(url)
    const feedMarkup = full || desc
    // Short newsflashes may be complete even when their web page requires a visitor check.
    const flash = source.id === 'kr' && new URL(url).pathname.startsWith('/newsflashes/')
    const feedText =
      !codex && (flash || feedMarkup.length > 470) && feedMarkup.length < 320000 && source.id !== 'aihot'
        ? feedArticle(feedMarkup)
        : ''
    result.set(url, {
      ...(notes
        ? { feedText: notes }
        : feedText && (flash || feedText.length > body.length + 15)
          ? { feedText }
          : {}),
      id,
      source: source.id,
      sourceName: source.name,
      ...(publisher ? { publisher } : {}),
      ...(promotion ? { promotion: true } : {}),
      lang: isChinese(title) ? 'zh' : source.lang,
      title,
      url,
      published,
      precision,
      image: pic || undefined,
      summary: body,
      readAt: 0,
      savedAt: 0,
      event: versioned ? 'changelog:' + id : release ? 'github:' + id : eventKey(title),
      ...extra
    })
  })
  if (!valid) throw Error('未找到带标题和有效链接的条目')
  return Array.from(result.values())
    .sort((a, b) => b.published - a.published)
    .slice(0, 55)
}
export function articleExcerpt(html: string) {
  const $ = load(html)
  $(
    'script,noscript,style,svg,button,aside,figure,form,footer,header,nav,iframe,.share,.ad,.related,.copyright,blockquote'
  ).remove()
  const meta = clean(
    $('meta[property="og:description"],meta[name="description"]').first().attr('content') || ''
  )
  const paras: string[] = []
  const scope = $(
    'article, .article-content, .entry-content, .post-content, .post_content, .single-content, #paragraph, #content, .post, .article_body, main'
  )
  const nodes = scope.length ? scope.find('p') : $('p')
  nodes.each((_, n) => {
    const part = clean($(n).text())
    if (
      part.length < 14 ||
      /扫码|关注微信公众号|版权声明|本文来自|立即订阅|微信扫描|转载授权|扫码关注|点击查看原文|cookies|newsletter|Advertisement|Sign in|Subscribe to/i.test(
        part
      ) ||
      paras.includes(part)
    )
      return
    if (paras.join('').length < 470 && paras.length < 5) paras.push(part)
  })
  return clip(paras.length ? paras.join('\n\n') : meta, 600)
}
