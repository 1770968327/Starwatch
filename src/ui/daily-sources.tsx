import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AtSign, ChartNoAxesColumn, ChevronDown, Globe2, MessagesSquare, Newspaper } from 'lucide-react'
import { allocate, lane, lanes } from '../shared/mix'
import { xIndex } from '../shared/official'
import { two, type Card } from '../shared/daily'
import { Button } from './components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover'
import { ease, SourceIcon, useDesk } from './common'

const groupIcons = [AtSign, Globe2, Newspaper, MessagesSquare]
const leave = [0.4, 0, 0.85, 0.45] as const

function switchStory(e: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
  const items = Array.from(e.currentTarget.querySelectorAll('button'))
  const at = items.findIndex((item) => item === document.activeElement)
  const next =
    e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : at + (e.key === 'ArrowDown' ? 1 : -1)
  e.preventDefault()
  items[(next + items.length) % items.length]?.focus()
}

type Jump = (n: number) => void
function SourceButton({ entries, jump }: { entries: Card[]; jump: Jump }) {
  const [open, setOpen] = useState(false)
  const { source, sourceName } = entries[0].story
  const identity = xIndex.get(source)
  const social = source.startsWith('x-')
  const handle = social ? '@' + (identity?.handle || sourceName.match(/@(\w+)$/)?.[1] || source.slice(2)) : ''
  const siteLabel = source === 'mcp' ? 'MCP' : sourceName.replace(/ 更新日志$/, '')
  const label = identity?.name || (social ? sourceName.replace(/\s*@\w+$/, '') || handle : siteLabel)
  const multiple = entries.length > 1
  const button = (
    <button
      type="button"
      className="mix-source"
      aria-label={sourceName + '，' + entries.length + ' 条，' + (multiple ? '选择报道' : '跳到报道')}
      title={sourceName + ' · ' + (multiple ? '选择报道' : entries[0].title)}
      onClick={multiple ? undefined : () => jump(entries[0].no)}
    >
      {!social && <SourceIcon id={source} name={sourceName} size={17} />}
      <span>
        <b>{label}</b>
        {handle && <small>{handle}</small>}
      </span>
      <span className="mix-count">
        {entries.length} 条{multiple && <ChevronDown size={13} aria-hidden="true" />}
      </span>
    </button>
  )
  if (!multiple) return button
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={14}
        sideOffset={6}
        className="mix-stories"
        onKeyDown={switchStory}
        aria-label={sourceName + ' 的报道'}
        onCloseAutoFocus={(e) => {
          if (document.activeElement?.classList.contains('paper-entry')) e.preventDefault()
        }}
      >
        <p>
          {sourceName} · {entries.length} 条
        </p>
        {entries.map((c) => (
          <button
            type="button"
            key={c.id}
            onClick={() => {
              setOpen(false)
              jump(c.no)
            }}
          >
            <span>{two(c.no)}</span>
            {c.title}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
export function Breakdown({ cards, jump }: { cards: Card[]; jump: Jump }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const { animated } = useDesk()
  const enter = 0.26
  const exit = 0.17
  const sources = new Set(cards.map((c) => c.story.source))
  const groups = lanes.map((config, i) => {
    const items = cards.filter((c) => lane(c.story, c.evidence === '未经证实') === i)
    const bucket = new Map<string, Card[]>()
    for (const card of items) {
      const id = card.story.source
      const rows = bucket.get(id)
      if (rows) rows.push(card)
      else bucket.set(id, [card])
    }
    return {
      ...config,
      count: items.length,
      entries: [...bucket.values()].sort((a, b) => b.length - a.length)
    }
  })
  const tenths = allocate(
    groups.map((g) => g.count),
    1000
  )
  const sections = groups.map((g, i) => {
    const Icon = groupIcons[i]
    return (
      <section className="mix-section" key={g.label} aria-label={g.label}>
        <header>
          <span className="inline-flex items-center gap-2">
            <Icon size={15} aria-hidden="true" />
            {g.label}
          </span>
          <strong>
            {g.count} 条 · {tenths[i] / 10}%
          </strong>
          <small>目标 {g.percent}%</small>
        </header>
        <div className="mix-meter" aria-hidden>
          <div style={{ width: tenths[i] / 10 + '%' }} />
          <i style={{ left: g.percent + '%' }} />
        </div>
        {g.count ? (
          <div className="mix-buttons">
            {g.entries.map((entries) => (
              <SourceButton key={entries[0].story.source} entries={entries} jump={jump} />
            ))}
          </div>
        ) : (
          <p>本期暂无入选</p>
        )}
      </section>
    )
  })
  const content = (
    <>
      {sections[0]}
      <div className="mix-rest">{sections.slice(1)}</div>
      <small>点击来源定位报道，多条时可选择标题。每条只计算一次，未证实的消息单列。</small>
    </>
  )
  return (
    <div
      className="paper-mix"
      onKeyDown={(e) => {
        // Let the portalled story list handle its own Escape first.
        if (e.key !== 'Escape' || !open || e.defaultPrevented || !e.currentTarget.contains(e.target as Node))
          return
        e.preventDefault()
        setOpen(false)
        trigger.current?.focus({ preventScroll: true })
      }}
    >
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        className="mix-trigger"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <ChartNoAxesColumn size={15} aria-hidden="true" />
        本期来源 <b>{sources.size}</b>
        <motion.span
          aria-hidden="true"
          className="inline-flex"
          initial={false}
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: animated ? 0.18 : 0, ease }}
        >
          <ChevronDown size={14} />
        </motion.span>
      </Button>
      <section className="mix-space" id={id} aria-label="本期来源" aria-hidden={!open} inert={!open}>
        {!animated ? (
          open && <div className="mix-list">{content}</div>
        ) : (
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                className="mix-reveal grid"
                initial={{ gridTemplateRows: '0fr' }}
                animate={{ gridTemplateRows: '1fr' }}
                transition={{ duration: enter, ease }}
                exit={{ gridTemplateRows: '0fr', transition: { duration: exit, ease: leave } }}
              >
                <div className="min-h-0 overflow-hidden">
                  <motion.div
                    className="mix-list"
                    initial={{ opacity: 0, y: -6, rotateX: -9, transformPerspective: 1100 }}
                    animate={{ opacity: 1, y: 0, rotateX: 0, transformPerspective: 1100 }}
                    transition={{ duration: enter * 0.84, ease }}
                    exit={{ opacity: 0, y: -4, rotateX: -6, transition: { duration: exit, ease: leave } }}
                  >
                    {content}
                  </motion.div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </section>
    </div>
  )
}
