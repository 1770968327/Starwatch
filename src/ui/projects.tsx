import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Button, Input, Modal, Select, Tooltip } from './controls'
import { bookmarkBurst, useMarker } from './effects'
import { projectCatalog } from './project-catalog'
import { readChoice, rememberChoice } from './appearance'
import {
  ArrowDownWideNarrow,
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  ArrowUpRight,
  CircleAlert,
  CircleCheck,
  Bookmark,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Compass,
  Save,
  SlidersHorizontal,
  Sprout,
  CircleHelp,
  CodeXml,
  ExternalLink,
  GitBranch,
  LibraryBig,
  RefreshCw,
  Search,
  Star,
  TrendingUp,
  X
} from 'lucide-react'
import {
  categories,
  projectTypes,
  shiftDay,
  utcDate,
  projectUrl,
  DAYS,
  MIN_GAIN,
  type ProjectSort,
  type Project,
  type ProjectBook
} from '../shared/projects'
import {
  categoriesList,
  defaultsFor,
  fitsPotential,
  growthRate,
  loadPresets,
  modes,
  projectGroups,
  projectResults,
  sortNames,
  type Filters,
  type Mode,
  type Preset
} from '../shared/discovery'
import { Header, Copy, IconBtn, Empty, useDesk, usePageState, cx, errText } from './common'

