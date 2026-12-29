import { ReaderFontMenu } from './typography'
import { memo, useState, useEffect, useLayoutEffect, useRef, useMemo, useSyncExternalStore } from 'react'
import { Popover, Tooltip } from './controls'
import { ReaderSurface, FigureViewer } from './reader-surface'
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  LoaderCircle,
  Plus,
  RefreshCw,
  Sparkles,
  BookOpen,
  List
} from 'lucide-react'
import {
  type Article,
  type Story,
  type Cluster,
  type TranslationMode,
  clock,
  cloudPaused,
  codexPaused,
  dateLabel,
  titleOf
} from '../shared/model'
import { officialX, isCompanyX } from '../shared/official'
import { useFullText } from './full-text'
import {
  Copy,
  IconBtn,
  Info,
  Photo,
  ReadOriginal,
  Save,
  SendButton,
  TopicTag,
  WindowControls,
  cx,
  useDesk
} from './common'
import { PublisherAction } from './quality'

function InlineImage({ id, index, alt }: { id: string; index: number; alt: string }) {
  const container = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [zoom, setZoom] = useState(false)
  useEffect(() => {
    let active = true
    const observer = new IntersectionObserver(
      (records) => {
        if (!records.some((r) => r.isIntersecting)) return
        observer.disconnect()
        window.tide
          .illustration(id, index)
          .then((data) => {
            if (active) setSrc(data)
          })
          .catch(() => {
            if (active) setSrc('')
          })
      },
      { rootMargin: '700px' }
    )
    if (container.current) observer.observe(container.current)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [id, index])
  if (src === '')
    return alt && !/^(?:image|图片|img|photo)(?:\s*\d+)?$/i.test(alt) ? (
      <p className="caption">配图暂不可用 · {alt}</p>
    ) : null
  return (
    <div
      ref={container}
      data-preview={zoom ? 'open' : undefined}
      className={cx('inline-figure', src === null && 'skeleton')}
    >
      {src && <FigureViewer src={src} alt={alt || '正文配图'} zoom={zoom} setZoom={setZoom} />}
    </div>
  )
}

function DataTable({ text, original }: { text: string; original?: string }) {
  const rows = text.split('\n').map((r) => r.split('|'))
  const source = original?.split('\n').map((r) => r.split('|'))
  return (
    <div className="reader-table" role="region" aria-label="正文表格" tabIndex={0}>
      <table>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => {
                const Cell = i === 0 ? 'th' : 'td'
                const en = source?.[i]?.[j]?.trim()
                return (
                  <Cell key={j} scope={i === 0 ? 'col' : undefined}>
                    {cell.trim()}
                    {!!en && en !== cell.trim() && (
                      <span className="parallel-text" lang="en">
                        {en}
                      </span>
                    )}
                  </Cell>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
const Body = memo(function Body({
  id,
  images,
  doc,
  texts,
  both
}: {
  id: string
  images: boolean
  doc: Article
  texts?: (string | null)[]
  both: boolean
}) {
  const blocks = doc.blocks
  return (
    <article className="article-prose" aria-label="文章内容">
      {blocks.map((block, index) => {
        const { type } = block
        const text = texts?.[index] || block.text
        const original = both && text !== block.text ? block.text : undefined
        const content = (
          <>
            {text}
            {original && (
              <span className="parallel-text" lang="en">
                {original}
              </span>
            )}
          </>
        )
        const key = id + '-' + index
        if (type === 'image')
          return images ? <InlineImage key={key} id={id} index={index} alt={text} /> : null
        if (type === 'heading' || type === 'subheading')
          return (
            <h3 id={'section-' + index} key={key} className={type}>
              {content}
            </h3>
          )
        if (type === 'table') return <DataTable key={key} text={text} original={original} />
        if (type === 'code')
          return (
            <pre key={key} className={type}>
              {text}
            </pre>
          )
        if (type === 'quote') return <blockquote key={key}>{content}</blockquote>
        return (
          <p key={key} className={type}>
            {content}
          </p>
        )
      })}
    </article>
  )
})

const narrow = matchMedia('(max-width: 1240px)')
function observeWidth(onChange: () => void) {
  narrow.addEventListener('change', onChange)
  return () => narrow.removeEventListener('change', onChange)
}
function headingOffset(pane: HTMLElement) {
  return (pane.querySelector<HTMLElement>('.full-bar')?.offsetHeight ?? 0) + 22
}

export function Reader({ s, queue, close }: { s: Cluster | null; queue: Story[]; close: () => void }) {
  const { read, go, run, search, prefs, notify, data, update, reload, bookmark, animated: smooth } = useDesk()
  const [result, setResult] = useState<{ id: string; doc: Article } | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showAI, setShowAI] = useState(true)
  const [indexVisible, setIndexVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const compact = useSyncExternalStore(observeWidth, () => narrow.matches)
  const meter = useRef<HTMLDivElement>(null)
  const percent = useRef<HTMLSpanElement>(null)
  const toc = useRef<HTMLElement>(null)
  const [section, setSection] = useState<number>()
  const scroll = useRef<HTMLDivElement>(null)
  const activeId = useRef(s?.id)
  activeId.current = s?.id
  const open = !!s
  const current = result?.id === s?.id ? result?.doc : undefined
  const length = useMemo(
    () => current?.blocks.reduce((n, b) => n + (b.type === 'image' ? 0 : b.text.length), 0) || 0,
    [current]
  )
  const exact = s ? queue.findIndex((t) => t.id === s.id) : -1
  const i = exact >= 0 ? exact : s ? queue.findIndex((t) => t.event === s.event) : -1
  const previous = useRef<number>(-1)
  useLayoutEffect(() => {
    const el = scroll.current
    const from = previous.current
    previous.current = i
    if (!el) return
    el.scrollTop = 0
    const heading = el.querySelector<HTMLElement>('.reader-heading')
    if (heading && from >= 0 && i >= 0 && from !== i) heading.dataset.turn = from < i ? 'next' : 'previous'
  }, [s?.id])
  useEffect(() => setMenuOpen(false), [compact, s?.id])
  const twitter = s?.source.startsWith('x-')
  const issue = s?.source === 'github-picks'
  const translated = s?.translated
  const local = s?.translationKind === 'local'
  const codex = prefs.aiProvider === 'codex'
  const check = codex ? data.codexCheck : data.modelCheck
  const canUseCloud = codex
    ? !!prefs.codexModel && !codexPaused(check)
    : prefs.aiProvider === 'api' && data.secrets.ai && !cloudPaused(check)
  const full = useFullText(s?.id, current, canUseCloud)
  const contents = useMemo(
    () =>
      current?.blocks
        .map((b, index) => ({ ...b, index, text: full.texts?.[index] || b.text }))
        .filter((b) => b.type === 'heading' || b.type === 'subheading') || [],
    [current, full.texts]
  )
  const authFailed = !codex && check?.status === 'auth'
  const currentModel = codex ? prefs.codexModel : prefs.aiModel
  const fromCodex = s?.translationKind === 'codex'
  const otherModel =
    local || fromCodex !== codex || !!(s?.translationModel && s.translationModel !== currentModel)
  const retryLabel = codex ? '用 Codex 重新生成' : '用云端重新生成'
  const online = prefs.aiProvider !== 'local' && (codex || data.secrets.ai)
  const localLabel = {
    post: '本地中文翻译',
    original: '原文保留',
    translated: '本地中文摘译',
    extract: '本地要点摘录',
    partial: '本地摘译 · 部分保留原文'
  }[s?.localFormat || 'translated']
  const summaryText =
    local && s?.localFormat === 'original'
      ? '内容已经是中文，或仅含名称和链接，已保留原文。'
      : twitter
        ? [s?.translated, s?.synopsis].filter(Boolean).join('\n')
        : s?.synopsis ||
          (translated === s?.title
            ? '原文很短，暂无更多内容可供提炼。'
            : '已翻译标题，暂无更多内容可供提炼。')
  const forceId = useRef('')
  function refreshPage() {
    if (!s || loading) return
    forceId.current = s.id
    setRefresh((k) => k + 1)
  }
  // Read all geometry once per frame. Only a section change needs to render
  // the reader again; the progress line and its number are local DOM updates.
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el || !current) return
    let frame = 0
    const updatePosition = () => {
      frame = 0
      const end = el.scrollHeight - el.clientHeight
      const ratio = end > 1 ? Math.min(1, Math.max(0, el.scrollTop / end)) : 1
      if (contents.length > 1) {
        const threshold = el.getBoundingClientRect().top + headingOffset(el) + 8
        let left = 0,
          right = contents.length
        while (left < right) {
          const mid = Math.floor((left + right) / 2)
          const h = document.getElementById('section-' + contents[mid].index)
          if (h && h.getBoundingClientRect().top <= threshold) left = mid + 1
          else right = mid
        }
        setSection(end > 1 && el.scrollTop >= end - 2 ? contents.at(-1)?.index : contents[left - 1]?.index)
      }
      const value = String(Math.round(ratio * 100))
      if (meter.current) {
        meter.current.style.transform = 'scaleX(' + ratio + ')'
        if (meter.current.getAttribute('aria-valuenow') !== value)
          meter.current.setAttribute('aria-valuenow', value)
      }
      if (percent.current && percent.current.textContent !== value + '%')
        percent.current.textContent = value + '%'
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(updatePosition)
    }
    updatePosition()
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    el.addEventListener('scroll', schedule, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', schedule)
      cancelAnimationFrame(frame)
    }
  }, [current, contents])
  useEffect(() => {
    if (section === undefined || (compact ? !menuOpen : !indexVisible)) return
    // The popover is mounted in a portal. Wait for placement and autofocus
    // before measuring the space left below its sticky heading.
    const frame = requestAnimationFrame(() => {
      const menu = toc.current
      const item = menu?.querySelector<HTMLElement>('[aria-current]')
      if (!item || !menu) return
      if (compact && document.activeElement === menu.querySelector('button'))
        item.focus({ preventScroll: true })
      const y = item.offsetTop
      const head = menu.firstElementChild?.clientHeight || 0
      if (y < menu.scrollTop + head || y + item.offsetHeight > menu.scrollTop + menu.clientHeight)
        menu.scrollTop = Math.max(0, y - menu.clientHeight / 3)
    })
    return () => cancelAnimationFrame(frame)
  }, [section, indexVisible, menuOpen, compact, full.mode])
  function toTop() {
    scroll.current?.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' })
  }
  useEffect(() => {
    if (!s) return
    const shortcuts = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
        return
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return
      if (
        document.querySelector(
          '.sw-dialog[data-state="open"], [data-slot="popover-content"], [data-slot="select-content"]'
        ) ||
        document.querySelector('.inline-figure[data-preview="open"]')
      )
        return
      const key = e.key.toLowerCase()
      if (key === 'escape') close()
      else if (key === 'j' && i >= 0 && queue[i + 1]) read(queue[i + 1])
      else if (key === 'k' && i > 0) read(queue[i - 1])
      else if (key === 's') bookmark(s, document.querySelector<HTMLElement>('.reader-top .save') ?? undefined)
      else if (['pageup', 'pagedown', 'home', 'end'].includes(key)) {
        const el = scroll.current
        if (el)
          el.scrollTop =
            key === 'home'
              ? 0
              : key === 'end'
                ? el.scrollHeight
                : el.scrollTop + (key === 'pageup' ? -1 : 1) * el.clientHeight * 0.85
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', shortcuts, true)
    return () => window.removeEventListener('keydown', shortcuts, true)
  }, [s, queue, i, read, bookmark, close])
  useEffect(() => {
    let active = true
    const id = s?.id
    setBusy(false)
    if (!id) {
      setResult(null)
      return
    }
    const force = forceId.current === id
    forceId.current = ''
    if (!force) {
      setShowAI(true)
      setSection(undefined)
      setResult(null)
    }
    setLoading(true)
    window.tide
      .detail(id, force)
      .then((doc) => {
        if (active) setResult({ id, doc })
      })
      .catch(() => {
        if (active)
          setResult({
            id,
            doc: {
              kind: 'abstract',
              blocks: s?.summary ? [{ type: 'p', text: s.summary }] : [],
              note: '暂时无法读取正文，请稍后重试。'
            }
          })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [s?.id, refresh])
  async function make(mode: TranslationMode = 'auto') {
    if (!s || busy) return
    setBusy(true)
    const id = s.id
    const ok = await run(async () => {
      await window.tide.translate(id, mode)
      await reload()
    })
    if (activeId.current === id) {
      setBusy(false)
      if (ok) {
        setShowAI(true)
        toTop()
      }
    }
  }
  const label = current
    ? {
        page: '原文正文',
        feed: '订阅源内容',
        partial: '部分内容',
        abstract: '来源摘要',
        issue: '精选摘要',
        post: 'X 帖文与讨论'
      }[current.kind]
    : '正在读取正文'
  const index = contents.length > 1 && (
    <nav className="reader-index" aria-label="文章目录" ref={toc}>
      <strong>
        文章目录 <span>{contents.length}</span>
      </strong>
      {contents.map((h) => (
        <button
          key={h.index}
          title={h.text}
          data-level={h.type}
          aria-current={section === h.index ? 'location' : undefined}
          onClick={() => {
            if (compact) setMenuOpen(false)
            const pane = scroll.current
            const heading = document.getElementById('section-' + h.index)
            if (!pane || !heading) return
            const offset = heading.getBoundingClientRect().top - pane.getBoundingClientRect().top
            pane.scrollTo({
              top: pane.scrollTop + offset - headingOffset(pane),
              behavior: smooth ? 'smooth' : 'instant'
            })
          }}
        >
          {h.text}
        </button>
      ))}
    </nav>
  )
  return (
    <ReaderSurface open={open} close={close}>
      {s && (
        <div data-story={s.id} className="reader">
          <header className="reader-top">
            <button className="reader-back" onClick={close} aria-label="返回列表" title="返回列表 (Esc)">
              <ArrowLeft size={18} />
              返回列表<kbd>Esc</kbd>
            </button>
            <span className="divider" />
            <Info s={s} sourceOnly />
            <div className="spacer" />
            {i >= 0 && queue.length > 1 && (
              <>
                <span className="index-label">
                  {i + 1} / {queue.length}
                </span>
                <IconBtn label="上一篇" disabled={i === 0} onClick={() => read(queue[i - 1])}>
                  <ChevronUp size={18} />
                </IconBtn>
                <IconBtn label="下一篇" disabled={i >= queue.length - 1} onClick={() => read(queue[i + 1])}>
                  <ChevronDown size={18} />
                </IconBtn>
                <span className="divider" />
              </>
            )}
            {index &&
              (compact ? (
                <Popover open={menuOpen} onOpenChange={setMenuOpen} content={index}>
                  <button
                    type="button"
                    className={cx('icon-btn', menuOpen && 'active')}
                    title="文章目录"
                    aria-label={menuOpen ? '收起目录' : '展开目录'}
                  >
                    <List size={17} />
                  </button>
                </Popover>
              ) : (
                <IconBtn
                  label={indexVisible ? '收起目录' : '展开目录'}
                  aria-expanded={indexVisible}
                  className={cx(indexVisible && 'active')}
                  onClick={() => setIndexVisible((v) => !v)}
                >
                  <List size={17} />
                </IconBtn>
              ))}
            <ReaderFontMenu />
            <Save s={s} />
            <span className="divider" />
            <WindowControls />
            {current && (
              <div className="read-progress" role="progressbar" aria-label="阅读进度" ref={meter} />
            )}
          </header>
          <div className="reader-scroll" tabIndex={0} ref={scroll} aria-label="阅读正文">
            <div key={s.id} className="reader-column">
              {!compact && indexVisible && index}
              <div className="reader-heading">
                <div className="reader-meta">
                  {twitter ? (
                    <button className="link" onClick={() => void run(() => window.tide.profile(s.source))}>
                      <ArrowUpRight size={15} />
                      作者主页
                    </button>
                  ) : (
                    <TopicTag text={s.topic} />
                  )}
                  <time>
                    {dateLabel(s.published)} {s.precision === 'day' ? '' : clock(s.published)}
                    {s.precision === 'unknown' ? ' 收录' : ''}
                  </time>
                  {length > 0 && (
                    <span className="reading-time">
                      <BookOpen size={14} />
                      {length.toLocaleString('zh-CN')} 字符 · 约{' '}
                      {Math.max(1, Math.round(length / (s.lang === 'zh' ? 420 : 1150)))} 分钟
                    </span>
                  )}
                  {isCompanyX(s.source) && (
                    <span className="official-label x-priority">
                      {officialX(s.source) ? '官方 X · 最高优先级' : '官方 X'}
                    </span>
                  )}
                  {!twitter && (
                    <Tooltip title={s.reasons.join(' · ') + '。分数只用于排序，不代表可信度。'}>
                      <span className="score">
                        重要度 {s.score}
                        <CircleHelp size={13} />
                      </span>
                    </Tooltip>
                  )}
                </div>
                <h2 aria-live="polite">
                  {twitter && !s.xArticle
                    ? s.sourceName + ' 的帖文'
                    : full.title || (full.started ? s.title : titleOf(s))}
                </h2>
                {((full.mode === 'both' && full.title) ||
                  (!full.started && translated && translated !== s.title && !twitter)) && (
                  <p className="original-title">{s.title}</p>
                )}
                <div className="reader-byline">
                  <div className="chips reader-tags">
                    {s.tags.map((t) => (
                      <button key={t} onClick={() => search(t)}>
                        # {t}
                      </button>
                    ))}
                  </div>
                  <PublisherAction s={s} />
                </div>
              </div>
              {translated && showAI && (
                <section className="reader-ai" id="reader-summary" aria-live="polite">
                  <div className="split">
                    <h3>
                      <Sparkles size={15} />
                      {local ? localLabel : twitter ? 'AI 中文翻译' : 'AI 中文摘要'}
                      {s.translationModel && (
                        <small className="reader-model">
                          {fromCodex ? 'Codex CLI · ' : ''}
                          {s.translationModel}
                        </small>
                      )}
                    </h3>
                    {otherModel && canUseCloud && (
                      <button
                        className="link"
                        disabled={busy}
                        onClick={() => void make('cloud')}
                        title={'使用 ' + currentModel + ' 处理标题和部分正文，可能消耗额度或产生费用'}
                      >
                        {busy ? '正在生成…' : retryLabel}
                      </button>
                    )}
                  </div>
                  <p>{summaryText}</p>
                  {local && online && check && check.status !== 'ready' && (
                    <div className="local-note">
                      <span>
                        {codex
                          ? check.message
                          : authFailed
                            ? '云端密钥验证失败（401），本次已在本机处理。'
                            : '云端摘要暂不可用，本次已在本机处理。'}
                      </span>
                      <button className="link" onClick={() => go('settings', 'translate')}>
                        {authFailed ? '更新密钥' : '检查配置'}
                      </button>
                    </div>
                  )}
                </section>
              )}
              {issue && current?.kind === 'page' && (
                <section className="reader-ai">
                  <h3>精选摘要</h3>
                  <p>{s.summary}</p>
                </section>
              )}
              <div className="split summary-title">
                <h3>
                  {full.show && full.texts && current?.kind === 'page'
                    ? full.mode === 'both'
                      ? '双语正文'
                      : '中文正文'
                    : label}
                  {current?.cached && <small>本地缓存</small>}
                </h3>
                <div className="actions">
                  {!twitter && (
                    <IconBtn label="重新读取正文" disabled={loading || !!full.running} onClick={refreshPage}>
                      <RefreshCw size={14} className={loading ? 'spin' : ''} />
                    </IconBtn>
                  )}
                  {translated ? (
                    <button
                      className="link"
                      aria-expanded={showAI}
                      aria-controls={showAI ? 'reader-summary' : undefined}
                      onClick={() => setShowAI((v) => !v)}
                    >
                      {showAI ? '收起摘要' : '查看中文摘要'}
                    </button>
                  ) : (
                    <>
                      {canUseCloud && !full.visible && (
                        <button
                          className="link"
                          onClick={() => void make('local')}
                          disabled={busy}
                          title="仅在这台电脑上处理，不发送给云端"
                        >
                          {twitter ? '本地翻译' : '本地摘要'}
                        </button>
                      )}
                      <button
                        className={full.visible ? 'link body-summary-link' : 'ai-action'}
                        onClick={() => void make()}
                        disabled={busy}
                        aria-busy={busy}
                        title={
                          canUseCloud
                            ? '通过 ' +
                              (codex ? 'Codex CLI · ' : '') +
                              currentModel +
                              ' 生成，服务不可用时自动在本机处理'
                            : '仅在本机处理，无需 API Key'
                        }
                      >
                        {busy ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={15} />}
                        {busy ? '正在生成…' : codex && canUseCloud ? '用 Codex 生成中文摘要' : '生成中文摘要'}
                      </button>
                    </>
                  )}
                  {!loading && full.actions}
                </div>
              </div>
              {full.bar}
              {current?.note && <p className="reader-note">{current.note}</p>}
              {!!s.related.length && current && ['abstract', 'feed', 'partial'].includes(current.kind) && (
                <div className="other-versions">
                  <span>同一事件也可以读</span>
                  {s.related.slice(0, 3).map((other) => (
                    <button key={other.id} title={titleOf(other)} onClick={() => read(other)}>
                      <Info s={other} sourceOnly />
                    </button>
                  ))}
                </div>
              )}
              {!current && loading && (
                <div className="loading-article" role="status">
                  {s.summary && <p>{s.summary}</p>}
                  <div className="skeleton text-loader" />
                  <div className="skeleton text-loader" />
                </div>
              )}
              {current && (
                <Body
                  key={s.id + '-' + (current.fetched || 0)}
                  id={s.id}
                  images={prefs.images}
                  doc={current}
                  texts={full.texts}
                  both={full.mode === 'both'}
                />
              )}
              {current && !current.blocks.length && <p className="reader-note">该来源没有返回可读文字。</p>}
              {(twitter || current?.kind === 'abstract') && <Photo key={s.id} s={s} large />}
              {!!s.related.length && (
                <section className="related">
                  <h3>同一事件的其他报道</h3>
                  {s.related.map((other) => (
                    <button key={other.id} onClick={() => read(other)}>
                      <Info s={other} />
                      <p>{titleOf(other)}</p>
                    </button>
                  ))}
                </section>
              )}
              {s.tags.some((t) => !prefs.watches.includes(t)) && !twitter && (
                <div className="reader-follow">
                  <span>关注相关话题</span>
                  <div className="chips">
                    {s.tags
                      .filter((t) => !prefs.watches.includes(t))
                      .slice(0, 4)
                      .map((t) => (
                        <button
                          key={t}
                          onClick={async () => {
                            if (await update({ watches: [...prefs.watches, t] })) notify('已关注 ' + t)
                          }}
                        >
                          <Plus size={13} />
                          {t}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          <footer className="reader-bottom">
            <Copy value={s.url} />
            <SendButton s={s} />
            <div className="spacer" />
            {!!current && (
              <button className="reading-percent" onClick={toTop} aria-label="回到顶部">
                <span ref={percent} />
                <ArrowUp size={15} />
              </button>
            )}
            <ReadOriginal s={s} />
          </footer>
        </div>
      )}
    </ReaderSurface>
  )
}
