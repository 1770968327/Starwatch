import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useDialogs, Button, Input, Modal, Segmented, Select, Switch, Tooltip } from './controls'
import {
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Download,
  ExternalLink,
  History,
  LoaderCircle,
  RotateCcw,
  ShieldCheck
} from 'lucide-react'
import { dateKey } from '../shared/model'
import {
  CREDIT_SCALE,
  RATE_DATE,
  maximums,
  metricKeys,
  metrics,
  outcomes,
  pageSize,
  protection,
  budgetPercent,
  purposes,
  tokenCount,
  unknownCount,
  unlimited,
  type Limits,
  type Metric,
  type Purpose,
  type Totals,
  type UsageQuery,
  type UsageReport,
  type UsageRow,
  type UsageToday
} from '../shared/usage'
import { cx, errText, useDesk } from './common'

const num = (v: number | null) => (v === null ? '—' : v.toLocaleString('zh-CN'))
function cost(units: number | null, precise = false) {
  if (units === null) return '—'
  const value = units / CREDIT_SCALE
  if (!precise && value > 0 && value < 0.001) return '<0.001'
  return value.toLocaleString('zh-CN', { maximumFractionDigits: precise ? 8 : 3 })
}
const credits = (v: Totals) => (v.priced || !v.calls ? cost(v.units) : '—')
const tokens = (v: Totals) => (v.known || !v.calls ? num(tokenCount(v)) : '—')
const shortDay = (day: string) => Number(day.slice(5, 7)) + '/' + Number(day.slice(8))
const tabs = { overview: '用量概览', history: '调用明细', guard: '额度保护' } as const
type Tab = keyof typeof tabs
const ranges = [
  { value: 'today', label: '今日' },
  { value: 'week', label: '近 7 天' },
  { value: 'month', label: '本月' },
  { value: 'recent', label: '近 30 天' }
]
const note = '按 OpenAI 标准速度的公开费率估算。缓存读取享受相应费率，缓存写入不另加价。推理已含在输出中。'

// Navigation moves focus only. Enter or Space explicitly opens a report.
function focusAdjacent(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) return
  if (!['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>(
      ':scope > button[aria-pressed], :scope > button[data-day]'
    )
  )
  const index = buttons.indexOf(e.target as HTMLButtonElement)
  if (index < 0) return
  e.preventDefault()
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? buttons.length - 1
        : (index + buttons.length + (e.key === 'ArrowRight' ? 1 : -1)) % buttons.length
  buttons[next].focus()
}

export function useUsageToday() {
  const { now } = useDesk()
  const [today, setToday] = useState<UsageToday>()
  const [revision, setRevision] = useState(0)
  const [failed, setFailed] = useState(false)
  const day = dateKey(now)
  useEffect(
    () =>
      window.tide.onEvent((e) => {
        if (e.kind === 'usage') setRevision((v) => v + 1)
      }),
    []
  )
  useEffect(() => {
    let active = true
    void window.tide
      .usageToday()
      .then((v) => {
        if (active) {
          setFailed(false)
          setToday(v)
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true)
          setToday(undefined)
        }
      })
    return () => {
      active = false
    }
  }, [day, revision])
  return {
    today,
    failed,
    retry: () => {
      setFailed(false)
      setRevision((n) => n + 1)
    }
  }
}
export function UsageEntry({ today, failed, retry }: ReturnType<typeof useUsageToday>) {
  const [tab, setTab] = useState<Tab>()
  if (!today)
    return (
      <div className="usage-entry" role="status">
        {failed ? (
          <button className="usage-link link" onClick={retry}>
            <RotateCcw size={14} /> 重新读取 Codex 用量
          </button>
        ) : (
          <span className="usage-loading">正在读取本机用量…</span>
        )}
      </div>
    )
  const { totals: v, limits } = today
  const { near, reason } = protection(today)
  const enabled = metricKeys.some((k) => limits[k] > 0)
  return (
    <div className="usage-entry">
      <button
        type="button"
        className="usage-link"
        aria-label="查看 Codex 用量"
        aria-describedby="codex-today"
        aria-haspopup="dialog"
        onClick={() => setTab('overview')}
      >
        <ChartColumn size={15} />
        <strong>用量概览</strong>
        <span id="codex-today" className="usage-numbers">
          <span>
            本机今日 <b>{num(v.calls)}</b> 次
          </span>
          <span>
            <b>{tokens(v)}</b> Tokens
          </span>
          <span>
            {v.calls && !v.priced ? (
              v.pending === v.calls ? (
                '等待结算'
              ) : (
                '暂无积分估算'
              )
            ) : (
              <>
                {v.priced < v.known ? '部分预估' : '预估'} <b>{credits(v)}</b> 积分
              </>
            )}
          </span>
          {v.pending > 0 && <em>{v.pending} 笔进行中</em>}
          {unknownCount(v) > 0 && <em>{unknownCount(v)} 笔用量未知</em>}
        </span>
        <ChevronRight size={14} />
      </button>
      <button
        type="button"
        className={cx('usage-guard-link', enabled && 'enabled', !!(near.length || reason) && 'alert')}
        aria-label="设置额度保护"
        aria-describedby="codex-limit"
        aria-haspopup="dialog"
        onClick={() => setTab('guard')}
      >
        {reason || near.length ? <CircleAlert size={15} /> : <ShieldCheck size={15} />}
        <strong>额度保护</strong>
        <span id="codex-limit">
          {reason || (near.length ? '已达上限的 80%' : enabled ? '已开启' : '不限')}
        </span>
        <ChevronRight size={14} />
      </button>
      {tab && <UsageModal today={today} initial={tab} close={() => setTab(undefined)} />}
    </div>
  )
}