let integers: Intl.NumberFormat | undefined
const number = (value: number) => (integers ??= new Intl.NumberFormat('en-US')).format(value)
const gainText = (v: number) => (v > 0 ? '+' : '') + number(v)
const languageColors: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#d3b01d',
  Python: '#3672a5',
  Rust: '#c26b44',
  'C++': '#ea4977',
  Go: '#00a6c7',
  HTML: '#e34c26',
  CSS: '#7653c6',
  Dart: '#02969f',
  Shell: '#73b942',
  'C#': '#239120',
  Swift: '#ef5e41',
  MDX: '#d99718',
  C: '#777c87',
  Elixir: '#76559e'
}
function Language({ name }: { name: string }) {
  return name ? (
    <span className="repo-language">
      <i style={{ background: languageColors[name] || 'var(--muted)' }} />
      {name}
    </span>
  ) : null
}
function RepoName({ repo }: { repo: string }) {
  const [owner, name] = repo.split('/')
  return (
    <span className="repo-name">
      <span>{owner} / </span>
      <strong>{name}</strong>
    </span>
  )
}
function Trend({ p, detail = false }: { p: Project; detail?: boolean }) {
  const id = useId()
  const [hover, set] = useState<number | null>(null)
  const series = p.trend
  if (!series || series.length < 2) return null
  const nums = series.filter((n): n is number => n !== null)
  if (!nums.length) return null
  const high = Math.max(...nums),
    low = Math.min(...nums)
  const width = detail ? 520 : 110,
    height = detail ? 96 : 34
  const point = (i: number, v: number) => [
    4 + (i / (series.length - 1)) * (width - 8),
    height - 4 - ((v - low) / Math.max(high - low, 1)) * (height - 8)
  ]
  const path = series
    .map((n, i) => (n === null ? '' : (series[i - 1] == null ? 'M' : 'L') + point(i, n).join(' ')))
    .join(' ')
  const cursor = hover ?? series.length - 1,
    value = series[cursor]
  const [x, y] = point(cursor, value ?? low)
  const selected = shiftDay(p.measured, cursor - (series.length - 1))
  const lower = p.gain !== undefined && p.gain < 0
  return (
    <div className={cx('project-chart', detail && 'large', lower && 'repo-loss')} aria-hidden={!detail}>
      {detail && (
        <div className="chart-readout">
          <span>每日累计星数</span>
          <span>
            <time dateTime={selected}>{selected}</time>
            <b>{value == null ? '暂无快照' : number(value) + ' 星'}</b>
          </span>
        </div>
      )}
      <div className="project-plot">
        <svg
          viewBox={'0 0 ' + width + ' ' + height}
          role={detail ? 'img' : undefined}
          aria-label={detail ? '近 14 天每日累计星数' : undefined}
        >
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity=".19" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {detail &&
            [0, 0.25, 0.5, 0.75, 1].map((frac) => (
              <line
                key={frac}
                x1="0"
                y1={4 + (height - 8) * frac}
                x2={width}
                y2={4 + (height - 8) * frac}
                stroke="var(--border)"
                strokeDasharray="3 4"
              />
            ))}
          {!series.includes(null) && (
            <path
              d={path + ' L' + (width - 4) + ' ' + height + ' L4 ' + height + ' Z'}
              fill={'url(#' + id + ')'}
            />
          )}
          <path
            d={path}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={detail ? 2 : 1.6}
          />
          {series.map((n, i) =>
            n === null || (!detail && series[i - 1] != null) || (!detail && series[i + 1] != null) ? null : (
              <circle
                key={i}
                cx={point(i, n)[0]}
                cy={point(i, n)[1]}
                r={detail ? 2.4 : 1.7}
                fill="currentColor"
              />
            )
          )}
          {detail && (
            <line x1={x} x2={x} y1={0} y2={height} stroke="currentColor" strokeDasharray="3 3" opacity=".5" />
          )}
          {value != null && (
            <>
              <circle
                className="project-halo"
                cx={x}
                cy={y}
                r={detail ? 7 : 4}
                fill="currentColor"
                opacity={detail ? 0.17 : 0}
              />
              <circle
                cx={x}
                cy={y}
                r={detail ? 4 : 2.4}
                fill="currentColor"
                stroke={detail ? 'var(--paper)' : 'none'}
                strokeWidth={detail ? 1.5 : 0}
              />
            </>
          )}
        </svg>
        {detail && (
          <input
            type="range"
            min={0}
            max={series.length - 1}
            value={cursor}
            aria-label="按天查看星数"
            aria-valuetext={selected + ' ' + (value == null ? '无数据' : number(value) + ' 星')}
            onChange={(e) => set(+e.target.value)}
            onMouseLeave={(e) => {
              if (!e.currentTarget.matches(':focus-visible')) set(null)
            }}
            onBlur={() => set(null)}
            onMouseMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              set(
                Math.max(
                  0,
                  Math.min(
                    series.length - 1,
                    Math.round(
                      ((((e.clientX - box.left) / box.width) * width - 4) / (width - 8)) * (series.length - 1)
                    )
                  )
                )
              )
            }}
          />
        )}
      </div>
      {detail && (
        <div className="project-axis" aria-hidden="true">
          <span>
            {shiftDay(p.measured, 1 - series.length)
              .slice(5)
              .replace('-', '/')}
          </span>
          <span>{p.measured.slice(5).replace('-', '/')}</span>
        </div>
      )}
    </div>
  )
}
function ProjectInfo({
  p,
  saved,
  toggle,
  close
}: {
  p: Project
  saved: boolean
  toggle: (p: Project, anchor: HTMLElement) => void
  close: () => void
}) {
  const { run } = useDesk()
  const start = shiftDay(p.measured, -DAYS)
  const rate = growthRate(p)
  return (
    <Modal
      className="project-modal"
      open

      title={
        <div className="project-modal-title" data-safe-focus="true" tabIndex={-1}>
          <GitBranch size={18} />
          <RepoName repo={p.repo} />
        </div>
      }
      onCancel={close}
      width={622}
      footer={
        <div className="project-actions">
          <Button
            className={cx('save', saved && 'active')}
            aria-pressed={saved}
            onClick={(e) => toggle(p, e.currentTarget)}
            icon={<Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />}
          >
            {saved ? '已收藏' : '收藏项目'}
          </Button>
          <span className="spacer" />
          <Copy value={projectUrl(p.repo)} />
          <Button
            variant="default"
            icon={<ExternalLink size={15} />}
            onClick={() => void run(() => window.tide.openProject(p.repo))}
          >
            打开 GitHub
          </Button>
        </div>
      }
    >
      <div className="project-info">
        <div className="repo-attrs">
          <Language name={p.language} />
          <span>{p.license}</span>
          {p.cat.map((c) => (
            <span key={c}>{categories[c]}</span>
          ))}
        </div>
        <p>{p.summary}</p>
        {p.types?.length || p.tasks?.GEO?.length ? (
          <div className="repo-purpose">
            {[...new Set([...(p.types || []), ...(p.tasks?.GEO || [])])].map((use) => (
              <span key={use}>{use}</span>
            ))}
          </div>
        ) : null}
        {p.description && p.description !== p.summary && <p className="repo-original">{p.description}</p>}
        {p.tip && (
          <section>
            <h4>怎么用</h4>
            <p>{p.tip}</p>
          </section>
        )}
        <section className="repo-metrics">
          <div className="repo-stats">
            <span>
              <Star size={16} className="repo-star" />
              累计 <b>{number(p.stars)}</b> 星
            </span>
            {p.gain !== undefined && (
              <span className={p.gain > 0 ? 'repo-rise' : p.gain < 0 ? 'repo-loss' : ''}>
                {p.basis === 'new' ? '建仓以来' : '14 天净增'} <b>{gainText(p.gain)}</b>
              </span>
            )}
            {rate !== undefined && (
              <span>
                涨幅 <b>{rate.toFixed(1)}%</b>
              </span>
            )}
          </div>
          <Trend p={p} detail />
          <small>
            {p.basis === 'snapshot' && p.gain !== undefined
              ? 'GitHub Ranking 快照　' +
                start +
                ' 的 ' +
                number(p.stars - p.gain) +
                ' 星 → ' +
                p.measured +
                ' 的 ' +
                number(p.stars) +
                ' 星'
              : p.basis === 'new'
                ? '近 14 天内新建，按创建时 0 星到 ' + p.measured + ' 的 GitHub 累计星数计算。'
                : 'GitHub 星数统计于 ' + p.measured + '。未取得完整的两周对照数据。'}
          </small>
        </section>
        <div className="repo-timestamps">
          <span>创建于 {p.created.slice(0, 10)}</span>
          <span>最近推送代码 {p.pushed.slice(0, 10)}</span>
        </div>
        <p className="repo-license">
          {p.license === '未标注'
            ? '未识别到许可证，请先向作者确认授权。'
            : '仓库标注的许可证为 ' + p.license + '。使用前请查看仓库内的授权条款和依赖说明。'}
        </p>
      </div>
    </Modal>
  )
}
const ProjectRow = memo(function ProjectRow({
  p,
  n,
  rising,
  percent,
  category,
  matched,
  saved,
  open,
  toggle
}: {
  p: Project
  n: number
  rising: boolean
  percent: boolean
  category: Filters['cat']
  matched: boolean
  saved: boolean
  open: (p: Project) => void
  toggle: (p: Project, anchor: HTMLElement) => void
}) {
  const { run } = useDesk()
  const delta = percent ? growthRate(p) : p.gain
  const uses = category ? p.tasks?.[category] : undefined
  return (
    <article className="project-row" data-repo={p.repo} data-match={matched || undefined}>
      <button
        type="button"
        className="project-main"
        onClick={() => open(p)}
        aria-label={'查看项目 ' + p.repo}
        aria-description={matched ? '本批匹配的仓库' : undefined}
      >
        <span className="repo-number" title={matched ? '本批匹配的仓库' : undefined}>
          {String(n).padStart(2, '0')}
        </span>
        <span className="repo-body">
          <RepoName repo={p.repo} />
          <span className="repo-summary">{p.summary}</span>
          <span className="repo-attrs">
            <Language name={p.language} />
            <span>{p.license}</span>
            <span>{uses?.length ? uses.join(' · ') : p.cat.map((c) => categories[c]).join(' · ')}</span>
            {!!p.types?.length && <span>{p.types.slice(0, 2).join(' · ')}</span>}
          </span>
        </span>
        {rising ? (
          <>
            <span className="repo-spark">
              {p.basis === 'new' ? <span className="repo-new">新仓库</span> : <Trend p={p} />}
            </span>
            <span className="repo-delta">
              {delta === undefined ? (
                <span className="repo-na" title="缺少可比较的星数">
                  —
                </span>
              ) : (
                <span className={delta < 0 ? 'repo-loss' : ''}>
                  {percent ? (delta > 0 ? '+' : '') + delta.toFixed(1) + '%' : gainText(delta)}
                </span>
              )}
            </span>
          </>
        ) : (
          <span className="repo-maintained">{p.pushed.slice(0, 10)}</span>
        )}
        <span className="repo-total">
          <Star className="repo-star" size={14} />
          {number(p.stars)}
        </span>
      </button>
      <div className="repo-tools">
        <IconBtn
          label={saved ? '取消收藏 ' + p.repo : '收藏 ' + p.repo}
          aria-pressed={saved}
          className={cx('save', saved && 'active')}
          onClick={(e) => toggle(p, e.currentTarget)}
        >
          <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
        </IconBtn>
        <IconBtn
          label={'打开 GitHub 仓库 ' + p.repo}
          onClick={() => void run(() => window.tide.openProject(p.repo))}
        >
          <ArrowUpRight size={18} />
        </IconBtn>
      </div>
    </article>
  )
})
const catalog = projectCatalog()

