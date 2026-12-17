import { sync } from './bridge'
export const readSeed = (_name: string) => sync('seed')
export class DatabaseSync {
  constructor(_dbname: string) {}
  exec(sql: string) {
    sync('exec', sql)
  }
  prepare(sql: string) {
    return {
      iterate: (...args: unknown[]): Iterable<Record<string, unknown>> => sync('all', [sql, args]),
      run: (...args: unknown[]) => sync('run', [sql, args]),
      all: (...args: unknown[]): Record<string, unknown>[] => sync('all', [sql, args]),
      get: (...args: unknown[]) => sync('get', [sql, args]) ?? undefined
    }
  }
  close() {
    sync('checkpoint')
  }
}

export type StatementSync = ReturnType<DatabaseSync['prepare']>
