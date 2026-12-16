// Restore the seven pinned public model files after a clone. No account required.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { file, ensureRegular, root } from './git-local.mjs'

const pathToModel = file('assets', 'translation-model')
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const cap = 80 * 1024 * 1024
const [operation, from] = process.argv.slice(2)
const offline = operation === '--check' || operation === '--from'
async function download(start) {
  let u = new URL(start)
  const signal = AbortSignal.timeout(150000)
  for (let i = 0; i < 7; i++) {
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !/(^|\.)(?:huggingface\.co|hf\.co)$/i.test(u.hostname)
    )
      throw Error('模型下载地址不在官方域名范围内。')
    const res = await fetch(u, { signal, redirect: 'manual', credentials: 'omit' })
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.has('location')) {
      await res.body?.cancel()
      u = new URL(res.headers.get('location'), u)
      continue
    }
    if (res.status !== 200 || !res.body) {
      await res.body?.cancel()
      throw Error('模型下载返回 HTTP ' + res.status + '。')
    }
    const chunks = []
    let total = 0
    for await (const chunk of res.body) {
      total += chunk.length
      if (total > cap) throw Error('下载内容过大。')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  throw Error('模型下载重定向次数超过上限。')
}
async function main() {
  if ((operation && !offline) || (operation === '--from' && !from))
    throw Error('可选参数为 --check 或 --from 模型目录。')
  const manifest = path.join(pathToModel, 'hashes.json')
  ensureRegular(root, manifest)
  const { repo, revision, hashes } = JSON.parse(fs.readFileSync(manifest, 'utf8'))
  const files = Object.entries(hashes)
  if (repo !== 'Xenova/opus-mt-en-zh' || !/^[a-f0-9]{40}$/.test(revision) || files.length !== 7)
    throw Error('模型清单无效。')
  let loaded = 0
  for (const [name, hash] of files) {
    if (!/^(?:onnx\/[a-z_]+\.onnx|[a-z_]+\.json)$/.test(name) || !/^[a-f0-9]{64}$/.test(hash))
      throw Error('模型文件名或哈希有误。')
    const dest = path.join(pathToModel, name)
    if (fs.existsSync(dest)) {
      ensureRegular(root, dest)
      if (fs.statSync(dest).size > cap || digest(fs.readFileSync(dest)) !== hash)
        throw Error(name + ' 已存在但哈希不一致，未覆盖。请将该文件移到其他目录后再试。')
      continue
    }
    if (operation === '--check') throw Error('缺少 ' + name + '。请先运行 npm run model:prepare。')
    if (name.startsWith('onnx/')) {
      const dir = path.join(pathToModel, 'onnx')
      if (!fs.existsSync(dir)) fs.mkdirSync(dir)
      const info = fs.lstatSync(dir)
      if (info.isSymbolicLink() || !info.isDirectory()) throw Error('模型目标必须是普通目录。')
    }
    console.log((offline ? '读取本地副本 ' : '下载已锁定版本 ') + name)
    let data
    if (operation === '--from') {
      const src = path.resolve(from, name)
      ensureRegular(path.resolve(from), src)
      if (fs.statSync(src).size > cap) throw Error('本地文件过大。')
      data = fs.readFileSync(src)
    } else {
      const url = 'https://huggingface.co/' + repo + '/resolve/' + revision + '/' + name
      for (let attempt = 0; ; attempt++)
        try {
          data = await download(url)
          break
        } catch (e) {
          if (attempt > 0) throw e
        }
    }
    if (digest(data) !== hash) throw Error(name + ' 的 SHA-256 未通过，未保存。请核对模型来源。')
    fs.writeFileSync(dest, data, { flag: 'wx' })
    loaded++
  }
  console.log('模型校验通过 · ' + files.length + ' 个文件 · 本次补齐 ' + loaded + ' 个')
}
main().catch((err) => {
  const msg =
    err.code || err.name !== 'Error' || /https?:|fetch failed/.test(err.message)
      ? '无法读取模型文件，请检查网络和路径。'
      : err.message
  console.error(msg)
  console.error(
    '也可从已有的 assets/translation-model 目录导入，运行 npm run model:prepare -- --from "模型目录"。'
  )
  process.exitCode = 1
})
