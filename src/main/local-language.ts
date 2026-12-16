import { clip, isChinese, type Story } from '../shared/model'
import type { NewsStore } from './store'

export type LocalTranslator = (sentences: string[]) => Promise<string[]>

const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
// Translate the surrounding prose while keeping names and product versions.
// Replacing an identifier with an abbreviation works better for Marian than
// surrounding it with markup. A second encoding is available if it drops one.
const names = [
  'OpenAI',
  'Codex',
  'ChatGPT',
  'Daybreak',
  'Skydive',
  'Claude(?: Code)?',
  'Gemini',
  'Anthropic',
  'DeepSeek',
  'Google DeepMind',
  'DeepMind',
  'Hugging Face',
  'GitHub(?: Copilot)?',
  'Llama',
  'Mistral',
  'Grok',
  'Qwen',
  'NVIDIA',
  'Nvidia',
  'Perplexity',
  'Kimi',
  'Cursor',
  'Gemma',
  'Copilot',
  'Midjourney',
  'Sora',
  'Whisper',
  'Apple',
  'Microsoft',
  'Google',
  'Meta',
  'Oracle',
  'Amazon',
  'Siri',
  'PyTorch',
  'TensorFlow',
  'Ollama',
  'LangChain',
  'GPT',
  'o[1-9]',
  '[a-zA-Z]+[a-z][A-Z][a-zA-Z]+'
].join('|')
export const proper = new RegExp(
  String.raw`https?:\/\/[^\s<>()]+|[#@][\w-]+|\b\d{1,2}(?::\d{2})?\s*(?:[aApP][mM])\b(?:\s+[A-Z]{2,4}\b)?|\b(?:` +
    names +
    String.raw`)(?:[- ][KkVv]?\d+(?:\.\d+)*(?:[-.]\w+)*(?:\s(?:Astra|Flash|Pro|Mini|Nano|Max|Ultra|Turbo|Instruct))?)?\b`,
  'g'
)
const markers = ['XYZ', 'ABC', 'DEF', 'UVW', 'KLM', 'PQR', 'JKL', 'RST', 'CDE', 'FGH']
function term(value: string) {
  const m = value.match(/^(\d{1,2}(?::\d{2})?)\s*(am|pm)\b(?:\s+([A-Z]{2,4}))?$/i)
  if (!m) return value
  const am = m[2].toLowerCase() === 'am'
  const period = m[1].startsWith('12') ? (am ? '午夜' : '中午') : am ? '上午' : '下午'
  const time = m[1].includes(':') ? m[1] : m[1] + '点'
  return (m[3] ? m[3] + ' ' : '') + period + time
}

function split(input: string) {
  const lines: string[] = []
  for (const line of input.slice(0, 12000).split(/\n+/)) {
    const text = line.replace(/\s+/g, ' ').trim()
    if (!text) continue
    for (const { segment } of segmenter.segment(text)) {
      let part = segment.trim()
      while (part.length > 320) {
        const space = part.lastIndexOf(' ', 300)
        const end = space >= 150 ? space : 300
        lines.push(part.slice(0, end))
        part = part.slice(end).trimStart()
      }
      if (part) lines.push(part)
    }
  }
  return lines
}

// Pick intact sentences in their original order. The local fallback should
// never manufacture a conclusion or combine unrelated fragments.
function excerpts(lines: string[], title: string) {
  const seen = new Set([title.trim()])
  const keywords = title.toLowerCase().match(/[a-z][\w.-]{3,}/g) || []
  const choices = lines.flatMap((text, index) => {
    if (
      seen.has(text) ||
      text.length < 9 ||
      /^(https?:\/\/|share this|sign up|subscribe|点击阅读|扫码关注|本文作者)/i.test(text)
    )
      return []
    seen.add(text)
    const lower = text.toLowerCase()
    const score =
      (index === 0 ? 6 : 3 / (1 + index)) +
      (text.length >= 24 ? 2 : 0) +
      Number(/\d/.test(text)) +
      Math.min(2, keywords.filter((w) => lower.includes(w)).length)
    return [{ text, index, score }]
  })
  const best = choices
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index)
  let used = 0
  return best
    .filter(({ text }) => {
      if (used && used + text.length > (isChinese(text) ? 260 : 560)) return false
      used += text.length
      return true
    })
    .map((x) => x.text)
}

