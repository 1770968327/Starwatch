// Local-only maintenance. No external repository, push, reset, or in-place restore.
import { spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import path from 'node:path'
import {
  root,
  file,
  read,
  git,
  hooks,
  ensureRoot,
  requireHooks,
  requireClean,
  ensureRegular,
  versionPattern
} from './git-local.mjs'
import {
  version,
  currentDir,
  archiveApp,
  archiveSetup,
  verifyApp,
  verifySetup,
  listApps,
  localFolder,
  hashFile
} from './versions.mjs'

const config = (key, local = false) =>
  git(['config', ...(local ? ['--local'] : []), '--get', key], undefined, [0, 1])
const head = () => git(['rev-parse', '--verify', '--quiet', 'HEAD'], undefined, [0, 1])
const branch = () => git(['symbolic-ref', '--short', '-q', 'HEAD'], undefined, [0, 1])
const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 17)
const filename = (dir, name) => {
  const target = path.join(localFolder(dir), name)
  if (fs.existsSync(target)) throw Error('目标文件已经存在，未覆盖。请稍后再试。')
  return target
}
const tool = (script, args, input) => {
  const result = spawnSync(process.execPath, [file('scripts', script), ...args], {
    cwd: root,
    windowsHide: true,
    shell: false,
    stdio: ['pipe', 'inherit', 'inherit'],
    input
  })
  if (result.status !== 0) throw Error('操作已停止。请检查上面的提示。')
}
const audit = () => tool('privacy.mjs', ['--all'])

function setup() {
  const previous = config('core.hooksPath')
  if (previous && previous !== '.githooks')
    throw Error('检测到已有钩子目录，未修改。请先核对 core.hooksPath。')
  for (const h of hooks) {
    ensureRegular(root, file('.githooks', h))
    if (!previous && fs.existsSync(file('.git', 'hooks', h)))
      throw Error('检测到同名 Git 钩子，未修改。请先人工合并设置。')
  }
  for (const key of ['user.name', 'user.email']) {
    if (!config(key, true))
      git(['config', '--local', key, key === 'user.name' ? 'Tide News' : 'tide-news@users.invalid'])
  }
  for (const [key, value] of Object.entries({
    'core.hooksPath': '.githooks',
    'core.quotePath': 'false',
    'core.autocrlf': 'false',
    'user.useConfigOnly': 'true',
    'push.default': 'nothing'
  }))
    git(['config', '--local', key, value])
  requireHooks()
  console.log('已设置当前仓库的 Git 钩子、提交身份与推送保护。未更改全局设置。')
  audit()
}

async function status() {
  console.log('\n巡星 Starwatch · 源码 ' + version())
  console.log(git(['status', '--short', '--branch', '-uall']))
  console.log(
    '远程仓库数量 ' +
      git(['remote']).split('\n').filter(Boolean).length +
      ' · 保护配置 ' +
      (config('core.hooksPath') === '.githooks' ? '已指定' : '待设置')
  )
  if (head()) {
    console.log('\n最近 6 次保存')
    console.log(git(['log', '-6', '--oneline', '--decorate=short']))
    const tags = git(['tag', '--sort=-version:refname', '--list', 'v*'])
      .split('\n')
      .filter((x) => versionPattern.test(x))
    console.log('\n源码标签  ' + (tags.join('  ') || '暂无'))
  }
  await listApps()
}

