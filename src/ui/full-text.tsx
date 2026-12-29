import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Languages, LoaderCircle, Pause, Play } from 'lucide-react'
import { Tooltip } from './controls'
import type { Article, FullTranslation, SummaryProvider } from '../shared/model'
import { cx, errText, useDesk } from './common'

export type ReadMode = 'zh' | 'both' | 'original'
type State = { id: string; value: FullTranslation }
const names = { local: '本地', api: 'API', codex: 'Codex' }
export function useFullText(id: string | undefined, article: Article | undefined, canUseCloud: boolean) {
  const { prefs } = useDesk()
  const revision = article?.full?.revision
  const [state, setState] = useState<State>()
  const [mode, setMode] = useState<ReadMode>('zh')
  const [running, run] = useState<SummaryProvider>()
  const [problem, warn] = useState('')
  const serial = useRef(0)
  const active = useRef('')
  const prior = state?.id === id && state?.value.revision === revision ? state?.value : article?.full
  const preferred: SummaryProvider = canUseCloud ? prefs.aiProvider : 'local'
  const value = prior
  const visible = !!value?.total
  const started = !!(value?.done || running)
  const show = started && mode !== 'original'
  const texts = show ? value?.texts : undefined
  const title = show ? value?.title : undefined
  const complete = !!value?.total && value.done === value.total
  const hasBar = visible && (started || !!problem)
  const partial = !!article && ['partial', 'abstract', 'issue'].includes(article.kind)
  const feed = article?.kind === 'feed'
  const action = partial
    ? '翻译可读部分'
    : feed
      ? '翻译订阅内容'
      : article?.kind === 'post'
        ? '翻译帖文'
        : '翻译全文'
  const label = preferred === 'local' ? action : '用 ' + names[preferred] + ' ' + action
  const selected = preferred === 'codex' ? prefs.codexModel : preferred === 'api' ? prefs.aiModel : 'OPUS-MT'
  const changeLabel = (kind: SummaryProvider) =>
    kind === 'local' ? '改用离线翻译' : '改用 ' + names[kind] + ' 翻译'
  const source = running || value?.provider || preferred
  const canSwitch = value?.provider !== preferred || value?.model !== selected
  const remaining = !!value && value.done < value.total
  const resume: SummaryProvider = value?.provider === 'local' ? 'local' : preferred
  const readingAnchor = useRef<{ block: number; top: number } | null>(null)
  function switchTo(next: ReadMode) {
    const bar = document.querySelector('.full-bar')
    const y = bar?.getBoundingClientRect().bottom || 0
    const prose = document.querySelector('.article-prose')
    if (prose && prose.getBoundingClientRect().top < y) {
      const blocks = prose.children
      let left = 0,
        right = blocks.length
      while (left < right) {
        const mid = (left + right) >>> 1
        if (blocks[mid].getBoundingClientRect().bottom > y) right = mid
        else left = mid + 1
      }
      if (left < blocks.length)
        readingAnchor.current = { block: left, top: blocks[left].getBoundingClientRect().top }
    }
    setMode(next)
  }
  useLayoutEffect(() => {
    const item = readingAnchor.current
    if (!item) return
    readingAnchor.current = null
    const prose = document.querySelector('.article-prose')
    const scroll = document.querySelector('.reader-scroll')
    const target = prose?.children[item.block]
    if (target && scroll) scroll.scrollTop += target.getBoundingClientRect().top - item.top
  }, [mode])
  function stop() {
    serial.current++
    const activeId = active.current
    active.current = ''
    if (activeId) void window.tide.pauseBody(activeId).catch(() => {})
  }
  useEffect(() => {
    setState(undefined)
    setMode('zh')
    warn('')
    run(undefined)
    return stop
  }, [id, revision])
  function pause() {
    stop()
    run(undefined)
    warn('翻译已暂停，已译内容保存在本机。')
  }
  async function start(provider: SummaryProvider) {
    if (!id || !revision || active.current) return
    const job = ++serial.current
    active.current = id
    warn('')
    setMode('zh')
    run(provider)
    let done = -1
    try {
      while (job === serial.current) {
        const next = await window.tide.translateBody(id, revision, provider, done >= 0)
        if (job !== serial.current) return
        if (next.revision !== revision || next.done <= done) throw Error('翻译进度没有变化，请稍后继续。')
        done = next.done
        setState({ id, value: next })
        if (next.done >= next.total) break
      }
    } catch (e) {
      if (job === serial.current) warn(errText(e))
    } finally {
      if (job === serial.current) {
        active.current = ''
        run(undefined)
      }
    }
  }
  const cost =
    preferred === 'local'
      ? '在本机分段翻译英文，保留代码和数字。'
      : '把当前文章的可读文字分批发给 ' + names[preferred] + ' · ' + selected + '，可能消耗额度或产生费用。'
  const percentage = value?.total ? Math.floor((value.done * 100) / value.total) : 0
  const summary = value?.issue ? '部分保留原文' : partial ? '可读部分已翻译' : '已翻译'
  const progress = running ? '正在翻译' : complete ? summary : '已暂停'
  const trigger = (provider: SummaryProvider, text: string, primary = false) => (
    <Tooltip title={provider === 'local' ? '仅使用本机的英译中模型，不发送正文。' : cost}>
      <button
        type="button"
        className={cx('body-action', primary && 'primary')}
        disabled={!!running}
        onClick={() => void start(provider)}
      >
        {primary && <Languages size={15} />}
        {text}
      </button>
    </Tooltip>
  )
  const actions =
    visible && !hasBar ? (
      <>
        {canUseCloud &&
          trigger('local', article?.kind === 'post' || partial || feed ? '离线翻译' : '离线全文')}
        {trigger(preferred, label, true)}
      </>
    ) : null
  const bar =
    hasBar && value ? (
      <div className="full-controls">
        <div className="full-bar" data-state={running ? 'running' : complete ? 'complete' : 'paused'}>
          <div role="group" aria-label="正文语言" className="full-modes" data-mode={mode}>
            {(['zh', 'both', 'original'] as const).map((k) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  if (mode !== k) switchTo(k)
                }}
              >
                {{ zh: '中文', both: '双语', original: '原文' }[k]}
              </button>
            ))}
          </div>
          <div className="full-status" role="status" title={value.model || selected}>
            {running ? (
              <LoaderCircle size={14} className="spin" />
            ) : complete ? (
              <Check size={15} />
            ) : (
              <Pause size={14} />
            )}
            <span>
              {names[source]} · {progress}
            </span>
            {!complete && <b>{percentage}%</b>}
            <small>
              {value.done} / {value.total}
            </small>
          </div>
          <span className="spacer" />
          {running ? (
            <button className="body-action" onClick={pause}>
              <Pause size={14} />
              暂停翻译
            </button>
          ) : (
            <>
              {remaining && (
                <button
                  className="body-action primary"
                  title={resume === 'local' ? '继续在本机翻译' : cost}
                  onClick={() => void start(resume)}
                >
                  <Play size={13} />
                  {value.provider && value.provider !== resume
                    ? changeLabel(resume)
                    : value.done
                      ? '继续翻译'
                      : label}
                </button>
              )}
              {canSwitch &&
                value.provider &&
                (complete || preferred !== resume) &&
                trigger(preferred, changeLabel(preferred))}
              {preferred !== 'local' &&
                value.provider !== 'local' &&
                (remaining || !!problem) &&
                trigger('local', '离线翻译')}
            </>
          )}
          {!complete && (
            <progress
              className="full-progress"
              value={value.done}
              max={value.total}
              aria-label="全文翻译进度"
            />
          )}
        </div>
        {problem && (
          <p className="reader-note" role="status">
            {problem}
          </p>
        )}
        {value.issue && <p className="translation-caution">{value.issue}</p>}
        {!!value.assisted && (
          <p className="translation-caution">
            {value.assisted} 处模型译文未通过格式或数值检查，已在本机补译。
          </p>
        )}
        {value.provider === 'local' && !!value.done && (
          <p className="translation-caution">离线英译中 · 技术术语、数字和专有名词请对照原文核实。</p>
        )}
      </div>
    ) : null
  return { mode, texts, title, show, started, running, actions, bar, visible, hasBar }
}
