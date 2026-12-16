import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  safeStorage,
  session,
  shell,
  Tray
} from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { isReaderDocument } from './document'
import { accountOf } from './twitter'
import { NewsService } from './service'
import { LocalProcess } from './local-process'
import { CodexCli } from './codex'
import { NewsStore } from './store'
import { ProjectLibrary } from './projects'
import { briefNotice, sender, storyNotice, testNotice, type Notice } from './delivery'
import { CHANNELS, clip, cluster, dateKey, digest, titleOf, type NewsApi, type Signal } from '../shared/model'
import { publicError, publicUrl } from './http'
import { purposes, tokenCount, unknownCount, CREDIT_SCALE } from '../shared/usage'

// The packaged EXE can verify its renderer using a throwaway profile, without starting the scheduler.
const selfCheck = app.isPackaged && process.env.STARWATCH_OFFLINE_CHECK === '1'
const isTest = process.argv.includes('--tide-qa') && !app.isPackaged
const portable = process.env.PORTABLE_EXECUTABLE_FILE
const root = path.join(__dirname, 'ui')
const iconPath = path.join(root, 'app.ico')
const documentPath = path.join(root, 'index.html')
const storePath = selfCheck
  ? fs.mkdtempSync(path.join(app.getPath('temp'), 'Starwatch-check-'))
  : isTest
    ? path.resolve('.cache/qa-profile')
    : path.join(app.getPath('appData'), 'TideAiNews')
