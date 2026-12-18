import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { CalendarClock, ImageDown, Send } from 'lucide-react'
import {
  clip,
  clock,
  dateKey,
  dateLabel,
  digest,
  summaryOf,
  titleOf,
  type Digest,
  type Edition
} from '../shared/model'
import { issueNumber, paperFrom } from '../shared/daily'
import { Empty, ExportButton, Header, Info, Save, useDesk, usePageState, useReducedMotion } from './common'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs'
import { Button } from './controls'
import { Daily } from './daily'
import { exportPaper } from './long-image'

const slide = { duration: 0.31, ease: [0.32, 0.76, 0.23, 1] as const }

function EditionPanel({ type, children }: { type: Edition; children: ReactNode }) {
  const active = useIsPresent()
  // Keep the outgoing panel in the same row until it slides out, without giving it focus or scroll height.
  const edge = type === 'weekly' ? 'translateX(102%)' : 'translateX(-102%)'
  return (
    <TabsContent value={type} asChild forceMount>
      <motion.div
        className="edition-page"
        inert={!active}
        aria-hidden={!active}
        initial={{ transform: edge }}
        animate={{ transform: 'translateX(0%)' }}
        exit={{ transform: edge }}
        transition={slide}
      >
        {children}
      </motion.div>
    </TabsContent>
  )
}

export function Brief() {
  const { items, now, prefs, data, notify, run, share, go } = useDesk()
  const [type, setType] = usePageState<Edition>('edition', 'morning')
  const [progress, setProgress] = useState('')
  const [generating, setGenerating] = useState(false)
  const reduce = useReducedMotion()
  const animated = prefs.motion && !reduce
  const { paper, week } = useMemo(
    () =>
      type === 'morning'
        ? {
            paper: paperFrom(
              data.daily,
              items,
              now,
              prefs,
              new Set(data.sources.filter((s) => s.group === 'official').map((s) => s.id))
            )
          }
        : { week: digest('weekly', items, now, prefs) },
    [type, items, data.daily, now, prefs, data.sources]
  )
  const busy = generating || !!data.dailyBusy
  const has = !!(paper?.cards.length || week?.items.length)
  const save = async () => {
    if (!paper || !has || progress) return
    setProgress('排版中')
    try {
      await run(async () => {
        const result = await exportPaper(paper, prefs.images, setProgress)
        setProgress('保存中')
        if (await window.tide.saveLongImage(result, issueNumber(paper.at))) notify('已保存整期 PNG 长图')
      })
    } finally {
      setProgress('')
    }
  }

  const tabs = (
    <TabsList
      aria-label="简报周期"
      className="edition-tabs relative isolate grid grid-cols-2 gap-0"
      onPointerDownCapture={(e) => {
        e.currentTarget.dataset.pointer = 'true'
      }}
      onKeyDownCapture={(e) => {
        delete e.currentTarget.dataset.pointer
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) delete e.currentTarget.dataset.pointer
      }}
    >
      <motion.span
        className="edition-slider"
        aria-hidden="true"
        initial={false}
        animate={{ transform: week ? 'translateX(100%)' : 'translateX(0%)' }}
        transition={animated ? slide : { duration: 0 }}
      />
      <TabsTrigger value="morning">每日早报</TabsTrigger>
      <TabsTrigger value="weekly">每周回顾</TabsTrigger>
    </TabsList>
  )
  const body = paper ? (
    <Daily paper={paper} exporting={!!progress} busy={busy} setGenerating={setGenerating} />
  ) : (
    <Weekly brief={week} />
  )
  return (
    <Tabs
      className="daily-paper"
      id="daily-0"
      tabIndex={-1}
      value={type}
      onValueChange={(value) => setType(value as Edition)}
    >
      <Header title="新闻简报" sub={tabs}>
        {has && <ExportButton type={type} />}
        <Button
          icon={<Send size={15} />}
          disabled={!has || (!!paper && busy)}
          onClick={() =>
            share({ kind: type, label: paper ? '巡星 AI 早报 · ' + dateLabel(paper.at) : week.headline })
          }
        >
          发送到手机
        </Button>
        {paper ? (
          <Button
            variant="default"
            icon={<ImageDown size={16} />}
            disabled={!has || busy}
            loading={!!progress}
            onClick={() => void save()}
          >
            {progress || '导出长图'}
          </Button>
        ) : (
          <Button icon={<CalendarClock size={16} />} onClick={() => go('settings', 'notify')}>
            推送设置
          </Button>
        )}
      </Header>
      <div className="edition-stage">
        {animated ? (
          <AnimatePresence initial={false}>
            <EditionPanel key={type} type={type}>
              {body}
            </EditionPanel>
          </AnimatePresence>
        ) : (
          <TabsContent className="edition-page" key={type} value={type}>
            {body}
          </TabsContent>
        )}
      </div>
    </Tabs>
  )
}

function Weekly({ brief }: { brief: Digest }) {
  const { now, data, read } = useDesk()
  const updated = data.lastSync || data.offlineSeed
  const stamp = updated
    ? (dateKey(updated) !== dateKey(now) ? dateLabel(updated) + ' ' : '') + clock(updated)
    : ''
  return (
    <>
      <div className="brief-cover week">
        <div>
          <span>
            {dateLabel(now, true)}
            {stamp ? ' · ' + (data.lastSync ? '更新于 ' : '本地索引 ') + stamp : ''}
          </span>
          <h2>一周回顾</h2>
          <p>过去 7 天 · {brief.items.length} 条精选报道</p>
        </div>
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
      {!brief.items.length && <Empty title="这个时段还没有报道" desc="试试每日早报，或刷新订阅源。" />}
    </>
  )
}
