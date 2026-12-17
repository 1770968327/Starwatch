import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { CliError, cancelled, codexCatalog, type Execute } from '../../src/domain/codex'
import { reportedTokens } from '../../src/domain/usage'
// Prefer the normal npm CLI, then a native executable on PATH, then
// the desktop installation. Never evaluate a .cmd/.ps1 shim or a shell string.
export async function findCodex(env: NodeJS.ProcessEnv = process.env) {
  const dirs = (env.PATH || env.Path || '')
    .split(path.delimiter)
    .map((p) => p.trim().replace(/^"(.*)"$/, '$1'))
  const absolute = (p: string | undefined): p is string =>
    !!p && /^[A-Za-z]:[\\/]/.test(p) && path.isAbsolute(p)
  const roots = [env.APPDATA && path.join(env.APPDATA, 'npm'), ...dirs].filter(absolute)
  const files = new Set<string>()
  for (const base of roots) {
    if (path.resolve(base).toLowerCase() === path.resolve(process.cwd()).toLowerCase()) continue
    const root = path.join(base, 'node_modules', '@openai')
    const arch = 'codex-win32-x64'
    const vendor = path.join('vendor', 'x86_64-pc-windows-msvc')
    for (const pkg of [
      path.join(root, 'codex', 'node_modules', '@openai', arch),
      path.join(root, arch),
      path.join(root, 'codex')
    ]) {
      for (const dir of ['bin', 'codex']) files.add(path.join(pkg, vendor, dir, 'codex.exe'))
    }
    files.add(path.join(base, 'codex.exe'))
  }
  if (absolute(env.USERPROFILE))
    for (const d of ['.local', '.codex']) files.add(path.join(env.USERPROFILE, d, 'bin', 'codex.exe'))
  if (absolute(env.LOCALAPPDATA)) {
    const root = path.join(env.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin')
    const builds = (await fs.readdir(root, { withFileTypes: true }).catch(() => [])).filter(
      (entry) => entry.isDirectory() && /^[a-z0-9_-]+$/i.test(entry.name)
    )
    const present = await Promise.all(
      builds.map(async (d) => {
        const file = path.join(root, d.name, 'codex.exe')
        return { file, stamp: (await fs.stat(file).catch(() => undefined))?.mtimeMs || 0 }
      })
    )
    for (const { file } of present.sort((a, b) => b.stamp - a.stamp)) files.add(file)
  }
  for (const file of files) {
    if ((await fs.stat(file).catch(() => undefined))?.isFile()) return file
  }
  return undefined
}

const allowedEnvironment =
  /^(?:APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?|PROGRAMW6432|HOME|HOMEDRIVE|HOMEPATH|USERPROFILE|USERNAME|USERDOMAIN|SYSTEMDRIVE|SYSTEMROOT|WINDIR|PATH|PATHEXT|COMSPEC|TMP|TEMP|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|LANG|LC_ALL|CODEX_HOME|(?:HTTPS?|ALL|NO)_PROXY|SSL_CERT_FILE|SSL_CERT_DIR)$/i
function cliEnv() {
  // Login stays inside Codex. In particular, do not forward API secrets,
  // Electron launch flags or parent session/thread identifiers.
  return Object.fromEntries(
    Object.entries(process.env).filter(([key, v]) => v && allowedEnvironment.test(key))
  )
}
export const runCodex: Execute = (exe, args, opts) =>
  new Promise((resolve, reject) => {
    if (opts.signal.aborted) return reject(cancelled())
    const spawnFailure = () =>
      new CliError('无法启动 Codex CLI，请检查安装后刷新。', 'unknown', 'not-started')
    let child
    try {
      child = spawn(exe, args, {
        cwd: opts.cwd,
        env: cliEnv(),
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      })
    } catch {
      return reject(spawnFailure())
    }
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let size = 0
    let failure: CliError | undefined
    const stop = (e: CliError) => {
      if (failure) return
      failure = e
      // On app exit the database may close before the child emits close.
      if (opts.signal.aborted && stdout.length && opts.onPartial)
        opts.onPartial(reportedTokens(Buffer.concat(stdout).toString('utf8')))
      child.kill()
    }
    const abort = () => stop(cancelled())
    const timer = setTimeout(
      () => stop(new CliError('Codex 响应超时，请检查网络或换一个模型重试。', 'unknown', 'timeout')),
      opts.timeout
    )
    opts.signal.addEventListener('abort', abort, { once: true })
    const collect = (target: Buffer[]) => (chunk: Buffer) => {
      size += chunk.length
      if (size > (opts.limit ?? 1024 * 1024)) return stop(new CliError('Codex 输出超过大小限制。'))
      target.push(chunk)
    }
    child.stdout.on('data', collect(stdout))
    child.stderr.on('data', collect(stderr))
    child.stdin.on('error', () => {}) // Early CLI exit is reported by close with the status and diagnostic.
    child.once('error', () => {
      failure ??= child.pid ? new CliError('Codex CLI 调用失败。') : spawnFailure()
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      opts.signal.removeEventListener('abort', abort)
      if (failure) {
        opts.onPartial?.(reportedTokens(Buffer.concat(stdout).toString('utf8')))
        return reject(failure)
      }
      resolve({
        code,
        out: Buffer.concat(stdout).toString('utf8'),
        err: Buffer.concat(stderr).toString('utf8')
      })
    })
    child.stdin.end(opts.input ?? '', 'utf8')
  })

export const readCatalog = async () => {
  const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  const file = path.join(home, 'models_cache.json')
  try {
    if ((await fs.stat(file)).size > 10 * 1024 * 1024) return []
    return codexCatalog(await fs.readFile(file, 'utf8'))
  } catch {
    return []
  }
}

export const schemaFiles = {
  prepare: () => fs.mkdtemp(path.join(os.tmpdir(), 'Starwatch-Codex-')),
  write: async (dir: string, text: string) => {
    const file = path.join(dir, 'schema.json')
    await fs.writeFile(file, text, { flag: 'wx' })
    return file
  },
  clean: async (dir: string) => {
    await fs.unlink(path.join(dir, 'schema.json')).catch(() => {})
    await fs.rmdir(dir).catch(() => {})
  }
}
