import fs from 'node:fs'
import type { Story } from '../../src/shared/model'
export { DatabaseSync, type StatementSync } from 'node:sqlite'
export const readSeed = (file: string) =>
  fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { at: number; entries: Story[] }) : null
