import { fonts, fontRevision } from './fonts.mjs'
import { build } from 'esbuild'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
import pngToIco from 'png-to-ico'
// Newer Electron distributions may only download the runtime on first use.
const require = createRequire(import.meta.url)
if (!fs.existsSync(require('electron'))) throw Error('Electron runtime missing')
const base = 'out/ui/'
fs.mkdirSync(base, { recursive: true })
// Build utilities locally for Electron's strict, offline file:// renderer.
await fonts({ dest: base })
const design = path.resolve('src/ui/theme.css')
const compiled = await postcss([
  tailwind({ base: process.cwd(), optimize: { minify: true }, transformAssetUrls: false })
]).process(fs.readFileSync(design, 'utf8'), { from: design, to: base + 'theme.css' })
fs.writeFileSync(base + 'theme.css', compiled.css)
const common = {
  bundle: true,
  metafile: true,
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"' }
}
// Only the Windows x64 CPU binding is needed. Keep the native pair unpacked
// so the Windows loader can resolve the adjacent DLL without modifying PATH.
const ort = 'node_modules/onnxruntime-node/bin/napi-v3/win32/x64/'
fs.mkdirSync('out/native', { recursive: true })
for (const name of ['onnxruntime.dll', 'onnxruntime_binding.node'])
  fs.copyFileSync(ort + name, 'out/native/' + name)
const modelDir = 'assets/translation-model/'
const proof = JSON.parse(fs.readFileSync(modelDir + 'hashes.json', 'utf8'))
fs.mkdirSync('out/translation-model/onnx', { recursive: true })
for (const [file, hash] of Object.entries(proof.hashes)) {
  if (!/^(?:onnx\/)?[a-z_]+\.(json|onnx)$/.test(file)) throw Error('Invalid model file')
  if (!fs.existsSync(modelDir + file)) throw Error('缺少本地模型文件，请先运行 npm run model:prepare。')
  const bytes = fs.readFileSync(modelDir + file)
  if (createHash('sha256').update(bytes).digest('hex') !== hash)
    throw Error('Translation file failed verification: ' + file)
  fs.writeFileSync('out/translation-model/' + file, bytes)
}
fs.copyFileSync(modelDir + 'hashes.json', 'out/translation-model/hashes.json')
const results = await Promise.all([
  build({
    ...common,
    entryPoints: ['src/main/local-worker.ts'],
    outfile: 'out/local-worker.cjs',
    platform: 'node',
    target: 'node24',
    format: 'cjs',
    external: ['./native/onnxruntime_binding.node'],
    plugins: [
      {
        name: 'local-text-only',
        setup(ctx) {
          // The text pipeline has no image processing or web execution provider.
          ctx.onResolve({ filter: /^(sharp|onnxruntime-web(\/.*)?)$/ }, () => ({
            path: 'text-only',
            namespace: 'unused'
          }))
          ctx.onLoad({ filter: /.*/, namespace: 'unused' }, () => ({ contents: 'module.exports = {}' }))
          ctx.onLoad({ filter: /[\\/]onnxruntime-node[\\/]dist[\\/]binding\.js$/ }, ({ path: file }) => {
            const source = fs.readFileSync(file, 'utf8')
            const contents = source.replace(
              /require\(\x60\.\.\/bin\/napi-v3\/[^\x60]+\x60\)/,
              "require('./native/onnxruntime_binding.node')"
            )
            if (contents === source) throw Error('ONNX binding layout changed')
            return { contents, loader: 'js' }
          })
        }
      }
    ]
  }),
  ...['main', 'preload'].map((key) =>
    build({
      ...common,
      entryPoints: ['src/main/' + key + '.ts'],
      outfile: 'out/' + key + '.cjs',
      platform: 'node',
      target: 'node24',
      external: ['electron'],
      format: 'cjs'
    })
  ),
  build({
    ...common,
    entryPoints: ['src/ui/app.tsx'],
    outfile: base + 'app.js',
    platform: 'browser',
    target: 'chrome142',
    jsx: 'automatic',
    format: 'iife',
    external: ['*.webp']
  })
])
for (const name of ['orbit'])
  await sharp('assets/' + name + '.png')
    .resize({ width: 1600 })
    .webp({ quality: 88 })
    .toFile(base + name + '.webp')
