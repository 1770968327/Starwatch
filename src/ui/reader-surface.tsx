import { useState, useRef, useLayoutEffect, type ReactNode } from 'react'
import { Dialog as Primitive } from 'radix-ui'
import { Maximize, Minus, Plus, RotateCw, X, ZoomIn } from 'lucide-react'
import { Dialog, DialogPortal, DialogTitle, DialogTrigger, DialogClose } from './components/ui/dialog'
import { Button } from './components/ui/button'
import { motion, useMotionValue } from 'motion/react'
import { useDesk } from './common'
import { restoreFocus } from './controls'

export function ReaderSurface({
  open,
  close,
  children
}: {
  open: boolean
  close: () => void
  children: ReactNode
}) {
  const previous = useRef<HTMLElement | null>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogPortal>
        <Primitive.Content
          className="reading-layer fixed inset-0 z-40 outline-none bg-background"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            const active = document.activeElement
            previous.current = active?.closest('.search-panel')
              ? document.querySelector<HTMLElement>('.search-trigger')
              : active instanceof HTMLElement
                ? active
                : null
            e.preventDefault()
            document.querySelector<HTMLElement>('.reader-scroll')?.focus({ preventScroll: true })
          }}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            restoreFocus(e, previous.current)
            previous.current = null
          }}
        >
          <DialogTitle className="sr-only">文章阅读</DialogTitle>
          {children}
        </Primitive.Content>
      </DialogPortal>
    </Dialog>
  )
}

export function FigureViewer({
  src,
  alt,
  zoom,
  setZoom
}: {
  src: string
  alt: string
  zoom: boolean
  setZoom: (v: boolean) => void
}) {
  return (
    <Dialog open={zoom} onOpenChange={setZoom}>
      <DialogTrigger asChild>
        <button className="figure-button group" aria-label="放大查看图片">
          <img src={src} alt={alt} loading="lazy" />
          <span className="figure-cover">
            <ZoomIn size={15} />
            放大查看
          </span>
        </button>
      </DialogTrigger>
      <DialogPortal>
        <PhotoPreview src={src} alt={alt} close={() => setZoom(false)} />
      </DialogPortal>
    </Dialog>
  )
}

// Zoom, rotation and pan belong to one opening of a picture. Closing the
// portal (including via Esc) disposes its motion values and observers.
function PhotoPreview({ src, alt, close }: { src: string; alt: string; close: () => void }) {
  const { animated } = useDesk()
  const [scale, setScale] = useState(1)
  const [turn, setTurn] = useState(0)
  const change = (delta: number) => setScale((v) => Math.max(0.5, Math.min(4, v + delta)))
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const image = useRef<HTMLImageElement>(null)
  const [bounds, setBounds] = useState({ left: 0, right: 0, top: 0, bottom: 0 })
  useLayoutEffect(() => {
    const el = image.current
    if (!el) return
    const measure = () => {
      const wide = turn % 2 ? el.clientHeight : el.clientWidth
      const high = turn % 2 ? el.clientWidth : el.clientHeight
      const right = Math.max(0, (wide * scale - innerWidth + 32) / 2)
      const bottom = Math.max(0, (high * scale - innerHeight + 144) / 2)
      x.set(Math.max(-right, Math.min(right, x.get())))
      y.set(Math.max(-bottom, Math.min(bottom, y.get())))
      setBounds({ left: -right, right, top: -bottom, bottom })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [scale, turn, x, y])
  const reset = () => {
    x.set(0)
    y.set(0)
    setScale(1)
    setTurn(0)
  }
  return (
    <Primitive.Content
      aria-describedby={undefined}
      className="article-photo-popup fixed inset-0 z-50 flex items-center justify-center overflow-hidden outline-none"
      onWheel={(e) => {
        if (e.deltaY) change(e.deltaY < 0 ? 0.25 : -0.25)
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return
        if (e.key === '+' || e.key === '=') change(0.25)
        else if (e.key === '-') change(-0.25)
        else if (e.key === '0') reset()
        else if (e.key.toLowerCase() === 'r') setTurn((v) => v + 1)
        else if (e.key === 'ArrowLeft') x.set(Math.min(bounds.right, x.get() + 60))
        else if (e.key === 'ArrowRight') x.set(Math.max(bounds.left, x.get() - 60))
        else if (e.key === 'ArrowDown') y.set(Math.max(bounds.top, y.get() - 60))
        else if (e.key === 'ArrowUp') y.set(Math.min(bounds.bottom, y.get() + 60))
        else return
        e.preventDefault()
      }}
      onClick={(e) => {
        if (e.currentTarget === e.target) close()
      }}
    >
      <DialogTitle className="sr-only">查看图片</DialogTitle>
      <motion.img
        ref={image}
        initial={false}
        style={{ x, y }}
        data-rotated={!!(turn % 2)}
        className={bounds.right || bounds.bottom ? 'can-pan' : 'can-zoom'}
        drag={!!(bounds.right || bounds.bottom)}
        dragConstraints={bounds}
        dragElastic={0}
        dragMomentum={false}
        animate={{ scale, rotate: turn * 90 }}
        transition={animated ? { type: 'spring', stiffness: 430, damping: 37 } : { duration: 0 }}
        src={src}
        alt={alt}
        onDoubleClick={() => (scale === 1 ? setScale(2) : reset())}
      />
      <div className="photo-toolbar" role="group" aria-label="图片工具">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="缩小"
          title="缩小 (−)"
          onClick={() => change(-0.25)}
          disabled={scale <= 0.5}
        >
          <Minus />
        </Button>
        <span className="w-14 text-center tabular-nums text-[13px]" role="status">
          {Math.round(scale * 100)}%
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="放大"
          title="放大 (+)"
          onClick={() => change(0.25)}
          disabled={scale >= 4}
        >
          <Plus />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="顺时针旋转"
          title="顺时针旋转 (R)"
          onClick={() => setTurn((v) => v + 1)}
        >
          <RotateCw />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="重置视图" title="重置视图 (0)" onClick={reset}>
          <Maximize />
        </Button>
      </div>
      <DialogClose asChild>
        <Button
          className="absolute right-5 top-5 bg-black/50 text-white"
          aria-label="关闭大图"
          title="关闭大图 (Esc)"
          variant="ghost"
          size="icon"
        >
          <X />
        </Button>
      </DialogClose>
    </Primitive.Content>
  )
}
