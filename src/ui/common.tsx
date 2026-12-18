import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Button, Modal, Tooltip } from './controls'
import { RadioGroup, RadioGroupItem } from './components/ui/radio-group'
import { motion } from 'motion/react'
import {
  Bookmark,
  CalendarDays,
  ChevronsDown,
  Minus,
  Square,
  Check,
  ChevronRight,
  Clipboard,
  ExternalLink,
  GitBranch,
  Radio as Broadcast,
  Rss,
  Send,
  Settings2,
  X
} from 'lucide-react'
import {
  timeLabel,
  channelNames,
  clock,
  dateLabel,
  titleOf,
  type Channel,
  type Changes,
  type Cluster,
  type Delivery,
  type Edition,
  type Navigation,
  type Preferences,
  type Progress,
  type SettingsSection,
  type Snapshot,
  type Story
} from '../shared/model'

export type Share = { kind: Edition | 'story'; id?: string; label: string }
export interface Desk {
  data: Snapshot
  now: number
  prefs: Preferences
  items: Cluster[]
  memory: Map<string, unknown>
  viewAccount: (id: string) => void
  page: Navigation
  tab: SettingsSection
  go: (v: Navigation, section?: SettingsSection) => void
  search: (text: string) => void
  read: (story: Story, collection?: Story[]) => void
  bookmark: (s: Story) => void
  mark: (items: Story[], value: boolean) => void
  notify: (msg: string, kind?: 'success' | 'info' | 'error') => void
  update: (p: Partial<Preferences>, keys?: Changes['keys']) => Promise<boolean>
  refresh: () => void
  reload: () => Promise<void>
  sync?: Progress
  share: (s: Share) => void
  run: (fn: () => Promise<any>, msg?: string) => Promise<boolean>
  archive: (d: Delivery) => void
}
export const Ctx = createContext<Desk | null>(null)
export const useDesk = () => useContext(Ctx)!
// Per-navigation memory lives in RAM only. Filters and list limits travel with the page.
export function usePageState<T>(name: string, initial: T) {
  const { memory } = useDesk()
  const [value, set] = useState<T>(() => (memory.has(name) ? (memory.get(name) as T) : initial))
  React.useLayoutEffect(() => {
    memory.set(name, value)
  }, [memory, name, value])
  return [value, set] as const
}
export const cx = (...args: (string | boolean | undefined | null)[]) => args.filter(Boolean).join(' ')
export const asGroup = (s: Story): Cluster => ({ ...s, related: (s as Cluster).related || [] })
export const members = (s: Story) => [s, ...((s as Cluster).related || [])]
export const uniqueSources = (s: Story) => new Set(members(s).map((x) => x.source)).size
export const errText = (e: unknown) => (e instanceof Error ? e.message : '操作未完成')
export const fade = {
  initial: { opacity: 0, y: 5 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -3 },
  transition: { duration: 0.19 }
}
export const ease = [0.24, 0.78, 0.26, 1] as const