const labels = {
  discover: '发现项目',
  potential: '潜力项目',
  rising: '近 14 天飙升',
  classic: '经典项目',
  saved: '项目收藏'
}
const icons = {
  discover: Compass,
  potential: Sprout,
  rising: TrendingUp,
  classic: LibraryBig,
  saved: BookMarked
}
const sizes = [20, 50, 100]
const sizeKey = 'projects.pageSize.v1',
  presetKey = 'projects.filters.v1'
const timeOptions = [
  { value: 0, label: '不限时间' },
  ...[7, 14, 30, 90, 180].map((value) => ({ value, label: value === 180 ? '近半年' : '近 ' + value + ' 天' }))
]
const options = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort().map((value) => ({ value, label: value }))
const geoUses = ['AI 提及与引用', '站点诊断', '内容优化', '研究与指南', '其他工具']

function Numeric({
  label,
  value,
  onChange,
  hint,
  invalid,
  percent = false
}: {
  label: string
  value?: number
  onChange: (n?: number) => void
  hint: string
  invalid?: boolean
  percent?: boolean
}) {
  return (
    <input
      type="number"
      aria-label={label}
      aria-invalid={invalid || undefined}
      min={0}
      max={999999999}
      step={percent ? 'any' : 1}
      placeholder={hint}
      value={value ?? ''}
      onChange={(e) => {
        const n = e.target.valueAsNumber
        onChange(
          Number.isFinite(n) ? Math.min(999999999, Math.max(0, percent ? n : Math.floor(n))) : undefined
        )
      }}
    />
  )
}