// Keep the chosen Starwatch artwork unmodified. The Windows icon gets the same radius as the approved preview.
const tile = Buffer.from(
  '<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" rx="116" fill="white"/></svg>'
)
const buf = await sharp('assets/starwatch.png')
  .resize(512, 512)
  .ensureAlpha()
  .composite([{ input: tile, blend: 'dest-in' }])
  .png()
  .toBuffer()
fs.writeFileSync(base + 'logo.png', buf)
const icons = await Promise.all(
  [16, 24, 32, 48, 64, 128, 256].map((w) => sharp(buf).resize(w, w).png().toBuffer())
)
fs.writeFileSync(base + 'app.ico', await pngToIco(icons))
fs.copyFileSync('assets/seed.json', base + 'seed.json')
fs.copyFileSync('src/ui/index.html', base + 'index.html')
fs.copyFileSync('使用说明.txt', base + '使用说明.txt')
const seen = new Set([
  'node_modules/electron',
  'node_modules/@fontsource-variable/nunito',
  'node_modules/tailwindcss',
  'node_modules/tw-animate-css'
])
for (const result of results)
  for (const file of Object.keys(result.metafile.inputs)) {
    if (!file.includes('node_modules/')) continue
    let dir = path.dirname(file)
    while (dir !== '.' && dir !== path.dirname(dir)) {
      if (
        fs.existsSync(dir + '/package.json') &&
        JSON.parse(fs.readFileSync(dir + '/package.json', 'utf8')).name
      ) {
        seen.add(dir)
        break
      }
      dir = path.dirname(dir)
    }
  }
const notices = [
  '巡星 Starwatch · Third-party notices',
  '\nLXGW 975 Yuan SC (霞鹜 975 圆体) · SIL OFL 1.1\nhttps://github.com/lxgw/975Yuan/tree/' +
    fontRevision +
    '\n' +
    fs.readFileSync('assets/legal/lxgw975yuan.txt', 'utf8'),
  'The packaged software includes the following open-source components.',
  '\nshadcn/ui · https://ui.shadcn.com\n' + fs.readFileSync('assets/legal/shadcn.txt', 'utf8'),
  'Electron bundles Chromium. The distribution and unpacked application include Chromium notices.'
]
for (const dir of [...seen].sort()) {
  const pkg = JSON.parse(fs.readFileSync(dir + '/package.json', 'utf8'))
  notices.push(
    '\n=================================\n' +
      pkg.name +
      ' ' +
      pkg.version +
      ' · ' +
      (pkg.license || 'See upstream license')
  )
  if (pkg.repository) notices.push(pkg.repository?.url || String(pkg.repository))
  const licenses = fs
    .readdirSync(dir)
    .filter((name) => /^(licen[cs]e|copying|notice)(\.md|\.txt|\.rst)?$/i.test(name))
  if (!licenses.length) {
    const local = pkg.name.startsWith('onnxruntime-') ? 'onnxruntime' : pkg.name
    notices.push(fs.readFileSync('assets/legal/' + local + '.txt', 'utf8').trim())
  }
  for (const file of licenses) notices.push(fs.readFileSync(dir + '/' + file, 'utf8').trim())
}
notices.push(
  '\n=================================\nOPUS-MT English to Chinese · Helsinki-NLP, Apache-2.0',
  'https://huggingface.co/Helsinki-NLP/opus-mt-en-zh',
  'Quantized ONNX conversion, distributed unmodified · https://huggingface.co/' +
    proof.repo +
    '/tree/' +
    proof.revision,
  fs.readFileSync('node_modules/@huggingface/transformers/LICENSE', 'utf8'),
  '\nONNX Runtime · Additional notices',
  fs.readFileSync('assets/legal/onnxruntime-notices.txt', 'utf8'),
  fs.readFileSync('node_modules/electron/dist/LICENSE', 'utf8')
)
fs.writeFileSync(base + 'LICENSES.txt', '\ufeff' + notices.join('\r\n'))
