// Load the compiled UI and its real assets, with a deterministic in-memory
// bridge. Keep user data, the network and Windows notifications out of tests.
import path from 'node:path'
import fs from 'node:fs'
import { build } from 'esbuild'
import { bundled } from '../lib.mjs'

export async function preview(page, initialView = 'brief') {
  const app = path.resolve('out/native-ui')
  const { ProjectLibrary, builtins, defaults } = await bundled(
    ['domain/projects', 'domain/sources', 'shared/model']
      .map((file) => "export * from './src/" + file + "'")
      .join(';'),
    'motion-host'
  )
  const library = new ProjectLibrary({ get: (_, fallback) => fallback, set: () => {} }, async () => {
    throw Error('offline')
  })
  const host = await build({
    bundle: true,
    write: false,
    minify: true,
    stdin: {
      resolveDir: process.cwd(),
      contents: `
      import { mockIPC } from '@tauri-apps/api/mocks'
      import { emit } from '@tauri-apps/api/event'
      window.__initial = ${JSON.stringify(initialView)}
      const qa = window.qa = {events:[], unlock:null, rejectSave:false, snapshots:0}
      const send = (kind, extra={}) => emit('tide-event',{kind,...extra})
      const state = window.fixtures
      const ready = new Promise(resolve=>qa.unlock=resolve)
      qa.sync = (done,total=74) => send('sync',done===null?{}:{progress:{done,total,added:8,failed:0}})
      qa.change = prefs => {Object.assign(state.prefs,prefs);return send('change')}
      qa.configure = async ({prefs}) => {
        Object.assign(state.prefs,prefs)
        if (Object.keys(prefs).every(k=>k==='motion'||k==='theme')) {
          const {theme,motion}=state.prefs
          await send('appearance',{appearance:{theme,motion}})
        }
      }
      mockIPC(async (_, {op,args}) => {
        if (qa.mock?.[op]) return qa.mock[op](...args)
        if(op==='snapshot') {qa.snapshots++; await ready;return structuredClone(state)}
        if(op==='configure')return qa.configure(args[0])
        if(op==='save') {
          if(qa.rejectSave) throw Error('测试保存失败')
          state.entries.forEach(s=>{if(args[0].includes(s.id))s.savedAt=args[1]?Date.now():0})
          return true
        }
        if(op==='projects')return structuredClone(window.catalog)
        if(op==='searchProjects')return new Promise(resolve=>qa.finishSearch=()=>resolve({...window.catalog,search:{added:0,received:100,page:1,total:100,repos:window.catalog.projects.slice(0,6).map(p=>p.repo),hasMore:false}}))
        if(op==='detail')return {kind:'article',blocks: [{type:'p',text:state.entries.find(s=>s.id===args[0])?.summary||'测试正文。'}]}
        if(op==='usageToday')return {day:'2026-12-29',since:Date.now(),totals:{calls:0,units:0,priced:0,pending:0,known:0,ok:0,input:0,output:0,cached:0,cacheWrite:0,reasoning:0,withCache:0,withWrite:0,withReasoning:0},limits:{calls:0,credits:0,tokens:0}}
        if(op==='codexInfo')return {status:'missing',models:[],message:'请先安装并登录 Codex CLI。'}
        if(op==='fonts')return []
        return false
      },{shouldMockEvents:true})
      document.addEventListener('animationstart', e=>qa.events.push(e.animationName),true)
    `
    }
  })
  const at = Date.now()
  const entries = JSON.parse(fs.readFileSync('assets/seed.json', 'utf8'))
    .entries.slice(0, 80)
    .map((s, i) => ({ ...s, published: at - (i + 5) * 60000 }))
  const state = {
    entries,
    sources: builtins.map((s) => ({ ...s, enabled: true })),
    deliveries: [],
    secrets: {},
    version: JSON.parse(fs.readFileSync('package.json', 'utf8')).version,
    lastAttempt: at - 240000,
    lastSync: at - 240000,
    offlineSeed: 0,
    prefs: {
      ...defaults,
      newsFilter: 'all',
      interval: 0,
      motion: true,
      images: false,
      codexDaily: false,
      aiProvider: 'local'
    }
  }
  const files = new Set(fs.readdirSync(app))
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    const name = url.pathname.slice(1) || 'index.html'
    return url.origin === 'http://tauri.localhost' && files.has(name)
      ? route.fulfill({ path: path.join(app, name) })
      : route.abort()
  })
  await page.addInitScript({
    content:
      'window.fixtures=' +
      JSON.stringify(state) +
      ';window.catalog=' +
      JSON.stringify(library.current()) +
      ';' +
      host.outputFiles[0].text
  })
  await page.goto('http://tauri.localhost/')
  await page.locator('.launch').waitFor()
}