function UsageModal({ today, initial, close }: { today: UsageToday; initial: Tab; close: () => void }) {
  const modal = useDialogs()
  const { run } = useDesk()
  const [tab, setTab] = useState(initial)
  const [query, setQuery] = useState<UsageQuery>({ range: 'week', page: 1 })
  const [report, setReport] = useState<UsageReport>()
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(() => newDraft(today.limits))
  // The save reply and the usage refresh event can arrive in either order.
  const savedLimits = useRef(today.limits)
  const savingLimits = useRef(false)
  const closeAfterSave = useRef(false)
  const onSaving = () => {
    savingLimits.current = true
  }
  const onSaved = (limits?: Limits) => {
    savingLimits.current = false
    if (limits) {
      savedLimits.current = limits
      setDraft(newDraft(limits))
      if (closeAfterSave.current) close()
    }
    closeAfterSave.current = false
  }
  const [loading, setLoading] = useState(true)
  const [byModel, setByModel] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [trend, setTrend] = useState<Metric>('tokens')
  const historyTab = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    setQuery((previous) => (previous.day ? { range: previous.range, page: 1 } : previous))
  }, [today.day])
  function dismiss() {
    if (savingLimits.current) {
      closeAfterSave.current = true
      return
    }
    if (!edited(draft, savedLimits.current)) return close()
    modal.confirm({
      title: '额度保护设置尚未保存',
      content: '关闭后将继续使用原来的上限。',
      okText: '继续编辑',
      cancelText: '放弃更改',
      mask: { closable: false },
      keyboard: false,
      onOk: () => setTab('guard'),
      onCancel: close
    })
  }
  useEffect(() => {
    if (tab === 'guard') return
    let active = true
    setLoading(true)
    setError('')
    void window.tide
      .usageReport(query)
      .then((result) => {
        if (active) setReport(result)
      })
      .catch((e) => {
        if (active) setError(errText(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [today, query, tab, refresh])
  const change = (changes: Partial<UsageQuery>) => setQuery((q) => ({ ...q, page: 1, ...changes }))
  const range = (range: string) => setQuery({ range, page: 1 })
  function details(filter: Partial<UsageQuery> = {}) {
    historyTab.current?.focus({ preventScroll: true })
    setQuery({ range: query.range, page: 1, ...filter })
    setTab('history')
  }
  const content =
    tab === 'guard' ? (
      <ProtectionSettings {...{ today, draft, setDraft, onSaving, onSaved }} />
    ) : error ? (
      <div className="usage-empty" role="alert">
        <CircleAlert size={25} />
        <h3>无法读取用量记录</h3>
        <p>{error}</p>
        <Button onClick={() => setRefresh((r) => r + 1)}>重新读取</Button>
      </div>
    ) : !report ? (
      <div className="usage-empty" role="status">
        <LoaderCircle size={22} className="spin" />
        正在读取本机记录…
      </div>
    ) : tab === 'history' ? (
      <HistoryTable {...{ query, report, change }} />
    ) : (
      <Overview {...{ report, byModel, setByModel, details, trend, setTrend }} />
    )
  return (
    // Open without relying on an animation end event. The mask must never capture
    // input while the budget controls are transparent.
    <Modal
      open
      width={864}
      footer={null}
      onCancel={dismiss}
      className="usage-modal"
      title={
        <div className="usage-heading">
          Codex 用量
          <small>仅统计本机「速览」 · 自 {dateKey(today.since)} 起</small>
          <button
            className="account-link"
            title="在浏览器中查看整个账号的用量与重置时间"
            onClick={() => void run(() => window.tide.control('accountUsage'))}
          >
            账号总用量
            <ExternalLink size={13} />
          </button>
        </div>
      }
    >
      <div className="usage-tabs" role="group" aria-label="用量视图和日期范围" onKeyDown={focusAdjacent}>
        {(Object.keys(tabs) as Tab[]).map((key) => (
          <button
            key={key}
            ref={key === 'history' ? historyTab : undefined}
            data-safe-focus={tab === key}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {tabs[key]}
          </button>
        ))}
        <div className="spacer" />
        {tab !== 'guard' && (
          <>
            <Segmented
              aria-label="统计日期范围"
              size="small"
              options={ranges}
              value={query.range}
              onChange={range}
            />
            {!!report?.months.length && (
              <Select
                className="prev-month"
                size="small"
                aria-label="往期月份"
                placeholder="往期"
                value={query.range.includes('-') ? query.range : undefined}
                options={report.months.map((m) => ({ value: m, label: m }))}
                onChange={range}
              />
            )}
          </>
        )}
      </div>
      <div className="usage-body" key={tab} aria-busy={tab !== 'guard' && loading}>
        {content}
      </div>
    </Modal>
  )
}
function Trend({
  report,
  metric,
  choose,
  select
}: {
  report: UsageReport
  metric: Metric
  choose: (k: Metric) => void
  select: (day: string) => void
}) {
  const { start, end, daily } = report
  const [focus, setFocus] = useState('')
  const [hover, setHover] = useState('')
  const days: string[] = []
  const cursor = new Date(start + 'T12:00:00')
  for (let key = start; key <= end && days.length < 31; key = dateKey(cursor.getTime())) {
    days.push(key)
    cursor.setDate(cursor.getDate() + 1)
  }
  const points = days.map((day) => {
    const row = daily.find((r) => r.day === day)
    const value = !row
      ? 0
      : metric === 'calls'
        ? row.calls
        : metric === 'credits'
          ? row.units
          : tokenCount(row)
    const label = !row
      ? '无调用'
      : num(row.calls) + ' 次 · ' + tokens(row) + ' Tokens · ' + credits(row) + ' 积分'
    return {
      day,
      value,
      label,
      missing: row && ((metric === 'tokens' && !row.known) || (metric === 'credits' && !row.priced))
    }
  })
  const max = Math.max(...points.map((p) => p.value), 1)
  const current = points.find((p) => p.day === (hover || focus))
  const tabStop = days.includes(focus) ? focus : start
  if (days.length <= 1) return null
  return (
    <section className="usage-trend">
      <div className="usage-caption">
        <h3>每日趋势</h3>
        <span>
          {current ? shortDay(current.day) + '　' + current.label : shortDay(start) + ' – ' + shortDay(end)}
        </span>
        <div className="spacer" />
        <div className="usage-choice" role="group" aria-label="趋势指标" onKeyDown={focusAdjacent}>
          {metricKeys.map((k) => (
            <button key={k} aria-pressed={metric === k} onClick={() => choose(k)}>
              {metrics[k]}
            </button>
          ))}
        </div>
      </div>
      <div
        className="usage-plot"
        role="group"
        aria-label="每日用量，左右方向键选择日期，回车查看明细"
        onKeyDown={focusAdjacent}
        onMouseLeave={() => setHover('')}
      >
        {points.map(({ day, value, label, missing }, i) => (
          <button
            key={day}
            data-day={day}
            tabIndex={day === tabStop ? 0 : -1}
            aria-label={day + ' ' + label + '，查看明细'}
            onMouseEnter={() => setHover(day)}
            onClick={() => select(day)}
            onFocus={() => {
              setHover('')
              setFocus(day)
            }}
            onBlur={() => setFocus('')}
            className={cx(current?.day === day && 'selected', !!missing && 'missing')}
          >
            <span className="usage-track">
              {days.length <= 8 && (
                <b style={{ bottom: (100 * value) / max + '%' }}>
                  {missing ? '—' : metric === 'credits' ? cost(value) : num(value)}
                </b>
              )}
              <i style={{ height: (100 * value) / max + '%', minHeight: value ? '3px' : '1px' }} />
            </span>
            <small>
              {days.length <= 12 || (i % 5 === 0 && i < days.length - 2) || day === end ? shortDay(day) : ''}
            </small>
          </button>
        ))}
      </div>
    </section>
  )
}
function Overview({
  report,
  byModel,
  setByModel,
  details,
  trend,
  setTrend
}: {
  report: UsageReport
  byModel: boolean
  setByModel: (v: boolean) => void
  details: (filter?: Partial<UsageQuery>) => void
  trend: Metric
  setTrend: (k: Metric) => void
}) {
  const v = report.total
  const unknown = unknownCount(v)
  const rows = byModel ? report.models : report.purposes
  return (
    <>
      <div className="usage-summary">
        <div>
          <label>调用次数</label>
          <strong>{num(v.calls)}</strong>
          <small>
            成功 {num(v.ok)} · 异常 {num(v.calls - v.ok - v.pending)}
            {v.pending ? ' · 进行中 ' + v.pending : ''}
          </small>
        </div>
        <div>
          <label>总 Tokens{v.calls > v.known ? '（已知）' : ''}</label>
          <strong>{tokens(v)}</strong>
          <small>
            输入 {num(v.calls && !v.known ? null : v.input)} · 输出{' '}
            {num(v.calls && !v.known ? null : v.output)}
          </small>
        </div>
        <div>
          <div className="usage-cost-label">
            预估积分
            <Tooltip title={note}>
              <button type="button" aria-label="预估积分说明">
                <CircleHelp size={14} />
              </button>
            </Tooltip>
          </div>
          <strong title={v.priced ? cost(v.units, true) : undefined}>{credits(v)}</strong>
          <small>
            {v.calls ? '已估算 ' + num(v.priced) + ' / ' + num(v.calls) + ' 次' : '按模型标准费率估算'}
          </small>
        </div>
      </div>
      {unknown > 0 && (
        <button className="usage-alert" onClick={() => details({ filter: 'unknown' })}>
          <CircleAlert size={14} />
          {unknown} 次未返回用量，未计入 Tokens 和积分。查看记录
          <ChevronRight size={14} />
        </button>
      )}
      {!v.calls ? (
        <div className="usage-empty">
          <ChartColumn size={29} />
          <h3>这段时间还没有调用</h3>
          <p>速览通过 Codex 测速、生成摘要或翻译全文后，用量会显示在这里。</p>
        </div>
      ) : (
        <>
          <Trend report={report} metric={trend} choose={setTrend} select={(day) => details({ day })} />
          <div className="usage-caption">
            <Segmented
              aria-label="用量分组"
              size="small"
              options={['按用途', '按模型']}
              value={byModel ? '按模型' : '按用途'}
              onChange={(v) => setByModel(v === '按模型')}
            />
            <div className="spacer" />
            <button className="usage-more" onClick={() => details()}>
              全部明细
              <ChevronRight size={14} />
            </button>
          </div>
          <div className="usage-breakdown">
            <table className="usage-table" aria-label={byModel ? '按模型统计' : '按用途统计'}>
              <thead>
                <tr>
                  <th>{byModel ? '模型' : '用途'}</th>
                  <th>调用</th>
                  <th>输入</th>
                  <th>缓存读取</th>
                  <th>输出</th>
                  <th>其中推理</th>
                  <th>总 Tokens</th>
                  <th>预估积分</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const key = 'model' in r ? r.model : purposes[r.purpose]
                  return (
                    <tr key={key}>
                      <td>
                        <button
                          className="usage-detail-link"
                          title={key}
                          onClick={() => details('model' in r ? { model: r.model } : { purpose: r.purpose })}
                        >
                          <span>{key}</span>
                          <ChevronRight size={12} />
                        </button>
                      </td>
                      <td>{num(r.calls)}</td>
                      <td>{num(r.known ? r.input : null)}</td>
                      <td
                        className="subset"
                        title={'缓存写入 ' + num(r.withWrite ? r.cacheWrite : null) + ' Tokens'}
                      >
                        {num(r.withCache ? r.cached : null)}
                      </td>
                      <td>{num(r.known ? r.output : null)}</td>
                      <td className="subset">{num(r.withReasoning ? r.reasoning : null)}</td>
                      <td>{tokens(r)}</td>
                      <td title={r.priced ? cost(r.units, true) : undefined}>{credits(r)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="usage-footnote">
        总 Tokens 为输入与输出之和。缓存和推理已包含在内。积分按标准费率估算，与套餐剩余额度分开。
        {v.withWrite > 0 && v.cacheWrite > 0 && '已记录缓存写入 ' + num(v.cacheWrite) + ' Tokens，不另加价。'}
        {v.known > v.priced && '缺少费率、缓存数据或使用 API Key 时不估算积分。'}
      </p>
    </>
  )
}
function Row({ row: r }: { row: UsageRow }) {
  const done = r.outcome !== 'running'
  const cause = !done
    ? '进行中'
    : r.input === null
      ? '用量未知'
      : r.login !== 'chatgpt'
        ? '非 ChatGPT 登录'
        : r.cached === null
          ? '缓存未知'
          : '费率未知'
  const when = new Date(r.start).toLocaleTimeString('zh-CN', { hour12: false })
  return (
    <tr>
      <td title={r.day + ' ' + when}>
        {shortDay(r.day)}
        <small>{when}</small>
      </td>
      <td>
        <span>{purposes[r.purpose]}</span>
        {!!r.approved && <em>放行</em>}
        <small title={r.model}>{r.model}</small>
      </td>
      <td>
        <span className={r.outcome === 'ok' ? 'success' : done ? 'usage-issue' : ''}>
          {outcomes[r.outcome]}
        </span>
        <small title={r.elapsed === null ? undefined : r.elapsed + ' ms'}>
          {r.elapsed === null
            ? '—'
            : r.elapsed < 1000
              ? r.elapsed + ' ms'
              : (r.elapsed / 1000).toFixed(2) + ' 秒'}
        </small>
      </td>
      <td title={'缓存读取 ' + num(r.cached) + ' · 缓存写入 ' + num(r.cacheWrite)}>
        {num(r.input)}
        <small>
          {num(r.cached)} / {num(r.cacheWrite)}
        </small>
      </td>
      <td>
        {num(r.output)}
        <small>{num(r.reasoning)}</small>
      </td>
      <td>{r.input === null || r.output === null ? (done ? '未知' : '—') : num(r.input + r.output)}</td>
      <td title={r.units === null ? cause : cost(r.units, true) + ' 积分 · ' + r.rate + ' 标准费率'}>
        {cost(r.units)}
        <small>{r.units === null ? cause : '标准费率'}</small>
      </td>
    </tr>
  )
}
function HistoryTable({
  query,
  report,
  change
}: {
  query: UsageQuery
  report: UsageReport
  change: (filter: Partial<UsageQuery>) => void
}) {
  const { run, notify } = useDesk()
  const [saving, setSaving] = useState(false)
  async function exportRows() {
    if (saving) return
    setSaving(true)
    await run(async () => {
      if (await window.tide.exportUsage(query)) notify('已导出筛选范围内的调用明细')
    })
    setSaving(false)
  }
  const { page, matches, rows } = report
  const pages = Math.max(1, Math.ceil(matches / pageSize))
  // A zero-height bar opens a date with no corresponding row in the ledger.
  const days = report.daily.map(({ day }) => day)
  if (query.day && !days.includes(query.day)) days.unshift(query.day)
  return (
    <>
      <div className="usage-filters">
        <Select
          aria-label="筛选日期"
          value={query.day ?? ''}
          options={[
            { value: '', label: '全部日期' },
            ...days.map((day) => ({ value: day, label: shortDay(day) }))
          ]}
          onChange={(day) => change({ day: day || undefined })}
        />
        <Select
          aria-label="筛选用途"
          value={query.purpose ?? ''}
          options={[
            { value: '', label: '全部用途' },
            ...Object.entries(purposes).map(([value, label]) => ({ value, label }))
          ]}
          onChange={(v) => change({ purpose: v ? (v as Purpose) : undefined })}
        />
        <Select
          aria-label="筛选模型"
          value={query.model ?? ''}
          options={[
            { value: '', label: '全部模型' },
            ...report.models.map(({ model }) => ({ value: model, label: model }))
          ]}
          onChange={(model) => change({ model: model || undefined })}
        />
        <Select
          aria-label="筛选记录"
          value={query.filter ?? ''}
          options={[
            { value: '', label: '全部记录' },
            { value: 'issues', label: '异常请求' },
            { value: 'unknown', label: '用量未知' },
            { value: 'approved', label: '超限放行' }
          ]}
          onChange={(filter) => change({ filter: filter ? (filter as UsageQuery['filter']) : undefined })}
        />
        <div className="spacer" />
        <span>共 {num(matches)} 次</span>
        <Button
          icon={<Download size={14} />}
          loading={saving}
          disabled={!matches}
          onClick={() => void exportRows()}
          title="导出符合筛选条件的所有页，不含正文或提示词"
        >
          导出 CSV
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="usage-empty" role="status">
          <History size={26} />
          <h3>没有符合条件的调用</h3>
          {query.day || query.purpose || query.model || query.filter ? (
            <Button
              onClick={() =>
                change({ day: undefined, purpose: undefined, model: undefined, filter: undefined })
              }
              icon={<RotateCcw size={14} />}
            >
              清除筛选
            </Button>
          ) : (
            <p>换个日期范围查看本机记录。</p>
          )}
        </div>
      ) : (
        <div className="usage-scroll" key={page}>
          <table className="usage-table usage-rows" aria-label="调用明细">
            <thead>
              <tr>
                <th>开始时间</th>
                <th>用途 / 模型</th>
                <th>CLI / 用时</th>
                <th>输入 / 缓存读写</th>
                <th>输出 / 推理</th>
                <th>总 Tokens</th>
                <th>预估积分</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Row row={row} key={row.id} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="usage-caption page-footer">
        <p>
          筛选合计　{tokens(report.filtered)} Tokens · 预估 {credits(report.filtered)} 积分
          {unknownCount(report.filtered) > 0 && ' · ' + unknownCount(report.filtered) + ' 次用量未知'}
        </p>
        <div className="spacer" />
        {pages > 1 && (
          <>
            <Button
              variant="ghost"
              size="small"
              aria-label="上一页"
              disabled={page === 1}
              onClick={() => change({ page: page - 1 })}
              icon={<ChevronLeft size={16} />}
            />
            <span>
              {page} / {pages}
            </span>
            <Button
              variant="ghost"
              size="small"
              aria-label="下一页"
              disabled={page >= pages}
              onClick={() => change({ page: page + 1 })}
              icon={<ChevronRight size={16} />}
            />
          </>
        )}
      </div>
    </>
  )
}
const newDraft = (limits: Limits) => ({
  calls: String(limits.calls || ''),
  tokens: String(limits.tokens || ''),
  credits: String(limits.credits || ''),
  hard: limits.hard
})
type Draft = ReturnType<typeof newDraft>
function edited(draft: Draft, limits: Limits) {
  return (
    metricKeys.some((k) => invalid(draft[k], k) || Number(draft[k]) !== limits[k]) ||
    draft.hard !== limits.hard
  )
}
function invalid(value: string, k: Metric) {
  if (value === '') return ''
  const syntax = k === 'credits' ? /^\d+(?:\.\d{1,3})?$/ : /^\d+$/
  if (!syntax.test(value) || Number(value) > maximums[k])
    return k === 'credits' ? '最多 3 位小数，最高 100 万' : '请输入不超过 ' + num(maximums[k]) + ' 的整数'
  return ''
}
function ProtectionSettings({
  today,
  draft,
  setDraft,
  onSaving,
  onSaved
}: {
  onSaving: () => void
  onSaved: (limits?: Limits) => void
  today: UsageToday
  draft: Draft
  setDraft: (next: Draft) => void
}) {
  const { notify } = useDesk()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { used, reason, near } = protection(today)
  const limits = today.limits
  const bad = metricKeys.some((k) => !!invalid(draft[k], k))
  const dirty = !!today.invalidLimits || edited(draft, limits)
  async function save() {
    if (saving || bad || !dirty) return
    onSaving()
    setSaving(true)
    setError('')
    try {
      const result = await window.tide.saveLimits({
        calls: Number(draft.calls),
        tokens: Number(draft.tokens),
        credits: Number(draft.credits),
        hard: draft.hard
      })
      onSaved(result.limits)
      notify('额度保护设置已保存')
    } catch (e) {
      onSaved()
      setError(errText(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <form
      className="usage-settings"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div className="usage-caption">
        <h3>每日上限</h3>
        <span>留空或填 0 表示不限，按本机时间零点重置。</span>
        <div className="spacer" />
        <button
          type="button"
          className="usage-more"
          disabled={saving}
          onClick={() => setDraft(newDraft(unlimited))}
        >
          恢复默认
        </button>
      </div>
      {(reason || near.length > 0) && (
        <div className="usage-alert" role="status">
          <CircleAlert size={15} />
          {reason
            ? reason + '，' + (limits.hard ? '新请求已暂停' : '仅允许手动确认后调用')
            : '今日' + near.map((k) => metrics[k]).join('、') + '已达上限的 80%'}
        </div>
      )}
      <div className="usage-budget">
        {metricKeys.map((k) => {
          const message = invalid(draft[k], k)
          const percent = budgetPercent(today.totals, limits, k)
          const formatted =
            k === 'credits' ? credits(today.totals) : k === 'tokens' ? tokens(today.totals) : num(used[k])
          return (
            <div className="budget-line" key={k}>
              <label htmlFor={'cap-' + k}>{metrics[k]}</label>
              <div className="budget-meter" id={'usage-' + k}>
                <div>
                  <span
                    title={
                      k === 'credits' && today.totals.priced
                        ? cost(today.totals.units, true) + ' 积分'
                        : undefined
                    }
                  >
                    今日 {formatted} / {limits[k] ? num(limits[k]) : '不限'}
                  </span>
                  {limits[k] > 0 && <b className={percent >= 80 ? 'usage-issue' : ''}>{num(percent)}%</b>}
                </div>
                <div className="budget-track" aria-hidden="true">
                  <i
                    className={percent >= 100 ? 'hit' : percent >= 80 ? 'warn' : ''}
                    style={{ transform: 'scaleX(' + Math.min(percent / 100, 1) + ')' }}
                  />
                </div>
              </div>
              <div>
                <Input
                  disabled={saving}
                  id={'cap-' + k}
                  aria-label={'每日' + metrics[k] + '上限'}
                  autoComplete="off"
                  inputMode={k === 'credits' ? 'decimal' : 'numeric'}
                  placeholder="不限"
                  value={draft[k]}
                  status={message ? 'error' : undefined}
                  aria-invalid={!!message}
                  aria-describedby={'usage-' + k + (message ? ' cap-error-' + k : '')}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value.trim() })}
                  suffix={k === 'credits' ? '积分' : k === 'calls' ? '次' : 'Tokens'}
                />
                {message && (
                  <small id={'cap-error-' + k} role="alert">
                    {message}
                  </small>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="usage-strict">
        <div>
          <h3>达到上限后禁止手动放行</h3>
          <p>
            {draft.hard
              ? '手动、自动、测速及全文后续批次都会暂停。'
              : '自动调用暂停。手动操作需逐次确认，长文每次仅放行一批。'}
          </p>
        </div>
        <Switch
          aria-label="达到上限后禁止手动放行"
          disabled={saving}
          checked={draft.hard}
          onChange={(hard) => setDraft({ ...draft, hard })}
        />
      </div>
      <div className="usage-rules">
        <p>
          达到任一上限的 80% 时提醒。Token
          和积分在请求结束后结算，最后一次可能超出上限。设置这两项中的任一上限后，上一笔未结算时不能发起新请求，缺少对应数据时按达到上限处理。
        </p>
        <p>
          范围包括本机速览发起的所有 Codex 模型调用。积分按 {RATE_DATE}{' '}
          的标准费率估算，无法反映账号实际扣款。API 服务与离线翻译不受影响。
        </p>
      </div>
      <div className="usage-actions">
        {error && <span role="alert">{error}</span>}
        {!error && dirty && <span role="status">更改尚未保存，进度按当前上限显示</span>}
        <div className="spacer" />
        <Button disabled={saving || (!dirty && !bad)} onClick={() => setDraft(newDraft(limits))}>
          撤销更改
        </Button>
        <Button type="submit" variant="default" loading={saving} disabled={bad || !dirty}>
          保存上限
        </Button>
      </div>
    </form>
  )
}
