// Windows portable archives are local artifacts, never Git objects.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { root, file, ensureRegular, versionPattern, read } from './git-local.mjs'

const privateFolder = '本地版本'
const currentFolder = '当前'
export const currentDir = file(privateFolder, currentFolder)
export const ensureCurrentDir = () => localFolder(currentFolder)
export function portable(v) {
  if (!versionPattern.test(v)) throw Error('版本号格式有误。')
  // Archived releases keep their original filenames and checksum manifests.
  const [major, minor, patch] = v.slice(1).split('.').map(Number)
  const legacy = major === 2 || (major === 3 && (minor < 3 || (minor === 3 && patch < 5)))
  const base = major < 2 ? '知潮AI' : legacy ? '巡星Starwatch' : '速览'
  return { appName: base + '.exe', checksum: base + '.sha256' }
}
export const version = () => 'v' + JSON.parse(read('package.json')).version

export function localFolder(...parts) {
  let parent = root
  for (const component of [privateFolder, ...parts]) {
    if (!/^[\w.\u3400-\u9fff-]+$/.test(component) || component === '.' || component === '..')
      throw Error('目录名称不符合要求。')
    parent = path.join(parent, component)
    if (!fs.existsSync(parent)) fs.mkdirSync(parent)
    const stat = fs.lstatSync(parent)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('归档目标必须为本项目下的普通目录。')
  }
  return parent
}
const stored = (v) => file(privateFolder, '程序', v)
function source(v) {
  if (!versionPattern.test(v)) throw Error('请使用 v1.6.0 这样的版本号。')
  const archive = stored(v)
  if (v === version() && !fs.existsSync(path.join(archive, portable(v).appName))) return currentDir
  return archive
}
function manifest(dir, v) {
  const { appName, checksum } = portable(v)
  const name = path.join(dir, checksum)
  ensureRegular(root, name)
  const match = /^([a-f0-9]{64})[ \t]+\*?([^/\\\r\n]+\.exe)$/i.exec(fs.readFileSync(name, 'utf8').trim())
  if (!match || match[2] !== appName) throw Error('EXE 校验文件内容无效。')
  return match[1].toLowerCase()
}
function appVersion(location) {
  if (process.platform !== 'win32') throw Error('请在 Windows 上核验便携版。')
  const command =
    "$ErrorActionPreference='Stop'; (Get-Item -LiteralPath $env:TIDE_VERIFY_PORTABLE).VersionInfo.ProductVersion"
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    env: { ...process.env, TIDE_VERIFY_PORTABLE: location },
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim()
  return 'v' + output.replace(/^(\d+\.\d+\.\d+)\.0$/, '$1')
}
export async function hashFile(full) {
  ensureRegular(root, full)
  const digest = createHash('sha256')
  for await (const part of fs.createReadStream(full)) digest.update(part)
  return digest.digest('hex')
}
export async function verifyApp(v, dir = source(v)) {
  if (!versionPattern.test(v)) throw Error('版本号格式有误。')
  const exe = path.join(dir, portable(v).appName)
  if (!fs.existsSync(exe)) throw Error(v + ' 尚无本机归档。请通过「查看版本」确认已有版本。')
  const expected = manifest(dir, v)
  if ((await hashFile(exe)) !== expected) throw Error(v + ' 可执行文件校验值不一致，已停止。')
  if (appVersion(exe) !== v) throw Error('EXE 内部版本与目标不符，未归档。请先完成打包和交付。')
  return { v, dir, exe, hash: expected }
}
export const setupFiles = ['Starwatch-Setup.exe', 'Starwatch-Setup.sha256']

export async function verifySetup(v, dir, appHash) {
  const [exe, proof] = setupFiles.map((name) => path.join(dir, name))
  ensureRegular(root, exe)
  ensureRegular(root, proof)
  const hash = await hashFile(exe)
  if (fs.readFileSync(proof, 'utf8').trim() !== hash + '  ' + setupFiles[0] || appVersion(exe) !== v)
    throw Error('安装版版本号或校验值不一致。')
  // Setup.cs embeds the expected application digest as a .NET string literal
  // and verifies the installed file against it before offering to launch.
  if (!/^[a-f0-9]{64}$/.test(appHash) || !fs.readFileSync(exe).includes(Buffer.from(appHash, 'utf16le')))
    throw Error('安装包内的程序校验值与便携版不一致。')
  return hash
}

