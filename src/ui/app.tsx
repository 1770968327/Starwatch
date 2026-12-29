import './native'
import React, { useState, useMemo, useCallback, useEffect, useRef, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, Controls, inform } from './controls'
import { MotionConfig } from 'motion/react'
import { ArrowLeft, ArrowRight, Bell, CircleAlert, Moon, Sun } from 'lucide-react'
import {
  ago,
  cluster,
  defaults,
  onlyAppearance,
  type Appearance,
  type Cluster,
  visibleEntries,
  type Changes,
  type Navigation,
  type Preferences,
  type Progress,
  type SettingsSection,
  type Snapshot,
  type Story,
  type Delivery
} from '../shared/model'
import {
  Archive,
  DeskProvider,
  IconBtn,
  WindowControls,
  ShareModal,
  asGroup,
  cx,
  errText,
  members,
  useDesk,
  useReducedMotion,
  type Desk,
  type Share
} from './common'
import { Home, NewsPage, TwitterPage } from './reading'
import { Brief } from './brief'
import { Reader } from './reader'
import { GitHubPage } from './projects'
import { Alerts, PreferencesScreen, Sources } from './preferences'
import { useTypography } from './typography'
import './style.css'

import { Sidebar, SearchField } from './navigation'
import { Launch, SyncIsland } from './chrome'
import { editionsFor } from './editions'
import { bookmarkBurst, useAppearance, useDisplaySettings } from './effects'
import { readChoice, rememberChoice, startupAppearance } from './appearance'
const start: Snapshot = {
  entries: [],
  sources: [],
  prefs: defaults,
  deliveries: [],
  secrets: { server: false, ai: false, wecom: false, x: false },
  lastSync: 0,
  lastAttempt: 0,
  version: '',
  offlineSeed: 0
}
function Bar({
  dark,
  back,
  forward,
  query
}: {
  back?: () => void
  forward?: () => void
  dark: boolean
  query: string
}) {
  const { now, data, go, refresh, update, page } = useDesk()
  // Only the title bar needs the per-source counter. Keep the rest of the
  // workspace stable while a long sync advances.
  const [sync, setProgress] = useState<Progress | undefined>(data.sync)
  useEffect(() => setProgress(data.sync), [data.sync, data.lastAttempt])
  useEffect(
    () =>
      window.tide.onEvent((s) => {
        if (s.kind === 'sync') setProgress(s.progress)
      }),
    []
  )
  const online = data.sources.filter((s) => s.enabled)
  const failed = online.length > 0 && online.every((s) => s.error)
  const stamp = data.lastSync
  const status = sync
    ? '同步 ' + sync.done + '/' + sync.total
    : failed
      ? '连接异常'
      : stamp
        ? ago(stamp, now) + '更新'
        : '立即同步'
  return (
    <div className="titlebar">
      <div className="history-buttons flex items-center">
        <IconBtn label="后退  Alt ←" disabled={!back} onClick={back}>
          <ArrowLeft size={16} />
        </IconBtn>
        <IconBtn label="前进  Alt →" disabled={!forward} onClick={forward}>
          <ArrowRight size={16} />
        </IconBtn>
      </div>
      {page === 'github' ? (
        <div id="project-tools" />
      ) : (
        <>
          <SearchField query={query} />
          <div className="spacer" />
          <SyncIsland status={status} sync={sync} failed={failed} refresh={refresh} />
        </>
      )}
      <IconBtn
        label={dark ? '切换至浅色' : '切换至深色'}
        className="theme-toggle"
        onClick={() => void update({ theme: dark ? 'light' : 'dark' })}
      >
        <Sun size={17} />
        <Moon size={17} />
      </IconBtn>
      <IconBtn
        label="通知中心"
        className={cx('bell', page === 'alerts' && 'active')}
        onClick={() => go('alerts')}
      >
        <Bell size={18} />
        {!!data.deliveries.length && !data.deliveries[0].ok && <i />}
      </IconBtn>
      <span className="divider" />
      <WindowControls />
      {sync && sync.total > 0 && (
        <div
          className="progress"
          role="progressbar"
          aria-label="同步进度"
          aria-valuenow={sync.done}
          aria-valuemax={sync.total}
          style={{ transform: 'scaleX(' + sync.done / sync.total + ')' }}
        />
      )}
    </div>
  )
}

