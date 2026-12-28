// Exercise installed hooks using throwaway repositories and synthetic values only.
// The push target is a local directory. All transports except file are disabled.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { file, hooks } from './git-local.mjs'

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-git-tests-'))
const dir = path.join(temp, 'test repo 中文')
const bare = path.join(temp, 'offline.git')
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
Object.assign(env, {
  GIT_ALLOW_PROTOCOL: 'file',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: path.join(temp, 'test.gitconfig'),
  GIT_TERMINAL_PROMPT: '0',
  GIT_DEFAULT_HASH: 'sha1'
})
fs.mkdirSync(dir)
function run(cmd, args, { fail = false, hidden = '', input } = {}) {
  const result = spawnSync(cmd, args, {
    cwd: dir,
    env,
    input,
    windowsHide: true,
    shell: false,
    encoding: 'utf8'
  })
  const output = result.stdout + result.stderr
  if (hidden) assert.equal(output.includes(hidden), false, 'A synthetic credential was printed')
  if (fail) {
    assert.notEqual(result.status, 0, 'A deliberately unsafe operation succeeded')
    assert.match(output, /隐私检查|暂存区|身份|未列入/)
  } else assert.equal(result.status, 0, output)
  return output
}
const git = (...args) => run('git', args)
const commit = (label = '测试提交') => git('commit', '-q', '-m', label)
const write = (f, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
  fs.writeFileSync(path.join(dir, f), text)
}
const secret = 'sk-' + 'abc123'.repeat(7)
const publicText = '# 知潮 AI 测试仓库\n'
const synthetic = [
  secret,
  'github_' + 'pat_' + 'b'.repeat(38),
  'ghp_' + 'c'.repeat(36),
  'SCT' + '12345' + 'r'.repeat(22),
  ['https://qyapi.weixin.qq.com/cgi-bin/webhook/send', 'key=' + 'a'.repeat(26)].join('?'),
  'Bearer ' + 'p'.repeat(34),
  '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----',
  'apiKey' + ' = "' + 'X'.repeat(27) + '"',
  'account' + '@' + 'qq.com',
  ['C:', 'Users', 'TideExample', 'private'].join('\\'),
  'https://' + ['reader', 'p' + 'w'.repeat(10)].join(':') + '@example.invalid',
  'https://example.invalid/?' + 'token=' + 'q'.repeat(15)
]