fs.mkdirSync(storePath, { recursive: true })
app.setPath('userData', storePath)
app.setName('巡星 Starwatch')
app.setAppUserModelId('cn.tidenews.reader')
const single = app.requestSingleInstanceLock()
let win: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let ready = false
let store: NewsStore
let svc: NewsService
let lastBalloon: Notice | undefined
function broadcast(value: Signal) {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed() && ready)
    win.webContents.send('tide-event', value)
}
function reveal(value?: Signal) {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (value) broadcast(value)
}
function logError(error: unknown) {
  try {
    const file = path.join(storePath, 'diagnostic.log')
    const note = new Date().toISOString() + ' ' + publicError(error) + '\n'
    if (fs.existsSync(file) && fs.statSync(file).size > 75000) fs.writeFileSync(file, note)
    else fs.appendFileSync(file, note)
  } catch {}
}
function hideToTray(window: BrowserWindow) {
  if (!tray || tray.isDestroyed()) return window.minimize()
  window.hide()
  if (!isTest && !store.get('hideTip', false)) {
    store.set('hideTip', true)
    lastBalloon = undefined
    tray.displayBalloon({
      title: '巡星 Starwatch 已移到系统托盘',
      content: '新闻更新和提醒会继续运行。右键托盘图标可退出巡星。',
      noSound: true,
      respectQuietTime: true,
      iconType: 'info'
    })
  }
}
function closeFromTitleBar(window: BrowserWindow) {
  if (tray && !tray.isDestroyed() && store.prefs().tray) hideToTray(window)
  else window.close()
}
function createWindow() {
  const size = store.get('window', { width: 1392, height: 890, max: false })
  win = new BrowserWindow({
    width: Math.max(960, size.width),
    height: Math.max(626, size.height),
    minWidth: 940,
    minHeight: 610,
    frame: false,
    fullscreenable: false,
    show: false,
    center: true,
    title: '巡星 Starwatch',
    autoHideMenuBar: true,
    icon: iconPath,
    backgroundColor: store.prefs().theme === 'dark' ? '#12151b' : '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: ['--twitter', '--github'].filter((arg) => process.argv.includes(arg)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  })
  const window = win
  if (size.max) window.maximize()
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (!isReaderDocument(event.url, documentPath)) event.preventDefault()
  })
  window.webContents.on('will-attach-webview', (e) => e.preventDefault())
  window.webContents.on('did-finish-load', () => {
    ready = true
    broadcast({ kind: 'max', maximized: window.isMaximized() })
  })
  window.webContents.on('render-process-gone', (_, info) => {
    ready = false
    if (!quitting && info.reason !== 'clean-exit') {
      logError(Error('视图意外退出 ' + info.reason))
      window.reload()
    }
  })
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if ((input.control && input.key.toLowerCase() === 'r') || input.key === 'F5') {
      event.preventDefault()
      broadcast({ kind: 'refresh' })
    }
    if (input.control && (input.code === 'KeyQ' || input.key.toLowerCase() === 'q')) {
      event.preventDefault()
      app.quit()
    }
    if (input.control && (input.code === 'KeyW' || input.key.toLowerCase() === 'w')) {
      event.preventDefault()
      closeFromTitleBar(window)
    }
  })
  window.once('ready-to-show', () => {
    if (!selfCheck && (!process.argv.includes('--tray') || !tray)) window.show()
  })
  window.on('maximize', () => broadcast({ kind: 'max', maximized: true }))
  window.on('unmaximize', () => broadcast({ kind: 'max', maximized: false }))
  // Native close (Alt+F4 or window.close on the recovery screen) must work
  // even when the page cannot talk to the main process or read preferences.
  window.on('close', () => {
    quitting = true
    try {
      const { width, height } = window.getNormalBounds()
      store.set('window', { width, height, max: window.isMaximized() })
    } catch (e) {
      logError(e)
    }
  })
  window.on('closed', () => {
    win = null
    ready = false
    app.quit()
  })
  return window.loadFile(documentPath)
}
function trayMenu() {
  if (!tray) return
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开巡星 Starwatch', click: () => reveal() },
      { label: '阅读简报', click: () => reveal({ kind: 'show', view: 'brief' }) },
      {
        label: '立即刷新',
        click: () => {
          void svc.refresh().catch(logError)
        }
      },
      { type: 'separator' },
      { label: '推送设置', click: () => reveal({ kind: 'show', view: 'settings' }) },
      { label: '退出巡星', click: () => app.quit() }
    ])
  )
}
function makeTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(root, 'logo.png')).resize({ width: 32, height: 32 }))
  tray.setToolTip('巡星 Starwatch · 行业新闻')
  tray.on('click', () => reveal())
  tray.on('balloon-click', () => {
    if (!lastBalloon) return reveal()
    if (lastBalloon.storyId) return reveal({ kind: 'show', id: lastBalloon.storyId })
    reveal({ kind: 'show', view: 'alerts', recordId: lastBalloon.deliveryId })
  })
  trayMenu()
}
async function desktop(msg: Notice) {
  if (!tray || tray.isDestroyed()) throw Error('系统托盘不可用')
  lastBalloon = msg
  tray.displayBalloon({
    title: clip(msg.title, 58),
    content: clip(msg.detail, 220),
    noSound: true,
    respectQuietTime: msg.type !== 'test',
    iconType: 'custom',
    icon: path.join(root, 'logo.png')
  })
  return '已提交至 Windows 通知区域'
}
function startup(enabled: boolean) {
  if (!app.isPackaged || isTest || selfCheck) return
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: portable || process.execPath,
    args: ['--tray'],
    name: 'TideAiNews'
  })
}
function handle<K extends keyof Omit<NewsApi, 'onEvent' | 'initialView'>>(
  key: K,
  fn: (...args: Parameters<NewsApi[K]>) => unknown
) {
  ipcMain.handle('tide:' + key, async (event, ...params) => {
    if (
      event.sender !== win?.webContents ||
      !event.senderFrame ||
      event.senderFrame !== win.webContents.mainFrame ||
      !isReaderDocument(event.senderFrame.url, documentPath)
    )
      return { ok: false, error: '已拒绝非本地页面请求' }
    try {
      return { ok: true, data: await fn(...(params as Parameters<NewsApi[K]>)) }
    } catch (e) {
      return { ok: false, error: publicError(e) }
    }
  })
}
function register() {
  const library = new ProjectLibrary(store)
  handle('projects', (refresh) => (refresh === true ? library.refresh() : library.current()))
  handle('searchProjects', (q, more) => library.search(q, more === true))
  handle('saveProject', (repo, value) => library.save(repo, value === true))
  handle('openProject', (repo) => shell.openExternal(library.url(repo)))
  handle('snapshot', () => svc.snapshot())
  handle('profile', (id) => {
    const s = store.sources().find((x) => x.id === id && x.group === 'twitter')
    if (!s) throw Error('该账号未订阅')
    return shell.openExternal('https://x.com/' + accountOf(s.url))
  })
  handle('refresh', () => svc.refresh())
  handle('read', (ids, v, openedId) => store.mark(ids, 'readAt', v === true, openedId))
  handle('clearHistory', () => store.clearHistory())
  handle('save', (ids, v) => store.mark(ids, 'savedAt', v === true))
  handle('source', (action, payload) => svc.source(action, payload))
  handle('configure', (changes) => {
    const old = store.prefs()
    const next = store.configure(changes)
    if (next.startup !== old.startup) startup(next.startup)
    broadcast({ kind: 'change' })
  })
  handle('checkModel', () => svc.checkModel())
  handle('codexInfo', (refresh) => svc.codexInfo(refresh === true))
  handle('usageToday', () => svc.usage.today())
  handle('usageReport', (query) => svc.usage.report(query))
  handle('exportUsage', async (query) => {
    const csv = svc.usage.csv(query)
    const res = await dialog.showSaveDialog(win!, {
      title: '导出 Codex 调用明细',
      defaultPath: path.join(app.getPath('documents'), csv.name),
      filters: [{ name: 'CSV 表格', extensions: ['csv'] }]
    })
    if (res.canceled || !res.filePath) return false
    if (path.extname(res.filePath).toLowerCase() !== '.csv') throw Error('请选择 .csv 文件')
    await fs.promises.writeFile(res.filePath, csv.data, 'utf8')
    return true
  })
  handle('saveLimits', (limits) => svc.usage.save(limits))
  handle('testCodex', (model) => svc.testCodex(model))
  handle('cancelCodexTest', () => svc.cancelCodexTest())
  handle('translate', (id, mode) => svc.translate(id, mode))
  handle('detail', async (id, force) => svc.full.attach(id, await svc.detail(id, force === true)))
  handle('translateBody', (id, rev, provider, continuation) =>
    svc.full.step(id, rev, provider, continuation === true)
  )
  handle('pauseBody', (id) => svc.full.pause(id))
  handle('illustration', (id, index) => svc.illustration(id, index))
  handle('picture', (id) => svc.picture(id))
  handle('open', (id) => shell.openExternal(publicUrl(svc.get(id).url).href))
  handle('test', async (ch) => {
    try {
      return await svc.notifier.dispatch(ch, testNotice())
    } finally {
      broadcast({ kind: 'change' })
    }
  })
  handle('share', async (ch, type, id) => {
    if (!CHANNELS.includes(ch) || !['story', 'morning', 'weekly'].includes(type)) throw Error('不支持的内容')
    const n =
      type === 'story'
        ? storyNotice(svc.get(id!), 'manual')
        : briefNotice(type, svc.news(), Date.now(), store.prefs())
    if (!n.items.length) throw Error('本期没有新闻')
    try {
      return await svc.notifier.dispatch(ch, { ...n, type: 'manual' })
    } finally {
      broadcast({ kind: 'change' })
    }
  })
  handle('export', async (type) => {
    const now = Date.now()
    if (!['saved', 'morning', 'weekly'].includes(type)) throw Error('不支持的格式')
    let md = ''
    if (type === 'saved') {
      const items = cluster(store.entries().filter((s) => s.savedAt)).sort((a, b) => b.savedAt - a.savedAt)
      if (!items.length) throw Error('暂无收藏')
      md =
        '# 巡星 Starwatch · 我的收藏\n\n' +
        items
          .map(
            (s) => '## ' + titleOf(s) + '\n\n' + s.sourceName + ' · ' + dateKey(s.published) + '\n\n' + s.url
          )
          .join('\n\n')
    } else {
      const brief = digest(type, svc.news(), now, store.prefs())
      if (!brief.items.length) throw Error('本期没有新闻')
      md = '# ' + brief.headline + '\n\n' + brief.text
    }
    const res = await dialog.showSaveDialog(win!, {
      title: '导出 Markdown',
      defaultPath: path.join(
        app.getPath('documents'),
        '巡星-' +
          (type === 'saved' ? '收藏' : type === 'morning' ? '早报' : '周报') +
          '-' +
          dateKey(now) +
          '.md'
      ),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    })
    if (res.canceled || !res.filePath) return false
    if (path.extname(res.filePath).toLowerCase() !== '.md') throw Error('请选择 .md 文件')
    await fs.promises.writeFile(res.filePath, '\ufeff' + md + '\n', 'utf8')
    return true
  })
  handle('control', async (op) => {
    if (!win) return false
    switch (op) {
      case 'min':
        win.minimize()
        break
      case 'max':
        win.isMaximized() ? win.unmaximize() : win.maximize()
        break
      case 'close':
        closeFromTitleBar(win)
        break
      case 'hide':
        hideToTray(win)
        break
      case 'quit':
        setImmediate(() => app.quit())
        break
      case 'status':
        return win.isMaximized()
      case 'data':
        await shell.openPath(storePath)
        break
      case 'licenses':
      case 'help': {
        const name = op === 'licenses' ? 'LICENSES.txt' : '使用说明.txt'
        const dest = path.join(storePath, name)
        fs.copyFileSync(path.join(root, name), dest)
        const err = await shell.openPath(dest)
        if (err) throw Error('请在数据目录中打开 ' + name)
        break
      }
      case 'sct':
        await shell.openExternal('https://sct.ftqq.com/')
        break
      case 'accountUsage':
        await shell.openExternal('https://chatgpt.com/codex/settings/usage')
        break
      case 'wecom':
        await shell.openExternal('https://cloud.tencent.com/document/product/1759/128391')
        break
    }
    return true
  })
}
async function setup() {
  Menu.setApplicationMenu(null)
  // Local Font Access is used only from the font picker in our own top-level document.
  const allowFonts = (
    web: Electron.WebContents | null,
    permission: string,
    details: { isMainFrame: boolean; requestingUrl?: string }
  ) =>
    permission === 'local-fonts' &&
    !!web &&
    web === win?.webContents &&
    details.isMainFrame &&
    isReaderDocument(web.getURL(), documentPath) &&
    isReaderDocument(details.requestingUrl || '', documentPath)
  session.defaultSession.setPermissionRequestHandler((web, permission, cb, details) =>
    cb(allowFonts(web, permission, details))
  )
  session.defaultSession.setPermissionCheckHandler((web, permission, _origin, details) =>
    allowFonts(web, permission, details)
  )
  session.defaultSession.on('will-download', (event) => event.preventDefault())
  store = new NewsStore(
    path.join(storePath, 'news.sqlite'),
    {
      encrypt: (text) => {
        if (!safeStorage.isEncryptionAvailable()) throw Error('当前 Windows 用户的加密服务不可用，未保存密钥')
        return safeStorage.encryptString(text).toString('base64')
      },
      decrypt: (v) => safeStorage.decryptString(Buffer.from(v, 'base64'))
    },
    path.join(root, 'seed.json')
  )
  if (selfCheck)
    store.set('prefs', {
      ...store.prefs(),
      interval: 0,
      images: false,
      autoTranslate: false,
      codexAutoTranslate: false,
      morning: false,
      weekly: false,
      breaking: false,
      channels: { desktop: false, wecom: false, server: false }
    })
  const local = new LocalProcess()
  svc = new NewsService(store, {
    translateLocal: (lines) => local.translate(lines),
    codex: new CodexCli(),
    confirmUsage: async (reason, purpose, model, { totals }) => {
      if (!win || win.isDestroyed() || !win.isVisible() || quitting) return false
      const unknown = unknownCount(totals)
      const cost = totals.priced
        ? ' · 已估算 ' +
          totals.priced +
          ' 次，共 ' +
          Number((totals.units / CREDIT_SCALE).toFixed(8)) +
          ' 积分'
        : ''
      const scope = purpose === 'body' ? '仅翻译下一批' : '仅允许本次'
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        title: '巡星 Starwatch · Codex 额度保护',
        message: reason + '，仍要继续吗？',
        detail:
          '巡星 Starwatch 今日已调用 ' +
          totals.calls +
          ' 次，已知 ' +
          tokenCount(totals).toLocaleString('zh-CN') +
          ' Tokens' +
          cost +
          (unknown ? '，另有 ' + unknown + ' 次用量未知' : '') +
          '。\n\n' +
          model +
          ' · ' +
          purposes[purpose] +
          '将额外调用一次 Codex，可能消耗额度。' +
          '本次确认不会提高每日上限。',
        buttons: ['取消', scope],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      return !quitting && result.response === 1
    },
    event: broadcast,
    send: sender(store, desktop),
    version: app.getVersion(),
    convert: async (b, maxWidth = 480) => {
      const src = nativeImage.createFromBuffer(b)
      if (src.isEmpty()) throw Error('图片解码失败')
      const { width, height } = src.getSize()
      const bodyImage = maxWidth > 480
      if (
        width < 80 ||
        height < 48 ||
        width * height > 20000000 ||
        width / height > (bodyImage ? 12 : 5) ||
        height / width > (bodyImage ? 12 : 3)
      )
        throw Error('图片比例不合适')
      const small = width > maxWidth ? src.resize({ width: maxWidth, quality: 'good' }) : src
      return small.toJPEG(maxWidth > 480 ? 90 : 84)
    }
  })
  register()
  if (selfCheck) {
    const timeout = setTimeout(() => app.exit(2), 25000)
    await createWindow()
    if (!win || !isReaderDocument(win.webContents.getURL(), documentPath)) throw Error('自检窗口加载失败')
    // Constant script in the packaged document only. No input, files or profile data are returned.
    const ok = await win.webContents.executeJavaScript(`(async()=>{
      const snapshot=await window.tide.snapshot()
      while(!document.querySelector('.workspace .sidebar')) await new Promise(resolve=>setTimeout(resolve,50))
      await document.fonts.ready
      return !!snapshot.version && !snapshot.prefs.interval && document.title==='巡星 Starwatch' &&
        (await document.fonts.load('500 14px "Nunito"','Starwatch')).length>0 &&
        (await document.fonts.load('400 14px "LXGW 975 Yuan SC"','巡星')).length>0 &&
        (await document.fonts.load('650 16px "LXGW 975 Yuan SC"','阅读')).length>0
    })()`)
    if (!ok) throw Error('界面自检失败')
    store.close()
    fs.writeFileSync(
      path.join(storePath, 'check-result.json'),
      JSON.stringify({ version: app.getVersion(), rendered: true, portable: !!portable }),
      { flag: 'wx' }
    )
    clearTimeout(timeout)
    app.exit(0)
    return
  }
  try {
    makeTray()
  } catch (e) {
    logError(e)
  }
  void createWindow().catch(logError)
  svc.start()
  powerMonitor.on('resume', () => {
    void svc.tick().catch(logError)
  })
  app.on('before-quit', () => {
    quitting = true
    svc.stop()
    local.stop()
  })
  app.on('will-quit', () => {
    tray?.destroy()
    store.close()
  })
  app.on('window-all-closed', () => app.quit())
}
if (!single) {
  app.quit()
} else {
  process.on('unhandledRejection', logError)
  app.on('second-instance', (_, argv) =>
    reveal(
      argv.includes('--twitter')
        ? { kind: 'show', view: 'twitter' }
        : argv.includes('--github')
          ? { kind: 'show', view: 'github' }
          : undefined
    )
  )
  app.on('activate', () => reveal())
  app
    .whenReady()
    .then(setup)
    .catch((e) => {
      logError(e)
      if (!selfCheck)
        dialog.showErrorBox(
          '巡星 Starwatch 未能启动',
          '请检查本机存储空间或关闭其他实例后重试。\n' + publicError(e)
        )
      app.exit(1)
    })
}
