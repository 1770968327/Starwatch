import { AddTwitter, TwitterPanel } from './twitter'
import { officialProduct, officialX, xIndex } from '../shared/official'
import { overviewItems, recommend } from '../shared/overview'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useDialogs, Button, Popover, Segmented, Select, Switch } from './controls'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  BadgeCheck,
  Rows2,
  Rows3,
  PanelRight,
  EyeOff,
  Eye,
  BellRing,
  Bookmark,
  BookOpenText,
  CalendarClock,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers3,
  LoaderCircle,
  Newspaper,
  Plus,
  Radar,
  RefreshCw,
  Rss,
  Search,
  Send,
  SlidersHorizontal,
  Sunrise,
  TrendingUp,
  X,
  Zap
} from 'lucide-react'
import {
  DAY,
  ago,
  TOPICS,
  timeLabel,
  clip,
  clock,
  cluster,
  dateKey,
  dateLabel,
  digest,
  isChinese,
  matches,
  norm,
  searchable,
  selectTop,
  summaryOf,
  titleOf,
  type Cluster,
  type Edition
} from '../shared/model'
import {
  Empty,
  ExportButton,
  Header,
  IconBtn,
  Info,
  SourceIcon,
  usePageState,
  Photo,
  Save,
  SyncHint,
  cx,
  ease,
  members,
  uniqueSources,
  useDesk
} from './common'

