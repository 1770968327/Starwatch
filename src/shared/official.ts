import type { Source, Story } from './model'

export type Product = 'Codex' | 'Gemini' | 'DeepSeek' | 'Claude'
export type Follow = { handle: string; name: string; product?: Product }

// Identity is tied to the canonical X handle, never the display name or a keyword in a story.
export const follows: Follow[] = [
  { handle: 'OpenAIDevs', name: 'Codex', product: 'Codex' },
  { handle: 'GeminiApp', name: 'Gemini', product: 'Gemini' },
  { handle: 'deepseek_ai', name: 'DeepSeek', product: 'DeepSeek' },
  { handle: 'claudeai', name: 'Claude', product: 'Claude' },
  { handle: 'thsottiaux', name: 'Tibo' },
  { handle: 'AnatoliKopadze', name: 'Anatoli Kopadze' }
]
export const xIndex = new Map(follows.map((a) => ['x-' + a.handle.toLowerCase(), a]))
export const officialX = (id: string) => xIndex.get(id)?.product
export const xDefaults: Source[] = follows.map((a) => ({
  id: 'x-' + a.handle.toLowerCase(),
  name: a.name + ' @' + a.handle,
  url: 'https://x.com/' + a.handle.toLowerCase(),
  lang: 'en',
  group: 'twitter',
  enabled: true
}))

export function officialProduct(s: Pick<Story, 'source' | 'title' | 'summary'>): Product | undefined {
  const social = officialX(s.source)
  if (social) return social
  const text = s.title + ' ' + (s.summary || '').slice(0, 230)
  switch (s.source) {
    case 'codex':
      return 'Codex'
    case 'gemini':
      return 'Gemini'
    case 'deepseek':
      return 'DeepSeek'
    case 'claude':
    case 'gh-claude-code':
      return 'Claude'
    case 'openai':
      return /\bcodex\b/i.test(text) ? 'Codex' : undefined
    case 'deepmind':
    case 'google':
      return /\bgemini\b/i.test(text) ? 'Gemini' : undefined
    case 'anthropic':
      return /\bclaude\b|克劳德/i.test(text) ? 'Claude' : undefined
  }
}
