import type { Source, Story } from './model'

export type Product = 'Codex' | 'Gemini' | 'DeepSeek' | 'Claude'
export type Follow = { handle: string; name: string; product?: Product; role?: 'company' | 'person' }

// Identity is tied to the canonical X handle, never the display name or a keyword in a story.
export const follows: Follow[] = [
  { handle: 'OpenAIDevs', name: 'Codex', product: 'Codex' },
  { handle: 'GeminiApp', name: 'Gemini', product: 'Gemini' },
  { handle: 'deepseek_ai', name: 'DeepSeek', product: 'DeepSeek' },
  { handle: 'claudeai', name: 'Claude', product: 'Claude' },
  { handle: 'thsottiaux', name: 'Tibo', role: 'person' },
  { handle: 'AnatoliKopadze', name: 'Anatoli Kopadze' },
  { handle: 'sama', name: 'Sam Altman', role: 'person' },
  { handle: 'bcherny', name: 'Boris Cherny', role: 'person' },
  { handle: 'OfficialLoganK', name: 'Logan Kilpatrick', role: 'person' },
  { handle: 'karpathy', name: 'Andrej Karpathy', role: 'person' },
  { handle: 'OpenAI', name: 'OpenAI', role: 'company' },
  { handle: 'AnthropicAI', name: 'Anthropic', role: 'company' },
  { handle: 'GoogleDeepMind', name: 'Google DeepMind', role: 'company' },
  { handle: 'cognition', name: 'Windsurf / Devin', role: 'company' },
  { handle: 'cline', name: 'Cline', role: 'company' },
  { handle: 'Replit', name: 'Replit', role: 'company' },
  { handle: 'github', name: 'GitHub', role: 'company' },
  { handle: 'grok', name: 'Grok', role: 'company' },
  { handle: 'Kimi_Moonshot', name: 'Kimi', role: 'company' },
  { handle: 'Zai_org', name: 'GLM · Z.ai', role: 'company' },
  { handle: 'Alibaba_Qwen', name: 'Qwen', role: 'company' },
  { handle: 'MiniMax__AI', name: 'MiniMax', role: 'company' },
  { handle: 'MistralAI', name: 'Mistral', role: 'company' },
  { handle: 'LangChain', name: 'LangChain', role: 'company' },
  { handle: 'vercel', name: 'Vercel', role: 'company' },
  { handle: 'figma', name: 'Figma', role: 'company' },
  { handle: 'runwayml', name: 'Runway', role: 'company' },
  { handle: 'midjourney', name: 'Midjourney', role: 'company' }
]
// Recognized public profiles can be subscribed locally without changing the default subscriptions.
export const optionalProfiles: Follow[] = [
  { handle: '_mohansolo', name: 'Varun Mohan', role: 'person' },
  { handle: 'kevinhou22', name: 'Kevin Hou', role: 'person' },
  { handle: 'RohanPhadte', name: 'Rohan Phadte', role: 'person' },
  { handle: 'embirico', name: 'Alexander Embiricos', role: 'person' },
  { handle: 'mntruell', name: 'Michael Truell', role: 'person' },
  { handle: 'lydiahallie', name: 'Lydia Hallie', role: 'person' }
]
// Keep the persisted subscription ID (including priority, mute state and past posts)
// when the company changes the handle linked from its official site.
function subscriptionId(a: Follow) {
  return a.handle === 'MiniMax__AI' ? 'x-minimax_ai' : 'x-' + a.handle.toLowerCase()
}
export const xIndex = new Map([...follows, ...optionalProfiles].map((a) => [subscriptionId(a), a]))
export const xHandle = (id: string) => (xIndex.get(id)?.handle || id.slice(2)).toLowerCase()
export const officialX = (id: string) => xIndex.get(id)?.product
export const priorityX = (s: Source) => s.group === 'twitter' && (!!officialX(s.id) || s.xPriority === true)
export const priorityXIds = (sources: Source[]) =>
  new Set(sources.filter((s) => s.enabled && priorityX(s)).map((s) => s.id))
// Personal alert preferences never grant product or company status.
export const isCompanyX = (id: string) => !!officialX(id) || xIndex.get(id)?.role === 'company'
export const isExpertX = (id: string) => xIndex.get(id)?.role === 'person'
export const xDefaults: Source[] = follows.map((a) => ({
  id: subscriptionId(a),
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
    case 'claude-code':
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
