import { fonts, fontRevision } from './fonts.mjs'
import { build } from 'esbuild'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import sharp from 'sharp'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
import pngToIco from 'png-to-ico'
const base = 'out/native-ui/'
fs.mkdirSync(base, { recursive: true })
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
const modelDir = 'assets/translation-model/'
const proof = JSON.parse(fs.readFileSync(modelDir + 'hashes.json', 'utf8'))
fs.mkdirSync('.cache/native', { recursive: true })
for (const [file, hash] of Object.entries(proof.hashes)) {
  if (!/^(?:onnx\/)?[a-z_]+\.(json|onnx)$/.test(file)) throw Error('Invalid model file')
  if (!fs.existsSync(modelDir + file)) throw Error('缺少本地模型文件，请先运行 npm run model:prepare。')
  const bytes = fs.readFileSync(modelDir + file)
  if (createHash('sha256').update(bytes).digest('hex') !== hash)
    throw Error('Translation file failed verification: ' + file)
}
await import('./runtime.mjs')
const results = await Promise.all([
  build({
    ...common,
    entryPoints: ['src/ui/paint.ts'],
    outfile: base + 'paint.js',
    platform: 'browser',
    target: 'chrome115',
    format: 'iife'
  }),
  build({
    ...common,
    entryPoints: ['src/rules/api.ts'],
    outfile: '.cache/native/rules.js',
    platform: 'browser',
    format: 'iife',
    target: 'es2022'
  }),
  build({
    ...common,
    entryPoints: ['src/ui/app.tsx'],
    outfile: base + 'app.js',
    platform: 'browser',
    target: 'chrome115',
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

fs.copyFileSync('src/ui/index.html', base + 'index.html')
fs.copyFileSync('docs/使用说明.txt', base + '使用说明.txt')
const seen = new Set([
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
const app = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const notices = [
  `${app.productName} ${app.productSubtitle} v${app.version} · ${app.license}`,
  'Copyright (C) 2026 Starwatch contributors',
  '速览自有代码按 GNU 通用公共许可证第三版发布，不提供任何担保。第三方组件见文末各自许可。',
  '本地构建可从版本管理菜单导出同版本标签的源码。公开发行后可从下方链接下载。',
  `对应源码 / Corresponding source: https://github.com/1770968327/Starwatch/archive/refs/tags/v${app.version}.zip`,
  `${app.productSubtitle} is free software. You may redistribute and modify it under version 3 only of the`,
  'GNU General Public License as published by the Free Software Foundation, without any warranty.',
  fs.readFileSync('LICENSE', 'utf8'),
  '速览 · Third-party notices',
  '\nLXGW 975 Yuan SC (霞鹜 975 圆体) · SIL OFL 1.1\nhttps://github.com/lxgw/975Yuan/tree/' +
    fontRevision +
    '\n' +
    fs.readFileSync('assets/legal/lxgw975yuan.txt', 'utf8'),
  'The packaged software includes the following open-source components.',
  '\nshadcn/ui · https://ui.shadcn.com\n' + fs.readFileSync('assets/legal/shadcn.txt', 'utf8'),
  'Tauri 2 · https://tauri.app/'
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
  if (fs.existsSync(dir + '/LICENSE-MIT')) licenses.push('LICENSE-MIT')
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
  fs.readFileSync('assets/legal/Apache-2.0.txt', 'utf8'),
  '\nONNX Runtime · Additional notices',
  fs.readFileSync('assets/legal/onnxruntime-notices.txt', 'utf8'),
  fs.readFileSync('assets/legal/onnxruntime.txt', 'utf8')
)
fs.writeFileSync(base + 'LICENSES.txt', '\ufeff' + notices.join('\r\n'))
