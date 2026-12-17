import { sync, task } from './bridge'
import { CliError, cancelled, codexCatalog, type Execute } from '../domain/codex'
import { reportedTokens } from '../domain/usage'
export const findCodex = async () => sync('findCodex') || undefined
export const readCatalog = async () => codexCatalog(await task('catalog', null))
const schemas = new Map<string, string>()
export const schemaFiles = {
  prepare: async () => sync('uuid'),
  write: async (id: string, data: string) => {
    schemas.set(id, data)
    return 'schema.json'
  },
  clean: async (id: string) => schemas.delete(id)
}
export const runCodex: Execute = async (_exe, args, opts) => {
  const { cwd, signal, limit, input, timeout } = opts
  try {
    const result = await task('codex', { args, limit, input, timeout, schema: schemas.get(cwd) }, signal)
    if (result.failed) {
      opts.onPartial?.(reportedTokens(result.out))
      if (result.failed === 'timeout')
        throw new CliError('Codex 响应超时，请检查网络或换一个模型重试。', 'unknown', 'timeout')
      if (result.failed === 'cancelled') throw cancelled()
      throw new CliError('Codex 输出超过大小限制。')
    }
    return result
  } catch (e) {
    if (e instanceof CliError) throw e
    if (signal.aborted) throw cancelled()
    throw new CliError('无法启动 Codex CLI，请检查安装后刷新。', 'unknown', 'not-started')
  }
}