// A desktop session may span changes to Windows' animation setting.
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function subscribeMotion(onChange: () => void) {
  reduced.addEventListener('change', onChange)
  return () => reduced.removeEventListener('change', onChange)
}
export const useReducedMotion = () => React.useSyncExternalStore(subscribeMotion, () => reduced.matches)
export const topicColor: Record<string, string> = {
  大模型: '#5484e8',
  产品应用: '#9565cf',
  开源项目: '#209779',
  前沿研究: '#0e9caf',
  算力硬件: '#c89323',
  商业动态: '#d95d78',
  政策安全: '#7582a4'
}
const sourceColors: Record<string, string> = {
  aihot: '#ed5620',
  aitobox: '#5b53ca',
  hex2077: '#0e8485',
  qbit: '#1761ba',
  aibase: '#256ee5',
  ithome: '#ce263b',
  codex: '#136253',
  gemini: '#3673dc',
  claude: '#c15f40',
  deepseek: '#386fff',
  openai: '#101914',
  anthropic: '#b55b36',
  hf: '#db8a08',
  tc: '#098352',
  google: '#2671df',
  deepmind: '#2c68c5',
  geek: '#19273b',
  nvidia: '#54910b',
  infoq: '#276cc6',
  ifanr: '#36363b',
  verge: '#277c51',
  solidot: '#167360',
  leiphone: '#cb252f',
  tmt: '#343d4d',
  mtp: '#2476c8',
  mit: '#b22647'
}
const initials: Record<string, string> = {
  aihot: '热',
  aitobox: 'AT',
  hex2077: '何',
  qbit: '量',
  ithome: 'IT',
  aibase: 'Ai',
  codex: 'C',
  gemini: 'G',
  claude: 'C',
  deepseek: 'D',
  openai: 'O',
  anthropic: 'A',
  hf: 'H',
  tc: 'TC',
  google: 'G',
  deepmind: 'G',
  geek: '极',
  nvidia: 'N',
  infoq: 'Q',
  ifanr: '爱',
  verge: 'V',
  solidot: 'S',
  leiphone: '雷',
  tmt: '钛',
  mtp: 'M',
  mit: 'M'
}
export function SourceIcon({ id, name, size = 17 }: { id: string; name: string; size?: number }) {
  const twitter = id.startsWith('x-')
  const github = id === 'github-picks' || id.startsWith('gh-')
  return (
    <span
      aria-hidden
      className="source-icon"
      style={{
        background: twitter ? '#111318' : github ? '#272b33' : sourceColors[id] || '#66768b',
        fontSize: size * (initials[id]?.length === 2 ? 0.49 : 0.61),
        height: size,
        width: size,
        borderRadius: size * 0.28
      }}
    >
      {twitter ? (
        <svg width={Math.round(size * 0.64)} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M2.4 2h6.2l5.2 7.1L20 2h2l-7.3 8.4L22.9 22h-6.2l-5.9-8.1L3.7 22h-2l8.2-9.4L2.4 2Zm3 1.6L17.5 20.5h2.5L7.8 3.6H5.4Z" />
        </svg>
      ) : github ? (
        <GitBranch size={Math.round(size * 0.65)} />
      ) : (
        initials[id] || name[0] || '专'
      )}
    </span>
  )
}
export function Info({ s, sourceOnly = false }: { s: Story; sourceOnly?: boolean }) {
  const { now } = useDesk()
  return (
    <span className="meta">
      <SourceIcon id={s.source} name={s.sourceName} />
      <span className="source-name">{s.sourceName}</span>
      {!sourceOnly && (
        <>
          <i />
          <span>{timeLabel(s, now)}</span>
        </>
      )}
    </span>
  )
}
export function Header({
  title,
  sub,
  children
}: {
  title: string
  sub?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header className="page-title">
      <div className="heading">
        <h1>{title}</h1>
        {sub && <span>{sub}</span>}
      </div>
      <div className="actions">{children}</div>
    </header>
  )
}
export function IconBtn({
  label,
  children,
  className,
  ...props
}: React.ComponentProps<'button'> & { label: string }) {
  return (
    <Tooltip title={label}>
      <button type="button" className={cx('icon-btn', className)} aria-label={label} {...props}>
        {children}
      </button>
    </Tooltip>
  )
}
export function WindowControls() {
  const { data } = useDesk()
  const [max, setMax] = useState(false)
  const control = window.tide.control
  useEffect(() => {
    void control('status').then(setMax)
    return window.tide.onEvent((s) => {
      if (s.kind === 'max') setMax(!!s.maximized)
    })
  }, [])
  return (
    <>
      <IconBtn label="收起到托盘，继续接收提醒" onClick={() => void control('hide')}>
        <ChevronsDown size={17} />
      </IconBtn>
      <div className="win-buttons">
        <button aria-label="最小化" title="最小化" onClick={() => void control('min')}>
          <Minus size={15} />
        </button>
        <button
          aria-label={max ? '还原' : '最大化'}
          title={max ? '还原' : '最大化'}
          onClick={() => void control('max')}
        >
          {max ? <span className="restore-icon" /> : <Square size={12} />}
        </button>
        <button
          aria-label="关闭窗口"
          title={data.prefs.tray ? '关闭到系统托盘' : '退出程序'}
          onClick={() => void control(data.prefs.tray ? 'hide' : 'quit').catch(() => window.close())}
        >
          <X size={17} />
        </button>
      </div>
    </>
  )
}
export function Save({ s }: { s: Story }) {
  const { bookmark } = useDesk()
  return (
    <IconBtn
      label={s.savedAt ? '取消收藏' : '收藏报道'}
      className={cx('save', !!s.savedAt && 'active')}
      aria-pressed={!!s.savedAt}
      onClick={(ev) => {
        ev.stopPropagation()
        bookmark(s)
      }}
    >
      <motion.span
        animate={s.savedAt ? { scale: [1, 1.23, 0.96, 1] } : { scale: 1 }}
        transition={{ duration: 0.34 }}
      >
        <Bookmark size={17} fill={s.savedAt ? 'currentColor' : 'none'} />
      </motion.span>
    </IconBtn>
  )
}
export function TopicTag({ text }: { text: string }) {
  return (
    <span className="topic-tag" style={{ '--tag': topicColor[text] } as React.CSSProperties}>
      {text}
    </span>
  )
}
const thumbs = new Map<string, string>()
export function Photo({ s, large = false }: { s: Story; large?: boolean }) {
  const { prefs } = useDesk()
  const [src, setSrc] = useState(thumbs.get(s.id) || '')
  const [fail, setFail] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setFail(false)
    setSrc(thumbs.get(s.id) || '')
    const node = frame.current
    if (!node || !s.image || !prefs.images || thumbs.has(s.id)) return
    let active = true
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((n) => n.isIntersecting) || !active) return
        io.disconnect()
        window.tide
          .picture(s.id)
          .then((data) => {
            if (data) {
              if (thumbs.size > 200) thumbs.delete(thumbs.keys().next().value!)
              thumbs.set(s.id, data)
              if (active) setSrc(data)
            } else if (active) setFail(true)
          })
          .catch(() => {
            if (active) setFail(true)
          })
      },
      { rootMargin: '180px' }
    )
    io.observe(node)
    return () => {
      active = false
      io.disconnect()
    }
  }, [s.id, s.image, prefs.images])
  if (!s.image || !prefs.images || fail) return null
  return (
    <div className={cx('photo', large && 'large', !src && 'skeleton')} ref={frame}>
      {src && <img alt="" decoding="async" src={src} onError={() => setFail(true)} />}
    </div>
  )
}
export function Empty({
  title,
  desc,
  action,
  icon
}: {
  title: string
  desc?: string
  action?: React.ReactNode
  icon?: React.ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-symbol">{icon || <Rss size={30} strokeWidth={1.65} />}</div>
      <h3>{title}</h3>
      {desc && <p>{desc}</p>}
      {action}
    </div>
  )
}
export function SyncHint() {
  const { data, now, sync, go } = useDesk()
  if (sync) return null
  const failed = data.sources.filter((s) => s.enabled && s.error).length
  const allFailed =
    failed > 0 && failed === data.sources.filter((s) => s.enabled && s.id !== 'github-picks').length
  const stale = !!data.lastSync && now - data.lastSync > 6 * 3600000
  if (data.lastSync && !allFailed && !stale) return null
  if (!data.offlineSeed && !data.entries.length && !data.lastAttempt) return null
  const ts = data.lastSync || data.offlineSeed
  return (
    <button className="sync-hint" onClick={() => go('sources')}>
      <Broadcast size={15} />
      {allFailed ? '暂时无法联网' : stale ? '数据还未更新' : '本地索引'}
      {ts ? ' · 显示 ' + dateLabel(ts) + ' ' + clock(ts) + ' 的缓存' : ' · 查看来源状态'}
      <ChevronRight size={15} />
    </button>
  )
}
export function ShareModal({ value, close }: { value: Share | null; close: () => void }) {
  const { data, go, run } = useDesk()
  const [busy, setBusy] = useState(false),
    [choose, setChoose] = useState<Channel>('server')
  useEffect(() => {
    if (value) setChoose(data.secrets.server ? 'server' : 'wecom')
  }, [value])
  const testable = data.secrets.server || data.secrets.wecom
  async function send() {
    if (!value) return
    if (!testable) {
      close()
      go('settings', 'notify')
      return
    }
    setBusy(true)
    const ok = await run(
      () => window.tide.share(choose, value.kind, value.id),
      '推送请求已提交，请在手机上确认'
    )
    setBusy(false)
    if (ok) close()
  }
  return (
    <Modal
      open={!!value}
      title="发送到手机"

      width={440}
      onCancel={close}
      mask={{ closable: !busy }}
      confirmLoading={busy}
      okText={testable ? '确认发送' : '配置推送通道'}
      cancelText="取消"
      onOk={send}
    >
      {testable ? (
        <div className="v-fields">
          <p>{value?.label}</p>
          <RadioGroup
            className="radio-stack"
            value={choose}
            onValueChange={(v) => setChoose(v as Channel)}
            aria-label="发送渠道"
          >
            {(['server', 'wecom'] as const)
              .filter((c) => data.secrets[c])
              .map((c) => (
                <label key={c}>
                  <RadioGroupItem value={c} />
                  {channelNames[c]}
                </label>
              ))}
          </RadioGroup>
          <small>
            {choose === 'wecom'
              ? '将立即发送给该企业微信群的所有成员。'
              : '手动发送会占用 Server酱 的推送额度。'}
          </small>
        </div>
      ) : (
        <p className="modal-intro">先绑定微信服务号或企业微信群机器人，即可将这条内容发到手机。</p>
      )}
    </Modal>
  )
}
export function Copy({ value, text = '复制链接' }: { value: string; text?: string }) {
  const { notify } = useDesk()
  const [copied, set] = useState(false)
  return (
    <Button
      icon={copied ? <Check size={15} /> : <Clipboard size={15} />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1700)
        } catch {
          notify('剪贴板不可用，请手动复制', 'error')
        }
      }}
    >
      {copied ? '已复制' : text}
    </Button>
  )
}
export function ReadOriginal({ s }: { s: Story }) {
  const { run } = useDesk()
  return (
    <Button icon={<ExternalLink size={15} />} onClick={() => void run(() => window.tide.open(s.id))}>
      在浏览器打开
    </Button>
  )
}
export function Archive({ record, close }: { record: Delivery | null; close: () => void }) {
  const { data, read } = useDesk()
  return (
    <Modal
      open={!!record}
      title={record?.title}

      width={600}
      onCancel={close}

      footer={null}
    >
      {record && (
        <div className="log-archive">
          <div className="muted">
            {channelNames[record.channel]} · {dateLabel(record.time)} {clock(record.time)} ·{' '}
            {record.archive?.length} 条
          </div>
          {record.archive?.map((row, index) => {
            const item = data.entries.find((s) => s.id === row.id)
            return (
              <section key={row.id}>
                <button
                  disabled={!item}
                  onClick={() => {
                    if (item) {
                      close()
                      read(item, [item])
                    }
                  }}
                >
                  <b>{index + 1}</b>
                  <strong>{row.title}</strong>
                  {item && <ChevronRight size={14} />}
                </button>
                <p>
                  {row.sourceName}
                  {row.summary ? ' · ' + row.summary : ''}
                </p>
                {!item && <Copy value={row.url} />}
              </section>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
export function SendButton({ s }: { s: Story }) {
  const { share } = useDesk()
  return (
    <Button icon={<Send size={15} />} onClick={() => share({ kind: 'story', id: s.id, label: titleOf(s) })}>
      推送
    </Button>
  )
}
export function ExportButton({ type }: { type: 'morning' | 'weekly' | 'saved' }) {
  const { notify } = useDesk()
  return (
    <Button
      icon={<CalendarDays size={15} />}
      onClick={async () => {
        try {
          if (await window.tide.export(type)) notify('已导出 Markdown 文档')
        } catch (e) {
          notify(errText(e), 'error')
        }
      }}
    >
      {type === 'saved' ? '导出' : 'Markdown'}
    </Button>
  )
}
export function FocusHint({ children }: { children: React.ReactNode }) {
  const { go } = useDesk()
  return (
    <Button icon={<Settings2 size={15} />} onClick={() => go('settings', 'notify')}>
      {children}
    </Button>
  )
}