function FilterControls({
  q,
  on,
  open,
  expand,
  items,
  reset,
  save,
  invalid
}: {
  q: Filters
  on: (change: Partial<Filters>) => void
  open: boolean
  expand: () => void
  items: Project[]
  reset: () => void
  save: () => void
  invalid: boolean
}) {
  const languages = useMemo(() => options(items.map((p) => p.language)), [items])
  const licenses = useMemo(
    () => [
      { value: '', label: '全部许可' },
      { value: 'known', label: '已标注' },
      { value: 'unknown', label: '未标注' },
      ...options(items.map((p) => p.license).filter((v) => v !== '未标注'))
    ],
    [items]
  )
  const active = [q.created, q.pushed, q.license || undefined, q.kind || undefined, q.gain, q.rate].filter(
    (v) => v !== undefined
  ).length
  return (
    <>
      <div className="project-quick">
        <div className={cx('repo-bounds', invalid && 'bad')}>
          <Star size={14} className="repo-star" />
          <span>累计星数</span>
          <Numeric
            label="最低星数"
            hint="最低不限"
            invalid={invalid}
            value={q.min}
            onChange={(min) => on({ min })}
          />
          <span>至</span>
          <Numeric
            label="最高星数"
            hint="最高不限"
            invalid={invalid}
            value={q.max}
            onChange={(max) => on({ max })}
          />
        </div>
        <Select
          mode="multiple"

          placeholder="全部语言"
          aria-label="按编程语言筛选"
          className="project-lang"
          prefix={<CodeXml size={15} />}
          options={languages}
          value={q.languages}
          onChange={(languages) => on({ languages })}
          popupMatchSelectWidth={217}
        />
        <Button
          aria-expanded={open}
          aria-controls={open ? 'project-more' : undefined}
          aria-label="更多筛选"
          className={open || active ? 'filter-on' : ''}
          icon={<SlidersHorizontal size={14} />}
          onClick={expand}
        >
          更多筛选{active ? ' · ' + active : ''}
        </Button>
        <span className="spacer" />
        <button className="project-reset" aria-label="重置筛选" onClick={reset}>
          重置
        </button>
        <Button aria-label="保存筛选" disabled={invalid} icon={<Save size={14} />} onClick={save}>
          保存筛选
        </Button>
      </div>
      {open && (
        <div className="project-more" id="project-more">
          <div>
            <span>创建时间</span>
            <Select
              aria-label="创建时间"
              className="project-created"
              value={q.created || 0}
              options={timeOptions}

              onChange={(v) => on({ created: v || undefined })}
            />
          </div>
          <div>
            <span>代码更新</span>
            <Select
              aria-label="代码更新"
              className="project-pushed"
              value={q.pushed || 0}
              options={timeOptions}

              onChange={(v) => on({ pushed: v || undefined })}
            />
          </div>
          <div>
            <span>许可证</span>
            <Select
              aria-label="仓库许可证"
              className="project-license"
              value={q.license}
              options={licenses}
              popupMatchSelectWidth={190}

              onChange={(license) => on({ license })}
            />
          </div>
          <div>
            <span>项目类型</span>
            <Select
              aria-label="项目类型"
              className="project-kind"
              value={q.kind}
              options={[
                { value: '', label: '全部类型' },
                ...projectTypes.map((value) => ({ value, label: value }))
              ]}

              onChange={(kind) => on({ kind })}
            />
          </div>
          <label>
            <span>14 天净增 ≥</span>
            <Numeric label="最低净增" hint="不限星数" value={q.gain} onChange={(gain) => on({ gain })} />
          </label>
          <label>
            <span>14 天涨幅 ≥</span>
            <Numeric
              label="最低涨幅"
              percent
              hint="不限百分比"
              value={q.rate}
              onChange={(rate) => on({ rate })}
            />
          </label>
          <small>
            净增只统计有对照数据或近 14 天新建的项目。涨幅按期初星数计算，期初为 0 或未知时不参与。
          </small>
        </div>
      )}
    </>
  )
}

