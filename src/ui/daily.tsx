import { useEffect, useState } from 'react'
import { ArrowUp, ArrowUpRight, Clock3, List, RefreshCw, Sparkles } from 'lucide-react'
import { dateLabel, clock, teaser } from '../shared/model'
import { Breakdown } from './daily-sources'
import { two, issueNumber, type Card, type Paper, originalText } from '../shared/daily'
import { Empty, SourceIcon, Save, Photo, useDesk } from './common'
import { Button, Switch } from './controls'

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
  return (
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
            {teaser(excerpt || s.title, post ? 840 : 560)}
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
      const index = elements.findIndex((el) => el.getBoundingClientRect().bottom > line)
      const bottom = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 3
      setCurrent(index < 0 || bottom ? elements.length : index + 1)
    }
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    check()
    pane.addEventListener('scroll', scroll, { passive: true })
    return () => {
      pane.removeEventListener('scroll', scroll)
      cancelAnimationFrame(frame)
    }
  }, [cards])
  useEffect(() => {
    const toc = document.querySelector<HTMLElement>('.paper-toc')
    const row = toc?.querySelector<HTMLElement>('[aria-current]')
    if (!toc || !row || getComputedStyle(toc).position !== 'sticky') return
    const nav = toc.getBoundingClientRect(),
      box = row.getBoundingClientRect()
    if (box.bottom > nav.bottom || box.top < nav.top + 48)
      toc.scrollTop += box.top - nav.top - nav.height * 0.36
  }, [current])
  return current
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
  const { prefs, data, run, go, update, read, sync, reload } = useDesk()
  const has = paper.cards.length > 0
  const ready = prefs.aiProvider === 'codex' && !!prefs.codexModel
  const current = useSection(paper.cards)
  const jump = (n: number) => {
    const target = document.getElementById('daily-' + n)
    if (!target) return
    target.focus({ preventScroll: true })
    target.scrollIntoView({
      block: 'start',
      behavior: prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'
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
      <section className="paper-cover">
        <div className="paper-folio">
          <b>巡星 AI 早报</b> <span>NO. {issueNumber(paper.at)}</span>
        </div>
        <h2>{paper.focus[0]?.title || '今日早报'}</h2>
        <div className="paper-date">
          {dateLabel(paper.at, true)}
          <i /> {paper.cards.length} 条消息
          <i />
          {paper.groups.length} 个板块
        </div>
      </section>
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
        <Empty title="暂时没有可展示的报道" desc="刷新来源，或检查已启用的订阅与筛选条件。" />
      ) : (
        <div className="paper-layout">
          <nav className="paper-toc" aria-label="早报目录">
            <header>
              <List size={17} />
              今日目录
              <span>
                {two(current)} / {two(paper.cards.length)}
              </span>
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
                      {c.supplement && <span>本地补充</span>}
                      {c.story.xReply && <span>本人回复</span>}
                      <Save s={c.story} />
                    </div>
                    <h4>{c.title}</h4>
                    <p>
                      <Text card={c} />
                    </p>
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
        启用后，巡星在运行时按早报时间每天整理一次。所选 Codex
        模型会收到候选标题、来源、原文摘录和回复上文，计入用量。手动重新整理会额外调用一次。
      </small>
    </>
  )
}
