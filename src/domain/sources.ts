import type { Source } from '../shared/model'
import { newChannels } from '../shared/channels'
import { xDefaults } from '../shared/official'
function source(
  id: string,
  name: string,
  url: string,
  lang: 'zh' | 'en',
  group: Source['group'] = 'media',
  filter = false
): Source {
  return { id, name, url, lang, group, filter, enabled: true }
}
export const geekIndex = source(
  'geek',
  '极客公园（Google 新闻收录）',
  'https://news.google.com/rss/search?q=site%3Awww.geekpark.net%2Fnews%2F&hl=zh-CN&gl=CN&ceid=CN%3Azh-Hans',
  'zh',
  'media',
  true
)
export const leiphoneIndex = source(
  'leiphone',
  '雷峰网（Google 新闻收录）',
  'https://news.google.com/rss/search?q=site%3Awww.leiphone.com&hl=zh-CN&gl=CN&ceid=CN%3Azh-Hans',
  'zh',
  'media',
  true
)
export const builtins: Source[] = [
  ...xDefaults,
  ...newChannels,
  source(
    'codex',
    'Codex 更新日志',
    'https://developers.openai.com/codex/changelog/rss.xml',
    'en',
    'official'
  ),
  source(
    'gemini',
    'Google Gemini',
    'https://blog.google/innovation-and-ai/products/gemini-app/rss/',
    'en',
    'official'
  ),
  source('claude', 'Claude 更新日志', 'https://claude.com/changelog', 'en', 'official'),
  source('aihot', 'AIHOT', 'https://aihot.news/feed.xml', 'zh'),
  source('aitobox', 'AIToBox 周刊', 'https://newsweekly.aitobox.com/rss.xml', 'zh'),
  source('hex2077', '何夕 2077', 'https://hex2077.dev/rss-zh-CN.xml', 'zh'),
  source('qbit', '量子位', 'https://www.qbitai.com/feed/', 'zh'),
  source('aibase', 'AIbase', 'https://www.aibase.com/zh/news', 'zh'),
  source('deepseek', 'DeepSeek', 'https://api-docs.deepseek.com/zh-cn/updates/', 'zh', 'official'),
  source('anthropic', 'Anthropic', 'https://www.anthropic.com/news', 'en', 'official'),
  source('ithome', 'IT之家', 'https://www.ithome.com/rss/', 'zh', 'media', true),
  source('geek', '极客公园', 'https://www.geekpark.net/rss', 'zh', 'media', true),
  source('ifanr', '爱范儿', 'https://www.ifanr.com/feed', 'zh', 'media', true),
  source('infoq', 'InfoQ 中文', 'https://www.infoq.cn/feed', 'zh', 'media', true),
  source('kr', '36氪', 'https://www.36kr.com/feed', 'zh', 'media', true),
  source('solidot', 'Solidot', 'https://www.solidot.org/index.rss', 'zh', 'media', true),
  source('tmt', '钛媒体', 'https://www.tmtpost.com/rss.xml', 'zh', 'media', true),
  source('leiphone', '雷峰网', 'https://www.leiphone.com/feed', 'zh', 'media', true),
  source('openai', 'OpenAI', 'https://openai.com/news/rss.xml', 'en', 'official'),
  source('deepmind', 'Google DeepMind', 'https://deepmind.google/blog/rss.xml', 'en', 'official'),
  source('google', 'Google AI', 'https://blog.google/innovation-and-ai/technology/ai/rss/', 'en', 'official'),
  source('hf', 'Hugging Face', 'https://huggingface.co/blog/feed.xml', 'en', 'official'),
  source('nvidia', 'NVIDIA', 'https://blogs.nvidia.com/feed/', 'en', 'official', true),
  source('tc', 'TechCrunch', 'https://techcrunch.com/category/artificial-intelligence/feed/', 'en'),
  source('verge', 'The Verge', 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', 'en'),
  source('mit', 'MIT 科技评论', 'https://www.technologyreview.com/topic/artificial-intelligence/feed', 'en'),
  source('mtp', 'MarkTechPost', 'https://www.marktechpost.com/feed/', 'en')
]
