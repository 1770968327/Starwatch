import { AddTwitter, TwitterPanel, useXActivity } from './twitter'
import { readChoice, rememberChoice } from './appearance'
import { InlineTranslation, TranslatedPost } from './inline-translation'
import { canTranslate } from './excerpt-queue'
import { originalText, type DailyEntry } from '../shared/daily'
import { officialProduct, officialX, xIndex, isCompanyX, isExpertX, priorityX } from '../shared/official'
import { overviewItems, recommend } from '../shared/overview'
import { rankedFeed } from './editions'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useDialogs, Button, Popover, Select, Switch } from './controls'
import { useMarker } from './effects'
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
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers3,
  Languages,
  Plus,
  Radar,
  RefreshCw,
  Rss,
  Search,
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
  clock,
  dateKey,
  dateLabel,
  isChinese,
  matches,
  norm,
  searchable,
  selectTop,
  summaryOf,
  titleOf,
  type Cluster
} from '../shared/model'
import {
  Empty,
  EmptyFeed,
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
  members,
  uniqueSources,
  useStoryContext,
  useDesk
} from './common'

function Cover({ slides }: { slides: Cluster[] }) {
  const { now, read } = useDesk()
  const [index, setIndex] = usePageState('hero', 0)
  const [direction, setDirection] = useState<'next' | 'prev'>()
  const current = index % Math.max(1, slides.length)
  const s = slides[current]
  if (!s) return null
  function advance(n: number) {
    if (!n || slides.length < 2) return
    setDirection(n > 0 ? 'next' : 'prev')
    setIndex((current + n + slides.length) % slides.length)
  }
  return (
    <section className="headlines" aria-label="焦点报道">
      <div
        className="hero"
        data-shift={direction}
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
            {isCompanyX(s.source)
              ? 'X 官方动态'
              : s.source.startsWith('x-')
                ? 'X 关注'
                : officialProduct(s)
                  ? '官方更新'
                  : '焦点报道'}
          </span>
          <div className="hero-caption" aria-live="polite" aria-atomic="true">
            <div key={s.id} className="hero-text">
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
            </div>
          </div>
        </button>
        {slides.length > 1 && (
          <div className="pager" role="group" aria-label="切换焦点报道">
            {slides.map((entry, i) => (
              <button
                aria-label={'焦点报道 ' + (i + 1)}
                key={entry.id}
                aria-pressed={current === i}
                title={titleOf(entry)}
                onClick={() => advance(i - current)}
              >
                <span />
              </button>
            ))}
          </div>
        )}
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
                  <span className="truncate">{xIndex.get(entry.source)?.name || entry.sourceName}</span>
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
  const plot = points.map((v, i) => [+((i * 81) / (points.length - 1)).toFixed(2), 23 - (v / max) * 20])
  const d = plot.slice(1).reduce((s, [x, y], i) => {
    const [x0, y0] = plot[i],
      m = (x + x0) / 2
    return s + ' C ' + m + ' ' + y0 + ', ' + m + ' ' + y + ', ' + x + ' ' + y
  }, 'M 0 ' + plot[0][1])
  return (
    <svg width="84" height="27" viewBox="0 0 84 27" className="spark" aria-hidden="true">
      <defs>
        <linearGradient id={'spark' + index} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".22" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={d + ' L81 26 L0 26Z'} fill={'url(#spark' + index + ')'} />
      <path
        pathLength={1}
        className="spark-line"
        d={d}
        stroke="currentColor"
        fill="none"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="81" cy={plot[plot.length - 1][1]} r="2.4" fill="currentColor" />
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
              <Trend key={period} points={stat.values} index={i} />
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
  const { data, viewAccount, now, go } = useDesk()
  const { bySource } = useXActivity()
  const accounts = useMemo(() => {
    return data.sources
      .filter((s) => s.group === 'twitter' && s.enabled)
      .map((source) => {
        const { latest = 0, unread = 0 } = bySource.get(source.id) || {}
        return {
          source,
          name: xIndex.get(source.id)?.name || source.name,
          latest,
          unread,
          priority: priorityX(source)
        }
      })
      .sort((a, b) => Number(b.priority) - Number(a.priority) || b.latest - a.latest)
      .slice(0, 6)
  }, [data.sources, bySource])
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
          aria-description={
            unread + ' 条未读' + (priority ? '，高优先级推送' : '') + (source.error ? '，同步异常' : '')
          }
          title={
            source.name +
            (source.error ? ' · ' + source.error : latest ? ' · 最新帖文 ' + ago(latest, now) : ' · 暂无帖文')
          }
          onClick={() => viewAccount(source.id)}
        >
          <span className="truncate">{name}</span>
          {officialX(source.id) ? (
            <BadgeCheck aria-label="官方账号" className="verified" size={15} />
          ) : (
            priority && <Zap aria-label="高优先级推送" className="verified" size={15} />
          )}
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
// Loading the next 30 rows should not reconstruct the rows already on screen.
const StoryRow = React.memo(function StoryRow({
  s,
  previous,
  autoTranslate,
  brief,
  dense,
  resting,
  clearResting,
  openStory
}: {
  s: Cluster
  previous?: Cluster
  autoTranslate?: boolean
  brief?: DailyEntry
  dense: boolean
  resting: boolean
  clearResting: () => void
  openStory: (event: React.MouseEvent<HTMLButtonElement>, story: Cluster) => void
}) {
  const { page, prefs } = useStoryContext()
  const summary = summaryOf(s),
    post = s.source.startsWith('x-'),
    n = uniqueSources(s)
  const watched = matches(s, prefs.watches)
  const timeline = page === 'timeline' || page === 'history'
  const stamp = page === 'history' ? s.openedAt || s.readAt : s.published
  const dayBreak =
    timeline &&
    (!previous ||
      dateKey(stamp) !==
        dateKey(page === 'history' ? previous.openedAt || previous.readAt : previous.published))
  const text = page === 'twitter' && post && s.lang === 'en' ? originalText(s) : ''
  const headline = autoTranslate && text && brief?.original === text && !s.translated ? brief.title : ''
  const saved =
    s.translationKind === 'local' && s.localFormat === 'post' && s.translated
      ? [s.translated, s.synopsis].filter(Boolean).join('\n')
      : undefined
  const render = (copy?: React.ReactNode, controls?: React.ReactNode) => (
    <>
      {dayBreak && <div className="date-break">{dateLabel(stamp, true)}</div>}
      <article
        data-story={s.id}
        data-reader-return={resting || undefined}
        onPointerMove={resting ? clearResting : undefined}
        data-source={s.source}
        className={cx('story', !!s.readAt && 'seen', timeline && 'timeline-story')}
      >
        {timeline && (
          <time>
            {page === 'history' || !s.precision ? clock(stamp) : s.precision === 'day' ? '当日' : '收录'}
          </time>
        )}
        <button className="story-body" onClick={(event) => openStory(event, s)}>
          <div className="story-inner">
            <div className="story-meta">
              <Info s={s} />
              {s.xReply && (
                <span className="official-label" title={s.xReply.context}>
                  本人回复{s.xReply.to ? ' @' + s.xReply.to : ''}
                </span>
              )}
              {!!s.xComments?.length && (
                <span className="category-name">{s.xComments.length} 条社区评论</span>
              )}
              {isCompanyX(s.source) ? (
                <span
                  className="official-label x-priority"
                  title={officialX(s.source) ? '官方 X 动态，最高优先级' : '官方 X 动态'}
                >
                  <Zap size={12} fill="currentColor" />
                  官方
                </span>
              ) : isExpertX(s.source) ? (
                <span className="category-name">核心人物</span>
              ) : !post && officialProduct(s) ? (
                <span className="official-label">官方</span>
              ) : (
                !post && <span className="category-name">{s.topic}</span>
              )}
              {s.source === 'github-picks' && (
                <span className="github-kind">{issueKinds.find((kind) => s.tags.includes(kind))}</span>
              )}
              {headline && <span className="translated">早报要点</span>}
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
            {post && s.xReply?.context && <p className="reply-context truncate">上文 · {s.xReply.context}</p>}
            {copy ? (
              <>
                {headline && <h3 title={brief?.body}>{headline}</h3>}
                {!saved && s.translated && s.localFormat !== 'original' && (
                  <>
                    <h3>{s.translated}</h3>
                    {!dense && s.synopsis && <p>{s.synopsis}</p>}
                  </>
                )}
                {copy}
              </>
            ) : post && !s.translated && !s.xArticle ? (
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
        {controls}
      </article>
    </>
  )
  if (!text || !canTranslate(text)) return render()
  if (!autoTranslate) return render(undefined, <InlineTranslation key={text} postId={s.id} text={text} />)
  return (
    <TranslatedPost postId={s.id} text={text} key={text} saved={saved}>
      {render}
    </TranslatedPost>
  )
})

const issueKinds = ['版本发布', '代码合并', '研究项目']
function Filters({
  base,
  home = false,
  slides,
  posts,
  scope
}: {
  base: Cluster[]
  posts?: { automatic: boolean; toggle: () => void; cards: Map<string, DailyEntry> }
  scope?: string
  home?: boolean
  slides?: Cluster[]
}) {
  const { page, mark, prefs, read, notify, now, animated, editions, groupStories } = useDesk()
  const modal = useDialogs()
  const twitter = page === 'twitter'
  const tabs = twitter
    ? ['最新', '重要回复', '未读']
    : home
      ? ['推荐', 'X 动态', '官方更新', '最新', '未读']
      : ['最新', '未读', '推荐']
  const [dense, setDense] = useState(() => readChoice('starwatch.density') === 'compact')
  const key = twitter ? 'posts:' + scope + ':' : 'feed:'
  const [order, setOrder] = usePageState(key + 'order', tabs[0])
  const [source, setSource] = usePageState(key + 'source', ''),
    [category, setCategory] = usePageState(key + 'category', ''),
    [lang, setLang] = usePageState(key + 'lang', ''),
    [high, setHigh] = usePageState(key + 'high', false)
  const [show, setShow] = useState(false),
    [limit, setLimit] = usePageState(key + 'limit', 22)
  const marker = useMarker(order, animated)
  const sources = useMemo(
    () =>
      twitter || (!show && !source)
        ? []
        : [...new Map(base.flatMap(members).map((s) => [s.source, s.sourceName]))].sort((a, b) =>
            a[1].localeCompare(b[1], 'zh-CN')
          ),
    [base, twitter, show, source]
  )
  const selected = useMemo(() => {
    let pool = base
    if (source || category || lang)
      pool = groupStories(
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
        pool = groupStories(
          pool.flatMap(members).filter((s) => !s.source.startsWith('x-') && officialProduct(s))
        )
      else if (order === '推荐') {
        if (!source && !category && !lang && !high)
          return slides?.length ? editions.belowCover() : editions.home()
        pool = overviewItems(pool, now)
      }
    }
    if (high) pool = pool.filter((s) => s.score >= prefs.threshold)
    if (twitter && order === '重要回复') pool = pool.filter((s) => s.xReply || s.xComments?.length)
    if (order === '未读') pool = pool.filter((s) => !s.readAt)
    if (page === 'history') return [...pool].sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
    if (page === 'saved') return [...pool].sort((a, b) => b.savedAt - a.savedAt)
    if (order === '推荐') {
      const first = home ? recommend(pool, 24, now, prefs) : selectTop(pool, 20, now, prefs)
      return rankedFeed(pool, first)
    }
    return [...pool].sort((a, b) => b.published - a.published)
  }, [base, source, category, lang, high, order, prefs, page, now, home, slides, editions, groupStories])
  const count = Number(!!source) + Number(!!category) + Number(!!lang) + Number(high)
  const filterKey = JSON.stringify([source, category, lang, high, order])
  const lastFilter = useRef(filterKey)
  const listRef = useRef<HTMLDivElement>(null)
  const refinements = useRef<HTMLDivElement>(null)
  const filterTrigger = useRef<HTMLButtonElement>(null)
  const pointerOrigin = useRef<HTMLButtonElement | null>(null)
  const [restingStory, setRestingStory] = useState<string>()
  // A pointer click must not become a keyboard selection when Escape closes the reader.
  // Keep a separate anchor so J/K can still continue from the article just read.
  const clearResting = React.useCallback(() => setRestingStory(undefined), [])
  // Keep a stable opener while always using the latest committed sort/filter.
  const queue = useRef(selected)
  React.useLayoutEffect(() => {
    queue.current = selected
  }, [selected])
  const openStory = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>, story: Cluster) => {
      if (event.detail > 0) {
        pointerOrigin.current = event.currentTarget
        event.currentTarget.blur()
        setRestingStory(story.id)
      }
      read(story, queue.current)
    },
    [read]
  )
  useEffect(() => {
    if (lastFilter.current !== filterKey) {
      lastFilter.current = filterKey
      setLimit(22)
      const anchor = refinements.current || listRef.current
      if (anchor && anchor.getBoundingClientRect().top < 100) anchor.scrollIntoView({ block: 'start' })
    }
  }, [filterKey, setLimit])
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      if (!['j', 'k', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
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
      if (!direction) return
      const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('.story-body') || [])
      if (!rows.length) return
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
  const unread = useMemo(() => selected.filter((s) => !s.readAt), [selected])
  const reset = () => {
    setSource('')
    setCategory('')
    setLang('')
    setHigh(false)
    setOrder(tabs[0])
  }
  const refinement = (label: string, clear: () => void) => (
    <button
      aria-label={'移除筛选 ' + label}
      title={'移除筛选 ' + label}
      onClick={(e) => {
        if (!e.detail) {
          const { nextElementSibling: next, previousElementSibling: prev } = e.currentTarget
          const target =
            next instanceof HTMLButtonElement
              ? next
              : prev instanceof HTMLButtonElement
                ? prev
                : filterTrigger.current
          target?.focus({ preventScroll: true })
        }
        clear()
      }}
    >
      <span className="truncate">{label}</span>
      <X size={12} aria-hidden />
    </button>
  )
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
        <Switch aria-label="仅看重要报道" size="small" checked={high} onChange={setHigh} />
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
          <div className="feed-tabs" role="group" aria-label="排序方式">
            {tabs.map((item) => (
              <button
                key={item}
                className={order === item ? 'active' : ''}
                aria-pressed={order === item}
                onClick={() => {
                  if (twitter && order !== item) setLimit(22)
                  setOrder(item)
                }}
              >
                {item}
                {item === order && <span aria-hidden ref={marker.ref} />}
              </button>
            ))}
          </div>
        )}
        <div className="actions">
          {posts && (
            <button
              type="button"
              className="x-auto-translate"
              aria-pressed={posts.automatic}
              title="仅翻译已加载的英文帖文和回复，在本机完成，不消耗 Codex 额度"
              onClick={posts.toggle}
            >
              <Languages size={15} aria-hidden />
              自动翻译
            </button>
          )}
          <IconBtn
            label={dense ? '显示摘要和图片' : '切换紧凑列表'}
            aria-pressed={dense}
            onClick={() => {
              rememberChoice('starwatch.density', dense ? 'detail' : 'compact')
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
            <Popover content={filterPanel} open={show} onOpenChange={setShow}>
              <button
                ref={filterTrigger}
                className={cx('filter-trigger', !!count && 'active')}
                aria-label="筛选新闻"
              >
                <SlidersHorizontal size={15} />
                筛选{count ? ' ' + count : ''}
              </button>
            </Popover>
          )}
        </div>
      </div>
      {!!count && !twitter && (
        <div ref={refinements} className="feed-refinements" role="group" aria-label="已选筛选条件">
          {source && refinement(sources.find(([id]) => id === source)?.[1] || source, () => setSource(''))}
          {category && refinement(category, () => setCategory(''))}
          {lang && refinement(lang === 'zh' ? '中文' : '英文', () => setLang(''))}
          {high && refinement('重点 ≥ ' + prefs.threshold, () => setHigh(false))}
          <span role="status">{selected.length} 条匹配</span>
        </div>
      )}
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
            {selected.slice(0, limit).map((s, i) => (
              <StoryRow
                key={s.id}
                s={s}
                previous={selected[i - 1]}
                autoTranslate={posts?.automatic}
                brief={posts?.cards.get(s.id)}
                dense={dense}
                resting={restingStory === s.id}
                clearResting={clearResting}
                openStory={openStory}
              />
            ))}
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
  const { data, prefs, go, sync, groupStories } = useDesk()
  const [id, setId] = usePageState('twitter', '')
  const [automatic, setAutomatic] = useState(() => readChoice('blink.x.autoTranslate') !== '0')
  const cards = useMemo(() => new Map(data.daily?.cards.map((c) => [c.id, c])), [data.daily])
  function toggle() {
    rememberChoice('blink.x.autoTranslate', automatic ? '0' : '1')
    setAutomatic(!automatic)
  }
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
    () => groupStories(messages.filter((s) => !matches(s, prefs.blocked))),
    [messages, prefs.blocked, groupStories]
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
              <Filters
                key={selected?.id || 'all'}
                base={list}
                scope={selected?.id || 'all'}
                posts={{ automatic, toggle, cards }}
              />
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
  const { items, now, editions, go } = useDesk()
  const [cover, setCover] = useState(() => readChoice('starwatch.hideCover') !== '1')
  const [rail, setRail] = useState(() => readChoice('starwatch.hideRail') !== '1')
  const slides = cover ? editions.slides() : []
  return (
    <>
      <Header title="今日速览" sub={dateLabel(now, true)}>
        {!!items.length && (
          <>
            <IconBtn
              label={cover ? '隐藏焦点报道' : '显示焦点报道'}
              onClick={() => {
                setCover(!cover)
                rememberChoice('starwatch.hideCover', cover ? '1' : '0')
              }}
            >
              {cover ? <EyeOff size={16} /> : <Eye size={16} />}
            </IconBtn>
            <IconBtn
              label={rail ? '收起右栏' : '展开右栏'}
              aria-pressed={rail}
              onClick={() => {
                setRail(!rail)
                rememberChoice('starwatch.hideRail', rail ? '1' : '0')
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
        <EmptyFeed />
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
  const { items, data, page, prefs, go, update, search, run, reload, sync, notify, groupStories } = useDesk()
  const modal = useDialogs()
  const [word, setWord] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useMemo(() => {
    if (page === 'saved') return groupStories(data.entries.filter((s) => s.savedAt))
    if (page === 'history') return groupStories(data.entries.filter((s) => s.openedAt))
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
  }, [page, query, items, data.entries, prefs.watches, groupStories])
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
  const subscribed = useMemo(() => new Set(prefs.watches.map(norm)), [prefs.watches])
  const duplicate = !!word.trim() && subscribed.has(norm(word))
  const full = prefs.watches.length >= 40
  const [searching, setSearching] = useState(false)
  const [onlyRadar, setOnlyRadar] = useState(false)
  const selected = prefs.searches
  const radarRows = useMemo(
    () =>
      watch && selected.length
        ? list.filter((s) => members(s).some((r) => r.source.startsWith('rss-search-')))
        : [],
    [watch, selected.length, list]
  )
  const shown = watch && onlyRadar && selected.length ? radarRows : list
  const searchSources = data.sources.filter((s) => s.searchTerm)
  async function searchNow() {
    setSearching(true)
    try {
      await run(async () => {
        const result = await window.tide.refresh('search')
        setOnlyRadar(true)
        notify(
          '搜索完成，新增 ' + result.added + ' 条，失败 ' + result.failed + ' 个关键词',
          result.failed ? 'info' : 'success'
        )
      })
    } finally {
      setSearching(false)
    }
  }
  async function add(v: string) {
    const w = v.trim()
    if (!w || subscribed.has(norm(w)) || full) return
    if (await update({ watches: [...prefs.watches, w] })) setWord('')
  }
  return (
    <>
      <Header
        title={name}
        sub={
          page === 'search' ? (
            <span className="query-label" title={query}>
              <span className="truncate">“{query}”</span> · {list.length} 条
            </span>
          ) : (
            shown.length + ' 条报道'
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
        {page === 'search' && !full && !subscribed.has(norm(query)) && query.length <= 40 && (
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
              aria-label="要关注的关键词"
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
              disabled={!word.trim() || full || duplicate}
              onClick={() => void add(word)}
            >
              {full ? '已满' : duplicate ? '已关注' : '添加'}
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
          <div className="search-settings">
            <div className="split">
              <h3>
                <Radar size={16} aria-hidden />
                主动搜索 <small>{selected.length} / 8</small>
              </h3>
              <Button
                icon={<Radar size={15} />}
                loading={searching}
                disabled={!selected.length || !!sync}
                onClick={searchNow}
              >
                立即搜索
              </Button>
            </div>
            <p>
              点选要联网查询的关注词。仅将选中的词发送给 Google 新闻和 Hacker News，查找近 7 天报道。
              {prefs.interval ? '每 30 分钟更新。' : '当前仅手动更新。'}
            </p>
            {!!prefs.watches.length && (
              <div className="chips search-terms">
                {prefs.watches.map((w) => {
                  const on = selected.includes(w)
                  return (
                    <button
                      key={w}
                      aria-pressed={on}
                      disabled={searching || (!on && selected.length >= 8)}
                      onClick={() =>
                        void update({ searches: on ? selected.filter((t) => t !== w) : [...selected, w] })
                      }
                    >
                      {on ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
                      {w}
                    </button>
                  )
                })}
              </div>
            )}
            {!!selected.length && (
              <div className="radar-result">
                <button className="link" aria-pressed={onlyRadar} onClick={() => setOnlyRadar(!onlyRadar)}>
                  {onlyRadar ? '显示全部关注' : '仅看主动搜索 · ' + radarRows.length}
                </button>
                <button onClick={() => go('sources')}>
                  {searchSources.filter((s) => s.lastSuccess && !s.error).length} 个词已更新 ·{' '}
                  {searchSources.filter((s) => s.error || s.partial).length} 个异常　查看采集状态
                </button>
              </div>
            )}
          </div>
        </section>
      )}
      {page === 'timeline' && <SyncHint />}
      {shown.length ? (
        <div className="single-column">
          <Filters base={shown} />
        </div>
      ) : page === 'timeline' ? (
        <EmptyFeed title="暂时没有快讯" />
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
