import { useEffect, useRef, useState } from 'react'
import { Check, CircleAlert, RefreshCw } from 'lucide-react'
import { productName, productSubtitle } from '../../package.json'
import type { Progress } from '../shared/model'
import { Tooltip } from './controls'

// The filter is confined to a tiny symbol. Its parent stops compositing when
// the three drops meet, leaving the original app icon as the resting state.
export function BlinkMark({ animated }: { animated: boolean }) {
  const [settled, setSettled] = useState(!animated)
  useEffect(() => {
    if (!animated) setSettled(true)
  }, [animated])
  return (
    <span className="blink-mark" aria-hidden="true">
      {animated && !settled && (
        <svg className="ink-drops" width="60" height="60" viewBox="-30 -30 60 60">
          <defs>
            <filter
              id="blink-ink"
              x="-50%"
              y="-50%"
              width="200%"
              height="200%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur stdDeviation="2.25" />
              <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7" />
            </filter>
          </defs>
          <g filter="url(#blink-ink)">
            <circle r="10" fill="var(--action)" />
            <circle r="7" fill="var(--aqua)" />
            <circle r="5" fill="var(--bright)" />
          </g>
        </svg>
      )}
      <img alt="" src="logo.png" width="34" height="34" onAnimationEnd={() => setSettled(true)} />
    </span>
  )
}

export function Launch({ animated }: { animated: boolean }) {
  return (
    <div className="boot launch" role="status" aria-label="正在打开速览">
      <BlinkMark animated={animated} />
      <div>
        {productName}
        <b>{productSubtitle}</b>
      </div>
    </div>
  )
}

type Phase = 'idle' | 'sync' | 'done' | 'warning'
export function SyncIsland({
  sync,
  failed,
  status,
  refresh
}: {
  sync?: Progress
  failed: boolean
  status: string
  refresh: () => void
}) {
  const last = useRef(sync)
  const [receipt, setReceipt] = useState<Progress>()
  useEffect(() => {
    const previous = last.current
    last.current = sync
    if (sync) {
      if (!previous) setReceipt(undefined)
      return
    }
    if (!previous?.total || previous.done !== previous.total) return
    setReceipt(previous)
    const timer = window.setTimeout(() => setReceipt(undefined), 1850)
    return () => window.clearTimeout(timer)
  }, [sync])
  const phase: Phase = sync ? 'sync' : receipt?.failed || failed ? 'warning' : receipt ? 'done' : 'idle'
  const message =
    sync || !receipt
      ? status
      : receipt.failed
        ? receipt.failed + ' 个未连接'
        : receipt.added
          ? '新增 ' + receipt.added + ' 条'
          : '已同步'
  const progress = sync?.total ? Math.min(1, sync.done / sync.total) : 0
  return (
    <Tooltip title={sync ? status : '立即刷新  Ctrl R'}>
      <button
        className="refresh sync-island"
        onClick={sync ? undefined : refresh}
        aria-disabled={!!sync}
        aria-label={sync ? status : '立即刷新'}
        aria-busy={!!sync}
        data-phase={phase}
      >
        <span key={phase} className="island-symbol" aria-hidden="true">
          {phase === 'sync' ? (
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" strokeWidth="2.5">
              <circle cx="10" cy="10" r="7.5" stroke="currentColor" opacity=".24" />
              <circle
                cx="10"
                cy="10"
                r="7.5"
                stroke="currentColor"
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={1 - progress}
                strokeLinecap="round"
                transform="rotate(-90 10 10)"
              />
            </svg>
          ) : phase === 'done' ? (
            <Check size={15} />
          ) : phase === 'warning' ? (
            <CircleAlert size={15} />
          ) : (
            <RefreshCw size={14} />
          )}
        </span>
        <span className="island-copy" aria-live={receipt && !sync ? 'polite' : 'off'}>
          {message}
        </span>
      </button>
    </Tooltip>
  )
}
