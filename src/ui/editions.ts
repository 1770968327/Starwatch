import { paperFrom, type DailyCandidates } from '../shared/daily'
import { DAY, digest, type Cluster, type Snapshot } from '../shared/model'
import { overviewItems, recommend } from '../shared/overview'

// Each selector lives for one feed snapshot and clock tick. Returning to a
// section can reuse the ranking, and unvisited sections do no work.
function lazy<T>(compute: () => T) {
  let value: T | undefined
  return () => (value ??= compute())
}

export function editionsFor(
  items: Cluster[],
  now: number,
  { daily, prefs, sources }: Snapshot,
  candidates: DailyCandidates
) {
  const overview = lazy(() => overviewItems(items, now))
  const slides = lazy(() => {
    const pool = overview()
    const fresh = pool.filter((s) => s.published > now - 3 * DAY && s.published <= now + 60000)
    return recommend(fresh.length ? fresh : pool, 3, now, prefs, true)
  })
  const remaining = lazy(() => {
    const pool = overview()
    if (pool.length <= slides().length) return pool
    const seen = new Set(slides().flatMap((s) => [s.id, ...s.related.map((r) => r.id)]))
    return pool.filter((s) => !seen.has(s.id))
  })
  return {
    morning: lazy(() =>
      paperFrom(
        daily,
        items,
        now,
        prefs,
        new Set(sources.filter((s) => s.group === 'official').map((s) => s.id)),
        candidates
      )
    ),
    weekly: lazy(() => digest('weekly', items, now, prefs)),
    slides,
    home: lazy(() => rankedFeed(overview(), recommend(overview(), 24, now, prefs))),
    belowCover: lazy(() => rankedFeed(remaining(), recommend(remaining(), 24, now, prefs)))
  }
}

export function rankedFeed(pool: Cluster[], first: Cluster[]) {
  const ids = new Set(first.map((s) => s.id))
  return [...first, ...pool.filter((s) => !ids.has(s.id)).sort((a, b) => b.published - a.published)]
}