function assertIdle() {
  if (!branch()) throw Error('当前没有处在分支上，请先检查 git status。')
  for (const state of [
    'MERGE_HEAD',
    'REVERT_HEAD',
    'CHERRY_PICK_HEAD',
    'rebase-merge',
    'rebase-apply',
    'sequencer'
  ]) {
    if (fs.existsSync(path.resolve(root, git(['rev-parse', '--git-path', state]))))
      throw Error('有未完成的 Git 操作。请先运行 git status 按提示处理。')
  }
}
async function saveProgress(ask) {
  assertIdle()
  const changes = () => git(['status', '--porcelain=v1', '-uall'])
  const review = changes()
  if (!review) {
    console.log('没有需要保存的源码改动。')
    return
  }
  audit()
  const partial = git(['diff', '--cached', '--name-status', '--no-ext-diff'])
  console.log('\n当前分支 ' + branch())
  console.log(
    partial ? '只提交已暂存的内容，其他改动仍在工作目录。' : '将保存下列改动，包含列出的新增和删除。'
  )
  console.log(partial || review)
  const message = await ask('写一句改动说明，直接回车取消\n> ')
  if (!message) {
    console.log('已取消。')
    return
  }
  if (message.length > 150 || /[\x00-\x1f\x7f]/.test(message)) throw Error('请使用 150 字以内的单行说明。')
  tool('privacy.mjs', ['--message', '-'], message + '\n')
  if ((await ask('确认保存到本机？输入 Y 确认，其余取消  ')).toUpperCase() !== 'Y') {
    console.log('已取消，未暂存新文件。')
    return
  }
  if (review !== changes() || partial !== git(['diff', '--cached', '--name-status', '--no-ext-diff']))
    throw Error('文件清单发生了变化，请重新检查。')
  if (!partial) git(['add', '--all', '--', '.'])
  tool('privacy.mjs', ['--staged'])
  git(['commit', '-F', '-'], message + '\n')
  console.log('已保存在本机  ' + git(['log', '-1', '--oneline']))
  if (changes()) console.log('仍有未提交内容。请用选项 1 查看。')
}
async function backup() {
  if (!head()) throw Error('请先保存一次进度。')
  assertIdle()
  requireClean()
  audit()
  const sha = git(['rev-parse', '--short=10', 'HEAD'])
  const target = filename('源码', '巡星Starwatch-' + sha + '-' + stamp() + '.bundle')
  git(['bundle', 'create', target, '--branches', '--tags', 'HEAD'])
  git(['bundle', 'verify', target])
  if (
    !git(['bundle', 'list-heads', target])
      .split('\n')
      .some((line) => line === head() + ' HEAD')
  )
    throw Error('备份缺少当前提交。')
  fs.writeFileSync(target + '.sha256', (await hashFile(target)) + '  ' + path.basename(target) + '\r\n', {
    flag: 'wx'
  })
  console.log('已备份并校验本地分支、标签和当前提交。文件位于 ' + path.relative(root, target))
  console.log('请把备份和同名 .sha256 校验文件一起复制到另一块可信磁盘。')
}
function availableBackups() {
  const folder = localFolder('源码')
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isFile() && /^(?:知潮AI|巡星Starwatch)-[a-f0-9]{10,64}-\d{17}\.bundle$/.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => b.slice(-24).localeCompare(a.slice(-24)))
}
async function restoreBackup(name) {
  if (!availableBackups().includes(name)) throw Error('请选择「本地版本」中由本工具生成的历史备份。')
  const location = path.join(localFolder('源码'), name)
  const proof = location + '.sha256'
  if (!fs.existsSync(proof)) throw Error('缺少备份的 SHA-256 校验文件，请核对原来的备份位置。')
  ensureRegular(root, proof)
  if (
    fs.statSync(proof).size > 512 ||
    fs.readFileSync(proof, 'utf8').trim() !== (await hashFile(location)) + '  ' + name
  )
    throw Error('备份校验未通过，未创建副本。请换用可信的完整文件。')
  git(['bundle', 'verify', location])
  const lines = git(['bundle', 'list-heads', location])
    .split('\n')
    .map((s) => s.split(' '))
  const refs = lines.filter(([, ref]) => /^refs\/(heads|tags)\//.test(ref))
  const commit = lines.find(([, ref]) => ref === 'HEAD')?.[0]
  const chosen =
    refs.find(([id, ref]) => id === commit && ref === 'refs/heads/main') ||
    refs.find(([id, ref]) => id === commit && ref.startsWith('refs/heads/'))
  if (!chosen || refs.length + 1 !== lines.length) throw Error('备份中的分支记录不完整。')
  const dest = filename('恢复', '巡星Starwatch-' + stamp())
  fs.mkdirSync(dest)
  const here = (...args) =>
    git(['-c', 'protocol.allow=never', '-c', 'protocol.file.allow=always', '-C', dest, ...args])
  const defaults = {
    'push.default': 'nothing',
    'user.name': 'Tide News',
    'user.email': 'tide-news@users.invalid',
    'user.useConfigOnly': 'true',
    'core.quotePath': 'false',
    'core.autocrlf': 'false',
    'core.hooksPath': '.githooks'
  }
  // The destination did not exist before this operation. Only unpack after checking all refs.
  here(
    'clone',
    '--quiet',
    '--no-checkout',
    '--template=',
    '--origin',
    'origin',
    '--branch',
    chosen[1].slice(11),
    ...Object.entries(defaults).flatMap(([k, v]) => ['-c', k + '=' + v]),
    '--',
    location,
    '.'
  )
  for (const [id, ref] of refs) {
    if (ref.startsWith('refs/heads/') && ref !== chosen[1]) here('branch', '--no-track', ref.slice(11), id)
    if (here('rev-parse', '--verify', ref) !== id) throw Error('副本引用与备份不一致，请保留原备份。')
  }
  here('remote', 'remove', 'origin')
  here('fsck', '--full')
  if (here('rev-parse', 'HEAD') !== commit || here('remote')) throw Error('恢复的副本未通过校验。')
  here('restore', '--source=HEAD', '--staged', '--worktree', '--', '.')
  if (here('status', '--porcelain=v1')) throw Error('副本存在未预期的改动，请保留原备份。')
  console.log('恢复完成 · 已保留原工程及备份。新副本位于 ' + path.relative(root, dest))
  console.log('确认内容可信后，可在新目录运行 npm run privacy。依赖和模型按 README 单独还原。')
}
async function pickBackup(ask) {
  const names = availableBackups()
  if (!names.length)
    throw Error('当前没有可选备份。请用选项 4 备份，或将已有备份及同名校验文件放入「本地版本\\源码」。')
  console.log('按备份时间从新到旧排列。只恢复自己信任的备份。')
  names.forEach((name, i) => console.log('  ' + (i + 1) + '  ' + name))
  const pick = await ask('输入编号以创建新副本，回车取消  ')
  if (!pick) return
  if (!/^[1-9]\d*$/.test(pick) || !names[Number(pick) - 1]) throw Error('无效的备份编号。')
  await restoreBackup(names[Number(pick) - 1])
}
function exportZip(v = 'HEAD') {
  if (v !== 'HEAD' && !versionPattern.test(v)) throw Error('请指定 HEAD 或形如 v1.6.0 的源码标签。')
  const ref = v === 'HEAD' ? v : 'refs/tags/' + v
  const sha = git(['rev-parse', '--verify', '--quiet', ref + '^{commit}'], undefined, [0, 1])
  if (!sha) throw Error('找不到对应源码提交。请用选项 1 区分源码标签和便携程序。')
  audit()
  const name = '巡星Starwatch-' + v + '-' + sha.slice(0, 10)
  const target = filename('导出', name + '-' + stamp() + '.zip')
  git(['archive', '--format=zip', '--prefix=' + name + '/', '--output', target, sha])
  console.log('已导出 ' + v + ' 的已提交源码。文件位于 ' + path.relative(root, target))
}
async function tag() {
  const v = version()
  if (branch() !== 'main') throw Error('请在 main 分支上标记正式版本。')
  if (!versionPattern.test(v) || !head()) throw Error('请先检查版本号并提交源码。')
  if (git(['tag', '--list', v])) throw Error(v + ' 标签已存在，已保留原标签。')
  assertIdle()
  requireClean()
  audit()
  const lock = JSON.parse(read('package-lock.json'))
  if ([lock.version, lock.packages[''].version].some((x) => 'v' + x !== v))
    throw Error('package-lock.json 版本号不一致。')
  if (
    !read('CHANGELOG.md')
      .split(/\r?\n/)
      .some((s) => s === '## ' + v || s.startsWith('## ' + v + ' '))
  )
    throw Error('请先更新 CHANGELOG.md 对应的二级版本标题。')
  if (!fs.existsSync(path.join(currentDir, '巡星Starwatch.exe')))
    throw Error('请先运行 npm run pack 和 npm run deliver。')
  const commit = head()
  const staged = await verifyApp(v, file('release'))
  const current = await verifyApp(v, currentDir)
  if (staged.hash !== current.hash) throw Error('请先交付本次构建的便携版。')
  await verifySetup(v, file('release'), current.hash)
  const info = await archiveApp(v)
  const installer = await archiveSetup(v, info.hash)
  requireClean()
  if (commit !== head()) throw Error('当前提交已改变，未创建标签。')
  git([
    'tag',
    '-a',
    v,
    '-m',
    '巡星 Starwatch ' +
      v +
      '\n\nWindows x64 SHA-256 ' +
      info.hash +
      '\nWindows x64 Setup SHA-256 ' +
      installer,
    commit
  ])
  console.log('已在本机标记 ' + v + ' · ' + commit.slice(0, 10) + '。未发布到网络。')
}
function guide() {
  tool('guide.mjs', [])
  if (process.platform === 'win32') {
    const res = spawnSync('explorer.exe', [file('docs', '版本管理教程.html')], {
      cwd: root,
      windowsHide: true,
      shell: false
    })
    if (res.error) console.log('请直接双击 docs/版本管理教程.html。')
  }
}

async function menu() {
  const ui = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: !!process.stdin.isTTY
  })
  const answers = ui[Symbol.asyncIterator]()
  const ask = async (label) => {
    process.stdout.write(label)
    const value = await answers.next()
    if (value.done) throw Error('输入已关闭。')
    return value.value.trim()
  }
  try {
    while (true) {
      console.log('\n  巡星 Starwatch  /  本地版本管理  ' + version() + '\n')
      console.log('  1  查看改动和历史版本       2  保存进度到 Git')
      console.log('  3  检查隐私和提交历史       4  备份全部源码历史')
      console.log('  5  导出指定版本源码 ZIP     6  核验并取出 EXE')
      console.log('  7  打开离线教程             8  从备份恢复副本\n  0  退出\n')
      let action
      try {
        action = await ask('  输入数字后按回车  ')
      } catch {
        return
      }
      if (action === '0') return
      try {
        switch (action) {
          case '1':
            await status()
            break
          case '2':
            await saveProgress(ask)
            break
          case '3':
            audit()
            break
          case '4':
            await backup()
            break
          case '5':
            exportZip((await ask('源码标签，如 v3.0.0，回车导出最近一次提交  ')) || 'HEAD')
            break
          case '6':
            await archiveApp((await ask('程序版本，如 v3.0.0，回车使用 ' + version() + '  ')) || version())
            break
          case '7':
            guide()
            break
          case '8':
            await pickBackup(ask)
            break
          default:
            console.log('请使用菜单中列出的数字。')
        }
      } catch (err) {
        report(err)
      }
    }
  } finally {
    ui.close()
  }
}
function report(err) {
  console.error(err?.code ? '操作未完成，请检查文件权限和可用空间。' : err.message)
}
try {
  ensureRoot()
  const [op = 'menu', arg] = process.argv.slice(2)
  switch (op) {
    case 'menu':
      await menu()
      break
    case 'setup':
      setup()
      break
    case 'status':
      await status()
      break
    case 'backup':
      await backup()
      break
    case 'restore':
      await restoreBackup(arg)
      break
    case 'export':
      exportZip(arg)
      break
    case 'app':
      await archiveApp(arg)
      break
    case 'verify':
      await listApps(true)
      break
    case 'tag':
      await tag()
      break
    default:
      throw Error('没有这个操作，请运行 node scripts/repo.mjs menu。')
  }
} catch (err) {
  report(err)
  process.exitCode = 1
}
