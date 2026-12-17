import { load, type Cheerio } from 'cheerio/slim'
import type { AnyNode } from 'domhandler'
import type { Article, ArticleBlock, Story } from '../shared/model'
import { httpLink, type request } from '../rules/http'

const dedicated: Record<string, string> = {
  aibase: '.post-content',
  ithome: '#paragraph,.post_content',
  ifanr: 'article.o-single-content__body__content,article.c-article',
  qbit: '.article',
  leiphone: '.lph-article-comView',
  tmt: '._content_mode article, .post_left article',
  infoq: '.ProseMirror, .article-content',
  solidot: '.articleBox .p_mainnew',
  geek: '#article-body',
  kr: '.article-content,.common-width .content, .articleDetailContent, .newsflash-item',
  nvidia: '.nvidia-content,.entry-content',
  mtp: '.td-post-content',
  tc: '.entry-content',
  hf: '.blog-content > .relative.overflow-clip, .blog-content > .prose',
  verge: '.duet--article--article-body-component',
  mit: '[class*="gutenbergContent__content"]',
  openai: 'article > .max-w-container:not(:first-child):not(section),article > div.contents',
  deepmind: 'main#page-content',
  google: 'article .uni-content, .uni-blog-article-content',
  gemini: 'article .uni-content, .uni-blog-article-content',
  claude: 'main article',
  anthropic: 'article [class*="_ContentWrapper"], article [class*="_body"]',
  aitobox: '.md-content__inner',
  hex2077: '.cyber-prose'
}
const clean = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b-\u001f\u200b-\u200f\ufeff]+/g, '')
    .replace(/[\t \u00a0]+/g, ' ')
    .replace(/ *\n\s*/g, '\n')
    .trim()
const bare = (text: string) =>
  clean(text)
    .replace(/[\p{P}\s]/gu, '')
    .toLowerCase()
const gates =
  /access denied|verification required|enable javascript and cookies|captcha verification|just a moment|正在进行安全检测|人机验证|请完成验证|您访问的页面不存在|机器人验证|完成验证后即可继续访问|checking your browser/i
const paywall =
  /登录后(?:即可|可|才能)?(?:阅读|查看)全文|登录(?:查看|阅读)剩余|开通会员(?:后)?(?:可)?(?:阅读|查看)|付费(?:阅读|解锁)|订阅以继续阅读|subscribe to (?:continue|keep) reading|sign in to (?:continue|keep) reading|this article is (?:only )?for (?:subscribers|members)/i
const noise =
  /^(?:点击(?:查看|阅读)原文|扫码关注|扫描二维码|关注公众号|欢迎关注|相关推荐|编辑推荐|推荐阅读|相关阅读|复制链接|分享到|本文为.*原创文章，未经|未经授权不得转载|版权声明|原标题[:：]|本页.*版权|责任编辑[:：]|点击这里.*订阅|advertisement$|read more:?$|share this article|sign up for (?:our|the) newsletter|skip to content|open in app|opens in a new window)/i

export function articleURL(s: Story) {
  const u = new URL(s.url)
  if (
    s.source === 'aibase' &&
    /^(?:www\.)?aibase\.com$/.test(u.hostname) &&
    /^\/news\/\d+\/?$/.test(u.pathname)
  )
    u.pathname = '/zh' + u.pathname
  return u.href
}

function pageText($: ReturnType<typeof load>, node: AnyNode) {
  return clean($(node).text())
}

function structured(html: string, streamedPost = false) {
  const $ = load(html)
  // X sends the public article as a React streaming segment. Only restore segments
  // explicitly inserted by the page, never arbitrary hidden content or nested replies.
  if (streamedPost) {
    for (const match of html.matchAll(
      /\$RS\("(S:[\da-f]+)","P:[\da-f]+"\)|\$RC\("B:[\da-f]+","(S:[\da-f]+)"\)/gi
    )) {
      const segment = match[1] || match[2]
      const part = $('div[hidden][id="' + segment + '"]')
      if (part.find('article .x-article-body, article [data-testid="twitterArticleRichTextView"]').length)
        part.removeAttr('hidden')
    }
  }
  $(
    'script,style,noscript,iframe,object,form,svg,canvas,nav,aside,footer,video,audio,template,dialog,button,input,select,textarea,header,[hidden],[aria-hidden="true"],[role="navigation"],[role="dialog"],[role="button"],[style*="display:none"],[style*="display: none"],.ad,.ad-unit,.ads,.advertisement,.ad-wrap,.share,.share-box,.social-share,.post-share,.article-tags,.tags,.related,.related-articles,.related-news-section,.recommend,.recommendations,.tag-list,.author-info,.article_info,.td-a-rec,.m-a-box,.mtp-mend,.comments,#comments,.table-of-contents,.toc,.copyright,.line_font,.hash-link,.print-only,.post-navigation,.newsletter,.newsletter-signup,.wp-block-techcrunch-newsletter,.duet--article--related-list,.nvidia-sidebar,.wp-block-embed,.post-author,.byline,.timestamp,.subscribe-box'
  ).remove()
  $('br').replaceWith('\n')
  return $
}

