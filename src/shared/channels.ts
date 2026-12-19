import type { Source } from './model'

// Keep the source classification identical in the desktop renderer, scheduler and exported issue.
const web: [string, string, string, boolean?][] = [
  ['cursor', 'Cursor 更新日志', 'https://cursor.com/changelog/rss.xml'],
  ['devin', 'Windsurf / Devin Desktop', 'https://docs.devin.ai/desktop/changelog/rss.xml'],
  ['cline', 'Cline 博客', 'https://cline.ghost.io/rss/'],
  ['copilot', 'GitHub Copilot 更新日志', 'https://blog.github.com/changelog/feed/'],
  ['claude-code', 'Claude Code 更新日志', 'https://code.claude.com/docs/en/changelog/rss.xml'],
  ['mcp', 'Model Context Protocol', 'https://blog.modelcontextprotocol.io/index.xml'],
  ['langchain', 'LangChain 更新日志', 'https://docs.langchain.com/oss/python/releases/changelog/rss.xml'],
  ['vercel', 'Vercel · Skills 与 Agent', 'https://vercel.com/atom', true],
  ['qwen', 'Qwen 研究', 'https://qwen.ai/research/rss'],
  ['glm', 'GLM 更新日志', 'https://docs.z.ai/release-notes/new-released/rss.xml'],
  ['mistral', 'Mistral', 'https://mistral.ai/news/rss'],
  ['figma', 'Figma · AI 设计', 'https://www.figma.com/release-notes/feed/atom.xml', true],
  ['gdev', 'Google 开发者博客', 'https://developers.googleblog.com/feeds/posts/default/', true],
  ['status-openai', 'OpenAI 服务状态', 'https://status.openai.com/history.rss'],
  ['status-claude', 'Claude 服务状态', 'https://status.claude.com/history.rss']
]
// Reddit retired public RSS on 2026-11-13. Only query these two fixed public
// communities. HN submissions are a partial index, not a full subreddit feed.
export const redditCommunities = new Map([
  ['reddit-llama', 'LocalLLaMA'],
  ['reddit-claude', 'ClaudeAI']
])
const press: [string, string, string, boolean?][] = [
  ['information', 'The Information · AI 商业', 'https://www.theinformation.com/feed', true],
  ['hn', 'Hacker News · AI', 'https://news.ycombinator.com/rss', true],
  ...Array.from(redditCommunities, ([id, community]): [string, string, string] => [
    id,
    'Reddit · ' + community + '（HN 收录）',
    'https://hn.algolia.com/api/v1/search_by_date?query=reddit.com%2Fr%2F' +
      community +
      '%2F&restrictSearchableAttributes=url&tags=story&typoTolerance=false&hitsPerPage=50'
  ])
]
export const isForum = (id: string) => id === 'hn' || id.startsWith('reddit-')
export const releasesWithAnchors = new Set(['devin', 'langchain', 'claude-code', 'glm'])
export const firstParty = new Set([
  'codex',
  'gemini',
  'claude',
  'deepseek',
  'anthropic',
  'openai',
  'deepmind',
  'google',
  'hf',
  'nvidia',
  ...web.map((r) => r[0])
])
export const newChannels: Source[] = [...web, ...press].map(([id, name, url, filter = false]) => ({
  id,
  name,
  url,
  filter,
  lang: 'en',
  group: firstParty.has(id) ? 'official' : 'media',
  enabled: true
}))
