import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { Appearance } from '../shared/model'

import { appearanceKey, rememberChoice } from './appearance'

// A selection mark only needs two control bounds, once per change. Avoid
// mounting a layout projection tree for each tab bar on every navigation.
export function useMarker<T extends HTMLElement = HTMLSpanElement>(value: string, enabled: boolean) {
  const ref = useRef<T>(null)
  const previous = useRef<HTMLElement | null>(null)
  const pending = useRef<{ target: HTMLElement; offset: number } | null>(null)
  // The sidebar has equal-width buttons. Read the outgoing mark's live position
  // before the click swaps the entire page, including during a rapid reversal.
  const capture = (target: HTMLElement) => {
    const mark = ref.current
    if (!enabled || !mark || mark.parentElement === target) return
    pending.current = {
      target,
      offset: mark.getBoundingClientRect().top - target.getBoundingClientRect().top
    }
  }
  useLayoutEffect(() => {
    const mark = ref.current
    const from = previous.current
    const target = mark?.parentElement ?? null
    previous.current = target
    const hint = pending.current
    pending.current = null
    if (!enabled || !mark || !target || !from?.isConnected || from === target || document.hidden) return
    let transform: string
    if (hint?.target === target) {
      transform = 'translateY(' + hint.offset + 'px)'
    } else {
      const a = from.getBoundingClientRect()
      const b = target.getBoundingClientRect()
      if (!a.width || !b.width) return
      const x = a.left - b.left + (a.width - b.width) / 2
      transform = 'translate(' + x + 'px,' + (a.top - b.top) + 'px) scaleX(' + a.width / b.width + ')'
    }
    const motion = mark.animate([{ transform }, { transform: 'none' }], {
      duration: 255,
      easing: 'cubic-bezier(.2,.84,.29,1.05)'
    })
    return () => motion.cancel()
  }, [value, enabled])
  return { ref, capture }
}

// Keep the visual edit separate from the snapshot used to rank the feed.
// Apply the latest click immediately, serialize writes, and roll back to the
// last confirmed palette if a write fails.
export function useDisplaySettings(initial: Appearance) {
  const [saved, setSaved] = useState<Appearance>({ theme: initial.theme, motion: initial.motion })
  const [draft, setDraft] = useState<Partial<Appearance>>()
  const revision = useRef(0)
  const queue = useRef(Promise.resolve())
  const receive = useCallback(({ theme, motion }: Appearance) => {
    revision.current++
    setSaved({ theme, motion })
  }, [])
  const write = useCallback((prefs: Partial<Appearance>) => {
    setDraft((current) => ({ ...current, ...prefs }))
    const request = queue.current.then(async () => {
      await window.tide.configure({ prefs })
      revision.current++
      setSaved((current) => ({ ...current, ...prefs }))
    })
    const settled = request.catch(() => {})
    queue.current = settled
    return request.finally(() => {
      if (queue.current === settled) setDraft(undefined)
    })
  }, [])
  return { appearance: draft ? { ...saved, ...draft } : saved, write, receive, revision }
}

export function useAppearance(dark: boolean, enabled: boolean, ready: boolean) {
  const painted = useRef(false)
  const mirror = useRef<ViewTransition | null>(null)
  useLayoutEffect(() => {
    const root = document.documentElement
    const theme = dark ? 'dark' : 'light'
    const motion = enabled ? 'yes' : 'no'
    let frame = 0
    const apply = () => {
      if (root.dataset.theme === theme) return
      // Suppress per-button color transitions while taking the new snapshot.
      // This keeps foreground and background from changing on different frames.
      root.dataset.recolor = ''
      root.dataset.theme = theme
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          delete root.dataset.recolor
        })
      })
    }
    const animate =
      ready &&
      painted.current &&
      enabled &&
      root.dataset.theme !== theme &&
      !document.hidden &&
      typeof document.startViewTransition === 'function'
    painted.current = ready
    root.dataset.motion = motion
    if (!enabled) document.querySelectorAll('.bookmark-burst').forEach((el) => el.remove())
    if (ready) rememberChoice(appearanceKey, theme + '-' + motion)
    const release = () => {
      cancelAnimationFrame(frame)
      delete root.dataset.recolor
    }
    if (!animate) {
      apply()
      return release
    }
    // Capture just the old and new CSS palettes. Never wait for IPC inside the
    // view transition or let an interrupted transition apply a stale palette.
    let effect: ViewTransition
    try {
      effect = document.startViewTransition(() => {
        if (mirror.current === effect) apply()
      })
    } catch {
      // WebView2 can expose the API while the document cannot be captured.
      apply()
      return release
    }
    mirror.current = effect
    void effect.ready.catch(() => {
      if (mirror.current === effect) apply()
    })
    void effect.finished.then(() => {
      if (mirror.current === effect) mirror.current = null
    })
    return () => {
      release()
      mirror.current = null
      effect.skipTransition()
    }
  }, [dark, enabled, ready])
}

// Use the original position even when removing a bookmark also removes its row.
// No particle nodes exist until the database accepts the change.
export function bookmarkBurst(anchor: HTMLElement | undefined, adding: boolean) {
  const idle = () => {}
  if (!anchor || document.documentElement.dataset.motion !== 'yes' || document.hidden) return idle
  const rect = anchor.getBoundingClientRect()
  if (!rect.width || !rect.height) return idle
  const surface = anchor.closest('[role="dialog"], .frame')
  const viewport = anchor.closest('#news-body, .reader-scroll, .dialog-body')
  const top = viewport?.scrollTop
  const stamp = performance.now()
  return () => {
    if (
      document.hidden ||
      (surface &&
        (!surface.isConnected || surface.closest('[inert], [aria-hidden="true"], [data-state="closed"]'))) ||
      viewport?.scrollTop !== top ||
      document.documentElement.dataset.motion !== 'yes' ||
      performance.now() - stamp > 800
    )
      return
    const group = document.createElement('span')
    group.className = 'bookmark-burst'
    group.dataset.mode = adding ? 'save' : 'remove'
    group.setAttribute('aria-hidden', 'true')
    group.style.left = rect.left + rect.width / 2 + 'px'
    group.style.top = rect.top + rect.height / 2 + 'px'
    for (let i = 0; i < 12; i++) {
      const bit = document.createElement('i')
      const angle = (i * Math.PI) / 6 + 0.25
      const radius = 19 + (i % 3) * 5
      const x = adding ? Math.sin(angle) * radius : ((i % 4) - 1.5) * 10
      const y = adding ? Math.cos(angle) * radius : -13 - (i % 5) * 5
      bit.style.setProperty('--x', x.toFixed(1) + 'px')
      bit.style.setProperty('--y', y.toFixed(1) + 'px')
      bit.style.setProperty('--delay', (i % 4) * 16 + 'ms')
      group.append(bit)
    }
    document.body.append(group)
    window.setTimeout(() => group.remove(), 550)
  }
}