type Online = { filters: Filters; notice?: string; result?: ProjectBook['search']; trending?: boolean }
export function GitHubPage() {
  const { now, notify, animated: animate, memory } = useDesk()
  const book = useSyncExternalStore(catalog.subscribe, catalog.get)
  const [busy, setBusy] = useState(false),
    [issue, setIssue] = useState(book.notice || '')
  const [mode, setMode] = usePageState<Mode>('project-mode', 'discover')
  const [q, setFilters] = usePageState<Filters>('project-filters', defaultsFor('discover'))
  const [advanced, showMore] = usePageState('project-advanced', false)
  const [page, move] = usePageState('project-page', 1)
  const [size, setSize] = useState(() => {
    const v = Number(readChoice(sizeKey))
    return sizes.includes(v) ? v : sizes[0]
  })
  const [presets, setPresets] = useState(() => loadPresets(readChoice(presetKey)))
  const [name, setName] = useState<string | null>(null)
  const [online, setOnline] = useState<Online | null>(null)
  const [loading, setLoading] = useState<'search' | 'more' | 'trending' | null>(null)
  const dismissed = useRef(false)
  const [chosen, select] = useState<Project | null>(null)
  const [tools, toolbar] = useState<HTMLElement | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const inflight = useRef(false)
  const back = useRef<{ mode: Mode; filters: Filters; page: number; open: boolean } | undefined>(undefined)
  const today = utcDate(now)
  const saves = mode === 'saved'
  const canSearch = mode === 'discover' || mode === 'potential'
  const { cat, query, task, sort } = q
  const modeMarker = useMarker<HTMLElement>(mode, animate)
  const categoryMarker = useMarker<HTMLElement>(cat, animate)
  const invalid = q.min !== undefined && q.max !== undefined && q.min > q.max
  const byStars =
    mode === 'rising' || sort === 'gain' || sort === 'rate' || q.gain !== undefined || q.rate !== undefined
  const batch = online?.trending && mode === 'discover' ? online : online?.filters === q ? online : null
  const queryRef = useRef(q)
  useEffect(() => {
    queryRef.current = q
  }, [q])
  const refresh = useCallback(
    async (manual = true) => {
      if (inflight.current) return
      inflight.current = true
      setBusy(true)
      try {
        const next = await window.tide.projects(true)
        catalog.refresh(next)
        setIssue(next.notice || '')
        if (manual)
          notify(
            next.notice ||
              '项目已更新，共 ' + (next.projects.length + (next.discovery?.length || 0)) + ' 个仓库',
            next.notice ? 'info' : 'success'
          )
      } catch (e) {
        setIssue(errText(e))
      } finally {
        setBusy(false)
        inflight.current = false
      }
    },
    [notify]
  )
  useEffect(() => {
    toolbar(document.getElementById('project-tools'))
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey && e.key.toLowerCase() === 'r') || e.key === 'F5') {
        e.preventDefault()
        void refresh()
        return
      }
      if (
        e.ctrlKey &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector(
          '[data-slot="dialog-content"][data-state="open"], [data-slot="popover-content"], [data-slot="select-content"]'
        )
      ) {
        e.preventDefault()
        search.current?.focus()
        search.current?.select()
      }
    }
    window.addEventListener('keydown', key)
    const off = window.tide.onEvent((s) => {
      if (s.kind === 'refresh') void refresh()
    })
    return () => {
      off()
      window.removeEventListener('keydown', key)
    }
  }, [refresh])
  useEffect(() => {
    let active = true
    catalog
      .load(() => window.tide.projects())
      .then((c) => {
        if (!active) return
        setIssue(c.notice || '')
      })
      .catch((e) => {
        if (active) setIssue(errText(e))
      })
    return () => {
      active = false
    }
  }, [])
  const attempt = useRef(0)
  useEffect(() => {
    if (book.asOf && book.asOf < today && now - Math.max(attempt.current, book.updated) > 3600000) {
      attempt.current = now
      void refresh(false)
    }
  }, [today, book.asOf, book.updated, now, refresh])
  const before = useRef({ q, mode, page, size })
  useEffect(() => {
    const frame = document.getElementById('news-body')
    if (!frame) return
    const prev = before.current
    const changed = prev.q !== q || prev.mode !== mode || prev.page !== page || prev.size !== size
    if (changed) {
      memory.set('table-top', 0)
      before.current = { q, mode, page, size }
    }
    const top = Number(memory.get('table-top') || 0)
    if (changed || (book.asOf && top)) frame.scrollTop = top
    if (!book.asOf) return
    const save = () => memory.set('table-top', frame.scrollTop)
    frame.addEventListener('scroll', save, { passive: true })
    return () => frame.removeEventListener('scroll', save)
  }, [q, mode, page, size, book.asOf, memory])
  const bookmarks = useMemo(() => new Set(book.saved.map((p) => p.repo)), [book.saved])
  const groups = useMemo(() => projectGroups(book, today), [book, today])
  const saving = useRef(new Set<string>())
  const toggle = useCallback(
    async (p: Project, anchor: HTMLElement) => {
      if (saving.current.has(p.repo)) return
      saving.current.add(p.repo)
      const adding = !bookmarks.has(p.repo)
      try {
        const burst = bookmarkBurst(anchor, adding)
        const saved = await window.tide.saveProject(p.repo, adding)
        catalog.bookmarks(saved)
        burst()
        if (!adding && !groups.discover.some((row) => row.repo === p.repo))
          select((chosen) => (chosen?.repo === p.repo ? null : chosen))
        notify(adding ? '已加入项目收藏' : '已取消收藏')
      } catch (e) {
        notify(errText(e), 'error')
      } finally {
        saving.current.delete(p.repo)
      }
    },
    [bookmarks, groups.discover, notify]
  )

  const all = useMemo(() => [...groups.discover, ...book.saved], [groups, book.saved])
  const { visible, counts } = useMemo(() => {
    if (batch?.trending && batch.result) {
      const lookup = new Map(groups[mode].map((p) => [p.repo.toLowerCase(), p]))
      const rows = batch.result.repos.map((r) => lookup.get(r.toLowerCase())).filter((r): r is Project => !!r)
      return projectResults(rows, { ...q, sort: q.sort === 'relevance' ? 'curated' : q.sort }, today)
    }
    return projectResults(groups[mode], q, today, batch?.result?.repos)
  }, [groups, mode, q, today, batch])
  const tasks = useMemo(
    () => (!cat ? [] : cat === 'GEO' ? geoUses : [...new Set(all.flatMap((p) => p.tasks?.[cat] || []))]),
    [all, cat]
  )
  const pages = Math.max(1, Math.ceil(visible.length / size))
  const current = Math.min(pages, page)
  const first = (current - 1) * size
  const stamp = book.asOf
  const details = chosen && (all.find((p) => p.repo === chosen.repo) || chosen)
  const found = useMemo(() => new Set(batch?.result?.repos.map((r) => r.toLowerCase())), [batch])
  const hits = found.size ? visible.filter((p) => found.has(p.repo.toLowerCase())).length : 0
  const scopes = {
    discover: (cat ? categories[cat] : '全部项目') + (task ? ' · ' + task : ''),
    potential: '近 ' + q.created + ' 天创建 · 近 ' + q.pushed + ' 天更新 · ' + q.min + '–' + q.max + ' 星',
    rising: '两周净增 ≥ ' + number(MIN_GAIN) + ' 星',
    classic: '经典项目 · 建仓半年以上',
    saved: '项目收藏'
  }
  const apply = (target: Mode, filters = defaultsFor(target)) => {
    if (online?.trending) setOnline(null)
    setMode(target)
    setFilters(filters)
    move(1)
    showMore(false)
  }
  const openSaved = () => {
    if (saves) {
      const last = back.current
      if (last) {
        apply(last.mode, last.filters)
        move(last.page)
        showMore(last.open)
      } else apply('discover')
    } else {
      back.current = { mode, filters: q, page: current, open: advanced }
      apply('saved')
    }
  }
  const update = (change: Partial<Filters>) => {
    const next = { ...q, ...change }
    if (mode === 'potential' && !fitsPotential(next)) {
      setMode('discover')
      notify('已切换到发现项目，继续使用自定义范围。', 'info')
    }
    setFilters(next)
    move(1)
  }
  const persist = (next: Preset[]) => {
    if (rememberChoice(presetKey, JSON.stringify(next))) {
      setPresets(next)
      return true
    }
    notify('无法在本机保存筛选，请检查存储权限和可用空间。', 'error')
    return false
  }
  const save = () => {
    const title = name?.trim()
    if (!title || presets.some((p) => p.name === title)) return
    if (persist([{ mode, name: title, filters: q }, ...presets])) setName(null)
  }
  const trending = async () => {
    if (loading) return
    dismissed.current = false
    setLoading('trending')
    try {
      const next = await window.tide.trending()
      catalog.merge(next)
      if (queryRef.current !== q || dismissed.current) return
      setOnline({ filters: q, notice: next.notice, result: next.search, trending: true })
      move(1)
    } catch (e) {
      notify(errText(e), 'error')
    } finally {
      setLoading(null)
    }
  }
  const fetchMore = async (more = false) => {
    if (loading || !canSearch || invalid) return
    dismissed.current = false
    setLoading(more ? 'more' : 'search')
    try {
      const next = await window.tide.searchProjects(q, more)
      catalog.merge(next)
      if (queryRef.current !== q || dismissed.current) return
      setOnline({
        filters: q,
        notice: next.notice,
        result: next.search || (more ? batch?.result : undefined)
      })
      if (next.search) {
        move(1)
        document.getElementById('news-body')?.scrollTo(0, 0)
      }
    } catch (e) {
      if (queryRef.current === q && !dismissed.current)
        setOnline({ filters: q, notice: errText(e), result: more ? batch?.result : undefined })
    } finally {
      setLoading(null)
    }
  }
  return (
    <>
      {tools &&
        createPortal(
          <>
            <div
              className="searchbox project-search"
              data-searching={loading === 'search' || loading === 'more' || undefined}
            >
              <Search size={16} />
              <input
                ref={search}
                maxLength={100}
                placeholder="搜索项目、用途或技术栈"
                value={query}
                aria-label="搜索开源项目"
                onChange={(e) => update({ query: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    update({ query: '' })
                    search.current?.blur()
                  }
                }}
              />
              {query ? (
                <button
                  aria-label="清空项目搜索"
                  onClick={() => {
                    update({ query: '' })
                    search.current?.focus()
                  }}
                >
                  <X size={15} />
                </button>
              ) : (
                <kbd>Ctrl K</kbd>
              )}
            </div>
            <span className="spacer" />
            <Tooltip title="刷新飙升榜和经典项目的星数快照  Ctrl R">
              <button
                aria-label="刷新项目"
                className="refresh"
                aria-busy={busy}
                disabled={busy}
                onClick={() => void refresh()}
              >
                <RefreshCw size={15} className={busy ? 'spin' : ''} />
                <span>{busy ? '检查项目中' : '刷新项目'}</span>
              </button>
            </Tooltip>
          </>,
          tools
        )}

      <Header
        title="GitHub 项目"
        sub={
          stamp && (
            <span className="project-dates">
              {mode === 'rising'
                ? shiftDay(stamp, -DAYS).replaceAll('-', '.') + ' — ' + stamp.slice(5).replace('-', '.')
                : mode === 'classic'
                  ? '快照 ' + stamp
                  : '本机收录 ' + number(groups.discover.length) + ' 个'}
              <Tooltip title="发现项目包含本机收录及联网搜索的仓库，星数不限。潜力项目按 UTC 日期筛选近期新建、仍在更新的项目。飙升榜按 GitHub Ranking 两次快照计算。具体统计日见项目详情。">
                <button aria-label="查看收录标准">
                  <CircleHelp size={14} />
                </button>
              </Tooltip>
            </span>
          )
        }
      >
        {mode === 'discover' && (
          <Button
            className="project-trending"
            aria-label={batch?.trending ? '退出趋势' : '今日趋势'}
            disabled={!!loading && loading !== 'trending'}
            loading={loading === 'trending'}
            icon={<TrendingUp size={15} />}
            aria-pressed={!!batch?.trending}
            onClick={() => (batch?.trending ? setOnline(null) : void trending())}
          >
            {loading === 'trending' ? '读取趋势' : batch?.trending ? '退出趋势' : '今日趋势'}
          </Button>
        )}
        {canSearch && (
          <Tooltip title="按当前关键词和条件查询 GitHub 公开仓库。数据合并到本机，综合排序会优先展示本批匹配项。">
            <Button
              className="project-fetch"
              variant="default"
              loading={loading === 'search'}
              icon={<CloudDownload size={16} />}
              aria-label="从 GitHub 搜索"
              disabled={invalid || !stamp || (!!loading && loading !== 'search')}
              onClick={() => void fetchMore()}
            >
              {loading === 'search' ? '正在搜索…' : '从 GitHub 搜索'}
            </Button>
          </Tooltip>
        )}
        <Button
          aria-pressed={saves}
          className={saves ? 'brief-link' : ''}
          icon={<BookMarked size={15} />}
          onClick={openSaved}
        >
          项目收藏 {book.saved.length || ''}
        </Button>
      </Header>
      {issue && (!stamp || mode === 'classic' || mode === 'rising') && (
        <div className="project-notice" role="status">
          {issue}
        </div>
      )}
      <div className="project-filters">
        <div className="projects-topline">
          <div className="project-tabs" aria-label="项目分区">
            {modes
              .filter((m) => m !== 'saved')
              .map((m) => {
                const Icon = icons[m]
                return (
                  <button key={m} aria-pressed={mode === m} onClick={() => apply(m)}>
                    <Icon size={16} />
                    {labels[m]} <span>{groups[m].length}</span>
                    {mode === m && <i aria-hidden ref={modeMarker.ref} />}
                  </button>
                )
              })}
          </div>
          <span className="spacer" />
          <Select
            aria-label="项目排序"
            className="project-sort"
            variant="borderless"
            prefix={<ArrowDownWideNarrow size={15} />}
            popupMatchSelectWidth={158}
            value={sort}
            onChange={(sort: ProjectSort) => update({ sort })}
            options={(Object.keys(sortNames) as ProjectSort[])
              .filter((v) => v !== 'curated' || saves || mode === 'classic')
              .map((value) => ({
                value,
                label: saves && value === 'curated' ? '收藏顺序' : sortNames[value]
              }))}
          />
        </div>
        <div className="project-categories" aria-label="按用途筛选">
          {(['', ...categoriesList] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cat === c}
              onClick={() => update({ cat: c, task: '' })}
            >
              {cat === c && <i aria-hidden ref={categoryMarker.ref} />}
              {c ? categories[c] : '全部'}
              <span>{counts[c || 'all']}</span>
            </button>
          ))}
        </div>
        {!!tasks.length && (
          <div className="project-tasks" aria-label="按具体任务筛选">
            {cat === 'GEO' && <strong>生成式引擎优化</strong>}
            <button aria-pressed={!task} onClick={() => update({ task: '' })}>
              全部用途
            </button>
            {tasks.map((t) => (
              <button key={t} aria-pressed={task === t} onClick={() => update({ task: task === t ? '' : t })}>
                {t}
              </button>
            ))}
          </div>
        )}
        <FilterControls
          q={q}
          on={update}
          open={advanced}
          expand={() => showMore(!advanced)}
          items={all}
          reset={() => apply(mode)}
          save={() => setName('')}
          invalid={invalid}
        />
        {!!presets.length && (
          <div className="project-presets">
            <span>常用</span>
            {presets.map((p) => (
              <div key={p.name}>
                <button
                  title={p.name}
                  onClick={() => {
                    apply(p.mode, p.filters)
                    showMore(
                      !!(
                        p.filters.license ||
                        p.filters.kind ||
                        p.filters.created ||
                        p.filters.pushed ||
                        p.filters.rate !== undefined ||
                        p.filters.gain !== undefined
                      )
                    )
                  }}
                >
                  {p.name}
                </button>
                <button
                  aria-label={'删除筛选 ' + p.name}
                  onClick={() => persist(presets.filter((s) => s !== p))}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        {batch && (
          <div role="status" className={cx('project-batch', !batch.result && 'unavailable')}>
            {batch.result && (
              <span className="project-outcome">
                <CircleCheck size={15} aria-hidden />
                {batch.trending
                  ? 'GitHub 今日趋势 · 已核对 ' + batch.result.received + ' / ' + batch.result.total
                  : 'GitHub 第 ' + batch.result.page + ' 批 · 返回 ' + batch.result.received + ' 个'}{' '}
                · 本批匹配 {hits} 个 · 项目库新增 {batch.result.added} 个
              </span>
            )}
            {batch.notice && (
              <span className="project-warn">
                {!batch.result && <CircleAlert size={15} aria-hidden />}
                {batch.notice}
              </span>
            )}
            {batch.result?.hasMore && (
              <button
                className="project-next-batch"
                aria-label="继续加载"
                aria-busy={loading === 'more'}
                disabled={!!loading}
                onClick={() => void fetchMore(true)}
              >
                {loading === 'more' ? '加载中…' : '继续加载'}
              </button>
            )}
            <button
              className="batch-close"
              aria-label="关闭搜索提示"
              onClick={() => {
                dismissed.current = true
                setOnline(null)
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
      <div
        className={cx('projects-list', byStars ? 'rising' : 'steady')}
        aria-busy={!!loading || (!stamp && !issue)}
      >
        <div className="project-columns">
          <span>#</span>
          <span className="repo-scope">
            {scopes[mode]} <b>共 {number(visible.length)} 个</b>
          </span>
          {byStars ? (
            <>
              <span className="repo-spark">星数趋势</span>
              <button
                className="column-sort"
                aria-pressed={sort === 'gain' || sort === 'rate'}
                title="切换净增星数和涨幅排序"
                onClick={() => update({ sort: sort === 'gain' ? 'rate' : 'gain' })}
              >
                {sort === 'rate' ? '14 天涨幅' : '14 天净增'}
                {sort === 'rate' || sort === 'gain' ? <ArrowDown size={13} /> : <ChevronsUpDown size={13} />}
              </button>
            </>
          ) : (
            <button
              className="column-sort"
              aria-pressed={sort === 'updated'}
              title="按最近代码更新排序"
              onClick={() => update({ sort: 'updated' })}
            >
              代码更新{sort === 'updated' ? <ArrowDown size={13} /> : <ChevronsUpDown size={13} />}
            </button>
          )}
          <button
            className="column-sort"
            aria-pressed={sort === 'stars' || sort === 'asc'}
            title={sort === 'stars' ? '按星数从低到高排序' : '按星数从高到低排序'}
            onClick={() => update({ sort: sort === 'stars' ? 'asc' : 'stars' })}
          >
            累计星数
            {sort === 'stars' ? (
              <ArrowDown size={13} />
            ) : sort === 'asc' ? (
              <ArrowUp size={13} />
            ) : (
              <ChevronsUpDown size={13} />
            )}
          </button>
          <span>操作</span>
        </div>
        <div>
          {visible.slice(first, first + size).map((p, i) => (
            <ProjectRow
              key={p.repo}
              p={p}
              n={i + first + 1}
              rising={byStars}
              percent={sort === 'rate'}
              category={cat}
              matched={found.has(p.repo.toLowerCase())}
              saved={bookmarks.has(p.repo)}
              open={select}
              toggle={toggle}
            />
          ))}
        </div>
      </div>
      {!visible.length && (
        <Empty
          icon={saves ? <Bookmark size={27} /> : <GitBranch size={28} />}
          title={
            !stamp
              ? '正在读取项目库'
              : invalid
                ? '最低星数不能高于最高星数'
                : saves && !book.saved.length
                  ? '还没有收藏项目'
                  : '当前分区没有匹配的项目'
          }
          desc={
            saves && !book.saved.length
              ? '点击仓库右侧的收藏图标，下次可从这里快速打开。'
              : invalid
                ? '调整范围或留空，留空表示不限。'
                : canSearch
                  ? '可以放宽条件，或点击「从 GitHub 搜索」补充公开仓库。'
                  : '可以放宽条件或切换至发现项目。'
          }
          action={
            <div className="actions">
              {!canSearch && <Button onClick={() => apply('discover')}>查看发现项目</Button>}
              {(!saves || !!book.saved.length) && <Button onClick={() => apply(mode)}>清除筛选</Button>}
            </div>
          }
        />
      )}
      {!!visible.length && (
        <div className="project-foot">
          <span>
            {first + 1}–{Math.min(first + size, visible.length)} / {number(visible.length)} 个项目
          </span>
          <span className="project-source">GitHub 与 GitHub Ranking</span>
          <span className="spacer" />
          <Select
            className="project-page-size"
            aria-label="每页项目数"
            variant="borderless"

            value={size}
            options={sizes.map((value) => ({ value, label: value + ' 条/页' }))}
            onChange={(n) => {
              setSize(n)
              move(1)
              rememberChoice(sizeKey, String(n))
            }}
          />
          <IconBtn label="上一页" disabled={current <= 1} onClick={() => move(current - 1)}>
            <ChevronLeft size={16} />
          </IconBtn>
          <span className="project-page-num">
            {current} / {pages}
          </span>
          <IconBtn label="下一页" disabled={current >= pages} onClick={() => move(current + 1)}>
            <ChevronRight size={16} />
          </IconBtn>
        </div>
      )}
      {details && (
        <ProjectInfo
          p={details}
          saved={bookmarks.has(details.repo)}
          toggle={toggle}
          close={() => select(null)}
        />
      )}
      {name !== null && (
        <Modal
          open

          width={410}
          title="保存常用筛选"
          okText="确认保存"
          cancelText="取消"
          onOk={save}
          onCancel={() => setName(null)}
          okButtonProps={{ disabled: !name.trim() || presets.some((p) => p.name === name.trim()) }}
        >
          <div className="project-save-filter">
            <p>
              {labels[mode]} · {cat ? categories[cat] : '全部分类'} · {visible.length} 个匹配项目
            </p>
            <Input
              autoFocus
              value={name}
              maxLength={32}
              aria-label="筛选名称"
              placeholder="例如：最近更新的 GEO 工具"
              onChange={(e) => setName(e.target.value)}
              onPressEnter={(e) => {
                if (!e.nativeEvent.isComposing) save()
              }}
            />
            <small>
              {presets.some((p) => p.name === name.trim())
                ? '已有同名筛选，请换个名字。'
                : '只保存筛选条件和排序，下次使用时会重新计算日期。'}
            </small>
          </div>
        </Modal>
      )}
    </>
  )
}
