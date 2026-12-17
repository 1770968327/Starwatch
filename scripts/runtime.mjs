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
for (const [name, file] of Object.entries({
  dll,
  encoder: 'assets/translation-model/onnx/encoder_model_quantized.onnx',
  decoder: 'assets/translation-model/onnx/decoder_model_merged_quantized.onnx',
  tokenizer: 'assets/translation-model/tokenizer.json'
})) {
  const dest = '.cache/native/' + name + '.zst'
  const raw = fs.readFileSync(file)
  if (!fs.existsSync(dest) || hash(zstdDecompressSync(fs.readFileSync(dest))) !== hash(raw))
    fs.writeFileSync(dest, zstdCompressSync(raw))
}
