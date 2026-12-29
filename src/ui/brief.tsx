import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { CalendarClock, ImageDown, Send } from 'lucide-react'
import {
  clip,
  clock,
  dateKey,
  dateLabel,
  summaryOf,
  teaser,
  titleOf,
  type Digest,
  type Edition
} from '../shared/model'
import { issueNumber } from '../shared/daily'
import { EmptyFeed, ExportButton, Header, Info, Save, useDesk, usePageState } from './common'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs'
import { Button } from './controls'
import { Daily, IssueCover } from './daily'
import { exportPaper } from './long-image'

const slide = { duration: 0.28, ease: [0.24, 0.8, 0.22, 1] as const }

function EditionPanel({ type, children }: { type: Edition; children: ReactNode }) {
  const active = useIsPresent()
  // Only the cover folds in 3D. Long reports keep a short, flat transition.
  const edge = type === 'weekly' ? 24 : -24
  return (
    <TabsContent value={type} asChild forceMount tabIndex={-1}>
      <motion.div
        className="edition-page"
        data-edition={type}
        inert={!active}
        aria-hidden={!active}
        initial={{ opacity: 0, x: edge }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: edge, transition: { duration: 0.2, ease: 'easeOut' } }}
        transition={slide}
      >
        {children}
      </motion.div>
    </TabsContent>
  )
}

export function Brief() {
  const { editions, prefs, animated, data, notify, run, share, go } = useDesk()
  const [type, setType] = usePageState<Edition>('edition', 'morning')
  const [progress, setProgress] = useState('')
  const [generating, setGenerating] = useState(false)
  const paper = type === 'morning' ? editions.morning() : undefined
  const busy = generating || !!data.dailyBusy
  const has = paper ? !!paper.cards.length : !!editions.weekly().items.length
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
        animate={{ transform: paper ? 'translateX(0%)' : 'translateX(100%)' }}
        transition={animated ? slide : { duration: 0 }}
      />
      <TabsTrigger value="morning">每日早报</TabsTrigger>
      <TabsTrigger value="weekly">每周回顾</TabsTrigger>
    </TabsList>
  )
  const body = paper ? (
    <Daily paper={paper} exporting={!!progress} busy={busy} setGenerating={setGenerating} />
  ) : (
    <Weekly brief={editions.weekly()} />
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
            share({
              kind: type,
              label: paper ? '速览 AI 早报 · ' + dateLabel(paper.at) : editions.weekly().headline
            })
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
          <TabsContent className="edition-page" key={type} value={type} tabIndex={-1}>
            {body}
          </TabsContent>
        )}
      </div>
    </Tabs>
  )
}

function Weekly({ brief }: { brief: Digest }) {
  const { now, data, read } = useDesk()
  const lead = brief.items[0]
  const updated = data.lastSync || data.offlineSeed
  const stamp = updated
    ? (dateKey(updated) !== dateKey(now) ? dateLabel(updated) + ' ' : '') + clock(updated)
    : ''
  return (
    <>
      <IssueCover
        weekly
        label={dateLabel(brief.start) + ' — ' + dateLabel(brief.end)}
        title={lead ? teaser(titleOf(lead), 64) : '过去 7 天'}
        details={[
          brief.items.length + ' 条精选报道',
          ...(stamp ? [(data.lastSync ? '更新于 ' : '本地索引 ') + stamp] : [])
        ]}
        open={lead ? () => read(lead, brief.items) : undefined}
      />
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
      {!brief.items.length && <EmptyFeed title="这个时段还没有报道" />}
    </>
  )
}
