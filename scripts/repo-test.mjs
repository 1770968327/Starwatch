// Exercise the same CLI that the Windows menu calls. Operate only in this test's temporary repositories.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { file, hooks } from './git-local.mjs'
import { portable } from './versions.mjs'

test('便携版按发行版本识别新旧应用名和校验文件', () => {
  for (const [v, base] of [
    ['v1.6.0', '知潮AI'],
    ['v2.0.0', '巡星Starwatch'],
    ['v3.3.4', '巡星Starwatch'],
    ['v3.3.5', '速览'],
    ['v3.10.0', '速览'],
    ['v4.0.0', '速览']
  ]) {
    assert.deepEqual(portable(v), { appName: base + '.exe', checksum: base + '.sha256' })
  }
})

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-versions-'))
const src = path.join(temp, '项目 甲'),
  restored = path.join(temp, '恢复后的项目')
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
Object.assign(env, {
  GIT_ALLOW_PROTOCOL: 'file',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: path.join(temp, 'isolated.gitconfig'),
  GIT_TERMINAL_PROMPT: '0'
})
const run = (exe, args, { cwd = src, input, reject = false } = {}) => {
  const r = spawnSync(exe, args, { cwd, input, windowsHide: true, env, encoding: 'utf8', shell: false })
  assert.ifError(r.error)
  const output = r.stdout + r.stderr
  if (reject) assert.notEqual(r.status, 0, 'The operation should have been stopped')
  else assert.equal(r.status, 0, output)
  return output.trim()
}
const git = (...args) => run('git', args)
const repo = (args, opts) => run(process.execPath, ['scripts/repo.mjs', ...args], opts)
const menu = (...lines) => repo(['menu'], { input: [...lines, '0', ''].join('\n') })
const write = (name, data) => fs.writeFileSync(path.join(src, name), data)
const log = () => git('log', '-1', '--format=%s')
const output = path.join(src, '本地版本', '源码')
const sample = 'v1.6.0'

