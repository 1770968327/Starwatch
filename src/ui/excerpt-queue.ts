import type { NewsApi } from '../shared/model'

export type Translation = Awaited<ReturnType<NewsApi['translateExcerpt']>>

// The brief and the X list share exact text, never summaries or story IDs.
// Keep completed results bounded and separate from in-flight requests.
const cache = new Map<string, Translation>()
const active = new Map<string, Promise<Translation>>()

export function canTranslate(text: string) {
  return /[a-z]{2,}/i.test(text.replace(/https?:\/\/\S+|(?:pic\.)?twitter\.com\/\S+|[@#][\w-]+/gi, ''))
}

export function cachedExcerpt(text: string) {
  return cache.get(text)
}

export function translate(text: string, postId?: string) {
  const cached = cache.get(text)
  if (cached) {
    cache.delete(text)
    cache.set(text, cached)
    return Promise.resolve(cached)
  }
  const current = active.get(text)
  if (current) return current
  const request = window.tide.translateExcerpt(text, postId).then((result) => {
    if (!result.partial) {
      if (cache.size >= 128) cache.delete(cache.keys().next().value!)
      cache.set(text, result)
    }
    return result
  })
  active.set(text, request)
  const clear = () => active.delete(text)
  request.then(clear, clear)
  return request
}

// There is one native model worker. Only dispatch one automatic excerpt at a
// time, leaving room for explicit requests. The DOM bounds the queue to loaded
// pages. A shared observer promotes rows that the reader has scrolled to.
type Job = { postId: string; text: string; start: () => void; finish: (result?: Translation) => void }
const waiting = new Map<Element, Job>()
const visible = new Set<Element>()
let observer: IntersectionObserver | undefined
let running = false
let frame = 0

function schedule() {
  if (running || frame || !waiting.size) return
  frame = requestAnimationFrame(async () => {
    frame = 0
    if (document.hidden) {
      document.addEventListener('visibilitychange', schedule, { once: true })
      return
    }
    const element = visible.values().next().value ?? waiting.keys().next().value
    if (!element) return
    const job = waiting.get(element)!
    remove(element)
    if (!element.isConnected) return schedule()
    running = true
    // A cache hit normally arrives before the next paint. Avoid a second
    // render and a flash of the progress spinner for each of those rows.
    const progress = setTimeout(job.start, 120)
    try {
      job.finish(await translate(job.text, job.postId))
    } catch {
      job.finish()
    } finally {
      clearTimeout(progress)
      running = false
      schedule()
    }
  })
}

function remove(element: Element) {
  visible.delete(element)
  waiting.delete(element)
  observer?.unobserve(element)
  if (!waiting.size) {
    cancelAnimationFrame(frame)
    frame = 0
    observer?.disconnect()
    observer = undefined
    document.removeEventListener('visibilitychange', schedule)
  }
}

export function queueExcerpt(element: Element, job: Job) {
  waiting.set(element, job)
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting && waiting.has(entry.target)) visible.add(entry.target)
      else visible.delete(entry.target)
    }
  })
  observer.observe(element)
  schedule()
  return () => remove(element)
}
