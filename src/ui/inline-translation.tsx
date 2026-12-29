import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Languages, LoaderCircle } from 'lucide-react'
import { cachedExcerpt, canTranslate, queueExcerpt, translate, type Translation } from './excerpt-queue'

// Mounted only for English posts in the currently loaded X list. The parent
// keys this by the exact source, so an edited post cannot inherit a late result.
export function TranslatedPost({
  postId,
  text,
  saved,
  children
}: {
  postId: string
  text: string
  saved?: string
  children: (body: ReactNode, controls: ReactNode) => ReactNode
}) {
  const id = useId()
  const anchor = useRef<HTMLHeadingElement>(null)
  const [result, setResult] = useState<Translation | undefined>(() => cachedExcerpt(text))
  const [status, setStatus] = useState<'waiting' | 'busy' | 'error'>('waiting')
  const [original, showOriginal] = useState(false)
  const chinese = saved || result?.text
  const translated = !!chinese && !original
  const failed = status === 'error'
  useEffect(() => {
    if (chinese || failed || !anchor.current) return
    let live = true
    const cancel = queueExcerpt(anchor.current, {
      postId,
      text,
      start: () => {
        if (live) setStatus('busy')
      },
      finish: (value) => {
        if (!live) return
        if (value) setResult(value)
        else setStatus('error')
      }
    })
    return () => {
      live = false
      cancel()
    }
  }, [postId, text, chinese, failed])
  return children(
    <h3 ref={anchor} id={id} className="tweet-body" lang={translated ? 'zh-CN' : 'en'}>
      {translated ? chinese : text}
    </h3>,
    <div className="inline-translation post-translation">
      {chinese || failed ? (
        <button
          type="button"
          aria-controls={id}
          title="本地英译中，不消耗 Codex 额度"
          onClick={() => (chinese ? showOriginal(!original) : setStatus('waiting'))}
        >
          <Languages size={14} aria-hidden />
          {chinese ? (original ? '查看译文' : '查看原文') : '重试翻译'}
        </button>
      ) : (
        <span className="post-pending">
          {status === 'busy' ? <LoaderCircle className="spin" size={14} /> : <Languages size={14} />}
          {status === 'busy' ? '正在翻译…' : '等待翻译'}
        </span>
      )}
      {failed && !chinese && <span className="inline-error">暂未译出，已保留原文</span>}
      {translated && !saved && result?.partial && <span>部分内容保留原文</span>}
    </div>
  )
}

export function InlineTranslation({ text, postId }: { text: string; postId?: string }) {
  const id = useId()
  const [result, setResult] = useState<Translation>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  if (!canTranslate(text)) return null
  async function toggle() {
    if (busy) return
    if (result) return setOpen(!open)
    setBusy(true)
    setError('')
    try {
      setResult(await translate(text, postId))
      setOpen(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '本地翻译失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="inline-translation">
      <button
        type="button"
        onClick={toggle}
        aria-disabled={busy}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-busy={busy}
        title="本地英译中，不消耗 Codex 额度"
      >
        {busy ? <LoaderCircle className="spin" size={14} /> : <Languages size={14} />}
        {busy ? '翻译中…' : error ? '重试翻译' : open ? '收起译文' : result ? '查看译文' : '翻译'}
      </button>
      <span role="status" className={error ? 'inline-error' : undefined}>
        {error || (open ? (result?.partial ? '部分内容保留原文' : '本地翻译') : '')}
      </span>
      {open && result && (
        <div id={id} className="inline-result" lang="zh-CN">
          {result.text}
        </div>
      )}
    </div>
  )
}