export async function archiveSetup(v, appHash) {
  const release = file('release')
  const hash = await verifySetup(v, release, appHash)
  const dest = localFolder('程序', v)
  if (!setupFiles.some((name) => fs.existsSync(path.join(dest, name)))) {
    for (const name of setupFiles)
      fs.copyFileSync(path.join(release, name), path.join(dest, name), fs.constants.COPYFILE_EXCL)
  }
  if ((await verifySetup(v, dest, appHash)) !== hash)
    throw Error('安装版归档与发行文件不一致，已保留原归档。')
  return hash
}

export async function archiveApp(v = version()) {
  const { appName, checksum } = portable(v)
  const isCurrent = v === version()
  const info = await verifyApp(
    v,
    isCurrent && fs.existsSync(path.join(currentDir, appName)) ? currentDir : source(v)
  )
  const dest = localFolder('程序', v)
  const target = path.join(dest, appName),
    proof = path.join(dest, checksum)
  if (fs.existsSync(target) || fs.existsSync(proof)) {
    const previous = await verifyApp(v, dest)
    if (previous.hash !== info.hash) throw Error('同一版本已有不同内容，已保留原件。请先检查或更新版本号。')
  } else {
    fs.copyFileSync(info.exe, target, fs.constants.COPYFILE_EXCL)
    fs.writeFileSync(proof, info.hash + '  ' + appName + '\r\n', { flag: 'wx' })
  }
  const saved = await verifyApp(v, dest)
  console.log('版本与 SHA-256 校验通过。文件位于 ' + path.relative(root, saved.exe))
  return saved
}
function archivedVersions() {
  const dir = file(privateFolder, '程序')
  if (!fs.existsSync(dir) || fs.lstatSync(dir).isSymbolicLink()) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((x) => x.isDirectory())
    .map((x) => x.name)
    .filter((v) => versionPattern.test(v))
}
export async function listApps(verify = false) {
  const { appName } = portable(version())
  const names = new Set(archivedVersions())
  if (fs.existsSync(path.join(currentDir, appName))) names.add(version())
  if (!names.size) {
    console.log('本机没有可用 EXE。源码克隆不会带入便携程序。')
    return
  }
  let broken = false
  console.log('\nWindows 便携程序 · 本机记录')
  for (const v of [...names].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) {
    const dir = source(v)
    const label = dir === currentDir ? '当前版' : '本地版本'
    try {
      ensureRegular(root, path.join(dir, portable(v).appName))
      const hash = verify ? (await verifyApp(v, dir)).hash : manifest(dir, v)
      const hasSetup = setupFiles.some((name) => fs.existsSync(path.join(dir, name)))
      if (verify && hasSetup) await verifySetup(v, dir, hash)
      console.log(
        '  ' +
          v.padEnd(11) +
          (hasSetup ? '便携版和安装版' : label) +
          '   ' +
          hash.slice(0, 12) +
          '…  ' +
          (verify ? '已核验' : '')
      )
    } catch {
      broken = true
      console.log('  ' + v + ' 文件缺失、格式有误或核验失败')
    }
  }
  if (
    verify &&
    fs.existsSync(path.join(currentDir, appName)) &&
    fs.existsSync(path.join(stored(version()), appName))
  ) {
    const current = await verifyApp(version(), currentDir)
    if (current.hash !== manifest(stored(version()), version()))
      throw Error('当前版与已归档的同版本程序校验值不同，请分别核实文件来源。')
    console.log('  当前版程序与 ' + version() + ' 的归档副本一致。')
  }
  if (broken) throw Error('有版本需要检查，请勿使用有问题的副本。')
  if (!verify) console.log('显示校验文件中的摘要。取出程序时会核验实际文件和版本号。')
}
