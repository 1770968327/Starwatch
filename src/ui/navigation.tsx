import { useEffect, useMemo, useState, useRef } from 'react'
import { motion } from 'motion/react'
import { productName, productSubtitle } from '../../package.json'
import {
  PanelLeftClose,
  PanelLeftOpen,
  AtSign,
  Tags,
  Bookmark,
  Bell,
  Compass,
  BookOpenText,
  GitBranch,
  History,
  Radio,
  Rss,
  Settings,
  ArrowRight,
  FileText,
  Search,
  Hash,
  CornerDownLeft,
  ArrowDown,
  ArrowUp
} from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from './components/ui/dialog'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from './components/ui/command'
import { cluster, matches, searchable, norm, titleOf } from '../shared/model'
import { cx, useDesk, IconBtn } from './common'
import { Tooltip } from './controls'
const menu = [
  { id: 'brief', text: '新闻简报', icon: BookOpenText },
  { id: 'twitter', text: 'X 关注', icon: AtSign },
  { id: 'home', text: '今日速览', icon: Compass },
  { id: 'timeline', text: '实时快讯', icon: Radio },
  { id: 'github', text: 'GitHub 项目', icon: GitBranch },
  { id: 'following', text: '我的关注', icon: Tags },
  { id: 'saved', text: '我的收藏', icon: Bookmark },
  { id: 'history', text: '阅读历史', icon: History }
] as const
const bottom = [
  { id: 'sources', text: '订阅源', icon: Rss },
  { id: 'settings', text: '设置', icon: Settings }
] as const
export function Sidebar({ compact, collapse }: { compact: boolean; collapse: () => void }) {
  const { page, items, go, data, prefs, tab } = useDesk()
  const pushing = page === 'settings' && tab === 'notify'
  const counts = useMemo(
    () => ({
      twitter: data.entries.filter(
        (s) =>
          s.source.startsWith('x-') &&
          !s.readAt &&
          !matches(s, prefs.blocked) &&
          data.sources.some((src) => src.enabled && src.id === s.source)
      ).length,
      saved: cluster(data.entries.filter((s) => s.savedAt)).length,
      following: items.filter((s) => matches(s, prefs.watches) && !s.readAt).length,
      sources: data.sources.filter((s) => s.enabled).length
    }),
    [data, items, prefs]
  )
  const Nav = (v: (typeof menu)[number] | (typeof bottom)[number]) => {
    const selected = (v.id === page || (v.id === 'sources' && page === 'twitter-sources')) && !pushing,
      Icon = v.icon
    const count = counts[v.id as keyof typeof counts]
    return (
      <Tooltip title={compact ? v.text : null} placement="right" key={v.id}>
        <button
          className={cx('nav-item', selected && 'selected')}
          onClick={() => go(v.id)}
          aria-label={v.text}
          aria-current={selected ? 'page' : undefined}
        >
          {selected && (
            <motion.span
              layoutId="nav-highlight"
              className="nav-highlight"
              transition={{ type: 'spring', damping: 31, stiffness: 385 }}
            />
          )}
          <Icon className="nav-icon" size={17} strokeWidth={selected ? 2.05 : 1.75} />
          <span className="nav-label">{v.text}</span>
          {!!count && <span className="nav-count">{count > 99 ? '99+' : count}</span>}
        </button>
      </Tooltip>
    )
  }
  return (
    <aside className="sidebar">
      <div className="brand">
        {compact ? (
          <Tooltip title="展开侧栏" placement="right">
            <button className="brand-toggle" aria-label="展开侧栏" onClick={collapse}>
              <img alt="" src="logo.png" />
              <PanelLeftOpen size={18} />
            </button>
          </Tooltip>
        ) : (
          <>
            <img alt="" src="logo.png" />
            <span className="brand-word">
              {productName}
              <b>{productSubtitle}</b>
            </span>
            <IconBtn label="收起侧栏" onClick={collapse}>
              <PanelLeftClose size={16} />
            </IconBtn>
          </>
        )}
      </div>
      <div className="side-scroll">
        <nav aria-label="简报与动态">{menu.slice(0, 5).map(Nav)}</nav>
        <div className="side-title">资料库</div>
        <nav aria-label="个人">{menu.slice(5).map(Nav)}</nav>
      </div>
      <nav className="side-bottom">
        {Nav(bottom[0])}
        <Tooltip title={compact ? '推送设置' : null} placement="right">
          <button
            className={cx('nav-item', pushing && 'selected')}
            aria-label="推送设置"
            aria-current={pushing ? 'page' : undefined}
            onClick={() => go('settings', 'notify')}
          >
            {pushing && (
              <motion.span
                layoutId="nav-highlight"
                className="nav-highlight"
                transition={{ type: 'spring', damping: 31, stiffness: 385 }}
              />
            )}
            <Bell className="nav-icon" size={17} strokeWidth={pushing ? 2.05 : 1.75} />
            <span className="nav-label">推送设置</span>
          </button>
        </Tooltip>
        {Nav(bottom[1])}
      </nav>
    </aside>
  )
}

