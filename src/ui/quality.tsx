import { useMemo, useState } from 'react'
import { App as AntApp, Select } from 'antd'
import { ShieldOff, Undo2, X } from 'lucide-react'
import { filterReason, norm, titleOf, type Story } from '../shared/model'
import { useDesk } from './common'

function useMute() {
  const { prefs, update, notify } = useDesk()
  const muted = prefs.mutedPublishers
  const isMuted = (name: string) => muted.some((m) => norm(m) === norm(name))
  async function change(name: string, block: boolean) {
    if (block && muted.length >= 100) {
      notify('最多可屏蔽 100 个发布方', 'info')
      return false
    }
    if (block && isMuted(name)) return true
    const next = block ? [...muted, name] : muted.filter((m) => norm(m) !== norm(name))
    const ok = await update({ mutedPublishers: next })
    if (ok) notify((block ? '已屏蔽 ' : '已解除屏蔽 ') + name)
    return ok
  }
  return { muted, isMuted, change }
}
const publisher = (s: Story) => s.publisher || s.sourceName

export function PublisherAction({ s }: { s: Story }) {
  const { data } = useDesk()
  const { modal } = AntApp.useApp()
  const { isMuted, change } = useMute()
  const name = publisher(s)
  const src = data.sources.find((src) => src.id === s.source)
  if (!name || !src || !['custom', 'media'].includes(src.group)) return null
  const hidden = isMuted(name)
  function ask() {
    if (hidden) return void change(name, false)
    modal.confirm({
      title: '屏蔽「' + name + '」？',
      content:
        '此发布方的报道将从资讯流、简报和自动推送中隐藏。收藏与阅读历史保留，可在「设置 → 阅读与同步」中解除。',
      okText: '屏蔽发布方',
      cancelText: '取消',
      onOk: () => change(name, true)
    })
  }
  return (
    <div className="publisher-line">
      <span title={name}>发布方　{name}</span>
      <button onClick={ask}>
        {hidden ? <Undo2 size={14} /> : <ShieldOff size={14} />}
        {hidden ? '解除屏蔽' : '屏蔽发布方'}
      </button>
    </div>
  )
}

export function PublisherSettings() {
  const { data } = useDesk()
  const { muted, isMuted, change } = useMute()
  const names = useMemo(() => {
    const ids = new Set(
      data.sources.filter((s) => s.group === 'media' || s.group === 'custom').map((s) => s.id)
    )
    return Array.from(new Set(data.entries.filter((s) => ids.has(s.source)).map(publisher)))
      .filter((n) => n && n.length <= 64)
      .sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [data.sources, data.entries])
  return (
    <>
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        aria-label="选择要屏蔽的发布方"
        value={null}
        placeholder="搜索已收录的发布方"
        notFoundContent="暂无匹配的发布方"
        onChange={(name: string) => void change(name, true)}
        options={names.filter((n) => !isMuted(n)).map((name) => ({ value: name, label: name }))}
      />
      <div className="chips publishers">
        {muted.map((name) => (
          <button
            key={name}
            title={'解除屏蔽 ' + name}
            aria-label={'解除屏蔽 ' + name}
            onClick={() => void change(name, false)}
          >
            {name}
            <X size={12} />
          </button>
        ))}
      </div>
    </>
  )
}

export function FilterReview() {
  const { data, prefs, read } = useDesk()
  const [limit, setLimit] = useState(6)
  const hidden = useMemo(() => {
    const ids = new Set(data.sources.filter((s) => s.enabled && s.group !== 'twitter').map((s) => s.id))
    return data.entries.filter((s) => ids.has(s.source) && filterReason(s, prefs))
  }, [data.entries, data.sources, prefs])
  if (!hidden.length) return null
  return (
    <details
      className="filter-review"
      onToggle={(e) => {
        if (!e.currentTarget.open) setLimit(6)
      }}
    >
      <summary>查看已过滤的报道（{hidden.length}）</summary>
      {hidden.slice(0, limit).map((s) => (
        <button key={s.id} onClick={() => read(s, hidden)}>
          <span>{filterReason(s, prefs)}</span>
          <strong>{titleOf(s)}</strong>
          <small>{publisher(s)}</small>
        </button>
      ))}
      {hidden.length > limit && (
        <button className="link" onClick={() => setLimit((n) => n + 20)}>
          查看更多
        </button>
      )}
    </details>
  )
}
