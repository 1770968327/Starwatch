// Build-time tool only. No dependency on Node.js on users' machines.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { read, file } from './git-local.mjs'
import { version, verifyApp, hashFile, portable } from './versions.mjs'
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('请在 Windows x64 中构建')
const env = { ...process.env }
// A portable MSVC + Rust installation may be used on this build machine.
// Never store machine paths or tool installation data in the repository.
if (!env.CARGO_HOME && fs.existsSync('.cache/toolchain.json')) {
  const local = JSON.parse(read('.cache/toolchain.json'))
  for (const key of [
    'CARGO_HOME',
    'RUSTUP_HOME',
    'CARGO_TARGET_DIR',
    'WindowsSdkDir',
    'WindowsSDKVersion',
    'VCToolsInstallDir',
    'INCLUDE',
    'LIB',
    'CARGO_BUILD_JOBS'
  ]) {
    if (local[key]) env[key] = local[key]
  }
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH')
  if (local.pathPrefix) env[pathKey] = local.pathPrefix + ';' + env[pathKey]
}
const cargo = (args, pipe = false) =>
  execFileSync('cargo', args, {
    env,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: pipe ? ['ignore', 'pipe', 'inherit'] : 'inherit'
  })
const root = file('release')
const v = version()
const { appName: name, checksum } = portable(v)
const exe = path.join(root, name)
function rustNotices() {
  const packages = JSON.parse(
    cargo(
      ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc'],
      true
    )
  ).packages
  const entries = [],
    texts = new Map()
  for (const p of packages.filter((p) => p.source).sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = path.dirname(p.manifest_path)
    const names = fs
      .readdirSync(dir)
      .filter(
        (f) => /^(LICEN[CS]E|COPYING|NOTICE)(?:[.-].*)?$/i.test(f) && fs.statSync(path.join(dir, f)).isFile()
      )
    entries.push(
      [p.name, p.version, p.license, p.repository || 'https://crates.io/crates/' + p.name].join('  ')
    )
    for (const f of names) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8').trim()
      if (!texts.has(text)) texts.set(text, [])
      texts.get(text).push(p.name)
    }
  }
  const base = fs
    .readFileSync('out/native-ui/LICENSES.txt', 'utf8')
    .split('\n\nStarwatch Rust dependencies\n')[0]
  fs.writeFileSync(
    'out/native-ui/LICENSES.txt',
    base +
      '\n\nStarwatch Rust dependencies\n' +
      entries.join('\n') +
      '\n\n' +
      [...texts].map(([text, list]) => [list.join(', '), text].join('\n')).join('\n\n')
  )
}
switch (process.argv[2]) {
  case 'build': {
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'))
    for (const manifest of ['src-tauri/Cargo.toml', 'engine/Cargo.toml']) {
      if ('v' + conf.version !== v || !read(manifest).includes('version = "' + conf.version + '"'))
        throw Error('请统一 npm、Tauri、Rust 版本号')
    }
    rustNotices()
    cargo(['build', '--locked', '--release', '-p', 'starwatch'])
    fs.mkdirSync(root, { recursive: true })
    if (fs.lstatSync(root).isSymbolicLink()) throw Error('发布目录不允许使用链接')
    for (const f of [exe, path.join(root, checksum)]) {
      if (fs.existsSync(f) && (!fs.lstatSync(f).isFile() || fs.lstatSync(f).isSymbolicLink()))
        throw Error('请检查发布路径')
    }
    fs.copyFileSync(path.resolve(env.CARGO_TARGET_DIR || 'target', 'release/starwatch.exe'), exe)
    fs.writeFileSync(path.join(root, checksum), (await hashFile(exe)) + '  ' + name + '\r\n')
    await verifyApp(v, root)
    console.log('Built', v, exe)
    break
  }
  case 'test':
    cargo(['test', '--locked', '--release', '--workspace'])
    break
  case 'live':
    cargo([
      'test',
      '--locked',
      '--release',
      '-p',
      'starwatch-engine',
      '--test',
      'sync',
      '--',
      '--ignored',
      '--nocapture'
    ])
    break
  case 'upgrade':
    cargo(['run', '--locked', '--release', '-p', 'starwatch-engine', '--example', 'verify_upgrade'])
    break
  case 'start':
    await verifyApp(v, root)
    spawn(exe, [], { stdio: 'ignore', detached: true }).unref()
    break
  default:
    throw Error('未知构建命令')
}