test('Windows 版本管理菜单与备份恢复', async (t) => {
  t.after(() => {
    if (
      path.dirname(temp) === os.tmpdir() &&
      path.basename(temp).startsWith('tide-versions-') &&
      fs.realpathSync.native(temp) === path.join(fs.realpathSync.native(os.tmpdir()), path.basename(temp))
    )
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
  })
  for (const folder of ['scripts', '.githooks']) fs.mkdirSync(path.join(src, folder), { recursive: true })
  git('init', '-b', 'main', '-q')
  for (const name of [
    '.gitignore',
    '.gitattributes',
    ...hooks.map((h) => '.githooks/' + h),
    ...['repo', 'privacy', 'git-local', 'versions'].map((s) => 'scripts/' + s + '.mjs')
  ]) {
    fs.copyFileSync(file(name), path.join(src, name))
  }
  for (const h of hooks) fs.chmodSync(path.join(src, '.githooks', h), 0o755)
  write('README.md', '第一次保存\n')
  write('package.json', JSON.stringify({ version: sample.slice(1) }) + '\n')
  write('CHANGELOG.md', '## ' + sample + '\n')
  write('.env', 'excluded\n')
  await t.test('初始化只作用于本地仓库，重复执行可用，无远程', () => {
    repo(['setup'])
    repo(['setup'])
    assert.equal(git('config', '--local', 'user.email'), 'tide-news@users.invalid')
    assert.equal(git('config', '--local', 'push.default'), 'nothing')
    assert.equal(git('remote'), '')
    assert.ok(!fs.existsSync(env.GIT_CONFIG_GLOBAL))
    git('add', '--all')
    git('update-index', '--chmod=+x', ...hooks.map((h) => '.githooks/' + h))
    git('commit', '-q', '-m', '初始版本')
    git('tag', '-a', sample, '-m', '已有版本')
    assert.match(menu('1', '3'), /源码标签\s+v1\.6\.0/)
  })
  await t.test('旧构建缓存不会被识别为程序归档', () => {
    const cache = path.join(src, '.cache', 'prior-1.2.3')
    fs.mkdirSync(cache, { recursive: true })
    fs.writeFileSync(path.join(cache, '知潮AI.exe'), 'stale')
    const status = repo(['verify'])
    assert.match(status, /本机没有可用 EXE/)
    assert.doesNotMatch(status, /v1\.2\.3/)
  })
  await t.test('取消保存不会暂存工作区，未提交时不创建误导性历史备份', () => {
    write('README.md', '新的内容\n')
    assert.match(menu('2', '测试取消', 'N'), /已取消/)
    assert.equal(git('diff', '--cached', '--name-only'), '')
    assert.equal(log(), '初始版本')
    assert.match(repo(['backup'], { reject: true }), /还有修改/)
  })
  await t.test('提交说明检查先于暂存。正常保存可用，重复点击无多余提交', () => {
    const dummy = 'sk-' + 'z'.repeat(28)
    const refusal = menu('2', dummy)
    assert.ok(!refusal.includes(dummy))
    assert.match(refusal, /隐私检查拦截/)
    assert.equal(git('diff', '--cached', '--name-only'), '')
    assert.match(menu('2', '保存中文与空格 & 符号', 'Y', '2'), /没有需要保存的/)
    assert.equal(log(), '保存中文与空格 & 符号')
    assert.equal(git('status', '--porcelain'), '')
  })
  await t.test('部分暂存仅提交选中的内容，其他修改保留', () => {
    write('README.md', '已选内容\n')
    git('add', 'README.md')
    write('README.md', '还有其他内容\n')
    assert.match(menu('2', '保存选中部分', 'y'), /仍有未提交/)
    assert.equal(git('show', 'HEAD:README.md'), '已选内容')
    assert.equal(fs.readFileSync(path.join(src, 'README.md'), 'utf8').trim(), '还有其他内容')
    menu('2', '完成修改', 'Y')
    assert.equal(git('status', '--porcelain'), '')
  })
  await t.test('导出历史 ZIP 包含源码，不含用户数据，不能穿越目录或移动旧标签', () => {
    const old = git('rev-parse', sample)
    assert.match(repo(['export', sample]), /已导出/)
    const exportsDir = path.join(src, '本地版本', '导出')
    const zip = fs.readdirSync(exportsDir).find((f) => f.endsWith('.zip'))
    const data = fs.readFileSync(path.join(exportsDir, zip))
    assert.ok(data.includes(Buffer.from('/README.md')))
    assert.ok(!data.includes(Buffer.from('/.env')))
    assert.match(repo(['export', '../v2.0.0'], { reject: true }), /请指定/)
    assert.match(repo(['export', 'v7.8.9'], { reject: true }), /找不到/)
    assert.match(repo(['app', '..'], { reject: true }), /版本号/)
    assert.match(repo(['tag'], { reject: true }), /已存在/)
    assert.equal(git('rev-parse', sample), old)
  })
  await t.test('完整备份可克隆到新目录并恢复本地保护、所有分支、标签和提交', () => {
    git('branch', 'feature/example', sample)
    assert.match(menu('4'), /已备份并校验/)
    assert.ok(!fs.readdirSync(output).some((name) => name.endsWith('.zip')))
    const bundle = path.join(
      output,
      fs.readdirSync(output).find((f) => f.endsWith('.bundle'))
    )
    git('bundle', 'verify', bundle)
    git('clone', '--quiet', '-b', 'main', bundle, restored)
    const copy = (...args) => run('git', args, { cwd: restored })
    assert.equal(copy('rev-parse', 'origin/feature/example'), git('rev-parse', 'feature/example'))
    copy('switch', '-c', 'feature/example', '--no-track', 'origin/feature/example')
    copy('switch', 'main')
    copy('remote', 'remove', 'origin')
    assert.equal(copy('remote'), '')
    assert.match(repo(['setup'], { cwd: restored }), /隐私检查通过/)
    assert.equal(copy('rev-parse', 'HEAD'), git('rev-parse', 'HEAD'))
    assert.equal(copy('rev-parse', sample), git('rev-parse', sample))
    assert.equal(copy('status', '--porcelain'), '')
    assert.ok(!fs.existsSync(path.join(restored, '.env')))
    assert.ok(!fs.existsSync(path.join(restored, '本地版本')))
    copy('fsck', '--full')
  })
  await t.test('恢复菜单新建副本，还原所有分支和本地保护，现有目录保持原样', () => {
    write('README.md', '当前还有未提交内容\n')
    const result = menu('8', '1')
    assert.match(result, /恢复完成/)
    const base = path.join(src, '本地版本', '恢复')
    const cwd = path.join(base, fs.readdirSync(base)[0])
    const restoredGit = (...args) => run('git', args, { cwd })
    assert.equal(restoredGit('rev-parse', 'main'), git('rev-parse', 'main'))
    assert.equal(restoredGit('rev-parse', 'feature/example'), git('rev-parse', 'feature/example'))
    assert.equal(restoredGit('rev-parse', sample), git('rev-parse', sample))
    assert.equal(restoredGit('remote'), '')
    assert.equal(restoredGit('config', 'core.hooksPath'), '.githooks')
    assert.match(run(process.execPath, ['scripts/privacy.mjs'], { cwd }), /隐私检查通过/)
    assert.equal(restoredGit('status', '--porcelain'), '')
    assert.ok(fs.readFileSync(path.join(src, 'README.md'), 'utf8').includes('当前还有未提交内容'))
    assert.equal(git('status', '--porcelain'), 'M README.md')
  })
  await t.test('检测备份篡改和目录穿越，拒绝继续解包', () => {
    const bundle = fs.readdirSync(output).find((f) => f.endsWith('.bundle'))
    assert.match(repo(['restore', '../' + bundle], { reject: true }), /请选择/)
    fs.appendFileSync(path.join(output, bundle), 'changed')
    assert.match(repo(['restore', bundle], { reject: true }), /备份校验未通过/)
    assert.equal(fs.readdirSync(path.join(src, '本地版本', '恢复')).length, 1)
  })
})
