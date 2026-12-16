import { useState, useRef, type ReactNode } from 'react'
import { Dialog as Primitive } from 'radix-ui'
import { Maximize, Minus, Plus, RotateCw, X, ZoomIn } from 'lucide-react'
import { Dialog, DialogPortal, DialogTitle, DialogTrigger, DialogClose } from './components/ui/dialog'
import { Button } from './components/ui/button'
import { motion } from 'motion/react'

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
            previous.current = document.activeElement as HTMLElement | null
            e.preventDefault()
            document.querySelector<HTMLElement>('.reader-scroll')?.focus({ preventScroll: true })
          }}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            previous.current?.focus({ preventScroll: true })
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
  const [scale, setScale] = useState(1)
  const [turn, setTurn] = useState(0)
  const change = (delta: number) => setScale((v) => Math.max(0.5, Math.min(4, v + delta)))
  const reset = () => {
    setScale(1)
    setTurn(0)
  }
  return (
    <Dialog
      open={zoom}
      onOpenChange={(v) => {
        if (!v) reset()
        setZoom(v)
      }}
    >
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
        <Primitive.Content
          aria-describedby={undefined}
          className="article-photo-popup fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/90 backdrop-blur-md outline-none"
          onWheel={(e) => change(e.deltaY < 0 ? 0.25 : -0.25)}
          onClick={(e) => {
            if (e.currentTarget === e.target) {
              setZoom(false)
              reset()
            }
          }}
        >
          <DialogTitle className="sr-only">查看图片</DialogTitle>
          <motion.img
            key={scale === 1 && turn === 0 ? 'rest' : 'zoomed'}
            className="max-h-[82vh] max-w-[90vw] object-contain cursor-zoom-in"
            drag={scale > 1}
            dragMomentum={false}
            animate={{ scale, rotate: turn * 90 }}
            transition={{ type: 'spring', stiffness: 400, damping: 36 }}
            src={src}
            alt={alt}
            onDoubleClick={() => (scale === 1 ? setScale(2) : reset())}
          />
          <div className="absolute bottom-5 flex gap-1 items-center rounded-xl border border-white/15 bg-black/60 p-1.5 text-white">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="缩小"
              onClick={() => change(-0.25)}
              disabled={scale <= 0.5}
            >
              <Minus />
            </Button>
            <span className="w-14 text-center tabular-nums text-[13px]">{Math.round(scale * 100)}%</span>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="放大"
              onClick={() => change(0.25)}
              disabled={scale >= 4}
            >
              <Plus />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="顺时针旋转"
              onClick={() => setTurn((v) => v + 1)}
            >
              <RotateCw />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="重置视图" onClick={reset}>
              <Maximize />
            </Button>
          </div>
          <DialogClose asChild>
            <Button
              className="absolute right-5 top-5 bg-black/50 text-white"
              aria-label="关闭大图"
              variant="ghost"
              size="icon"
            >
              <X />
            </Button>
          </DialogClose>
        </Primitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
