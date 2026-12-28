// Install the verified portable build separately from both the staging area and the version archives.
import { verifyApp, version, ensureCurrentDir, hashFile, portable } from './versions.mjs'
import { file, root, ensureRegular } from './git-local.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const { exe, hash: checksum } = await verifyApp(version(), file('release'))
const filename = path.basename(exe)
const header = Buffer.alloc(2)
const fd = fs.openSync(exe, 'r')
try {
  fs.readSync(fd, header, 0, 2, 0)
} finally {
  fs.closeSync(fd)
}
assert.equal(header.toString(), 'MZ')
const size = fs.statSync(exe).size
assert.ok(size > 40000000)

const folder = ensureCurrentDir()
const out = path.join(folder, filename)
const manifest = path.join(folder, portable(version()).checksum)
const proof = checksum + '  ' + filename + '\r\n'
const exists = fs.existsSync(out)
if (fs.existsSync(manifest)) ensureRegular(root, manifest)
const previous = exists ? await hashFile(out) : null
if (previous !== checksum) {
  if (exists) {
    assert.equal(
      fs.readFileSync(manifest, 'utf8').trim(),
      previous + '  ' + filename,
      '当前文件与原校验记录不一致，已停止交付。'
    )
  } else if (fs.existsSync(manifest)) {
    throw Error('当前目录只有校验文件，请先检查原程序。')
  }
  const staging = out + '.' + process.pid + '.tmp'
  fs.copyFileSync(exe, staging, fs.constants.COPYFILE_EXCL)
  assert.equal(await hashFile(staging), checksum)
  fs.renameSync(staging, out)
}
if (!fs.existsSync(manifest) || fs.readFileSync(manifest, 'utf8') !== proof) {
  const temp = manifest + '.' + process.pid + '.tmp'
  fs.writeFileSync(temp, proof, { flag: 'wx' })
  fs.renameSync(temp, manifest)
}
await verifyApp(version(), folder)
console.log('Verified', out, 'size', size, 'sha256', checksum)
