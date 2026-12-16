import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const exe = path.resolve('release', '巡星Starwatch.exe')
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const base = path.resolve('.cache/exe-check')
fs.mkdirSync(base, { recursive: true })
const tmp = fs.mkdtempSync(path.join(base, 'run-'))
const start = Date.now()
execFileSync(exe, [], {
  cwd: tmp,
  env: { ...env, TEMP: tmp, TMP: tmp, STARWATCH_OFFLINE_CHECK: '1' },
  timeout: 85000,
  windowsHide: true
})
const results = fs.readdirSync(tmp).filter((f) => /^Starwatch-check-\w+$/.test(f))
assert.equal(results.length, 1, 'Isolated self-test did not run')
const data = JSON.parse(fs.readFileSync(path.join(tmp, results[0], 'check-result.json'), 'utf8'))
assert.deepEqual(data, { version, rendered: true, portable: true })
console.log(
  'PASS Windows portable launch, isolated profile, renderer, IPC, fonts and exit',
  data,
  Date.now() - start,
  'ms'
)