function renderedBlocks($: ReturnType<typeof load>, nodes: AnyNode[], base: string, title: string) {
  const blocks: ArticleBlock[] = []
  const images = new Set<string>()
  let clipped = false,
    total = 0
  const headline = bare(title)
  function append(type: ArticleBlock['type'], text: string, src?: string) {
    if (clipped) return
    const value = type === 'code' ? text.trim() : clean(text)
    if (
      type !== 'image' &&
      (!value || noise.test(value) || bare(value) === headline || value === '¶' || value === '#')
    )
      return
    if (value.length + total > 800000 || blocks.length >= 4500) {
      clipped = true
      return
    }
    total += value.length
    const last = blocks[blocks.length - 1]
    if (type !== 'image' && last?.text === value && type !== 'item' && type !== 'code') return
    blocks.push({ type, text: value, ...(src ? { src } : {}) })
  }
  function addImage(node: AnyNode) {
    const el = $(node)
    const raw =
      el.attr('data-original') ||
      el.attr('data-src') ||
      el.attr('data-lazy-src') ||
      el.attr('src') ||
      el.attr('srcset')?.split(/[ ,]/)[0]
    if (
      !raw ||
      /^\d{1,2}$/.test(el.attr('width') || '') ||
      /avatar|emoji|favicon|[/-]icon[-./]|pixel\.|tracking|qr[-_]?code|wechat[-_.]|wechat_qr|qrcode|\.svg(?:$|\?)/i.test(
        raw
      )
    )
      return
    const src = httpLink(raw, base)
    if (!src || !src.startsWith('https://') || images.has(src)) return
    images.add(src)
    append('image', (el.attr('alt') || '').slice(0, 180), src)
  }
  const containers = new Set(
    'body main article section div figure details summary ul ol dl aside address center'.split(' ')
  )
  function visit(e: AnyNode) {
    if (clipped || e.type !== 'tag') return
    const el = $(e),
      name = e.name
    if (name === 'img') return addImage(e)
    if (name === 'hr') return
    if (name === 'pre') return append('code', el.text())
    if (name === 'table') {
      const rows = el
        .find('tr')
        .toArray()
        .map((tr) =>
          $(tr)
            .children('th,td')
            .toArray()
            .map((td) => pageText($, td).replace(/\s+/g, ' '))
            .join('  |  ')
        )
      append('table', rows.join('\n'))
      return
    }
    if (/^h[1-6]$/.test(name)) {
      if (name !== 'h1' || blocks.length)
        append(name === 'h2' || name === 'h1' ? 'heading' : 'subheading', el.text())
      return
    }
    if (name === 'blockquote') return append('quote', el.text())
    if (name === 'figcaption') return append('caption', el.text())
    if (name === 'li') {
      const number = el.parent().is('ol') ? String(el.index() + 1) + '. ' : ''
      append('item', number + el.text())
      el.find('img').each((_, n) => {
        addImage(n)
      })
      return
    }
    if (containers.has(name) || el.find('p,div,table,section,ul,ol').length) {
      let inline = ''
      const flush = () => {
        if (inline.trim()) append('p', inline)
        inline = ''
      }
      el.contents().each((_, child) => {
        if (child.type === 'text') inline += child.data
        else if (child.type === 'tag') {
          if (
            containers.has(child.name) ||
            /^(?:p|blockquote|figcaption|h[1-6]|pre|table|li|img|picture)$/.test(child.name) ||
            $(child).find('img,p,div,section').length
          ) {
            flush()
            visit(child)
          } else inline += $(child).text()
        }
      })
      flush()
      return
    }
    append('p', el.text())
    el.find('img').each((_, img) => {
      addImage(img)
    })
  }
  for (const node of nodes) visit(node)
  return { blocks, clipped, total }
}