function Workspace({
  data,
  setData,
  reload,
  animated,
  appearance,
  writeAppearance,
  dark
}: {
  data: Snapshot
  setData: React.Dispatch<React.SetStateAction<Snapshot>>
  reload: () => Promise<void>
  animated: boolean
  appearance: Appearance
  writeAppearance: (prefs: Partial<Appearance>) => Promise<void>
  dark: boolean
}) {
  const [now, setNow] = useState(Date.now)
  type Place = {
    page: Navigation
    tab: SettingsSection
    query: string
    top: number
    memory: Map<string, unknown>
  }
  const [trail, setTrail] = useState<{ past: Place[]; current: Place; future: Place[] }>(() => ({
    past: [],
    current: { page: window.tide?.initialView || 'brief', tab: 'read', query: '', top: 0, memory: new Map() },
    future: []
  }))
  const { page, tab, query } = trail.current
  const [share, setShare] = useState<Share | null>(null)
  const [record, setRecord] = useState<Delivery | null>(null)
  const [compact, setCompact] = useState(() => readChoice('compact') === '1')
  const [sync, setSync] = useState(!!data.sync)
  const [active, setActive] = useState<Story | null>(null)
  const [queue, setQueue] = useState<Story[]>([])
  const scroller = useRef<HTMLElement>(null)
  const leavingTop = useRef(0)
  const { prefs } = data
  const route = useRef(page + query)
  const previousLeft = useRef<number | undefined>(undefined)
  const notify = inform
  const run = useCallback(
    async (fn: () => Promise<any>, ok?: string) => {
      try {
        await fn()
        if (ok) notify(ok)
        return true
      } catch (e) {
        notify(errText(e), 'error')
        return false
      }
    },
    [notify]
  )
  // Optimistic reads and bookmarks replace just the changed stories. Keeping
  // the other objects stable also lets the editorial filters reuse their work.
  const [groupStories] = useState(() => {
    const singletons = new WeakMap<Story, Cluster>()
    return (entries: Story[]) => cluster(entries, true, singletons)
  })
  const items = useMemo(
    () => groupStories(visibleEntries(data.entries, prefs, data.sources)),
    [data.entries, prefs, data.sources, groupStories]
  )
  const candidates = useMemo(() => ({ prefs, rows: new WeakMap<Cluster, Cluster | null>() }), [prefs])
  const editions = useMemo(
    () => editionsFor(items, now, data, candidates),
    [items, now, data.daily, data.sources, candidates]
  )
  const mark = useCallback(
    (list: Story[], value: boolean, openedId?: string) => {
      const ids = [...new Set(list.flatMap(members).map((s) => s.id))]
      const next = new Set(ids),
        ts = value ? Date.now() : 0
      setData((d) => ({
        ...d,
        entries: d.entries.map((s) =>
          next.has(s.id) ? { ...s, readAt: ts, openedAt: s.id === openedId ? ts : s.openedAt } : s
        )
      }))
      void window.tide.read(ids, value, openedId).catch((e) => {
        notify(errText(e), 'error')
        void reload()
      })
    },
    [reload, setData, notify]
  )
  const bookmark = useCallback(
    (s: Story, anchor?: HTMLElement) => {
      const isSaved = !!s.savedAt
      const burst = bookmarkBurst(anchor, !isSaved)
      const ids = isSaved ? members(s).map((x) => x.id) : [s.id]
      const ts = isSaved ? 0 : Date.now()
      setData((d) => ({
        ...d,
        entries: d.entries.map((x) => (ids.includes(x.id) ? { ...x, savedAt: ts } : x))
      }))
      void window.tide
        .save(ids, !isSaved)
        .then(() => {
          burst()
          notify(isSaved ? '已取消收藏' : '已添加到我的收藏')
        })
        .catch((e) => {
          notify(errText(e), 'error')
          void reload()
        })
    },
    [reload, setData, notify]
  )
  const read = useCallback(
    (s: Story, list?: Story[]) => {
      setActive(s)
      if (list) setQueue(list)
      mark([s], true, s.id)
    },
    [mark]
  )
  const navigate = useCallback(
    (next: Navigation, section: SettingsSection = 'read', q = '', account = '') => {
      setActive(null)
      const top = scroller.current?.scrollTop || 0
      leavingTop.current = top
      setTrail((t) => {
        const current: Place = {
          page: next,
          tab: section,
          query: q,
          top: 0,
          memory: new Map(account ? [['twitter', account]] : [])
        }
        if (next === t.current.page && section === t.current.tab && q === t.current.query && !account)
          return { ...t, current: { ...current, memory: t.current.memory } }
        return { current, past: [...t.past.slice(-39), { ...t.current, top }], future: [] }
      })
    },
    []
  )
  const go = useCallback((next: Navigation, section?: SettingsSection) => navigate(next, section), [navigate])
  const search = useCallback((text: string) => navigate('search', 'read', text.trim()), [navigate])
  const travel = useCallback((back: boolean) => {
    const top = scroller.current?.scrollTop || 0
    leavingTop.current = top
    setTrail((t) => {
      const source = back ? t.past : t.future
      if (!source.length) return t
      return {
        current: source[source.length - 1],
        past: back ? source.slice(0, -1) : [...t.past, { ...t.current, top }],
        future: back ? [...t.future, { ...t.current, top }] : source.slice(0, -1)
      }
    })
  }, [])
  useLayoutEffect(() => {
    // Even a no-op scrollTop write forces the new route to lay out immediately.
    if (scroller.current && (leavingTop.current || trail.current.top))
      scroller.current.scrollTop = trail.current.top
    leavingTop.current = 0
  }, [trail.current])
  // Replace the route immediately. Fade the viewport in place without
  // retaining the old list or waiting for an exit animation.
  useLayoutEffect(() => {
    const el = scroller.current
    if (route.current === page + query) return
    route.current = page + query
    if (!el || !animated || document.hidden) return
    const animation = el.animate([{ opacity: 0.86 }, { opacity: 1 }], {
      duration: 150,
      easing: 'ease-out'
    })
    return () => animation.cancel()
  }, [page, query, animated])
  useLayoutEffect(() => {
    const el = scroller.current
    const left = previousLeft.current
    previousLeft.current = undefined
    if (!el || left === undefined || !animated || document.hidden) return
    const offset = left - el.offsetLeft
    const animation = el.animate([{ translate: offset + 'px 0' }, { translate: '0px 0' }], {
      duration: 235,
      easing: 'cubic-bezier(.2,.8,.22,1)'
    })
    return () => animation.cancel()
  }, [compact, animated])
  const ref = useRef({ items, data, read, go })
  ref.current = { items, data, read, go }
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    setSync(!!data.sync)
  }, [data.sync, data.lastAttempt])
  useEffect(
    () =>
      window.tide.onEvent((s) => {
        if (s.kind === 'sync') setSync(!!s.progress)
        if (s.kind === 'change') setNow(Date.now())
        if (s.kind === 'notice' && s.message) notify(s.message, 'info')
        if (s.kind === 'show') {
          const current = ref.current
          if (s.view) current.go(s.view, s.view === 'settings' ? 'notify' : undefined)
          if (s.recordId) {
            void window.tide.snapshot().then((result) => {
              const rec = result.deliveries.find((d) => d.id === s.recordId)
              if (rec?.archive?.length) setRecord(rec)
            })
          }
          if (s.id) {
            const chosen =
              current.items.find((n) => members(n).some((m) => m.id === s.id)) ||
              current.data.entries.find((n) => n.id === s.id)
            if (chosen) current.read(chosen, current.items)
          }
        }
      }),
    [notify]
  )
  const update = useCallback(
    async (p: Partial<Preferences>, keys?: Changes['keys']) =>
      run(async () => {
        if (onlyAppearance({ prefs: p, keys })) return writeAppearance(p)
        await window.tide.configure({ prefs: p, keys })
        await reload()
      }),
    [run, reload, writeAppearance]
  )
  const refresh = useCallback(
    () =>
      void run(async () => {
        const result = await window.tide.refresh()
        if (result.failed === result.total) notify('没有来源成功更新，已保留缓存', 'error')
        else
          notify(
            '已同步 ' +
              (result.total - result.failed - (result.cached || 0)) +
              ' 个来源' +
              (result.cached ? '，' + result.cached + ' 个沿用缓存' : '') +
              (result.added ? '，新增 ' + result.added + ' 条' : '，暂无新报道') +
              (result.failed ? '，' + result.failed + ' 个未连接' : ''),
            result.failed ? 'info' : 'success'
          )
      }),
    [notify, run]
  )
  useEffect(
    () =>
      window.tide.onEvent((s) => {
        if (s.kind === 'refresh' && page !== 'github') refresh()
      }),
    [page, refresh]
  )
  const selected = useMemo(() => {
    if (!active) return null
    const s = data.entries.find((x) => x.id === active.id)
    if (!s) return asGroup(active)
    if (page === 'home') {
      const merged = queue.find((row) => members(row).some((m) => m.id === s.id)) || active
      const keep = new Set(members(merged).map((m) => m.id))
      const linked = items.flatMap(members).filter((m) => keep.has(m.id) && m.id !== s.id)
      if (linked.length) return { ...s, related: linked }
    }
    const related = items.find((x) => x.event === active.event)
    if (related?.id === s.id) return related
    return { ...s, related: related ? members(related).filter((x) => x.id !== s.id) : [] }
  }, [active, data.entries, items, page, queue])
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        document.querySelector(
          '[data-slot="dialog-content"][data-state="open"], [data-slot="popover-content"], [data-slot="select-content"]'
        ) ||
        active
      )
        return
      if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        travel(e.key === 'ArrowLeft')
      }
      if (e.ctrlKey && e.key === ',') {
        e.preventDefault()
        go('settings')
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        go('saved')
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [go, active, travel])
  const ctx: Desk = {
    memory: trail.current.memory,
    viewAccount: (id) => navigate('twitter', 'read', '', id),
    data,
    now,
    prefs,
    appearance,
    animated,
    editions,
    items,
    groupStories,
    page,
    tab,
    go,
    search,
    notify,
    run,
    update,
    mark,
    read,
    bookmark,
    share: setShare,
    refresh,
    sync,
    reload,
    archive: setRecord
  }
  const view =
    page === 'home' ? (
      <Home />
    ) : page === 'settings' ? (
      <PreferencesScreen />
    ) : page === 'sources' || page === 'twitter-sources' ? (
      <Sources />
    ) : page === 'alerts' ? (
      <Alerts />
    ) : page === 'github' ? (
      <GitHubPage />
    ) : page === 'twitter' ? (
      <TwitterPage />
    ) : page === 'brief' ? (
      <Brief />
    ) : (
      <NewsPage key={page + query} query={query} />
    )
  return (
    <DeskProvider value={ctx}>
      {/* ReaderSurface's modal already hides the workspace and traps focus.
          Toggling inert as well restyles thousands of descendants a second time. */}
      <div className={cx('workspace', compact && 'compact')}>
        <Sidebar
          compact={compact}
          collapse={() => {
            previousLeft.current = scroller.current?.offsetLeft
            rememberChoice('compact', compact ? '0' : '1')
            setCompact(!compact)
          }}
        />
        <Bar
          dark={dark}
          query={query}
          back={trail.past.length ? () => travel(true) : undefined}
          forward={trail.future.length ? () => travel(false) : undefined}
        />
        <main ref={scroller} id="news-body">
          <section className={cx('frame', 'view-' + page)} key={page + query}>
            {view}
          </section>
        </main>
        <Reader s={selected} queue={queue} close={() => setActive(null)} />
        <ShareModal value={share} close={() => setShare(null)} />
        <Archive record={record} close={() => setRecord(null)} />
      </div>
    </DeskProvider>
  )
}

