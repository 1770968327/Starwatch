import { DAY, type Source, type Story } from '../shared/model'
import { classify, hash } from './parse'
import issue from './github-picks.json'

// This issue ships with the app. It never polls github.com or enters the breaking-news queue.
export const edition: Source = {
  id: 'github-picks',
  name: 'GitHub 一周精选',
  group: 'github',
  lang: 'zh',
  url: 'https://github.com/',
  enabled: true,
  count: issue.length
}
export const issueId = '2026-12-14'
export const picks: Story[] = issue.map(({ project, detail, kind, title, summary, url, published }) => {
  const headline = project + ' ' + detail + ' · ' + title
  const extra = classify(headline, summary, edition)
  return {
    ...extra,
    id: hash(edition.id + ':' + url),
    source: edition.id,
    sourceName: 'GitHub · ' + project,
    lang: 'zh',
    title: headline,
    summary,
    url,
    published: Date.parse(published),
    readAt: 0,
    savedAt: 0,
    topic: kind === '研究项目' ? '前沿研究' : '开源项目',
    event: 'github:' + hash(url),
    tags: [...new Set(['GitHub', kind, project, ...extra.tags])].slice(0, 6),
    reasons: ['GitHub 精选', kind]
  }
})

// Only query public release metadata for a new batch. Keep the feed useful when
// the API is rate-limited or unreachable, without inventing a release time.
export async function releaseDates(
  source: Source,
  items: Story[],
  known: (id: string) => Story | undefined,
  fetch: typeof import('../rules/http').request,
  now: number
) {
  const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/releases\.atom$/.exec(source.url)?.[1]
  if (!repo) return items
  let unseen = false
  for (const item of items) {
    if (item.precision !== 'unknown') continue
    const stored = known(item.id)
    if (!stored) unseen = true
    else if (!stored.precision && stored.source === source.id) {
      item.published = stored.published
      delete item.precision
    }
  }
  if (!unseen) return items
  try {
    const res = await fetch('https://api.github.com/repos/' + repo + '/releases?per_page=10', {
      timeout: 5500
    })
    const meta: { html_url: string; published_at: string; prerelease: boolean; draft: boolean }[] =
      JSON.parse(res.data.toString('utf8'))
    if (!Array.isArray(meta)) return items
    return items.filter((item) => {
      const release = meta.find((r) => r?.html_url === item.url)
      if (!release) return true
      if (release.draft || release.prerelease) return false
      const time = Date.parse(release.published_at)
      if (Number.isFinite(time) && time <= now) {
        item.published = time
        delete item.precision
        if (time < now - 45 * DAY) return false
      }
      return true
    })
  } catch {
    return items
  }
}
