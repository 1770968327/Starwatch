import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
export async function bundled(entry, tag = 'lab') {
  fs.mkdirSync('.cache/tools', { recursive: true })
  const outfile = '.cache/tools/' + tag + '.cjs'
  await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' },
    platform: 'node',
    target: 'node24',
    bundle: true,
    format: 'cjs',
    outfile,
    external: ['electron']
  })
  return (await import(pathToFileURL(path.resolve(outfile)))).default
}