function Cover({ slides }: { slides: Cluster[] }) {
  const { now, read } = useDesk()
  const [index, setIndex] = usePageState('hero', 0)
  const current = index % Math.max(1, slides.length)
  const s = slides[current]
  if (!s) return null
  function advance(n: number) {
    setIndex((current + n + slides.length) % slides.length)
  }
  return (
    <section className="headlines" aria-label="焦点报道">
      <div
        className="hero"
        aria-label="焦点报道"
        onKeyDown={(e) => {
          if (e.altKey) return
          if (e.key === 'ArrowLeft') advance(-1)
          if (e.key === 'ArrowRight') advance(1)
        }}
      >
        <div className="hero-visual">
          <img alt="" src="orbit.webp" />
        </div>
        <button
          data-story={s.id}
          data-source={s.source}
          className="hero-open"
          onClick={() => read(s, slides)}
          aria-label={'阅读焦点 · ' + titleOf(s)}
        >
          <span className="focus-label">
            <Zap size={14} fill="currentColor" strokeWidth={2} />
            {officialX(s.source)
              ? 'X 官方动态'
              : s.source.startsWith('x-')
                ? 'X 关注'
                : officialProduct(s)
                  ? '官方更新'
                  : '焦点报道'}
          </span>
          <AnimatePresence initial={false}>
            <motion.div
              key={s.id}
              className="hero-text"
              initial={{ opacity: 0, x: 9 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.16, ease }}
            >
              <h2 className={titleOf(s).length > (isChinese(titleOf(s)) ? 28 : 53) ? 'long' : ''}>
                {titleOf(s)}
              </h2>
              <div className="hero-meta">
                <span className="truncate">{s.sourceName}</span>
                <i />
                {timeLabel(s, now)}
                {uniqueSources(s) > 1 && (
                  <>
                    <i />
                    {uniqueSources(s)} 家来源
                  </>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </button>
        <div className="pager">
          {slides.map((entry, i) => (
            <button
              aria-label={'焦点报道 ' + (i + 1)}
              key={entry.id}
              aria-pressed={current === i}
              onClick={() => setIndex(i)}
            >
              <span />
            </button>
          ))}
        </div>
        {slides.length > 1 && (
          <div className="slide-btns">
            <button aria-label="上一条焦点" onClick={() => advance(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button aria-label="下一条焦点" onClick={() => advance(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>
      {slides.length > 1 && (
        <div className="other-headlines">
          {slides.map((entry, i) =>
            i === current ? null : (
              <button key={entry.id} onClick={() => read(entry, slides)} title={titleOf(entry)}>
                <span className="short-source">
                  <SourceIcon id={entry.source} name={entry.sourceName} size={15} />
                  {xIndex.get(entry.source)?.name || entry.sourceName}
                  <span>{timeLabel(entry, now)}</span>
                </span>
                <strong>{titleOf(entry)}</strong>
              </button>
            )
          )}
        </div>
      )}
    </section>
  )
}
function Trend({ points, index }: { points: number[]; index: number }) {
  const max = Math.max(...points, 2)
  const a = [0, ...points]
  const plot = a.map((v, i) => [+((i * 83) / (a.length - 1)).toFixed(2), 23 - (v / max) * 20])
  const d = plot.slice(1).reduce((s, [x, y], i) => {
    const [x0, y0] = plot[i],
      m = (x + x0) / 2
    return s + ' C ' + m + ' ' + y0 + ', ' + m + ' ' + y + ', ' + x + ' ' + y
  }, 'M 0 23')
  return (
    <svg width="84" height="27" viewBox="0 0 84 27" className="spark" aria-hidden="true">
      <defs>
        <linearGradient id={'spark' + index} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".22" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={d + ' L83 26 L0 26Z'} fill={'url(#spark' + index + ')'} />
      <motion.path
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.7, delay: 0.07 * index }}
        d={d}
        stroke="currentColor"
        fill="none"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
function Trends() {
  const { items, search, now } = useDesk()
  const [period, setPeriod] = usePageState('period', 3)
  const list = useMemo(() => {
    const map = new Map<string, { total: number; values: number[] }>()
    for (const s of items) {
      const age = now - s.published
      if (age < 0 || age >= period * DAY) continue
      for (const tag of new Set(s.tags)) {
        const rec = map.get(tag) || { total: 0, values: new Array(12).fill(0) }
        rec.total++
        rec.values[11 - Math.floor((age / (period * DAY)) * 12)]++
        map.set(tag, rec)
      }
    }
    return [...map].sort((a, b) => b[1].total - a[1].total).slice(0, 5)
  }, [now, period, items])
  return (
    <aside className="trends">
      <div className="panel-head">
        <h2>
          <TrendingUp size={18} strokeWidth={2.25} />
          热门话题
        </h2>
        <button
          className="period"
          aria-label="切换热点统计周期"
          title="切换统计周期"
          onClick={() => setPeriod((p) => (p === 3 ? 7 : p === 7 ? 1 : 3))}
        >
          {period === 1 ? '24 小时' : period + ' 天'}
          <RefreshCw size={12} />
        </button>
      </div>
      {list.length ? (
        <div className="trend-list">
          {list.map(([word, stat], i) => (
            <button
              key={word}
              onClick={() => search(word)}
              title={
                dateLabel(now - period * DAY) + ' 至今有 ' + stat.total + ' 个事件，曲线按 12 个时段统计'
              }
            >
              <b>{String(i + 1).padStart(2, '0')}</b>
              <strong>{word}</strong>
              <Trend points={stat.values} index={i} />
              <span>{stat.total}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted no-trends">当前时段暂无话题</p>
      )}
    </aside>
  )
}
function WatchList() {
  const { data, prefs, viewAccount, now, go } = useDesk()
  const accounts = useMemo(
    () =>
      data.sources
        .filter((s) => s.group === 'twitter' && s.enabled)
        .map((source) => {
          const posts = data.entries.filter(
            (item) => item.source === source.id && !matches(item, prefs.blocked)
          )
          const latest = posts.reduce((max, s) => Math.max(max, s.published), 0)
          const unread = posts.filter((x) => !x.readAt).length
          return {
            source,
            name: xIndex.get(source.id)?.name || source.name,
            latest,
            unread,
            priority: !!officialX(source.id)
          }
        })
        .sort((a, b) => Number(b.priority) - Number(a.priority) || b.latest - a.latest)
        .slice(0, 6),
    [data, prefs.blocked]
  )
  if (!accounts.length) return null
  return (
    <aside className="watch-list">
      <div className="panel-head">
        <h2>
          <SourceIcon id="x-watch" name="X" size={18} />X 关注
        </h2>
        <button onClick={() => go('twitter')}>
          全部
          <ChevronRight size={14} />
        </button>
      </div>
      {accounts.map(({ source, name, latest, unread, priority }) => (
        <button
          key={source.id}
          className={cx('account-line', unread > 0 && 'has-posts', !!source.error && 'has-error')}
          aria-label={'查看 ' + name + ' 的 X 帖文'}
          title={
            source.name +
            (source.error ? ' · ' + source.error : latest ? ' · 最新帖文 ' + ago(latest, now) : ' · 暂无帖文')
          }
          onClick={() => viewAccount(source.id)}
        >
          <span className="truncate">{name}</span>
          {priority && <BadgeCheck aria-label="官方账号" className="verified" size={15} />}
          <span className="flex-1" />
          <time>{latest ? ago(latest, now) : source.error ? '同步失败' : '暂无'}</time>
          <span className="unread-n" aria-label={unread + ' 条未读'}>
            {unread || '–'}
          </span>
        </button>
      ))}
    </aside>
  )
}
function Rail() {
  const { now, items, go, read } = useDesk()
  const list = items
    .filter((s) => s.published <= now + 60000)
    .sort((a, b) => b.published - a.published)
    .slice(0, 8)
  return (
    <aside className="live-panel">
      <div className="panel-head">
        <h2>
          <span className="live-dot" />
          实时快讯
        </h2>
        <button onClick={() => go('timeline')}>
          全部
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="rail">
        {list.map((s) => (
          <button
            key={s.id}
            onClick={() => read(s, list)}
            className={cx('flash-point', !!s.readAt && 'seen')}
          >
            <div>
              <time>
                {s.precision
                  ? timeLabel(s, now)
                  : dateKey(s.published) === dateKey(now)
                    ? clock(s.published)
                    : dateKey(s.published) === dateKey(now - DAY)
                      ? '昨天 ' + clock(s.published)
                      : dateLabel(s.published)}
              </time>
              <span>{s.sourceName}</span>
            </div>
            <p>{titleOf(s)}</p>
          </button>
        ))}
      </div>
      <button className="more-live" onClick={() => go('timeline')}>
        查看全部快讯
        <ArrowRight size={15} />
      </button>
    </aside>
  )
}
const issueKinds = ['版本发布', '代码合并', '研究项目']
function Filters({
  base,
  home = false,
  slides,
  scope
}: {
  base: Cluster[]
  scope?: string
  home?: boolean
  slides?: Cluster[]
}) {
  const { page, mark, prefs, read, notify, now } = useDesk()
  const modal = useDialogs()
  const twitter = page === 'twitter'
  const tabs = twitter
    ? ['最新', '未读']
    : home
      ? ['推荐', 'X 动态', '官方更新', '最新', '未读']
      : ['最新', '未读', '推荐']
  const [dense, setDense] = useState(() => localStorage.getItem('starwatch.density') === 'compact')
  const key = twitter ? 'posts:' + scope + ':' : 'feed:'
  const [order, setOrder] = usePageState(key + 'order', tabs[0])
  const [source, setSource] = usePageState(key + 'source', ''),
    [category, setCategory] = usePageState(key + 'category', ''),
    [lang, setLang] = usePageState(key + 'lang', ''),
    [high, setHigh] = usePageState(key + 'high', false)
  const [show, setShow] = useState(false),
    [limit, setLimit] = usePageState(key + 'limit', 22)
  const sources = useMemo(
    () =>
      [...new Map(base.flatMap(members).map((s) => [s.source, s.sourceName]))].sort((a, b) =>
        a[1].localeCompare(b[1], 'zh-CN')
      ),
    [base]
  )
  const selected = useMemo(() => {
    let pool = base
    if (source || category || lang)
      pool = cluster(
        base
          .flatMap(members)
          .filter(
            (s) =>
              (!source || s.source === source) &&
              (!category || s.topic === category) &&
              (!lang || s.lang === lang)
          )
      )
    if (home) {
      if (order === 'X 动态') pool = pool.filter((s) => s.source.startsWith('x-'))
      else if (order === '官方更新')
        pool = cluster(pool.flatMap(members).filter((s) => !s.source.startsWith('x-') && officialProduct(s)))
      else if (order === '推荐') {
        pool = overviewItems(pool, now)
        if (!source && !category && !lang && !high && slides?.length && pool.length > slides.length) {
          const seen = new Set(slides.flatMap(members).map((m) => m.id))
          pool = pool.filter((s) => !seen.has(s.id))
        }
      }
    }
    if (high) pool = pool.filter((s) => s.score >= prefs.threshold)
    if (order === '未读') pool = pool.filter((s) => !s.readAt)
    if (page === 'history') return [...pool].sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
    if (page === 'saved') return [...pool].sort((a, b) => b.savedAt - a.savedAt)
    if (order === '推荐') {
      const first = home ? recommend(pool, 24, now, prefs) : selectTop(pool, 20, now, prefs)
      const ids = new Set(first.map((s) => s.id))
      return [...first, ...pool.filter((s) => !ids.has(s.id)).sort((a, b) => b.published - a.published)]
    }
    return [...pool].sort((a, b) => b.published - a.published)
  }, [base, source, category, lang, high, order, prefs, page, now, home, slides])
  const count = Number(!!source) + Number(!!category) + Number(!!lang) + Number(high)
  const filterKey = JSON.stringify([source, category, lang, high, order])
  const lastFilter = useRef(filterKey)
  const listRef = useRef<HTMLDivElement>(null)
  const pointerOrigin = useRef<HTMLButtonElement | null>(null)
  const [restingStory, setRestingStory] = useState<string>()
  // A pointer click must not become a keyboard selection when Escape closes the reader.
  // Keep a separate anchor so J/K can still continue from the article just read.
  const openStory = (event: React.MouseEvent<HTMLButtonElement>, story: Cluster) => {
    if (event.detail > 0) {
      pointerOrigin.current = event.currentTarget
      event.currentTarget.blur()
      setRestingStory(story.id)
    }
    read(story, selected)
  }
  useEffect(() => {
    if (lastFilter.current !== filterKey) {
      lastFilter.current = filterKey
      setLimit(22)
      if (listRef.current && listRef.current.getBoundingClientRect().top < 100)
        listRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [filterKey, setLimit])
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        event.isComposing ||
        event.defaultPrevented ||
        document.querySelector(
          '[role=dialog][data-state=open], [data-slot=popover-content], [data-slot=select-content]'
        ) ||
        (event.target instanceof HTMLElement && event.target.closest('input,textarea,[contenteditable=true]'))
      )
        return
      const body = (event.target as HTMLElement)?.closest?.('.story-body')
      const direction =
        event.key === 'j' || (body && event.key === 'ArrowDown')
          ? 1
          : event.key === 'k' || (body && event.key === 'ArrowUp')
            ? -1
            : 0
      const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('.story-body') || [])
      if (!direction || !rows.length) return
      const anchor = body || (event.target === document.body ? pointerOrigin.current : null)
      const index = rows.indexOf(anchor as HTMLElement)
      pointerOrigin.current = null
      setRestingStory(undefined)
      const next =
        index < 0
          ? Math.max(
              0,
              rows.findIndex((r) => r.getBoundingClientRect().bottom > 114)
            )
          : Math.max(0, Math.min(rows.length - 1, index + direction))
      event.preventDefault()
      rows[next].focus({ preventScroll: true })
      rows[next].scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', move)
    return () => window.removeEventListener('keydown', move)
  }, [])
  const unread = selected.filter((s) => !s.readAt)
  const reset = () => {
    setSource('')
    setCategory('')
    setLang('')
    setHigh(false)
    setOrder(tabs[0])
  }
  const filterPanel = (
    <div className="filter-panel">
      <div className="split">
        <strong>筛选新闻</strong>
        <button className="link" onClick={reset}>
          重置
        </button>
      </div>
      <label>
        来源
        <Select
          value={source}
          onChange={setSource}
          showSearch
          options={[
            { value: '', label: '全部来源' },
            ...sources.map(([id, name]) => ({ value: id, label: name }))
          ]}
        />
      </label>
      {!TOPICS.some((t) => t === page) && (
        <label>
          领域
          <Select
            value={category}
            onChange={setCategory}
            options={['', ...TOPICS].map((v) => ({ value: v, label: v || '全部分类' }))}
          />
        </label>
      )}
      <label>
        原文语言
        <Select
          value={lang}
          onChange={setLang}
          options={[
            { value: '', label: '全部语言' },
            { value: 'zh', label: '中文' },
            { value: 'en', label: '英文' }
          ]}
        />
      </label>
      <div className="split">
        <span>仅看重要报道（≥ {prefs.threshold}）</span>
        <Switch size="small" checked={high} onChange={setHigh} />
      </div>
      <Button variant="default" onClick={() => setShow(false)}>
        查看 {selected.length} 条报道
      </Button>
    </div>
  )
  return (
    <>
      <div className="feed-heading">
        {page === 'history' || page === 'saved' ? (
          <h2>
            {page === 'saved' ? '收藏列表' : '最近阅读'}
            <span>{selected.length}</span>
          </h2>
        ) : (
          <div className="feed-tabs" aria-label="排序方式">
            {tabs.map((item) => (
              <button
                key={item}
                className={order === item ? 'active' : ''}
                aria-pressed={order === item}
                onClick={() => setOrder(item)}
              >
                {item}
                {item === order && (
                  <motion.span
                    layoutId="feed-tab"
                    transition={{ type: 'spring', stiffness: 430, damping: 37 }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
        <div className="actions">
          <IconBtn
            label={dense ? '显示摘要和图片' : '切换紧凑列表'}
            aria-pressed={dense}
            onClick={() => {
              localStorage.setItem('starwatch.density', dense ? 'detail' : 'compact')
              setDense(!dense)
            }}
          >
            {dense ? <Rows2 size={16} /> : <Rows3 size={16} />}
          </IconBtn>
          {!!unread.length && page !== 'saved' && (
            <IconBtn
              label="将此列表全部标为已读"
              onClick={() =>
                modal.confirm({
                  title: '全部标为已读？',
                  content: '会将当前筛选范围内的 ' + unread.length + ' 个未读事件标记为已读。',
                  okText: '全部已读',
                  cancelText: '取消',
                  onOk: () => {
                    mark(unread, true)
                    notify('已更新阅读状态')
                  }
                })
              }
            >
              <CheckCheck size={17} />
            </IconBtn>
          )}
          {!twitter && (
            <Popover
              content={filterPanel}

              open={show}
              onOpenChange={setShow}
            >
              <button className={cx('filter-trigger', !!count && 'active')} aria-label="筛选新闻">
                <SlidersHorizontal size={15} />
                筛选{count ? ' ' + count : ''}
              </button>
            </Popover>
          )}
        </div>
      </div>
      {!selected.length ? (
        <Empty
          title={order === '未读' ? '没有未读新闻' : '没有符合条件的报道'}
          desc={count ? '可以放宽筛选条件，再看一次。' : '新的报道在下次同步时更新。'}
          action={<Button onClick={reset}>查看全部</Button>}
        />
      ) : (
        <>
          <div
            ref={listRef}
            className={cx('news-list', !home && 'wide', dense && 'dense')}
            data-density={dense ? 'compact' : 'detail'}
          >
            {selected.slice(0, limit).map((s, i) => {
              const summary = summaryOf(s),
                post = s.source.startsWith('x-'),
                n = uniqueSources(s)
              const watched = matches(s, prefs.watches)
              const timeline = page === 'timeline' || page === 'history'
              const stamp = page === 'history' ? s.openedAt || s.readAt : s.published
              const dayBreak =
                timeline &&
                (i === 0 ||
                  dateKey(stamp) !==
                    dateKey(
                      page === 'history'
                        ? selected[i - 1].openedAt || selected[i - 1].readAt
                        : selected[i - 1].published
                    ))
              return (
                <React.Fragment key={s.id}>
                  {dayBreak && <div className="date-break">{dateLabel(stamp, true)}</div>}
                  <article
                    data-story={s.id}
                    data-reader-return={restingStory === s.id || undefined}
                    onPointerMove={restingStory === s.id ? () => setRestingStory(undefined) : undefined}
                    data-source={s.source}
                    className={cx('story', !!s.readAt && 'seen', timeline && 'timeline-story')}
                  >
                    {timeline && (
                      <time>
                        {page === 'history' || !s.precision
                          ? clock(stamp)
                          : s.precision === 'day'
                            ? '当日'
                            : '收录'}
                      </time>
                    )}
                    <button className="story-body" onClick={(event) => openStory(event, s)}>
                      <div className="story-inner">
                        <div className="story-meta">
                          <Info s={s} />
                          {officialX(s.source) ? (
                            <span className="official-label x-priority" title="官方 X 原创帖，最高优先级">
                              <Zap size={12} fill="currentColor" />
                              官方
                            </span>
                          ) : !post && officialProduct(s) ? (
                            <span className="official-label">官方</span>
                          ) : (
                            !post && <span className="category-name">{s.topic}</span>
                          )}
                          {s.source === 'github-picks' && (
                            <span className="github-kind">
                              {issueKinds.find((kind) => s.tags.includes(kind))}
                            </span>
                          )}
                          {s.translated && s.localFormat !== 'original' && (
                            <span className="translated">
                              {s.translationKind === 'local'
                                ? s.localFormat === 'post'
                                  ? '本地翻译'
                                  : s.localFormat === 'extract'
                                    ? '本地摘录'
                                    : '本地摘译'
                                : '中文摘要'}
                            </span>
                          )}
                          {watched && <span className="follow-match">关注</span>}
                          {n > 1 && (
                            <span
                              className="related-hint"
                              title={members(s)
                                .map((m) => m.sourceName)
                                .join('、')}
                            >
                              <Layers3 size={12} />
                              {n} 家来源
                            </span>
                          )}
                        </div>
                        {post && !s.translated && !s.xArticle ? (
                          <h3 className="tweet-body">{s.summary || s.title}</h3>
                        ) : (
                          <>
                            <h3>
                              {s.score >= prefs.threshold && !officialX(s.source) && (
                                <span className="important" title="重点报道">
                                  重点
                                </span>
                              )}
                              {titleOf(s)}
                            </h3>
                            {!dense && summary && summary !== titleOf(s) && (
                              <p>
                                {s.xArticle && summary.startsWith(s.title)
                                  ? summary.slice(s.title.length).trim()
                                  : summary}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                      {!dense && <Photo s={s} />}
                    </button>
                    <Save s={s} />
                  </article>
                </React.Fragment>
              )
            })}
          </div>
          {selected.length > limit ? (
            <button className="more" onClick={() => setLimit((l) => l + 30)}>
              加载更多 <ChevronDown size={15} />
            </button>
          ) : (
            <div className="end">已看完本页 {selected.length} 条报道</div>
          )}
        </>
      )}
    </>
  )
}
export function TwitterPage() {
  const { data, prefs, go, sync } = useDesk()
  const [id, setId] = usePageState('twitter', '')
  const sources = useMemo(
    () => data.sources.filter((s) => s.enabled && s.group === 'twitter'),
    [data.sources]
  )
  const selected = sources.length === 1 ? sources[0] : sources.find((s) => s.id === id)
  const messages = useMemo(() => {
    const ids = new Set((selected ? [selected] : sources).map((s) => s.id))
    return data.entries.filter((s) => ids.has(s.source))
  }, [data.entries, sources, selected])
  const list = useMemo(
    () => cluster(messages.filter((s) => !matches(s, prefs.blocked))),
    [messages, prefs.blocked]
  )
  const manage = () => go('twitter-sources')
  return (
    <>
      <Header title="X 关注" sub={sources.length + ' 个账号 · ' + list.length + ' 条帖文'}>
        <Button icon={<Rss size={15} />} onClick={manage}>
          管理账号
        </Button>
        <AddTwitter />
      </Header>
      <div className={cx('twitter-work', !!sources.length && 'has-accounts')}>
        <div className="min-w-0">
          {list.length ? (
            <div className="single-column">
              <Filters key={selected?.id || 'all'} base={list} scope={selected?.id || 'all'} />
            </div>
          ) : (
            <Empty
              title={
                !sources.length
                  ? '暂无已开启的关注账号'
                  : messages.length
                    ? '帖文已被关键词屏蔽'
                    : sync
                      ? '正在同步帖文'
                      : '暂无公开帖文'
              }
              desc={
                !sources.length
                  ? '添加关注或在订阅源开启账号。'
                  : messages.length
                    ? '可在阅读设置里调整屏蔽关键词。'
                    : '已收录的帖文会在这里按时间排列。'
              }
              action={
                <Button onClick={() => (messages.length ? go('settings') : manage)}>
                  {messages.length ? '阅读设置' : '管理账号'}
                </Button>
              }
            />
          )}
        </div>
        {!!sources.length && (
          <TwitterPanel
            sources={sources}
            selected={selected}
            choose={(id) => {
              setId(id)
              document.getElementById('news-body')?.scrollTo({ top: 0 })
            }}
          />
        )}
      </div>
    </>
  )
}
export function Home() {
  const { items, now, prefs, go, sync, refresh } = useDesk()
  const [cover, setCover] = useState(() => localStorage.getItem('starwatch.hideCover') !== '1')
  const [rail, setRail] = useState(() => localStorage.getItem('starwatch.hideRail') !== '1')
  const slides = useMemo(() => {
    const pool = overviewItems(items, now)
    const fresh = pool.filter((s) => s.published > now - 3 * DAY && s.published <= now + 60000)
    return recommend(fresh.length ? fresh : pool, 3, now, prefs, true)
  }, [items, now, prefs])
  return (
    <>
      <Header title="今日速览" sub={dateLabel(now, true)}>
        {!!items.length && (
          <>
            <IconBtn
              label={cover ? '隐藏焦点报道' : '显示焦点报道'}
              onClick={() => {
                setCover(!cover)
                localStorage.setItem('starwatch.hideCover', cover ? '1' : '0')
              }}
            >
              {cover ? <EyeOff size={16} /> : <Eye size={16} />}
            </IconBtn>
            <IconBtn
              label={rail ? '收起右栏' : '展开右栏'}
              aria-pressed={rail}
              onClick={() => {
                setRail(!rail)
                localStorage.setItem('starwatch.hideRail', rail ? '1' : '0')
              }}
            >
              <PanelRight size={16} />
            </IconBtn>
            <span className="divider" />
          </>
        )}
        <Button className="brief-link" icon={<Sunrise size={16} />} onClick={() => go('brief')}>
          阅读早报
          <ChevronRight size={14} />
        </Button>
      </Header>
      <SyncHint />
      {!items.length ? (
        <Empty
          icon={sync ? <LoaderCircle className="spin" /> : <Newspaper />}
          title={sync ? '正在读取新闻' : '暂时没有新闻'}
          desc={sync ? '首次同步会花一点时间。' : '检查网络连接，或前往订阅源查看可用来源。'}
          action={
            !sync && (
              <div className="actions">
                <Button onClick={() => go('sources')}>订阅源</Button>
                <Button variant="default" onClick={refresh}>
                  重新同步
                </Button>
              </div>
            )
          }
        />
      ) : (
        <div className={cx('home-grid', !rail && 'reading-only')}>
          <div className="home-main">
            {cover && <Cover slides={slides} />}
            <section className="stream">
              <Filters base={items} slides={cover ? slides : undefined} home />
            </section>
          </div>
          {rail && (
            <div className="home-rail">
              <WatchList />
              <Trends />
              <Rail />
            </div>
          )}
        </div>
      )}
    </>
  )
}
export function NewsPage({ query }: { query: string }) {
  const { items, data, page, prefs, go, update, search, run, reload } = useDesk()
  const modal = useDialogs()
  const [word, setWord] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useMemo(() => {
    if (page === 'saved') return cluster(data.entries.filter((s) => s.savedAt))
    if (page === 'history') return cluster(data.entries.filter((s) => s.openedAt))
    if (page === 'following') return items.filter((s) => members(s).some((x) => matches(x, prefs.watches)))
    if (page === 'search') {
      const parts = norm(query).split(' ')
      return items.filter((s) =>
        members(s).some((t) => {
          const hay = searchable(t)
          return parts.every((w) => hay.includes(w))
        })
      )
    }
    if (page === 'timeline') return items
    return items.filter((s) => s.topic === page)
  }, [page, query, items, data.entries, prefs.watches])
  const name =
    page === 'saved'
      ? '我的收藏'
      : page === 'history'
        ? '阅读历史'
        : page === 'timeline'
          ? '实时快讯'
          : page === 'following'
            ? '我的关注'
            : page === 'search'
              ? '搜索结果'
              : page
  const watch = page === 'following'
  async function add(v: string) {
    const w = v.trim()
    if (!w || prefs.watches.map(norm).includes(norm(w))) return
    if (await update({ watches: [...prefs.watches, w] })) setWord('')
  }
  return (
    <>
      <Header
        title={name}
        sub={
          page === 'search' ? (
            <span className="query-label">
              “{query}” · {list.length} 条
            </span>
          ) : (
            list.length + ' 条报道'
          )
        }
      >
        {page === 'saved' && !!list.length && <ExportButton type="saved" />}
        {page === 'history' && !!list.length && (
          <Button
            onClick={() =>
              modal.confirm({
                title: '清空阅读历史？',
                content: '将移除本机的阅读记录，已读标记和收藏会保留。',
                okText: '清空记录',
                cancelText: '取消',
                okButtonProps: { danger: true },
                onOk: () =>
                  run(async () => {
                    await window.tide.clearHistory()
                    await reload()
                  }, '已清空阅读历史')
              })
            }
          >
            清空历史
          </Button>
        )}
        {watch && (
          <Button onClick={() => go('settings', 'notify')} icon={<BellRing size={15} />}>
            提醒设置
          </Button>
        )}
        {page === 'search' && !prefs.watches.map(norm).includes(norm(query)) && query.length <= 40 && (
          <Button icon={<Plus size={16} />} onClick={() => void add(query)}>
            关注此关键词
          </Button>
        )}
        {page === 'search' && <Button onClick={() => go('home')}>返回首页</Button>}
      </Header>
      {watch && (
        <section className="watchbox">
          <div>
            <h3>关键词订阅</h3>
            <p>匹配标题、摘要和话题。开启快讯后，关注词可优先触发提醒。</p>
          </div>
          <div className="inline-entry">
            <input
              ref={input}
              placeholder="例如 DeepSeek、机器人"
              maxLength={40}
              value={word}
              onChange={(e) => setWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) void add(word)
              }}
            />
            <Button
              variant="default"
              disabled={!word.trim() || prefs.watches.length >= 40}
              onClick={() => void add(word)}
            >
              添加
            </Button>
          </div>
          <div className="chips">
            {prefs.watches.map((w) => (
              <span key={w}>
                <button onClick={() => search(w)}>{w}</button>
                <button
                  aria-label={'取消关注 ' + w}
                  onClick={() => void update({ watches: prefs.watches.filter((x) => x !== w) })}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
            {!prefs.watches.length &&
              ['OpenAI', 'DeepSeek', 'Claude', '机器人', 'AI 编程'].map((w) => (
                <button key={w} onClick={() => void add(w)}>
                  <Plus size={12} />
                  {w}
                </button>
              ))}
          </div>
        </section>
      )}
      {page === 'timeline' && <SyncHint />}
      {list.length ? (
        <div className="single-column">
          <Filters base={list} />
        </div>
      ) : (
        <Empty
          icon={
            watch ? (
              <Radar size={32} />
            ) : page === 'saved' ? (
              <Bookmark size={32} />
            ) : page === 'search' ? (
              <Search size={32} />
            ) : (
              <BookOpenText size={32} />
            )
          }
          title={
            watch
              ? prefs.watches.length
                ? '还没有匹配的新闻'
                : '关注感兴趣的关键词'
              : page === 'search'
                ? '没有找到相关报道'
                : page === 'saved'
                  ? '收藏稍后想看的报道'
                  : page === 'history'
                    ? '暂时没有阅读记录'
                    : '暂无此分类的新闻'
          }
          desc={
            watch
              ? '新增匹配的报道会出现在这里。'
              : page === 'search'
                ? '换一个关键词或缩短搜索内容试试。'
                : page === 'saved'
                  ? '点击新闻右侧的书签图标，在这里集中阅读。'
                  : '打开新闻，看看最近有哪些新进展。'
          }
          action={!watch && <Button onClick={() => go('home')}>浏览今日速览</Button>}
        />
      )}
    </>
  )
}

export function Brief() {
  const { items, prefs, now, read, share, go, data } = useDesk()
  const [type, setType] = usePageState<Edition>('edition', 'morning')
  const brief = useMemo(() => digest(type, items, now, prefs), [type, items, now, prefs])
  const week = type === 'weekly'
  const updated = data.lastSync || data.offlineSeed
  const stamp = updated
    ? (dateKey(updated) !== dateKey(now) ? dateLabel(updated) + ' ' : '') + clock(updated)
    : ''
  return (
    <>
      <Header
        title="新闻简报"
        sub={
          <Segmented
            value={type}
            options={[
              { label: '每日早报', value: 'morning' },
              { label: '每周回顾', value: 'weekly' }
            ]}
            onChange={(v) => setType(v as Edition)}
          />
        }
      >
        {brief.items.length > 0 && <ExportButton type={type} />}
        <Button
          disabled={!brief.items.length}
          onClick={() => share({ kind: type, label: brief.headline })}
          icon={<Send size={14} />}
          variant="default"
        >
          发送到手机
        </Button>
      </Header>
      <div className={'brief-cover ' + (week ? 'week' : 'day')}>
        <div>
          <span>
            {dateLabel(now, true)}
            {stamp ? ' · ' + (data.lastSync ? '更新于 ' : '本地索引 ') + stamp : ''}
          </span>
          <h2>{week ? '一周回顾' : '今日早报'}</h2>
          <p>
            过去 {week ? '7 天' : '24 小时'} · {brief.items.length} 条精选报道
          </p>
        </div>
        <button onClick={() => go('settings', 'notify')}>
          <CalendarClock size={16} />
          推送设置
        </button>
      </div>
      <div className="brief-list">
        {brief.items.map((s, i) => (
          <article className="brief-item" key={s.id}>
            <strong>{String(i + 1).padStart(2, '0')}</strong>
            <button onClick={() => read(s, brief.items)}>
              <div className="story-meta">
                <Info s={s} />
                <span className="category-name">{s.topic}</span>
              </div>
              <h3>{titleOf(s)}</h3>
              <p>{clip(summaryOf(s), 175)}</p>
            </button>
            <Save s={s} />
          </article>
        ))}
      </div>
      {!brief.items.length && <Empty title="这个时段还没有报道" desc="试试每周回顾，或刷新订阅源。" />}
    </>
  )
}
export { Reader } from './reader'