function prepare(text: string, alternate = false) {
  // With no object or location, "locked in" often describes concentration.
  const normalized = text
    .replace(
      /\b(i|we|you|he|she|they)((?: (?:really|indeed|finally|already|had|have|has)){0,3}) locked in(?=[.!?]?\s*$)/i,
      '$1$2 focused completely'
    )
    .replace(/\blivestream\b/gi, 'live broadcast')
  const words = new Map<string, string>()
  const input = normalized.replace(proper, (word) => {
    if (words.size >= markers.length) return word
    const key = alternate ? 'AI' + String(words.size + 1).padStart(3, '0') : markers[words.size]
    if (text.includes(key)) return word
    words.set(key, term(word))
    return key
  })
  const withoutNames = text.replace(proper, '')
  const needsTranslation =
    /[a-z]{2,}/i.test(withoutNames) &&
    (!isChinese(text) ||
      (withoutNames.match(/[a-z]/gi)?.length || 0) > (text.match(/[\u3400-\u9fff]/g)?.length || 0) * 4)
  const restore = (output: string) => {
    let clean = output.trim()
    if (alternate) clean = clean.replace(/ＡＩ/g, 'AI').replace(/AI\s*(\d{3})/gi, 'AI$1')
    // Reject a translation with a missing, duplicated or changed identifier.
    for (const token of words.keys()) if (clean.split(token).length !== 2) return
    const placeholders = alternate ? /AI\d{3}/g : new RegExp(markers.join('|'), 'g')
    if (clean.match(placeholders)?.some((k) => !words.has(k) && !text.includes(k))) return
    if (!isChinese(clean)) return
    // Do not display changed figures as a reliable translation.
    const numbers = (s: string) =>
      s
        .replace(/(\d),(?=\d{3}\b)/g, '$1')
        .match(/\d+(?:\.\d+)*/g)
        ?.sort()
        .join(' ')
    if (numbers(input) !== numbers(clean)) return
    if (/features?\b/i.test(text)) clean = clean.replace(/新(?:的)?(?:特点|特性)/g, '新功能')
    if (/\binference\b/i.test(text)) clean = clean.replace(/推论/g, '推理')
    if (/\bmodel(s)?\b/i.test(text)) clean = clean.replace(/语言模式/g, '语言模型')
    return clean
      .replace(/([^\d]),\s*/g, '$1，')
      .replace(/,\s*(?!\d)/g, '，')
      .replace(/:(?!\d)\s*/g, '：')
      .replace(/\?/g, '？')
      .replace(/!/g, '！')
      .replace(/\s+([。，、！？])/g, '$1')
      .replace(/([。！？])\s+/g, '$1')
      .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
      .replace(placeholders, (k) => words.get(k) ?? k)
      .replace(/([\u3400-\u9fff])([a-zA-Z])/g, '$1 $2')
      .replace(/([a-zA-Z])([\u3400-\u9fff])/g, '$1 $2')
  }
  return { text, input, needsTranslation, restore, masked: words.size > 0 }
}

export async function localSummary(story: Story, store: NewsStore, translate: LocalTranslator) {
  const post = story.source.startsWith('x-')
  const paragraphs = post
    ? undefined
    : store
        .article(story.id)
        ?.blocks.filter((b) => ['p', 'quote', 'item'].includes(b.type))
        .map((b) => b.text)
        .join('\n')
  const body = post
    ? story.summary || story.title
    : paragraphs || store.excerpt(story.id) || store.feedBody(story.id) || story.summary
  const lines = split(body)
  const short = post && lines.length <= 8 && body.length <= 680
  let parts = short ? lines : post ? excerpts(lines, '') : [story.title, ...excerpts(lines, story.title)]
  if (!parts.length) parts = [story.title]
  const plan = parts.map((s) => prepare(s))
  const translated = parts.slice()
  let pending = plan.flatMap((p, i) => (p.needsTranslation ? [i] : []))
  let incomplete = false
  for (let attempt = 0; attempt < 2 && pending.length; attempt++) {
    const jobs = pending.map((i) => (attempt ? prepare(parts[i], true) : plan[i]))
    const outputs = await translate(jobs.map((p) => p.input))
    if (outputs.length !== jobs.length) throw Error('本地翻译没有返回完整结果，请重试。')
    const retry: number[] = []
    for (let j = 0; j < jobs.length; j++) {
      const restored = jobs[j].restore(outputs[j] || '')
      if (restored) translated[pending[j]] = restored
      else if (!attempt && jobs[j].masked) retry.push(pending[j])
      else incomplete = true
    }
    pending = retry
  }
  const [title, ...more] = translated
  const changed = translated.some((line, i) => line !== parts[i])
  const format = incomplete
    ? 'partial'
    : short
      ? changed
        ? 'post'
        : 'original'
      : changed
        ? 'translated'
        : 'extract'
  const previous = store.story(story.id)
  if (previous?.title !== story.title || previous.summary !== story.summary)
    throw Error('原报道已更新，请重新生成')
  if (previous.translationKind === 'ai' || previous.translationKind === 'codex') return previous
  store.setLanguage(story.id, clip(title, 400), clip(more.join('\n'), 1000), 'local', format)
  return store.story(story.id)!
}