export function SearchField({ query }: { query: string }) {
  const { search, items, read, go, page, prefs } = useDesk()
  const [open, setOpen] = useState(false),
    [q, setQ] = useState(''),
    [choice, choose] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const current = page === 'search' ? query : ''
  const text = q.trim()
  function show() {
    setQ(current)
    choose(current ? 'all' : '')
    setOpen(true)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!e.ctrlKey || e.key.toLowerCase() !== 'k' || e.isComposing) return
      if (open) {
        e.preventDefault()
        field.current?.select()
        return
      }
      if (
        document.querySelector(
          '[role=dialog][data-state=open], [data-slot=popover-content], [data-slot=select-content]'
        )
      )
        return
      e.preventDefault()
      show()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [current, open])
  const found = useMemo(
    () => (text && open ? items.filter((s) => searchable(s).includes(norm(text))) : []),
    [items, open, text]
  )
  const quick = [...menu, ...bottom].filter((m) => !text || norm(m.text).includes(norm(text)))
  const suggestions = Array.from(
    new Set([...prefs.watches, 'OpenAI', 'Codex', 'Claude', 'DeepSeek', 'Gemini'])
  ).slice(0, 5)
  function accept(action: () => void) {
    setOpen(false)
    action()
  }
  return (
    <>
      <button
        className={cx('searchbox', 'search-trigger', !!current && 'has-query')}
        aria-haspopup="dialog"
        aria-label="搜索新闻、来源或话题"
        onClick={show}
      >
        <Search size={15} />
        <span className="flex-1 truncate text-left">{current || '搜索新闻、来源或话题'}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="search-panel overflow-hidden p-0 gap-0 rounded-xl sm:max-w-[570px]"
          showCloseButton={false}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            field.current?.select()
          }}
        >
          <DialogTitle className="sr-only">搜索新闻或前往页面</DialogTitle>
          <Command loop shouldFilter={false} value={choice} onValueChange={choose} label="搜索和导航">
            <div className="flex items-center gap-2 pr-4 border-b">
              <CommandInput
                maxLength={72}
                value={q}
                ref={field}
                onValueChange={(v) => {
                  setQ(v)
                  choose(v.trim() ? 'all' : '')
                }}
                aria-label="搜索新闻、来源或话题"
                placeholder="输入关键词或页面名称…"
              />
              <button
                type="button"
                className="px-1 py-2"
                aria-label="取消搜索"
                onClick={() => setOpen(false)}
              >
                <kbd>Esc</kbd>
              </button>
            </div>
            <CommandList className="p-1.5 max-h-[min(52vh,406px)]">
              {!!text && (
                <CommandItem value="all" onSelect={() => accept(() => search(text))}>
                  <Search />
                  <span className="flex-1 truncate">搜索全部「{text}」</span>
                  <span className="text-muted-foreground text-xs">{found.length} 条结果</span>
                </CommandItem>
              )}
              {!!found.length && (
                <CommandGroup heading="匹配的新闻">
                  {found.slice(0, 6).map((row) => (
                    <CommandItem
                      key={row.id}
                      value={'item' + row.id}
                      onSelect={() => accept(() => read(row, found))}
                    >
                      <FileText />
                      <span className="flex-1 truncate">{titleOf(row)}</span>
                      <small className="text-muted-foreground max-w-30 truncate">{row.sourceName}</small>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!text && (
                <CommandGroup heading="常用话题" className="suggestions">
                  {suggestions.map((topic) => (
                    <CommandItem
                      value={'topic' + topic}
                      key={topic}
                      onSelect={() => accept(() => search(topic))}
                    >
                      <Hash size={13} />
                      {topic}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!!quick.length && (
                <CommandGroup heading="快速前往">
                  {quick.map(({ id, text, icon: Icon }) => (
                    <CommandItem key={id} value={'go' + id} onSelect={() => accept(() => go(id))}>
                      <Icon />
                      <span className="flex-1">{text}</span>
                      <ArrowRight className="opacity-50" />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
            <footer className="flex items-center gap-1 py-2.5 px-4 border-t text-muted-foreground text-xs">
              <ArrowUp size={13} />
              <ArrowDown size={13} />
              选择
              <CornerDownLeft className="ml-3" size={13} />
              打开<span className="ml-auto">本地搜索</span>
            </footer>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  )
}
