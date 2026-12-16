import { filenames } from './fonts.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { extractFile, listPackage } from '@electron/asar'

const filename = '巡星Starwatch.exe'
const exe = path.resolve('release', filename)
const archive = path.resolve('release', 'win-unpacked', 'resources', 'app.asar')
const out = path.resolve(filename)
const hashFile = async (p) => {
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(p)) hash.update(chunk)
  return hash.digest('hex')
}
const names = listPackage(archive).map((name) => name.replace(/^[/\\]/, ''))
const mustShip = [
  'out/main.cjs',
  'out/preload.cjs',
  'out/local-worker.cjs',
  'out/native/onnxruntime.dll',
  'out/native/onnxruntime_binding.node',
  'out/translation-model/hashes.json',
  ...Object.keys(JSON.parse(fs.readFileSync('assets/translation-model/hashes.json', 'utf8')).hashes).map(
    (f) => 'out/translation-model/' + f
  ),
  ...filenames.map((name) => 'out/ui/' + name),
  'out/ui/app.css',
  'out/ui/theme.css',
  'out/ui/index.html',
  'out/ui/logo.png',
  'out/ui/app.ico',
  'out/ui/orbit.webp',
  'out/ui/app.js',
  'out/ui/seed.json',
  'out/ui/使用说明.txt',
  'out/ui/LICENSES.txt'
]
for (const name of mustShip) {
  const native = path.normalize(name)
  assert.ok(names.includes(native), 'Missing file in packaged app: ' + name)
  assert.ok(extractFile(archive, native).equals(fs.readFileSync(native)), 'Outdated packaged file: ' + name)
}
for (const name of names) {
  assert.ok(
    /^(out(?:[\\/]|$)|package\.json$)/.test(name) && !/\.(?:db|sqlite|env|log)$/.test(name),
    'Unexpected content: ' + name
  )
}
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
fs.copyFileSync(exe, out)
assert.equal(await hashFile(out), checksum)
fs.writeFileSync(manifest, checksum + '  ' + filename + '\r\n')
console.log('Verified', out, 'size', size, 'sha256', checksum)
if (process.argv.includes('--screens')) {
  const shots = {
    Codex本机用量: 'usage-release/settings',
    Codex用量: 'usage-release/overview',
    Codex模型用量: 'usage-release/models',
    Codex月度趋势: 'usage-release/month',
    Codex明细: 'usage-release/details',
    Codex额度保护: 'usage-release/guard',
    Codex用量深色: 'usage-release/compact-overview',
    Codex额度保护深色: 'usage-release/compact-guard',
    今日速览: 'archive-views/full',
    新闻简报: 'archive-views/brief',
    深色模式: 'archive-views/night',
    推送设置: 'archive-views/channels',
    阅读详情: 'reader-review/window',
    窗口阅读: 'reader-review/reading-image',
    Codex设置: 'full-text-qa/codex-settings',
    Codex模型: 'full-text-qa/codex-models',
    全文翻译入口: 'full-text-qa/original',
    全文翻译: 'full-text-qa/chinese',
    中文段落: 'full-text-qa/paragraphs',
    中英对照: 'full-text-qa/side-by-side',
    双语目录: 'full-text-qa/bilingual',
    翻译表格: 'full-text-qa/table',
    翻译末段: 'full-text-qa/end',
    继续翻译: 'full-text-qa/pause',
    本地中文翻译: 'reader-review/compact-translation',
    云端失败时本地翻译: 'translation-review/tibo-zh',
    正文末段: 'reader-review/end',
    阅读大图: 'reader-review/zoom',
    X关注: 'archive-views/x-accounts',
    官方更新: 'archive-views/product-updates',
    Anatoli: 'archive-views/anatoli',
    内容筛选: 'archive-views/settings',
    GitHub精选: 'github-projects-qa/github',
    GitHub项目: 'github-projects-qa/github',
    潜力项目: 'github-projects-qa/potential',
    GEO项目: 'github-projects-qa/geo',
    GitHub筛选: 'github-projects-qa/filters',
    GitHub经典: 'github-projects-qa/classic',
    GitHub详情: 'github-projects-qa/project',
    GitHub深色: 'github-projects-qa/dark',
    SEO项目: 'github-projects-qa/seo',
    UI项目: 'github-projects-qa/ui'
  }
  fs.mkdirSync('预览', { recursive: true })
  for (const [name, key] of Object.entries(shots))
    fs.copyFileSync('.cache/' + key + '.png', '预览/' + name + '.png')
  console.log('Screenshots:', Object.keys(shots).join(', '))
}
