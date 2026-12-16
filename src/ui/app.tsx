import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { App as AntApp, Button, ConfigProvider, theme as themeKit, Tooltip } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { motion, MotionConfig, AnimatePresence } from 'motion/react'
import {
  Antenna,
  AtSign,
  Bell,
  Bookmark,
  BookOpenText,
  ChevronRight,
  CircleAlert,
  Compass,
  FileText,
  GitBranch,
  History,
  LoaderCircle,
  Moon,
  PanelLeft,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Settings,
  Sun,
  X
} from 'lucide-react'
import {
  TOPICS,
  ago,
  cluster,
  defaults,
  matches,
  norm,
  searchable,
  titleOf,
  visibleEntries,
  type Changes,
  type Cluster,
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
  Ctx,
  IconBtn,
  WindowControls,
  ShareModal,
  asGroup,
  cx,
  ease,
  errText,
  fade,
  members,
  topicColor,
  useDesk,
  type Desk,
  type Share
} from './common'
import { Home, NewsPage, Brief, Reader, TwitterPage } from './reading'
import { GitHubPage } from './projects'
import { Alerts, PreferencesScreen, Sources } from './preferences'
import './style.css'

const menu = [
  { id: 'home', text: '今日速览', icon: Compass },
  { id: 'twitter', text: 'X 关注', icon: AtSign },
  { id: 'timeline', text: '实时快讯', icon: Radio },
  { id: 'brief', text: '新闻简报', icon: BookOpenText },
  { id: 'github', text: 'GitHub 项目', icon: GitBranch },
  { id: 'following', text: '我的关注', icon: Antenna },
  { id: 'saved', text: '我的收藏', icon: Bookmark },
  { id: 'history', text: '阅读历史', icon: History }
] as const
const bottom = [
  { id: 'sources', text: '订阅源', icon: Rss },
  { id: 'settings', text: '设置', icon: Settings }
] as const
const start: Snapshot = {
  entries: [],
  sources: [],
  prefs: defaults,
  deliveries: [],
  secrets: { server: false, ai: false, wecom: false },
  lastSync: 0,
  lastAttempt: 0,
  version: '',
  offlineSeed: 0
}
function logo() {
  return (
    <div className="brand">
      <img alt="" src="mark.svg" />
      <span>
        知潮 <b>AI</b>
      </span>
    </div>
  )
}
function Sidebar({ compact }: { compact: boolean }) {
  const { page, items, go, data, prefs, tab } = useDesk()
  const pushing = page === 'settings' && tab === 'notify'
  const counts = useMemo(
    () => ({
      twitter: data.entries.filter(
        (s) =>
          s.source.startsWith('x-') &&
          !s.readAt &&
          !matches(s, prefs.blocked) &&
          data.sources.some((src) => src.enabled && src.id === s.source)
      ).length,
      saved: cluster(data.entries.filter((s) => s.savedAt)).length,
      following: items.filter((s) => matches(s, prefs.watches) && !s.readAt).length,
      sources: data.sources.filter((s) => s.enabled).length
    }),
    [data, items, prefs]
  )
  const Nav = (v: (typeof menu)[number] | (typeof bottom)[number]) => {
    const selected = (v.id === page || (v.id === 'sources' && page === 'twitter-sources')) && !pushing,
      Icon = v.icon
    const count = counts[v.id as keyof typeof counts]
    return (
      <Tooltip title={compact ? v.text : null} placement="right" key={v.id}>
        <button
          className={cx('nav-item', selected && 'selected')}
          onClick={() => go(v.id)}
          aria-label={v.text}
          aria-current={selected ? 'page' : undefined}
        >
          {selected && (
            <motion.span
              layoutId="nav-highlight"
              className="nav-highlight"
              transition={{ type: 'spring', damping: 31, stiffness: 385 }}
            />
          )}
          <Icon className="nav-icon" size={18} strokeWidth={selected ? 2.15 : 1.85} />
          <span className="nav-label">{v.text}</span>
          {!!count && <span className="nav-count">{count > 99 ? '99+' : count}</span>}
        </button>
      </Tooltip>
    )
  }
  return (
    <aside className="sidebar">
      {logo()}
      <div className="side-scroll">
        <nav>{menu.map(Nav)}</nav>
        <div className="side-title">
          <span>新闻分类</span>
        </div>
        <nav className="topics">
          {TOPICS.map((t) => (
            <Tooltip title={compact ? t : null} placement="right" key={t}>
              <button
                className={cx('nav-item', page === t && 'selected')}
                aria-label={t}
                aria-current={page === t ? 'page' : undefined}
                onClick={() => go(t)}
              >
                {page === t && (
                  <motion.span
                    layoutId="nav-highlight"
                    className="nav-highlight"
                    transition={{ type: 'spring', damping: 32, stiffness: 385 }}
                  />
                )}
                <span className="category-dot" style={{ backgroundColor: topicColor[t] }} />
                <span className="nav-label">{t}</span>
              </button>
            </Tooltip>
          ))}
        </nav>
      </div>
      <nav className="side-bottom">
        {Nav(bottom[0])}
        <Tooltip title={compact ? '推送设置' : null} placement="right">
          <button
            className={cx('nav-item', pushing && 'selected')}
            aria-label="推送设置"
            aria-current={pushing ? 'page' : undefined}
            onClick={() => go('settings', 'notify')}
          >
            {pushing && (
              <motion.span
                layoutId="nav-highlight"
                className="nav-highlight"
                transition={{ type: 'spring', damping: 31, stiffness: 385 }}
              />
            )}
            <Bell className="nav-icon" size={18} strokeWidth={1.85} />
            <span className="nav-label">推送设置</span>
          </button>
        </Tooltip>
        {Nav(bottom[1])}
      </nav>
    </aside>
  )
}
function SearchField({ query }: { query: string }) {
  const { search, items, read, page } = useDesk()
  const input = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState(''),
    [focus, setFocus] = useState(false),
    [pos, setPos] = useState(-1)
  useEffect(() => {
    setQ(page === 'search' ? query : '')
  }, [page, query])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('.ant-modal-wrap:not([style*="display: none"]),.ant-drawer-open')
      ) {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const found = useMemo(
    () => (q.trim() ? items.filter((s) => searchable(s).includes(norm(q))).slice(0, 5) : []),
    [q, items]
  )
  const apply = (text: string) => {
    setQ(text)
    setFocus(false)
    input.current?.blur()
    search(text)
  }
  function select(story: Cluster) {
    setFocus(false)
    input.current?.blur()
    read(story, found)
  }
  return (
    <div className={cx('searchbox', focus && 'focused')}>
      <Search size={16} strokeWidth={2} />
      <input
        ref={input}
        placeholder="搜索新闻、来源或话题"
        maxLength={72}
        value={q}
        aria-label="搜索新闻、来源或话题"
        onChange={(e) => {
          setQ(e.target.value)
          setPos(-1)
        }}
        onFocus={() => {
          setFocus(true)
          setPos(-1)
        }}
        onBlur={() => setFocus(false)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            input.current?.blur()
            setQ(page === 'search' ? query : '')
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setPos((i) => Math.min(found.length - 1, i + 1))
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault()
            setPos((i) => Math.max(-1, i - 1))
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            if (pos >= 0 && found[pos]) select(found[pos])
            else if (q.trim()) apply(q.trim())
          }
        }}
      />
      {q ? (
        <button
          aria-label="清空搜索"
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => {
            setQ('')
            input.current?.focus()
          }}
        >
          <X size={14} />
        </button>
      ) : (
        <kbd>Ctrl K</kbd>
      )}
      <AnimatePresence>
        {focus && (
          <motion.div className="search-panel" {...fade} onMouseDown={(e) => e.preventDefault()}>
            {q.trim() ? (
              <>
                {found.map((s, i) => (
                  <button key={s.id} className={pos === i ? 'found' : ''} onClick={() => select(s)}>
                    <FileText size={15} />
                    <span>{titleOf(s)}</span>
                    <small>{s.sourceName}</small>
                  </button>
                ))}
                <button className="see" onClick={() => apply(q.trim())}>
                  <Search size={14} />
                  <span>搜索全部「{q.trim()}」</span>
                  <ChevronRight size={14} />
                </button>
              </>
            ) : (
              <>
                <strong>常用话题</strong>
                <div className="chips">
                  {['OpenAI', 'DeepSeek', '机器人', '多模态', 'AI 编程', '开源'].map((t) => (
                    <button key={t} onClick={() => apply(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
function Bar({
  compact,
  collapse,
  dark,
  query
}: {
  compact: boolean
  collapse: () => void
  dark: boolean
  query: string
}) {
  const { now, data, go, refresh, sync, update, page } = useDesk()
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
      <IconBtn label={compact ? '展开侧栏' : '收起侧栏'} onClick={collapse}>
        <PanelLeft size={18} />
      </IconBtn>
      {page === 'github' ? (
        <div id="project-tools" />
      ) : (
        <>
          <SearchField query={query} />
          <div className="spacer" />
          <Tooltip title="立即刷新  Ctrl R">
            <button
              className={cx('refresh', failed && 'err')}
              onClick={refresh}
              disabled={!!sync}
              aria-label="立即刷新"
            >
              <RefreshCw className={sync ? 'spin' : ''} size={15} />
              <span>{status}</span>
            </button>
          </Tooltip>
        </>
      )}
      <IconBtn
        label={dark ? '切换至浅色' : '切换至深色'}
        onClick={() => void update({ theme: dark ? 'light' : 'dark' })}
      >
        {dark ? <Sun size={18} /> : <Moon size={18} />}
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
      {sync && (
        <motion.div
          className="progress"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: Math.max(0.02, sync.done / sync.total) }}
        />
      )}
    </div>
  )
}

function Workspace({
  data,
  setData,
  reload,
  dark
}: {
  data: Snapshot
  setData: React.Dispatch<React.SetStateAction<Snapshot>>
  reload: () => Promise<void>
  dark: boolean
}) {
  const { message } = AntApp.useApp()
  const [now, setNow] = useState(Date.now)
  const [page, setPage] = useState<Navigation>(window.tide?.initialView || 'home'),
    [tab, setTab] = useState<SettingsSection>('read'),
    [query, setQuery] = useState('')
  const [share, setShare] = useState<Share | null>(null)
  const [record, setRecord] = useState<Delivery | null>(null)
  const [compact, setCompact] = useState(() => localStorage.getItem('compact') === '1')
  const [sync, setSync] = useState<Progress | undefined>(data.sync)
  const [active, setActive] = useState<Story | null>(null)
  const [queue, setQueue] = useState<Story[]>([])
  const scroller = useRef<HTMLElement>(null)
  const { prefs } = data
  const notify = useCallback(
    (txt: string, kind: 'success' | 'error' | 'info' = 'success') => {
      void message.open({ content: txt, type: kind, duration: kind === 'error' ? 4 : 2.2 })
    },
    [message]
  )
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
  const items = useMemo(
    () => cluster(visibleEntries(data.entries, prefs, data.sources)),
    [data.entries, prefs, data.sources]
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
    (s: Story) => {
      const isSaved = !!s.savedAt
      const ids = isSaved ? members(s).map((x) => x.id) : [s.id]
      const ts = isSaved ? 0 : Date.now()
      setData((d) => ({
        ...d,
        entries: d.entries.map((x) => (ids.includes(x.id) ? { ...x, savedAt: ts } : x))
      }))
      void window.tide
        .save(ids, !isSaved)
        .then(() => notify(isSaved ? '已取消收藏' : '已添加到我的收藏'))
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
  const go = useCallback((next: Navigation, section?: SettingsSection) => {
    setPage(next)
    setActive(null)
    if (next === 'settings') setTab(section || 'read')
    scroller.current?.scrollTo(0, 0)
  }, [])
  const search = useCallback(
    (text: string) => {
      setQuery(text.trim())
      go('search')
    },
    [go]
  )
  const ref = useRef({ items, data, read, go })
  ref.current = { items, data, read, go }
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    setSync(data.sync)
  }, [data.sync, data.lastAttempt])
  useEffect(
    () =>
      window.tide.onEvent((s) => {
        if (s.kind === 'sync') setSync(s.progress)
        if (s.kind === 'change') {
          setNow(Date.now())
          void reload()
        }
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
    [reload, notify]
  )
  const update = useCallback(
    async (p: Partial<Preferences>, keys?: Changes['keys']) =>
      run(async () => {
        await window.tide.configure({ prefs: { ...ref.current.data.prefs, ...p }, keys })
        await reload()
      }),
    [run, reload]
  )
  const refresh = useCallback(
    () =>
      void run(async () => {
        const result = await window.tide.refresh()
        await reload()
        if (result.failed === result.total) notify('没有来源成功更新，已保留缓存', 'error')
        else
          notify(
            '已同步 ' +
              (result.total - result.failed) +
              ' 个来源' +
              (result.added ? '，新增 ' + result.added + ' 条' : '，暂无新报道') +
              (result.failed ? '，' + result.failed + ' 个未连接' : ''),
            result.failed ? 'info' : 'success'
          )
      }),
    [reload, notify, run]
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
        document.querySelector('.ant-modal-mask') ||
        active
      )
        return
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
  }, [go, active])
  const ctx: Desk = {
    data,
    now,
    prefs,
    items,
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
    <Ctx.Provider value={ctx}>
      <div
        inert={!!selected}
        className={cx('workspace', compact && 'compact', prefs.font === 'large' && 'large-font')}
      >
        <Sidebar compact={compact} />
        <Bar
          dark={dark}
          compact={compact}
          query={query}
          collapse={() => {
            localStorage.setItem('compact', compact ? '0' : '1')
            setCompact(!compact)
          }}
        />
        <main ref={scroller} id="news-body">
          <motion.section
            className={cx('frame', 'view-' + page)}
            key={page + query}
            initial={{ opacity: 0.35, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefs.motion ? 0.22 : 0, ease }}
          >
            {view}
          </motion.section>
        </main>
        <Reader s={selected} queue={queue} close={() => setActive(null)} />
        <ShareModal value={share} close={() => setShare(null)} />
        <Archive record={record} close={() => setRecord(null)} />
      </div>
    </Ctx.Provider>
  )
}

function Root() {
  const [data, set] = useState<Snapshot>(start)
  const [error, fail] = useState('')
  const [night, setNight] = useState(matchMedia('(prefers-color-scheme: dark)').matches)
  const token = useRef(0)
  const reload = useCallback(async () => {
    const req = ++token.current
    try {
      const result = await window.tide.snapshot()
      if (req === token.current) {
        set(result)
        fail('')
      }
    } catch (e) {
      fail(errText(e))
    }
  }, [])
  useEffect(() => {
    void reload()
    const query = matchMedia('(prefers-color-scheme: dark)')
    const listener = () => setNight(query.matches)
    query.addEventListener('change', listener)
    return () => query.removeEventListener('change', listener)
  }, [reload])
  const p = data.prefs,
    dark = p.theme === 'dark' || (p.theme === 'system' && night)
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.motion = p.motion ? 'yes' : 'no'
  }, [dark, p.motion])
  const theme = useMemo(
    () => ({
      algorithm: dark ? themeKit.darkAlgorithm : themeKit.defaultAlgorithm,
      token: {
        colorPrimary: dark ? '#ff7848' : '#f15625',
        colorInfo: '#f15625',
        colorLink: '#e55225',
        colorBgContainer: dark ? '#202126' : '#ffffff',
        colorBgElevated: dark ? '#22252b' : '#fff',
        colorText: dark ? '#eeeef1' : '#202330',
        colorBorder: dark ? '#3d4149' : '#e1e4e8',
        fontSize: 13,
        fontFamily: '"Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
        borderRadius: 9,
        controlHeight: 34,
        boxShadowSecondary: '0 10px 34px rgba(26,31,45,.12)',
        motion: p.motion
      },
      components: {
        Button: { primaryShadow: 'none', defaultShadow: 'none', fontWeight: 500 },
        Message: { zIndexPopup: 1500 }
      }
    }),
    [dark, p.motion]
  )
  return (
    <ConfigProvider locale={zhCN} theme={theme} wave={{ disabled: true }} button={{ autoInsertSpace: false }}>
      <MotionConfig reducedMotion={p.motion ? 'user' : 'always'}>
        <AntApp>
          {error ? (
            <div className="boot">
              <CircleAlert />
              <p>{error}</p>
              <Button onClick={() => location.reload()}>重新读取</Button>
              <Button onClick={() => window.close()}>退出</Button>
            </div>
          ) : !data.version ? (
            <div className="boot">
              <img width="52" src="mark.svg" alt="知潮 AI" />
              <LoaderCircle className="spin" size={18} />
            </div>
          ) : (
            <Workspace data={data} setData={set} dark={dark} reload={reload} />
          )}
        </AntApp>
      </MotionConfig>
    </ConfigProvider>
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
        <button onClick={() => window.close()}>退出</button>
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
