import { contextBridge, ipcRenderer } from 'electron'
import type { NewsApi, Signal } from '../shared/model'
async function invoke(op: string, ...params: unknown[]) {
  const result = await ipcRenderer.invoke('tide:' + op, ...params)
  if (!result?.ok) throw Error(result?.error || '操作未完成')
  return result.data
}
const api: NewsApi = {
  initialView: process.argv.includes('--twitter')
    ? 'twitter'
    : process.argv.includes('--github')
      ? 'github'
      : 'home',
  usageToday: () => invoke('usageToday'),
  usageReport: (query) => invoke('usageReport', query),
  exportUsage: (query) => invoke('exportUsage', query),
  saveLimits: (limits) => invoke('saveLimits', limits),
  translateBody: (id, rev, provider, continuation) =>
    invoke('translateBody', id, rev, provider, continuation),
  pauseBody: (id) => invoke('pauseBody', id),
  projects: (refresh) => invoke('projects', refresh),
  searchProjects: (q, more) => invoke('searchProjects', q, more),
  saveProject: (repo, value) => invoke('saveProject', repo, value),
  openProject: (repo) => invoke('openProject', repo),
  snapshot: () => invoke('snapshot'),
  profile: (id) => invoke('profile', id),
  refresh: () => invoke('refresh'),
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
  detail: (id, force) => invoke('detail', id, force),
  illustration: (id, index) => invoke('illustration', id, index),
  picture: (id) => invoke('picture', id),
  open: (id) => invoke('open', id),
  test: (c) => invoke('test', c),
  share: (c, t, id) => invoke('share', c, t, id),
  export: (type) => invoke('export', type),
  control: (op) => invoke('control', op),
  onEvent(fn) {
    const cb = (_: unknown, value: Signal) => fn(value)
    ipcRenderer.on('tide-event', cb)
    return () => {
      ipcRenderer.removeListener('tide-event', cb)
    }
  }
}
contextBridge.exposeInMainWorld('tide', api)
