import { invoke as command } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { NewsApi, Signal } from '../shared/model'
declare const __initial: NewsApi['initialView']
const listeners = new Set<(event: Signal) => void>()
const dispatch = (event: Signal) => {
  for (const listener of listeners) listener(event)
}
const events = listen<Signal>('tide-event', (msg) => dispatch(msg.payload))
let tray = false
async function invoke(op: string, ...args: unknown[]) {
  if (op === 'control' && args[0] === 'close') args[0] = tray ? 'hide' : 'quit'
  if (op === 'snapshot') await events
  try {
    while (args.length && args.at(-1) === undefined) args.pop()
    const result = await command<any>('run', { op, args })
    if (op === 'snapshot') tray = result.prefs.tray
    return result
  } catch (error) {
    throw Error(String(error))
  }
}
const api: NewsApi = {
  initialView: __initial,
  usageToday: () => invoke('usageToday'),
  usageReport: (query) => invoke('usageReport', query),
  exportUsage: (query) => invoke('exportUsage', query),
  saveLimits: (limits) => invoke('saveLimits', limits),
  translateBody: (id, rev, provider, continuation) =>
    invoke('translateBody', id, rev, provider, continuation),
  pauseBody: (id) => invoke('pauseBody', id),
  projects: (refresh) => invoke('projects', refresh),
  trending: () => invoke('trending'),
  searchProjects: (q, more) => invoke('searchProjects', q, more),
  saveProject: (repo, value) => invoke('saveProject', repo, value),
  openProject: (repo) => invoke('openProject', repo),
  snapshot: () => invoke('snapshot'),
  profile: (id) => invoke('profile', id),
  refresh: (scope) => invoke('refresh', scope),
  read: (ids, value, openedId) => invoke('read', ids, value, openedId),
  save: (ids, value) => invoke('save', ids, value),
  clearHistory: () => invoke('clearHistory'),
  source: (action, payload) => invoke('source', action, payload),
  configure: (c) => invoke('configure', c),
  checkModel: () => invoke('checkModel'),
  codexInfo: (refresh) => invoke('codexInfo', refresh),
  testCodex: (model) => invoke('testCodex', model),
  cancelCodexTest: () => invoke('cancelCodexTest'),
  translate: (id, mode) => invoke('translate', id, mode),
  translateExcerpt: (text, postId) => invoke('translateExcerpt', text, postId),
  detail: (id, force) => invoke('detail', id, force),
  illustration: (id, index) => invoke('illustration', id, index),
  picture: (id) => invoke('picture', id),
  open: (id) => invoke('open', id),
  test: (c) => invoke('test', c),
  share: (c, t, id) => invoke('share', c, t, id),
  makeDaily: () => invoke('makeDaily'),
  saveLongImage: (png, stamp) => invoke('saveLongImage', png, stamp),
  export: (type) => invoke('export', type),
  control: (op) => invoke('control', op),

  onEvent(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }
}
Object.defineProperty(window, 'tide', { value: Object.freeze(api) })
Object.defineProperty(window, 'queryLocalFonts', {
  value: async () => ((await invoke('fonts')) as string[]).map((family) => ({ family }))
})
window.addEventListener(
  'keydown',
  (event) => {
    const key = event.key.toLowerCase()
    if ((event.ctrlKey && ['w', 'q', 'r'].includes(key)) || key === 'f5') {
      event.preventDefault()
      if (key === 'r' || key === 'f5') dispatch({ kind: 'refresh' })
      else void api.control(key === 'w' ? 'close' : 'quit')
    }
  },
  true
)
window.addEventListener('mousedown', (event) => {
  if (event.button || !(event.target instanceof Element)) return
  if (
    !event.target.closest('.brand,.titlebar,.reader-top,.boot') ||
    event.target.closest('input,button,select,textarea,a,[role=button],.search,[contenteditable]')
  )
    return
  event.preventDefault()
  void (event.detail === 2 ? api.control('max') : invoke('drag'))
})
window.addEventListener('contextmenu', (event) => {
  if (
    !(event.target instanceof Element && event.target.closest('input,textarea')) &&
    !window.getSelection()?.toString()
  )
    event.preventDefault()
})
