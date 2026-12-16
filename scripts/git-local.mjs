// Small local Git helpers. Do not inherit a shell, print stderr or echo credentials.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const hooks = ['pre-commit', 'commit-msg', 'pre-push']
export const file = (...parts) => path.join(root, ...parts)
export const read = (name) => fs.readFileSync(file(name), 'utf8')
export const shaPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
export const versionPattern = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/

export function gitBytes(args, input, allow = [0]) {
  const result = spawnSync('git', ['--no-replace-objects', ...args], {
    cwd: root,
    shell: false,
    windowsHide: true,
    input,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_PAGER: 'cat' },
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 96 * 1024 * 1024
  })
  if (result.error || !allow.includes(result.status)) {
    if (result.error?.code === 'ENOENT') throw Error('找不到 Git，请安装 Git for Windows 后重新打开终端。')
    throw Error('Git ' + args[0] + ' 未成功。请运行 git status 检查仓库和文件权限。')
  }
  return result.stdout
}
export const git = (args, input, allow) => gitBytes(args, input, allow).toString('utf8').trimEnd()
export const nul = (args) => gitBytes(args).toString('utf8').split('\0').filter(Boolean)
export function ensureRoot() {
  if (fs.realpathSync.native(git(['rev-parse', '--show-toplevel'])) !== fs.realpathSync.native(root))
    throw Error('请在巡星 Starwatch 的独立 Git 仓库操作。')
}
export function checkHookContent(name, text) {
  const expected = { 'pre-commit': '--staged', 'commit-msg': '--message "$1"', 'pre-push': '--push' }[name]
  const lines = text
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith('#'))
  return (
    text.startsWith('#!/bin/sh\n') &&
    lines.length === 1 &&
    lines[0] === 'exec node scripts/privacy.mjs ' + expected
  )
}
export function requireHooks() {
  if (
    git(['config', '--get', 'core.hooksPath'], undefined, [0, 1]) !== '.githooks' ||
    git(['config', '--get', 'push.default'], undefined, [0, 1]) !== 'nothing' ||
    hooks.some((h) => !fs.existsSync(file('.githooks', h)))
  )
    throw Error('本仓库尚未启用完整保护。请检查脚本后运行 npm run repo:setup。')
  for (const h of hooks) {
    const loc = file('.githooks', h)
    ensureRegular(root, loc)
    if (!checkHookContent(h, fs.readFileSync(loc, 'utf8')))
      throw Error('隐私检查钩子异常，请检查 .githooks/' + h + '。')
    fs.accessSync(loc, fs.constants.X_OK)
  }
}
export function requireClean() {
  if (git(['status', '--porcelain=v1', '-uall']))
    throw Error('还有修改没有保存到 Git。请先查看并提交，或保留现状稍后再试。')
}
export function ensureRegular(base, location) {
  const rel = path.relative(base, location)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw Error('文件必须位于指定目录中。')
  let current = base
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink() || (current === location ? !stat.isFile() : !stat.isDirectory()))
      throw Error('拒绝链接和特殊文件。')
  }
}
