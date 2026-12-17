import { Bytes, task } from './bridge'
import type { ReqOptions, Result } from '../domain/transport'
import { publicUrl } from '../domain/address'
export * from '../domain/address'
export * from '../domain/transport'
export async function request(address: string, opts: ReqOptions = {}): Promise<Result> {
  const { signal, ...rest } = opts
  const reply = await task('request', { ...rest, url: publicUrl(address).href }, signal)
  return { ...reply, data: new Bytes(reply.data) as unknown as Buffer }
}
