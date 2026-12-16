// Fetch the original, redistribution-licensed TTFs only when explicitly preparing a build.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

export const fontRevision = '26.07.26'
const hashes = new Map([
  ['400W', 'd14f5a453a221525f0db4887412712cbc03a84d0dc44ce2d22d51d1c136ed9a1'],
  ['500W', 'f2ab724d799497b9eafed501528fbc15ba6987769b767ab450ee28f7b81bb4d8']
])
const cache = path.resolve('.cache/sw-fonts')
export const latin = 'nunito-latin-wght-normal.woff2'
export const filenames = [...hashes.keys()].map((weight) => 'LXGW975YuanSC-' + weight + '.ttf').concat(latin)
function verify(bytes, hash) {
  return (
    bytes.length >= 4 &&
    bytes.length < 16000000 &&
    bytes.readUInt32BE(0) === 0x00010000 &&
    createHash('sha256').update(bytes).digest('hex') === hash
  )
}
export async function fonts({ prepare = false, dest } = {}) {
  if (prepare) fs.mkdirSync(cache, { recursive: true })
  for (const [weight, hash] of hashes) {
    const name = 'LXGW975YuanSC-' + weight + '.ttf'
    const file = path.join(cache, name)
    if (!fs.existsSync(file) && prepare) {
      const url = 'https://raw.githubusercontent.com/lxgw/975Yuan/' + fontRevision + '/TTF/' + name
      const resp = await fetch(url, {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(65000)
      })
      if (!resp.ok || !resp.body) throw Error(name + ' · 下载失败 HTTP ' + resp.status)
      const chunks = []
      let length = 0
      for await (const chunk of resp.body) {
        length += chunk.length
        if (length > 16000000) throw Error('字体文件超出预期大小')
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks)
      if (!verify(bytes, hash)) throw Error(name + ' 下载校验失败')
      fs.writeFileSync(file, bytes, { flag: 'wx' })
    }
    if (!fs.existsSync(file) || !verify(fs.readFileSync(file), hash))
      throw Error('字体缺失或校验失败。请核对 .cache/sw-fonts 后运行 npm run fonts:prepare。')
    if (dest) fs.copyFileSync(file, path.join(dest, name))
  }
  const file = path.join('node_modules/@fontsource-variable/nunito/files', latin)
  if (
    !fs.existsSync(file) ||
    createHash('sha256').update(fs.readFileSync(file)).digest('hex') !==
      'ba344451eab25b217a165363b1982048a5e5830a0daf36577973955a04cac793'
  )
    throw Error('Nunito 缺失或校验失败，请运行 npm ci 恢复依赖。')
  if (dest) fs.copyFileSync(file, path.join(dest, latin))
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await fonts({ prepare: process.argv.includes('--prepare') })
  console.log('霞鹜 975 圆体、Nunito 已就绪')
}
