// Build a per-user NSIS installer and embed it in a native WPF window.
// No installer logic runs inside the installed Tauri app.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { file, ensureRegular, root, read } from './git-local.mjs'
import { hashFile, verifyApp, version } from './versions.mjs'

const qa = process.argv.includes('--test')
const id = randomBytes(10).toString('hex')
const tag = version()
const { productSubtitle } = JSON.parse(read('package.json'))
assert.match(productSubtitle, /^[A-Z]{2,16}$/)
assert.match(tag, /^v\d+\.\d+\.\d+$/)
const release = file('release')
const { exe, hash } = await verifyApp(tag, release)
const bytes = fs.statSync(exe).size
const src = file('scripts', 'installer')
const out = file('.cache', qa ? 'setup-test-' + id : 'installer')
fs.mkdirSync(out, { recursive: true })
assert.equal(fs.realpathSync.native(out), out)
const nsis = [
  process.env.MAKENSIS,
  path.join(process.env.LOCALAPPDATA, 'tauri/NSIS-3.13/makensis.exe'),
  path.join(process.env['ProgramFiles(x86)'], 'NSIS/makensis.exe'),
  path.join(process.env.ProgramFiles, 'NSIS/makensis.exe')
].find((p) => p && fs.existsSync(p))
if (!nsis) throw Error('缺少 NSIS 3。安装后可设置 MAKENSIS 指向 makensis.exe。')
const framework = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319')
const csc = path.join(framework, 'csc.exe')
const icon = file('out', 'native-ui', 'app.ico')
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', windowsHide: true })
const kib = Math.ceil(bytes / 1024) + 1024
const key = qa
  ? 'Software\\Starwatch-Installer-QA-' + id
  : 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Starwatch'
run(nsis, [
  '/V2',
  '/INPUTCHARSET',
  'UTF8',
  '/DOUT=' + out,
  '/DICON=' + icon,
  '/DSOURCE=' + exe,
  '/DVERSION=' + tag.slice(1),
  '/DKIB=' + kib,
  ...(qa ? ['/DQAID=' + id] : []),
  path.join(src, 'Installer.nsi')
])
const core = path.join(out, 'Core.exe')
const generated = path.join(out, 'Version.cs')
const v = tag.slice(1)
fs.writeFileSync(
  generated,
  [
    'using System.Reflection;',
    '[assembly:AssemblyTitle("速览安装程序")]',
    '[assembly:AssemblyProduct("速览")]',
    '[assembly:AssemblyCompany("Starwatch")]',
    '[assembly:AssemblyVersion("' + v + '.0")]',
    '[assembly:AssemblyFileVersion("' + v + '.0")]',
    '[assembly:AssemblyInformationalVersion("' + v + '")]',
    'internal static class Build {',
    'internal const string Subtitle = "' + productSubtitle + '";',
    'internal const string Key = @"' + key + '";',
    'internal const string Version = "' + v + '";',
    'internal const long AppBytes = ' + bytes + ';',
    'internal const int SizeMiB = ' + Math.ceil(kib / 1024) + ';',
    'internal const string CoreHash = "' + (await hashFile(core)) + '";',
    'internal const string AppHash = "' + hash + '";',
    '}'
  ].join('\n')
)
const target = path.join(out, qa ? 'Check.exe' : 'Starwatch-Setup.exe')
const refs = ['WindowsBase', 'PresentationFramework', 'PresentationCore'].map((n) =>
  path.join(framework, 'WPF', n + '.dll')
)
run(csc, [
  '/nologo',
  '/utf8output',
  '/codepage:65001',
  '/platform:x64',
  '/optimize+',
  '/target:' + (qa ? 'exe' : 'winexe'),
  '/main:' + (qa ? 'Check' : 'Setup'),
  '/out:' + target,
  '/win32icon:' + icon,
  '/win32manifest:' + path.join(src, 'setup.manifest'),
  ...[...refs, 'System.Xaml.dll', 'System.Windows.Forms.dll', 'Microsoft.CSharp.dll'].map(
    (p) => '/reference:' + p
  ),
  '/resource:' + core + ',core',
  '/resource:' + path.join(src, 'Wizard.xaml') + ',wizard',
  '/resource:' + file('assets', 'orbit.png') + ',sky',
  '/resource:' + file('out', 'native-ui', 'logo.png') + ',logo',
  generated,
  path.join(src, 'Setup.cs'),
  ...(qa ? [path.join(src, 'Check.cs')] : [])
])
if (qa) {
  run(target, [out])
  for (const pathToRemove of [target, core]) {
    ensureRegular(root, pathToRemove)
    assert.equal(path.dirname(fs.realpathSync.native(pathToRemove)), out)
    fs.unlinkSync(pathToRemove)
  }
} else {
  const digest = await hashFile(target)
  const staged = path.join(release, path.basename(target))
  const proof = path.join(release, 'Starwatch-Setup.sha256')
  for (const p of [staged, proof]) if (fs.existsSync(p)) ensureRegular(root, p)
  fs.copyFileSync(target, staged)
  assert.equal(await hashFile(staged), digest)
  fs.writeFileSync(proof, digest + '  Starwatch-Setup.exe\r\n')
  console.log(tag, 'Windows x64', staged, fs.statSync(staged).size, digest)
}
