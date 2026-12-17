// Read-only check for the two files intended for GitHub Releases.
import fs from 'node:fs'
import { file, git } from './git-local.mjs'
import { verifyApp, version } from './versions.mjs'

try {
  const tag = version()
  const dir = file('release')
  const assets = ['巡星Starwatch.exe', '巡星Starwatch.sha256']
  const files = fs.readdirSync(dir)
  if (files.length !== assets.length || !assets.every((name) => files.includes(name)))
    throw Error('请检查 release 目录，预期只包含 ' + assets.join(' 和 ') + '。')
  const { hash } = await verifyApp(tag, dir)
  const message = git(['tag', '--list', tag, '--format=%(contents)'])
  if (!message) throw Error('找不到本地标签 ' + tag + '。请先核对版本和标签。')
  if (!message.split(/\r?\n/).includes('Windows x64 SHA-256 ' + hash))
    throw Error('发行文件与版本标签中的校验值不一致。请检查是否重新打包过相同版本。')
  console.log(tag + ' · Windows x64 · 程序版本、SHA-256 和标签记录一致。')
  console.log('Release 附件位于 release/，仅检查本机文件，未上传。')
} catch (error) {
  console.error(error.code === 'ENOENT' ? '缺少发布文件，请检查 release 目录。' : error.message)
  process.exitCode = 1
}