function Root() {
  const [startup] = useState(startupAppearance)
  const { appearance, receive, write, revision } = useDisplaySettings(defaults)
  const [data, set] = useState<Snapshot>(start)
  const [error, fail] = useState('')
  const [night, setNight] = useState(matchMedia('(prefers-color-scheme: dark)').matches)
  const token = useRef(0)
  const reload = useCallback(async () => {
    const req = ++token.current
    const before = revision.current
    try {
      const result = await window.tide.snapshot()
      if (req === token.current) {
        if (before === revision.current) receive(result.prefs)
        set(result)
        fail('')
      }
    } catch (e) {
      if (req === token.current) fail(errText(e))
    }
  }, [receive, revision])
  useEffect(() => {
    // A fast sync can finish while the initial snapshot is still in flight,
    // before Workspace mounts. Subscribe first so its final change is not lost.
    const off = window.tide.onEvent((s) => {
      if (s.kind === 'change') void reload()
      if (s.kind === 'appearance' && s.appearance) receive(s.appearance)
    })
    void reload()
    const query = matchMedia('(prefers-color-scheme: dark)')
    const listener = () => setNight(query.matches)
    query.addEventListener('change', listener)
    return () => {
      off()
      query.removeEventListener('change', listener)
    }
  }, [reload, receive])
  const reduce = useReducedMotion()
  const p = data.prefs
  const dark = data.version
    ? appearance.theme === 'dark' || (appearance.theme === 'system' && night)
    : startup.dark
  const animated = (data.version ? appearance.motion : startup.motion) && !reduce
  useTypography(p)
  useAppearance(dark, animated, !!data.version)
  return (
    <MotionConfig
      skipAnimations={!animated}
      transition={animated ? undefined : { duration: 0 }}
      reducedMotion={animated ? 'never' : 'always'}
    >
      <Controls dark={dark}>
        {error ? (
          <div className="boot">
            <CircleAlert />
            <p>{error}</p>
            <Button onClick={() => location.reload()}>重新读取</Button>
            <Button onClick={() => void window.tide.control('quit').catch(() => window.close())}>退出</Button>
          </div>
        ) : !data.version ? (
          <Launch animated={animated} />
        ) : (
          <Workspace
            data={data}
            setData={set}
            dark={dark}
            animated={animated}
            appearance={appearance}
            writeAppearance={write}
            reload={reload}
          />
        )}
      </Controls>
    </MotionConfig>
  )
}
class Guard extends React.Component<{ children: React.ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <div className="boot">
        <h2>视图加载时遇到问题</h2>
        <p>本机数据不受影响。</p>
        <button onClick={() => location.reload()}>重新载入</button>
        <button onClick={() => void window.tide.control('quit').catch(() => window.close())}>退出</button>
      </div>
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <Guard>
    <Root />
  </Guard>
)
