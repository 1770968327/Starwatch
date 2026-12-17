export interface Result {
  code: number
  data: Buffer
  mime: string
  url: string
  etag: string
  modified: string
}
export type ReqOptions = {
  signal?: AbortSignal
  timeout?: number
  cap?: number
  headers?: Record<string, string>
  body?: string
  redirects?: number
}
export async function pool<T>(items: T[], concurrency: number, fn: (item: T, i: number) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        await fn(items[i], i)
      }
    })
  )
}
export function publicError(e: unknown) {
  return (e instanceof Error ? e.message : '操作失败，请重试')
    .slice(0, 160)
    .replace(/(?:https?:\/\/|SCT[a-zA-Z0-9]|sk-)\S+/gi, '[已隐藏]')
}
