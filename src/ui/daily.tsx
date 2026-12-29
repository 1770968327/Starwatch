import { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Clock3,
  List,
  RefreshCw,
  Sparkles
} from 'lucide-react'
import { dateLabel, clock, teaser } from '../shared/model'
import { Breakdown } from './daily-sources'
import { InlineTranslation } from './inline-translation'
import { two, issueNumber, type Card, type Paper, originalText } from '../shared/daily'
import { EmptyFeed, SourceIcon, Save, Photo, useDesk, usePageState } from './common'
import { Button, Switch } from './controls'

export function IssueCover({
  weekly,
  label,
  title,
  details,
  open
}: {
  weekly?: boolean
  label: string
  title: string
  details: string[]
  open?: () => void
}) {
  return (
    <div className="issue-deck">
      <section className={weekly ? 'paper-cover brief-cover week' : 'paper-cover'}>
        <div className="paper-folio">
          <b>{weekly ? '一周回顾' : '速览 AI 早报'}</b>
          <span>{label}</span>
        </div>
        <h2>{title}</h2>
        <div className="paper-date">
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
          {open && (
            <button type="button" className="paper-open" onClick={open}>
              阅读头条 <ArrowRight size={15} aria-hidden />
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

function Text({ card: c }: { card: Card }) {
  const start = c.mark ? c.body.indexOf(c.mark) : -1
  if (start < 0) return <>{c.body}</>
  return (
    <>
      {c.body.slice(0, start)}
      <mark>{c.mark}</mark>
      {c.body.slice(start + c.mark.length)}
    </>
  )
}
function EvidenceBlock({ card, open }: { card: Card; open: () => void }) {
  const s = card.story
  const post = s.source.startsWith('x-')
  const excerpt = card.original || (card.body === s.summary && !post ? s.title : originalText(s))
  const quote = teaser(excerpt || s.title, post ? 840 : 560)
  return (
    <>
      <button
        className="paper-proof"
        onClick={open}
        aria-label={'阅读来源 · ' + s.sourceName + ' · ' + card.title}
      >
        <span className="proof-copy">
          <span className="proof-source">
            <SourceIcon id={s.source} name={s.sourceName} size={18} />
            <strong>{s.sourceName}</strong>
            <span>
              {s.xReply ? '本人回复 · ' : post ? '原帖 · ' : ''}
              {s.lang === 'en' ? '英文原文' : '中文原文'} · {dateLabel(s.published)} {clock(s.published)}
            </span>
          </span>
          <span className="proof-preview">
            {s.xReply?.context && (
              <span className="proof-parent">
                上文{s.xReply.to ? ' @' + s.xReply.to : ''} · {teaser(s.xReply.context, 125)}
              </span>
            )}
            <span className="proof-quote" lang={s.lang}>
              {quote}
            </span>
            {card.otherReplies?.map((r) => (
              <span className="proof-parent" key={r.id}>
                本人补充 · {teaser(r.summary, 340)}
              </span>
            ))}
            {s.xComments?.map((c) => (
              <span className="proof-parent" key={c.id}>
                社区评论 · @{c.handle}　{teaser(c.text, 135)}
              </span>
            ))}
          </span>
        </span>
        <Photo s={s} />
        <ArrowUpRight size={16} aria-hidden />
      </button>
      {s.lang === 'en' && <InlineTranslation key={quote} text={quote} />}
    </>
  )
}
function useSection(cards: Card[]) {
  const [current, setCurrent] = useState(1)
  useEffect(() => {
    const pane = document.getElementById('news-body')
    if (!pane) return
    const elements = Array.from(pane.querySelectorAll<HTMLElement>('.paper-entry'))
    let frame = 0
    const check = () => {
      frame = 0
      const line = pane.getBoundingClientRect().top + pane.clientHeight * 0.34
      // Keep scroll work bounded, even with every original and translation expanded.
      let lo = 0,
        hi = elements.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (elements[mid].getBoundingClientRect().bottom > line) hi = mid
        else lo = mid + 1
      }
      const bottom = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 3
      setCurrent(bottom ? elements.length : Math.min(lo + 1, elements.length))
    }
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    check()
    pane.addEventListener('scroll', scroll, { passive: true })
    const observer = new ResizeObserver(scroll)
    observer.observe(pane)
    const edition = pane.querySelector('.daily-paper')
    if (edition) observer.observe(edition)
    return () => {
      pane.removeEventListener('scroll', scroll)
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [cards])
  return current
}

function Contents({ paper, jump }: { paper: Paper; jump: (n: number) => void }) {
  const current = useSection(paper.cards)
  const [expanded, setExpanded] = usePageState('brief.contents', false)
  const toggle = useRef<HTMLButtonElement>(null)
  const directory = useRef<HTMLElement>(null)
  const id = useId()
  useEffect(() => {
    const toc = directory.current
    if (!toc) return
    // Restore the current item inside the directory without moving the reading pane.
    const reveal = () => {
      const row = toc.querySelector<HTMLElement>('[aria-current]')
      if (!row || !toc.clientHeight || toc.contains(document.activeElement)) return
      const header = toc.querySelector('header')?.offsetHeight ?? 0
      const top = row.offsetTop - toc.scrollTop
      if (top < header + 4 || top + row.offsetHeight > toc.clientHeight)
        toc.scrollTop = row.offsetTop - Math.max(header + 4, toc.clientHeight * 0.36)
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(toc)
    return () => observer.disconnect()
  }, [current, expanded])
  const heading = (
    <>
      <List size={17} aria-hidden />
      今日目录
      <span>
        {two(current)} / {two(paper.cards.length)}
      </span>
    </>
  )
  return (
    <>
      <button
        ref={toggle}
        type="button"
        className="toc-toggle"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
      >
        {heading}
        <ChevronDown size={16} aria-hidden />
      </button>
      <nav
        ref={directory}
        className="paper-toc"
        id={id}
        aria-label="早报目录"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded && toggle.current?.offsetWidth) {
            event.preventDefault()
            setExpanded(false)
            toggle.current.focus()
          }
        }}
      >
        <header>
          {heading}
          <i aria-hidden style={{ transform: 'scaleX(' + current / paper.cards.length + ')' }} />
        </header>
        {paper.groups.map((group) => (
          <section key={group.name}>
            <h3>
              {group.name}
              <small>{group.cards.length}</small>
            </h3>
            {group.cards.map((c) => (
              <button
                key={c.id}
                onClick={() => jump(c.no)}
                aria-current={current === c.no ? 'location' : undefined}
              >
                <span>{two(c.no)}</span>
                <span>{c.title}</span>
              </button>
            ))}
          </section>
        ))}
      </nav>
    </>
  )
}

export function Daily({
  paper,
  exporting,
  busy,
  setGenerating
}: {
  paper: Paper
  exporting: boolean
  busy: boolean
  setGenerating: (v: boolean) => void
}) {
  const { prefs, animated, data, run, go, update, read, sync, reload } = useDesk()
  const has = paper.cards.length > 0
  const ready = prefs.aiProvider === 'codex' && !!prefs.codexModel
  const lead = paper.focus[0]
  const jump = (n: number) => {
    const target = document.getElementById('daily-' + n)
    if (!target) return
    target.focus({ preventScroll: true })
    target.scrollIntoView({
      block: 'start',
      behavior: animated ? 'smooth' : 'instant'
    })
  }
  const make = async () => {
    if (!ready) {
      go('settings', 'translate')
      return
    }
    if (busy) return
    setGenerating(true)
    try {
      if (await run(() => window.tide.makeDaily(), '图文早报已生成')) await reload()
    } finally {
      setGenerating(false)
    }
  }
  return (
    <>
      <IssueCover
        label={'NO. ' + issueNumber(paper.at)}
        title={lead?.title || '今日早报'}
        details={[dateLabel(paper.at, true), paper.cards.length + ' 条消息', paper.groups.length + ' 个板块']}
        open={lead ? () => jump(lead.no) : undefined}
      />
      <div className="paper-bar">
        <span role="status">
          <Sparkles size={15} />
          {busy
            ? 'Codex 正在合并事件并撰写中文早报…'
            : paper.model
              ? 'Codex 精编 · ' +
                paper.model.replace(/^gpt-6\.3-astra$/i, 'GPT6.3 Astra') +
                ' · ' +
                clock(paper.at)
              : '本地选编 · 近 24 小时'}
        </span>
        {has && <Breakdown cards={paper.cards} jump={jump} />}
        <div className="paper-tools">
          {ready && (
            <>
              <Switch
                size="small"
                aria-label="Codex 自动整理早报"
                checked={prefs.codexDaily}
                onChange={(codexDaily) => void update({ codexDaily })}
              />
              <button className="paper-time" onClick={() => go('settings', 'notify')} title="调整早报时间">
                <Clock3 size={14} />
                {prefs.codexDaily ? prefs.morningAt + ' 自动整理' : '自动整理已关'}
              </button>
            </>
          )}
          <Button
            size="small"
            disabled={!!sync || exporting}
            loading={!!busy}
            icon={paper.model ? <RefreshCw size={14} /> : <Sparkles size={14} />}
            onClick={() => void make()}
          >
            {busy ? '整理中' : ready ? (paper.model ? '重新整理' : '用 Codex 整理') : '设置 Codex'}
          </Button>
        </div>
      </div>
      {data.dailyError && (
        <div className="paper-warning" role="status">
          {data.dailyError} {paper.model ? '已保留上次成功的版本。' : '当前展示本地选编。'}{' '}
          <button className="link" onClick={() => go('settings', 'translate')}>
            检查 Codex 配置
          </button>
        </div>
      )}
      {!has ? (
        <EmptyFeed title="暂时没有可展示的报道" />
      ) : (
        <div className="paper-layout">
          <Contents paper={paper} jump={jump} />
          <div className="paper-flow">
            <section className="paper-leads">
              <h3>
                <Sparkles size={17} />
                今日重点
              </h3>
              {paper.focus.map((c) => (
                <button key={c.id} onClick={() => jump(c.no)}>
                  <span>{two(c.no)}</span>
                  <strong>{c.title}</strong>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </section>
            {paper.groups.map((group) => (
              <section className="paper-group" key={group.name}>
                <h3>
                  {group.name}
                  <span>{group.cards.length} 条</span>
                </h3>
                {group.cards.map((c) => (
                  <article key={c.id} className="paper-entry" id={'daily-' + c.no} tabIndex={-1}>
                    <div className="paper-kicker">
                      <span>
                        {two(c.no)} / {two(paper.cards.length)}
                      </span>
                      <b data-label={c.evidence}>{c.evidence}</b>
                      {c.aiScore != null && (
                        <span className="brief-score" title={c.scoreReason}>
                          AI {c.aiScore}/10
                        </span>
                      )}
                      {c.supplement && <span>本地补充</span>}
                      {c.story.xReply && <span>本人回复</span>}
                      <Save s={c.story} />
                    </div>
                    <h4>{c.title}</h4>
                    <p>
                      <Text card={c} />
                    </p>
                    {c.scoreReason && (
                      <div className="score-reason">
                        <b>评分依据</b>
                        {c.scoreReason}
                      </div>
                    )}
                    <EvidenceBlock
                      card={c}
                      open={() =>
                        read(
                          c.story,
                          paper.cards.map((e) => e.story)
                        )
                      }
                    />
                  </article>
                ))}
              </section>
            ))}
            <footer>
              {paper.model ? 'AI 整理可能有误，请以原始来源为准。' : '本地选编保留来源原文。'}
              <button className="link" onClick={() => jump(0)}>
                <ArrowUp size={14} />
                回到封面
              </button>
            </footer>
          </div>
        </div>
      )}
      <small className="paper-note">
        启用后，速览在运行时按早报时间每天整理一次。所选 Codex
        模型会收到候选标题、来源、原文摘录和回复上文，计入用量。手动重新整理会额外调用一次。
      </small>
    </>
  )
}