export function extractDocument(html: string, story: Story, url = articleURL(story)): Article | undefined {
  if (!html || gates.test(html.match(/<title\b[^>]*>([^<]*)/i)?.[1] || '')) return
  const $ = structured(html, story.xArticle === true && story.source.startsWith('x-'))
  const publicText = ($('body').length ? $('body').text() : $.root().text()).trim()
  if (gates.test(publicText.slice(0, 220)) || paywall.test(publicText)) return
  let scope: Cheerio<AnyNode> = $('x-tide-no-match')
  if (story.xArticle && story.source.startsWith('x-')) {
    const canonical = $('link[rel="canonical"]').attr('href') || $('meta[property="og:url"]').attr('content')
    if (canonical?.toLowerCase() !== story.url.toLowerCase()) return
    const top = $('article').first()
    top.find('article,[data-slot="embedded-tweet-frame"]').remove()
    scope = top.find('.x-article-body,[data-testid="twitterArticleRichTextView"]').first()
    if (!scope.length) return
  } else if (story.source === 'deepseek') {
    let anchor = ''
    try {
      anchor = decodeURIComponent(new URL(story.url).hash.slice(1))
    } catch {}
    const heading = $('h2')
      .filter((_, n) => $(n).attr('id') === anchor || (!!anchor && $(n).text().includes(anchor.slice(-10))))
      .first()
    if (!heading.length) return
    scope = heading.nextUntil('h2')
  } else if (story.source === 'aihot') {
    scope = $('article section')
      .filter((_, n) => /^\s*正文/.test($(n).text()))
      .first()
    if (!scope.length) return
  } else if (new URL(url).hostname === 'github.com') {
    scope = $(
      '[data-test-selector="body-content"] .markdown-body,.release-body .markdown-body,article.markdown-body, .comment-body.markdown-body, [data-testid="release-body"],.markdown-body'
    ).first()
    if (!scope.length) return
  } else {
    const specific = dedicated[story.source]
    if (specific) scope = ['verge', 'mit'].includes(story.source) ? $(specific) : $(specific).first()
    if (!scope.length) {
      for (const sel of [
        '#js_content',
        '[itemprop="articleBody"]',
        '#article-content',
        '.article-body',
        '.article-content',
        '.article__body',
        '.post-body',
        '.entry-content',
        '.post-content',
        '.markdown-body',
        'article',
        'main',
        '[role="main"]'
      ]) {
        const st = $(sel)
          .toArray()
          .sort((a, b) => $(b).text().length - $(a).text().length)[0]
        if (st && $(st).text().trim().length > 120) {
          scope = $(st)
          break
        }
      }
    }
  }
  let { blocks, total, clipped } = renderedBlocks($, scope.toArray(), url, story.title)
  if (!scope.length || total < 70) {
    // Only use the public article body supplied by the publisher's structured data.
    const raw = load(html)
    for (const script of raw('script[type="application/ld+json"]').toArray()) {
      try {
        const info = JSON.parse(raw(script).html() || 'null')
        for (const item of Array.isArray(info) ? info : info?.['@graph'] || [info]) {
          if (
            !item ||
            item.isAccessibleForFree === false ||
            item.isAccessibleForFree === 'false' ||
            typeof item.articleBody !== 'string'
          )
            continue
          if (
            item.articleBody.length > total &&
            item.articleBody.length < 800000 &&
            /Article|Posting/i.test(String(item['@type']))
          ) {
            blocks = item.articleBody
              .split(/\n+/)
              .map((text: string) => ({ type: 'p', text: clean(text) }))
              .filter((b: ArticleBlock) => b.text)
            total = item.articleBody.length
          }
        }
      } catch {}
    }
  }
  if (
    total < 60 ||
    !blocks.some((b) => ['p', 'quote', 'item', 'code', 'table'].includes(b.type) && b.text.length > 14)
  )
    return
  const tail = blocks.filter((b) => b.type !== 'image').at(-1)?.text || ''
  const partial =
    clipped ||
    /(?:点击展开全文|展开剩余|点击查看更多|继续阅读|read the full article|continue reading|read more[. …→]*$)/i.test(
      tail
    )
  return {
    kind: partial ? 'partial' : 'page',
    blocks,
    fetched: Date.now(),
    ...(partial ? { note: '来源仅返回了部分正文。' } : {})
  }
}

export function feedArticle(text: string) {
  const $ = structured(text)
  $('p,li,h1,h2,h3,h4,blockquote,div').append('\n')
  return clean($.root().text())
}

export async function fetchArticle(story: Story, fetch: typeof request): Promise<Article | undefined> {
  const url = articleURL(story)
  const response = await fetch(url, {
    timeout: 14500,
    cap: 6000000,
    headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6' }
  })
  if (!/text\/html|application\/xhtml/i.test(response.mime)) return
  const encoding = /charset\s*=\s*["']?(?:gb2312|gbk|gb18030)/i.test(
    response.mime + response.data.subarray(0, 1400).toString()
  )
    ? 'gb18030'
    : 'utf-8'
  const html = new TextDecoder(encoding).decode(response.data)
  const article = extractDocument(html, story, response.url || url)
  if (article || story.source !== 'aihot') return article
  // Some curated posts link to a primary article without hosting its body.
  const $ = load(html)
  const primary = $('article p')
    .filter((_, el) => /^来源[：:]/.test($(el).text().trim()))
    .find('a[href^="https://"]')
    .first()
    .attr('href')
  if (!primary || primary.length > 2000 || new URL(primary).hostname.endsWith('aihot.news')) return
  const origin = await fetchArticle({ ...story, source: 'original', url: primary }, fetch)
  if (origin) origin.note = '正文来自 ' + new URL(primary).hostname
  return origin
}
