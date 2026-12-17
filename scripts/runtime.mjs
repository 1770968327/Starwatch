import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { unzipSync } from 'fflate'
const dll = '.cache/onnxruntime.dll'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const expected = '7788f3f38e9a339003f7d7e1bf47f928287cf409bb5273273149e1282fbf503f'
if (!fs.existsSync(dll)) {
  const r = await fetch(
    'https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.22.1/microsoft.ml.onnxruntime.1.22.1.nupkg'
  )
  if (!r.ok) throw Error('下载 ONNX Runtime 失败')
  const bytes = Buffer.from(await r.arrayBuffer())
  if (
    createHash('sha512').update(bytes).digest('base64') !==
    'eaxGeQl2ZmrCzAXuIpdVVAD3uLYYX7fbsndrDYb7CgiShTHdqSo56e/aIIFWiTfB/m9UlbxFu6lSngtHDJKYDg=='
  )
    throw Error('ONNX 包校验失败')
  const name = 'runtimes/win-x64/native/onnxruntime.dll'
  fs.writeFileSync(dll, unzipSync(bytes, { filter: (file) => file.name === name })[name])
}
if (hash(fs.readFileSync(dll)) !== expected) throw Error('ONNX Runtime 校验失败')
function pack(name, raw) {
  const dest = '.cache/native/' + name + '.zst'
  if (fs.existsSync(dest) && zstdDecompressSync(fs.readFileSync(dest)).equals(raw)) return
  const compressed = zstdCompressSync(raw)
  if (!zstdDecompressSync(compressed).equals(raw)) throw Error('压缩校验失败 ' + name)
  fs.writeFileSync(dest, compressed)
}

pack('dll', fs.readFileSync(dll))
pack('tokenizer', fs.readFileSync('assets/translation-model/tokenizer.json'))

// Both ONNX graphs embed the same large tensor. Store its exact bytes once.
// If a future model has no common block, each tail becomes the entire file.
const encoder = fs.readFileSync('assets/translation-model/onnx/encoder_model_quantized.onnx')
const decoder = fs.readFileSync('assets/translation-model/onnx/decoder_model_merged_quantized.onnx')
const mid = Math.floor(encoder.length / 2)
const sample = encoder.subarray(mid, mid + 2048)
const match = decoder.indexOf(sample)
let a = 0,
  b = 0,
  size = 0
if (match >= 0 && sample.length) {
  a = mid
  b = match
  while (a > 0 && b > 0 && encoder[a - 1] === decoder[b - 1]) {
    a--
    b--
  }
  size = mid - a + sample.length
  while (a + size < encoder.length && b + size < decoder.length && encoder[a + size] === decoder[b + size])
    size++
}
const shared = encoder.subarray(a, a + size)
if (!decoder.subarray(b, b + size).equals(shared)) throw Error('模型共用数据校验失败')
pack('shared', shared)
for (const [name, model, offset] of [
  ['encoder', encoder, a],
  ['decoder', decoder, b]
]) {
  pack(name + '-head', model.subarray(0, offset))
  pack(name + '-tail', model.subarray(offset + size))
}