test('Windows Git 版本保护，在临时仓库中离线验证', async (t) => {
  t.after(() => {
    if (
      path.dirname(temp) === os.tmpdir() &&
      path.basename(temp).startsWith('tide-git-tests-') &&
      fs.realpathSync.native(temp) === path.join(fs.realpathSync.native(os.tmpdir()), path.basename(temp))
    )
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
  })
  git('init', '-q', '-b', 'main')
  git('init', '-q', '--bare', bare)
  git('config', 'user.name', 'Tide News')
  git('config', 'user.email', 'tide-news@users.invalid')
  git('config', 'core.hooksPath', '.githooks')
  git('config', 'push.default', 'nothing')
  for (const name of [
    '.gitignore',
    '.gitattributes',
    'scripts/privacy.mjs',
    'scripts/git-local.mjs',
    ...hooks.map((h) => '.githooks/' + h)
  ]) {
    write(name, fs.readFileSync(file(name)))
  }
  for (const h of hooks) fs.chmodSync(path.join(dir, '.githooks', h), 0o755)
  write('README.md', publicText)
  write('LICENSE', fs.readFileSync(file('LICENSE')))
  git('add', '--all')
  git('ls-files', '--error-unmatch', 'LICENSE')
  git('update-index', '--chmod=+x', ...hooks.map((h) => '.githooks/' + h))
  await t.test('受保护的干净提交能正常保存', () => {
    commit()
    assert.match(run(process.execPath, ['scripts/privacy.mjs']), /隐私检查通过/)
  })
  await t.test('忽略私有目录、配置、凭据、导出表、模型、日志、数据库和构建产物', () => {
    for (const f of [
      '.env',
      '.env.production',
      'src/.env.development',
      '.codex-attachments/p.png',
      '预览/私有.png',
      'docs/.npmrc',
      'src/lib/private.key',
      'scripts/auth.json',
      '.cache/test.db',
      'src/test.sqlite-wal',
      'src/a.db-shm',
      'docs/usage.csv',
      'out/ui/index.html',
      'assets/translation-model/onnx/test.onnx',
      'release/app.exe',
      '我的备份.zip',
      '知潮AI.exe',
      '本地版本/源码/test.bundle',
      '本地版本/当前/巡星Starwatch.exe',
      '本地版本/当前/速览.exe',
      '本地版本/导出/source.zip',
      '本地资料/验收/验收记录.md',
      'docs/版本管理教程.html',
      'private-note.txt',
      'docs/usage.jsonl'
    ]) {
      write(f, 'synthetic')
      assert.ok(git('check-ignore', '--', f).trim().length > 0, f)
    }
    assert.equal(git('status', '--porcelain=v1'), '')
  })
  await t.test('许可证文件中出现真实格式的授权值时仍会被拦截', () => {
    const header = 'Basic ' + 'a'.repeat(24)
    write('LICENSE', header)
    git('add', '--', 'LICENSE')
    run(process.execPath, ['scripts/privacy.mjs', '--staged'], { fail: true, hidden: header })
    git('restore', '--staged', '--worktree', '--', 'LICENSE')
  })
  await t.test('强制添加隐藏文件也无法通过提交', () => {
    git('add', '-f', '--', '.env')
    run('git', ['commit', '-m', 'force add'], { fail: true })
    git('restore', '--staged', '--', '.env')
  })
  await t.test('逐个阻止密钥、推送链接、账号信息和本机路径，错误信息不含原值', () => {
    for (const sample of synthetic) {
      write('README.md', publicText + sample + '\n')
      git('add', '--', 'README.md')
      run(process.execPath, ['scripts/privacy.mjs', '--staged'], { fail: true, hidden: sample })
    }
    write('README.md', publicText)
    // The staged secret is still present even when the working copy is clean.
    run('git', ['commit', '-m', 'check index'], { fail: true, hidden: synthetic.at(-1) })
    git('add', '--', 'README.md')
  })
  await t.test('已退役的桌面入口和打包配置不能重新混入当前源码', () => {
    for (const f of [
      'src/main/main.ts',
      'src/main/preload.ts',
      'scripts/shortcut.cjs',
      'electron-builder.yml'
    ]) {
      write(f, 'retired')
      git('add', '-f', '--', f)
      const report = run(process.execPath, ['scripts/privacy.mjs', '--staged'], { fail: true })
      assert.match(report, /未列入源码清单/)
      git('restore', '--staged', '--', f)
      fs.unlinkSync(path.join(dir, f))
    }
  })
  await t.test('未审核截图与伪装成文本的二进制文件会被阻止', () => {
    for (const f of ['docs/images/overview.png', 'src/domain/test.ts']) {
      write(f, Buffer.from([137, 80, 78, 71, 0, 0]))
      git('add', f)
      run('git', ['commit', '-m', 'bad image'], { fail: true })
      git('restore', '--staged', '--', f)
      fs.unlinkSync(path.join(dir, f))
    }
  })
  await t.test('检查被移除的钩子和意外失效的推送设置', () => {
    git('rm', '--cached', '.githooks/pre-push')
    run('git', ['commit', '-m', 'missing hook'], { fail: true })
    git('restore', '--staged', '--', '.githooks/pre-push')
    write('.githooks/pre-push', '#!/bin/sh\nexit 0\n')
    git('add', '.githooks/pre-push')
    run('git', ['commit', '-m', 'broken hook'], { fail: true })
    git('restore', '--source=HEAD', '--staged', '--worktree', '--', '.githooks/pre-push')
    git('config', 'push.default', 'current')
    run(process.execPath, ['scripts/privacy.mjs'], { fail: true })
    git('config', 'push.default', 'nothing')
  })
  await t.test('Git 提交说明和个人邮箱受保护', () => {
    write('README.md', publicText + '保存进度\n')
    git('add', 'README.md')
    run('git', ['commit', '-F', '-'], { input: '说明中夹带 ' + secret + '\n', fail: true, hidden: secret })
    run('git', ['-c', 'user.email=private@example.org', 'commit', '-m', 'wrong email'], {
      fail: true,
      hidden: 'private@example.org'
    })
    commit()
  })
  await t.test('干净标签能交给离线接收仓库，带敏感信息的标签会被拦截', () => {
    git('tag', '-a', 'v1.0.0', '-m', '可信测试标签')
    git('push', '-q', bare, 'main', 'v1.0.0')
    git('tag', '-a', 'private-tag', '-m', secret)
    run('git', ['push', bare, 'private-tag'], { fail: true, hidden: secret })
  })
  await t.test('故意跳过钩子再删除模拟凭据，旧提交仍会在推送前被识别', () => {
    write('README.md', secret)
    git('add', 'README.md')
    git('-c', 'core.hooksPath=.disabled-for-test', 'commit', '-q', '-m', 'bad synthetic history')
    write('README.md', publicText)
    git('add', 'README.md')
    commit()
    const before = git('--git-dir', bare, 'rev-parse', 'refs/heads/main')
    run('git', ['push', bare, 'main'], { fail: true, hidden: secret })
    assert.equal(git('--git-dir', bare, 'rev-parse', 'refs/heads/main'), before)
  })
})
