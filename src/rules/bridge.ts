// This file runs only in the engine's private, in-process JS context.
// The browser never receives a handle to storage, credentials or native jobs.
declare function __sync(method: string, input: string): string
declare function __task(id: number, method: string, input: string): void
declare function __cancel(id: number): void
declare function __reply(id: number, result: string): void
declare function __event(message: string): void
type Response = { ok: boolean; data: any; error?: string }
function unwrap(raw: string) {
  const answer: Response = JSON.parse(raw)
  if (!answer.ok) throw Error(answer.error || '操作未完成')
  return answer.data
}
export function sync(method: string, data: unknown = null) {
  return unwrap(__sync(method, JSON.stringify(data)))
}
const jobs = new Map<number, (raw: string) => void>()
let seq = 0
export function task<T = any>(method: string, data: unknown, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Error('已取消'))
    const id = ++seq
    const input = JSON.stringify(data)
    const abort = () => __cancel(id)
    signal?.addEventListener('abort', abort)
    jobs.set(id, (raw) => {
      jobs.delete(id)
      signal?.removeEventListener('abort', abort)
      try {
        resolve(unwrap(raw))
      } catch (e) {
        reject(e)
      }
    })
    __task(id, method, input)
  })
}
export const reply = (id: number, output: Response) => __reply(id, JSON.stringify(output))
export const emit = (message: unknown) => __event(JSON.stringify(message))
export const host = (name: string, data: unknown) => task('host', { name, data })
export class Bytes {
  constructor(readonly __b64: string) {}
  get byteLength() {
    return (this.__b64.length / 4) * 3 - (this.__b64.endsWith('==') ? 2 : this.__b64.endsWith('=') ? 1 : 0)
  }
  get length() {
    return this.byteLength
  }
  toString(enc?: string) {
    return enc === 'base64' ? this.__b64 : sync('decode', [this.__b64, 'utf-8'])
  }
  subarray(start: number, end: number) {
    const piece = this.__b64.slice(0, 4 * Math.ceil(end / 3))
    return sync('decode', [piece, 'utf-8']).slice(start, end)
  }
}
class Cancellation {
  callbacks = new Set<() => void>()
  aborted = false
  addEventListener(_: string, cb: () => void) {
    this.callbacks.add(cb)
  }
  removeEventListener(_: string, cb: () => void) {
    this.callbacks.delete(cb)
  }
  abort() {
    if (!this.aborted) {
      this.aborted = true
      for (const cb of this.callbacks) cb()
      this.callbacks.clear()
    }
  }
}
class Query {
  entries: [string, string][]
  constructor(
    q: string | Record<string, string> = '',
    private change?: (query: string) => void
  ) {
    this.entries = typeof q === 'string' ? sync('pairs', q.replace(/^\?/, '')) : Object.entries(q)
  }
  set(key: string, v: string) {
    const i = this.entries.findIndex(([k]) => k === key)
    this.entries = this.entries.filter(([k]) => k !== key)
    this.entries.splice(i < 0 ? this.entries.length : i, 0, [key, String(v)])
    this.refresh()
  }
  get(key: string) {
    return this.entries.find(([k]) => k === key)?.[1] ?? null
  }
  delete(key: string) {
    this.entries = this.entries.filter(([k]) => k !== key)
    this.refresh()
  }
  keys() {
    return this.entries.map(([k]) => k).values()
  }
  sort() {
    this.entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    this.refresh()
  }
  toString() {
    return sync('query', this.entries)
  }
  refresh() {
    this.change?.(this.toString())
  }
}
class WebAddress {
  protocol!: string
  host!: string
  username!: string
  password!: string
  pathname!: string
  search!: string
  hash!: string
  searchParams: Query
  constructor(value: string, base?: string) {
    Object.assign(this, sync('url', [String(value), base == null ? null : String(base)]))
    this.searchParams = new Query(this.search, (q) => {
      this.search = q ? '?' + q : ''
    })
  }
  get href() {
    const auth =
      this.username || this.password ? this.username + (this.password ? ':' + this.password : '') + '@' : ''
    return this.protocol + '//' + auth + this.host + this.pathname + this.search + this.hash
  }
  toString() {
    return this.href
  }
  toJSON() {
    return this.href
  }
}
Object.assign(globalThis, {
  settle: (id: number, result: string) => jobs.get(id)?.(result),
  atob: (s: string) => sync('binary', s),
  URL: WebAddress,
  URLSearchParams: Query,
  Intl: {
    Segmenter: class {
      segment(text: string) {
        return sync('sentences', text).map((segment: string) => ({ segment }))
      }
    }
  },
  AbortController: class {
    signal = new Cancellation()
    abort() {
      this.signal.abort()
    }
  },
  TextDecoder: class {
    constructor(private label: string) {}
    decode(data: Bytes) {
      return sync('decode', [data.__b64, this.label])
    }
  },
  Buffer: {
    isBuffer: (value: unknown) => value instanceof Bytes,
    from: (x: Bytes) => new Bytes(x.__b64),
    byteLength: (x: string) => sync('length', x)
  },
  performance: { now: () => sync('now') },
  console: { warn: () => {}, log: () => {}, error: () => {} }
})
const parse = Date.parse
Date.parse = (input: string) => {
  const value = parse(input)
  return Number.isNaN(value) ? (sync('date', String(input)) ?? NaN) : value
}
