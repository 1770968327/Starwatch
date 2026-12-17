import { verifyApp, version } from './versions.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const filename = '巡星Starwatch.exe'
const exe = path.resolve('release', filename)
const out = path.resolve(filename)
const hashFile = async (p) => {
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(p)) hash.update(chunk)
  return hash.digest('hex')
}
await verifyApp(version(), path.resolve('release'))
const header = Buffer.alloc(2)
const fd = fs.openSync(exe, 'r')
fs.readSync(fd, header, 0, 2, 0)
fs.closeSync(fd)
assert.equal(header.toString(), 'MZ')
const size = fs.statSync(exe).size
assert.ok(size > 40000000)
const checksum = await hashFile(exe)
const manifest = path.resolve('巡星Starwatch.sha256')
if (fs.existsSync(out)) {
  assert.ok(fs.lstatSync(out).isFile() && !fs.lstatSync(out).isSymbolicLink())
  const previous = await hashFile(out)
  assert.ok(
    previous === checksum ||
      (fs.existsSync(manifest) && fs.readFileSync(manifest, 'utf8').startsWith(previous + '  ')),
    'Destination is not a prior release'
  )
}
const staging = out + '.' + process.pid + '.tmp'
fs.copyFileSync(exe, staging, fs.constants.COPYFILE_EXCL)
assert.equal(await hashFile(staging), checksum)
fs.renameSync(staging, out)
assert.equal(await hashFile(out), checksum)
fs.writeFileSync(manifest, checksum + '  ' + filename + '\r\n')
console.log('Verified', out, 'size', size, 'sha256', checksum)
