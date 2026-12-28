import { TypographySettings } from './typography'
import { productName, productSubtitle } from '../../package.json'
import { FilterReview, PublisherSettings } from './quality'
import { AddTwitter } from './twitter'
import { isForum } from '../shared/channels'
import { isCompanyX, isExpertX, officialX, xDefaults } from '../shared/official'
import { motion } from 'motion/react'
import { AiSettings } from './ai-settings'
import React, { useState, useEffect } from 'react'
import {
  useDialogs,
  Button,
  Input,
  PasswordInput,
  Modal,
  Segmented,
  Select,
  Slider,
  Switch
} from './controls'
import {
  Bell,
  BellRing,
  BookOpenText,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  FileText,
  FolderOpen,
  GitBranch,
  Laptop,
  Languages,
  Info,
  Search,
  LockKeyhole,
  MessageCircle,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Rss,
  ShieldCheck,
  Sun,
  Trash2,
  X
} from 'lucide-react'
import {
  CHANNELS,
  channelNames,
  ago,
  clock,
  dateLabel,
  defaults,
  type Channel,
  type Secret as Credential,
  type Source
} from '../shared/model'
import { Empty, FocusHint, Header, IconBtn, SourceIcon, cx, usePageState, useDesk } from './common'

function Group({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="option-group">
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      <div className="sheet">{children}</div>
    </section>
  )
}
function Option({
  title,
  desc,
  children,
  className
}: {
  title: string
  desc?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cx('option', className)}>
      <div>
        <strong>{title}</strong>
        {desc && <p>{desc}</p>}
      </div>
      <div className="option-controls">{children}</div>
    </div>
  )
}
function Toggle({
  label,
  value,
  set,
  disabled = false
}: {
  label: string
  value: boolean
  set: (v: boolean) => void
  disabled?: boolean
}) {
  return <Switch aria-label={label} checked={value} onChange={set} disabled={disabled} />
}
function Time({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const [t, setT] = useState(value)
  useEffect(() => setT(value), [value])
  return (
    <input
      type="time"
      className="time-input"
      aria-label={label}
      value={t}
      onChange={(ev) => setT(ev.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={() => {
        if (t && t !== value) set(t)
        else setT(value)
      }}
    />
  )
}
function ReadingSettings() {
  const { prefs: p, update, notify } = useDesk()
  const [filter, setFilter] = useState('')
  return (
    <>
      <TypographySettings />
      <Group title="新闻过滤">
        <Option
          title="内容筛选"
          desc={
            p.newsFilter === 'strict'
              ? '优先产品更新与可核实的行业进展，减少软文、消费品营销、招聘、二次汇编与空泛评论。'
              : p.newsFilter === 'balanced'
                ? '保留更多行业延伸报道，过滤明显推广和跑题内容。'
                : '放宽内容过滤，仍保留手动屏蔽规则。'
          }
        >
          <Segmented
            value={p.newsFilter}
            onChange={(newsFilter) => void update({ newsFilter: newsFilter as typeof p.newsFilter })}
            options={[
              { label: '严格', value: 'strict' },
              { label: '均衡', value: 'balanced' },
              { label: '宽松', value: 'all' }
            ]}
          />
        </Option>
        <Option
          title="屏蔽发布方"
          desc="隐藏同名发布方的报道。也可在报道详情中屏蔽，点击已屏蔽的名称即可恢复。"
          className="stretch"
        >
          <PublisherSettings />
        </Option>
        <FilterReview />
      </Group>
      <Group title="外观">
        <Option title="主题" desc="也可以在标题栏快速切换。">
          <Segmented
            value={p.theme}
            onChange={(v) => void update({ theme: v as typeof p.theme })}
            options={[
              { label: '浅色', value: 'light', icon: <Sun size={14} /> },
              { label: '深色', value: 'dark', icon: <Moon size={14} /> },
              { label: '跟随系统', value: 'system', icon: <Monitor size={14} /> }
            ]}
          />
        </Option>
        <Option title="交互动效" desc="控制窗口内的切换与过渡效果。">
          <Toggle label="交互动效" value={p.motion} set={(motion) => void update({ motion })} />
        </Option>
        <Option title="显示新闻配图" desc="从来源站点加载图片并缓存到本机。">
          <Toggle label="显示新闻配图" value={p.images} set={(images) => void update({ images })} />
        </Option>
      </Group>
      <Group title="内容偏好">
        <Option title="原文语言" desc="同时影响资讯流、简报与计划推送。">
          <Select
            aria-label="原文语言"
            value={p.preference}
            onChange={(preference) => void update({ preference })}
            style={{ width: 175 }}
            options={[
              { value: 'mixed', label: '全部 · 中文优先' },
              { value: 'zh', label: '仅中文' },
              { value: 'en', label: '仅英文' }
            ]}
          />
        </Option>
        <Option title="屏蔽关键词" desc="隐藏含这些词的新闻，收藏与历史保留。" className="stretch">
          <Input
            value={filter}
            maxLength={40}
            placeholder="输入关键词后按回车"
            onChange={(e) => setFilter(e.target.value)}
            onPressEnter={async (e) => {
              if (e.nativeEvent.isComposing) return
              const v = filter.trim()
              if (!v) return
              if (p.blocked.length >= 40) {
                notify('最多添加 40 个屏蔽词', 'info')
                return
              }
              if (await update({ blocked: [...p.blocked, v] })) setFilter('')
            }}
          />
          <div className="chips">
            {p.blocked.map((v) => (
              <button key={v} onClick={() => void update({ blocked: p.blocked.filter((w) => w !== v) })}>
                {v}
                <X size={12} />
              </button>
            ))}
          </div>
        </Option>
      </Group>
      <Group title="同步和后台运行">
        <Option title="自动更新" desc="关闭后，可使用 Ctrl + R 手动更新。">
          <Select
            aria-label="自动更新"
            value={p.interval}
            style={{ width: 160 }}
            onChange={(interval) => void update({ interval })}
            options={[5, 15, 30, 60, 120, 0].map((v) => ({
              value: v,
              label: v ? '每 ' + v + ' 分钟' : '仅手动'
            }))}
          />
        </Option>
        <Option title="关闭窗口时留在托盘" desc="开启后，右上角 × 会保留更新和提醒。按 Alt + F4 可完全退出。">
          <Toggle label="关闭窗口时留在托盘" value={p.tray} set={(tray) => void update({ tray })} />
        </Option>
        <Option title="登录 Windows 后启动" desc="从当前位置启动到托盘。开启后请保留 EXE 的位置。">
          <Toggle label="登录 Windows 后启动" value={p.startup} set={(startup) => void update({ startup })} />
        </Option>
      </Group>
    </>
  )
}
type Secret = Exclude<Credential, 'x'>
function KeyPopup({ kind, close }: { kind: Secret | null; close: () => void }) {
  const { prefs: p, data, notify, update } = useDesk()
  const [value, set] = useState(''),
    [url, setUrl] = useState(''),
    [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const modal = useDialogs()
  useEffect(() => {
    if (kind) {
      set('')
      setUrl(p.aiUrl)
      setModel(p.aiModel)
    }
  }, [kind])
  if (!kind) return null
  const ai = kind === 'ai',
    wecom = kind === 'wecom',
    has = data.secrets[kind]
  const title = ai ? 'AI 翻译与摘要服务' : channelNames[kind]
  const placeholder = ai ? 'API Key' : wecom ? '粘贴企业微信 Webhook 地址' : 'SCT 开头的 SendKey'
  async function save(remove = false) {
    if (!kind) return
    const changes = ai
      ? {
          aiUrl: remove ? defaults.aiUrl : url.trim(),
          aiModel: remove ? defaults.aiModel : model.trim(),
          autoTranslate: remove ? false : p.autoTranslate
        }
      : remove
        ? { channels: { ...p.channels, [kind]: false } }
        : {}
    setBusy(true)
    const ok = await update(
      changes,
      remove ? { [kind]: '' } : value.trim() ? { [kind]: value.trim() } : undefined
    )
    setBusy(false)
    if (ok) {
      notify(remove ? '已移除凭据' : '已保存设置')
      set('')
      close()
    }
  }
  return (
    <Modal
      open
      title={title}

      width={500}
      onCancel={close}

      mask={{ closable: false }}
      footer={
        <div className="actions">
          {has && (
            <Button
              danger
              variant="ghost"
              onClick={() =>
                modal.confirm({
                  title: '移除已保存的凭据？',
                  content: '对应的自动功能会一并关闭。',
                  okText: '移除',
                  cancelText: '取消',
                  onOk: () => save(true)
                })
              }
            >
              移除凭据
            </Button>
          )}
          <div className="spacer" />
          <Button onClick={close}>取消</Button>
          <Button
            variant="default"
            onClick={() => void save()}
            loading={busy}
            disabled={(!has && !value.trim()) || (ai && (!url.trim() || !model.trim()))}
          >
            保存
          </Button>
        </div>
      }
    >
      <div className="v-fields">
        {ai ? (
          <>
            <p>支持兼容 Chat Completions 的 HTTPS 服务。确认接口可信，调用可能产生费用。</p>
            <label>
              接口地址
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={defaults.aiUrl} />
            </label>
            <label>
              模型名
              <Input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={defaults.aiModel}
              />
            </label>
          </>
        ) : (
          <>
            <p>
              {wecom
                ? '进入企业微信群的「消息推送」，选择「自定义消息推送」，复制 Webhook 地址。该群的所有成员都能看到推送。'
                : '在 Server酱 Turbo 网站用微信登录，复制自己的 SendKey。推送通过服务号送达，条数受通道限制。'}
            </p>
            <button className="link" onClick={() => void window.tide.control(wecom ? 'wecom' : 'sct')}>
              {wecom ? '查看企业微信配置说明' : '打开 Server酱 Turbo'}
              <ExternalLink size={13} />
            </button>
          </>
        )}
        <label>
          {placeholder}
          <PasswordInput
            autoComplete="new-password"
            maxLength={500}
            value={value}
            onChange={(e) => set(e.target.value)}
            placeholder={has ? '已配置，留空表示保持原值' : placeholder}
          />
        </label>
        <small>
          <LockKeyhole size={14} />
          {ai
            ? '请输入完整 API Key。由当前 Windows 用户加密保存，保存后可验证连接。'
            : '凭据由当前 Windows 用户加密保存，保存时不会发送测试消息。'}
        </small>
      </div>
    </Modal>
  )
}
function ChannelRow({ channel: c, open }: { channel: Channel; open: (v: Secret) => void }) {
  const { prefs: p, update, data, run } = useDesk()
  const [busy, setBusy] = useState(false)
  const modal = useDialogs()
  const has = c === 'desktop' || data.secrets[c]
  const Icon = c === 'desktop' ? Laptop : c === 'wecom' ? MessageCircle : BellRing
  const description =
    c === 'desktop'
      ? '系统通知区域，提醒受 Windows 设置影响。'
      : c === 'server'
        ? '用 Server酱 Turbo 发送到个人微信。'
        : '通过群机器人的 Webhook 发送至指定群。'
  async function test() {
    const perform = async () => {
      setBusy(true)
      await run(
        () => window.tide.test(c),
        c === 'desktop' ? '已提交系统通知' : '服务已接收，请核对手机上的测试消息'
      )
      setBusy(false)
    }
    if (c === 'desktop') await perform()
    else
      modal.confirm({
        title: '发送一条测试消息？',
        content:
          c === 'server'
            ? '测试会使用一次 Server酱 的推送额度。'
            : '消息将发送到绑定的企业微信群，群内全部成员可见。',
        okText: '发送测试',
        cancelText: '取消',
        onOk: perform
      })
  }
  return (
    <div className="option channel">
      <div className={cx('channel-icon', c)}>
        <Icon size={20} />
      </div>
      <div>
        <strong>
          {channelNames[c]}
          {has && c !== 'desktop' && <span className="connected">已配置</span>}
        </strong>
        <p>{description}</p>
      </div>
      <div className="option-controls">
        {c !== 'desktop' && (
          <Button size="small" variant={has ? 'ghost' : 'outline'} onClick={() => open(c)}>
            {has ? '修改' : '配置'}
          </Button>
        )}
        {has && (
          <Button size="small" loading={busy} onClick={() => void test()}>
            发送测试
          </Button>
        )}
        <Toggle
          label={'开启' + channelNames[c]}
          value={p.channels[c]}
          disabled={!has}
          set={(enabled) => void update({ channels: { ...p.channels, [c]: enabled } })}
        />
      </div>
    </div>
  )
}
function NotifySettings({ open }: { open: (v: Secret) => void }) {
  const { prefs: p, update, go } = useDesk()
  const [threshold, setThreshold] = useState(p.threshold)
  useEffect(() => setThreshold(p.threshold), [p.threshold])
  return (
    <>
      <Group
        title="推送通道"
        sub="保存凭据后可先测试，再单独打开通道。手机推送只会在启用后或手动确认时发送。"
      >
        {CHANNELS.map((c) => (
          <ChannelRow key={c} channel={c} open={open} />
        ))}
        {CHANNELS.filter((c) => p.channels[c]).length > 1 && (
          <Option
            title="自动推送只发一次"
            desc={
              p.singleAlert
                ? '快讯和简报只发到一个已开启的通道，依次优先企业微信、Server酱、桌面。'
                : '每个已开启的通道各收到一份快讯和简报。'
            }
          >
            <Toggle
              label="自动推送只发一次"
              value={p.singleAlert}
              set={(singleAlert) => void update({ singleAlert })}
            />
          </Option>
        )}
        <button className="option-link" onClick={() => go('alerts')}>
          查看推送记录 <ChevronRight size={15} />
        </button>
      </Group>
      <Group
        title="推送时间"
        sub="遵循本机时间。软件退出或电脑休眠时暂停，恢复后可在当天计划时间起 6 小时内补发简报。"
      >
        <Option
          title="每日早报"
          desc="推送早报文字和链接，跳过过去 24 小时已推送的消息。关闭推送不影响 Codex 整理。"
        >
          <Time label="早报时间" value={p.morningAt} set={(morningAt) => void update({ morningAt })} />
          <Toggle label="每日早报" value={p.morning} set={(morning) => void update({ morning })} />
        </Option>
        <Option title="每周回顾" desc="每周日，精选最近 7 天的 10 条报道。">
          <Time label="周报时间" value={p.weeklyAt} set={(weeklyAt) => void update({ weeklyAt })} />
          <Toggle label="每周回顾" value={p.weekly} set={(weekly) => void update({ weekly })} />
        </Option>
        <Option
          title="重要快讯"
          desc="四个产品官方账号和已设高优先级的 X 账号优先提醒。免打扰结束后补发近 24 小时的未读新帖和重要回复。普通快讯只提醒近 4 小时的消息。"
        >
          <Toggle label="重要快讯" value={p.breaking} set={(breaking) => void update({ breaking })} />
        </Option>
        {p.breaking && (
          <>
            <Option title="重要度阈值" desc="分数由本地规则计算。X 关注的原创帖与重要回复不受分数限制。">
              <Slider
                className="threshold"
                min={65}
                max={99}
                value={threshold}
                onChange={setThreshold}
                onChangeComplete={(v) => void update({ threshold: v })}
              />
              <strong>{threshold}</strong>
            </Option>
            <Option
              title="每天的普通快讯上限"
              desc="Codex、Gemini、DeepSeek、Claude 官方账号及在「X 关注」中设为高优先级的账号，不占普通快讯额度。早报和周报另计。"
            >
              <Select
                aria-label="每日快讯上限"
                value={p.maxAlerts}
                style={{ width: 120 }}
                options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: i + 1 + ' 条' }))}
                onChange={(maxAlerts) => void update({ maxAlerts })}
              />
            </Option>
          </>
        )}
        <Option
          title="免打扰"
          desc={
            p.quietFrom === p.quietTo
              ? '开始和结束相同，全天暂停。'
              : '计划通知暂停，手动发送和测试不受影响。'
          }
        >
          {p.quiet && (
            <>
              <Time label="免打扰开始" value={p.quietFrom} set={(quietFrom) => void update({ quietFrom })} />
              <span>至</span>
              <Time label="免打扰结束" value={p.quietTo} set={(quietTo) => void update({ quietTo })} />
            </>
          )}
          <Toggle label="免打扰" value={p.quiet} set={(quiet) => void update({ quiet })} />
        </Option>
      </Group>
    </>
  )
}

function About() {
  const { data, run } = useDesk()
  return (
    <>
      <div className="about">
        <img src="logo.png" width="65" alt="" />
        <div>
          <h2>
            {productName} {productSubtitle}
          </h2>
          <span>Windows 桌面版 · v{data.version}</span>
        </div>
      </div>
      <Group title="更新日志">
        <Option
          title="简报原文预览"
          desc="原文预览最多显示 5 行，短帖按内容收起。点击卡片可继续阅读，导出的内容保持完整。"
        >
          <time className="muted" dateTime="2026-12-20">
            2026-12-20
          </time>
        </Option>
        <Option
          title="Windows 11 同步兼容性"
          desc="修复启动或同步时窗口可能无响应的问题。标题栏按来源显示进度，同步完成后只刷新一次新闻列表。"
        >
          <time className="muted" dateTime="2026-12-20">
            2026-12-20
          </time>
        </Option>
        <Option
          title="新闻简报与订阅源"
          desc="今日重点最多显示 6 条，优先展示 Tibo 的额度重置预告和新模型发布。为部分 X 账号和媒体来源增加备用索引。"
        >
          <time className="muted" dateTime="2026-12-19">
            2026-12-19
          </time>
        </Option>
      </Group>
      <Group title="关于阅读数据">
        <Option title="本地数据" desc="收藏、阅读历史、翻译和推送记录保存在当前用户的数据目录。">
          <Button icon={<FolderOpen size={15} />} onClick={() => void run(() => window.tide.control('data'))}>
            数据目录
          </Button>
        </Option>
        <Option title="使用说明" desc="订阅源、提醒规则、备份和隐私说明。">
          <Button icon={<FileText size={15} />} onClick={() => void run(() => window.tide.control('help'))}>
            查看说明
          </Button>
        </Option>
        <Option title="开源许可" desc="速览采用 GPL-3.0-only。查看对应源码链接、许可全文及第三方组件声明。">
          <Button
            icon={<BookOpenText size={15} />}
            onClick={() => void run(() => window.tide.control('licenses'))}
          >
            许可清单
          </Button>
        </Option>
      </Group>
      <Group title="键盘快捷键">
        {Object.entries({
          快速搜索: 'Ctrl + K',
          立即刷新: 'Ctrl + R',
          后退或前进: 'Alt + ← / →',
          在列表中定位并打开报道: 'J / K · Enter',
          阅读时切换下一篇或上一篇: 'J / K',
          阅读时收藏或取消收藏: 'S',
          关闭阅读面板: 'Esc',
          我的收藏: 'Ctrl + B',
          打开设置: 'Ctrl + ,',
          关闭窗口: 'Ctrl + W',
          完全退出: 'Alt + F4 / Ctrl + Q'
        }).map(([name, key]) => (
          <Option key={name} title={name}>
            <kbd>{key}</kbd>
          </Option>
        ))}
      </Group>
      <p className="muted about-note">
        点开报道后，正文会铺满当前应用窗口，按 Esc
        返回列表。公开正文会缓存在本机，来源受限时会标明可用内容。新闻内容归原作者及发布机构所有。
      </p>
    </>
  )
}
export function PreferencesScreen() {
  const { tab, go, data } = useDesk()
  const [key, setKey] = useState<Secret | null>(null)
  return (
    <div className="settings-page">
      <div className="settings-head page-title">
        <div className="heading">
          <h1>设置</h1>
        </div>
        <nav className="pref-tabs" aria-label="设置分区">
          {(
            [
              ['read', '阅读与同步', BookOpenText],
              ['notify', '推送与提醒', BellRing],
              ['translate', 'AI 翻译与摘要', Languages],
              ['about', '关于', Info]
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              aria-current={id === tab ? 'page' : undefined}
              className={cx(id === tab && 'chosen')}
              key={id}
              onClick={() => go('settings', id)}
            >
              <Icon size={16} />
              {label}
              {id === tab && (
                <motion.span
                  className="pref-active"
                  layoutId="settings-tab"
                  transition={{ type: 'spring', stiffness: 415, damping: 35 }}
                />
              )}
            </button>
          ))}
        </nav>
      </div>
      {data.lockWarning && <div className="sync-hint">无法解密原有密钥，请用当前用户重新配置。</div>}
      <motion.section
        key={tab}
        initial={{ opacity: 0.6 }}
        animate={{ opacity: 1 }}
        transition={{ duration: data.prefs.motion ? 0.14 : 0 }}
      >
        {tab === 'read' ? (
          <ReadingSettings />
        ) : tab === 'notify' ? (
          <NotifySettings open={setKey} />
        ) : tab === 'translate' ? (
          <AiSettings open={setKey} />
        ) : (
          <About />
        )}
      </motion.section>
      <KeyPopup kind={key} close={() => setKey(null)} />
    </div>
  )
}
export function Alerts() {
  const { data, read, prefs: p, archive } = useDesk()
  const [mode, setMode] = usePageState('delivery-mode', '全部')
  const target = CHANNELS.filter((c) => p.channels[c])
    .map((c) => channelNames[c])
    .join('、')
  const list = data.deliveries.filter((d) => mode === '全部' || (mode === '已提交') === d.ok)
  return (
    <div className="settings-page">
      <Header title="通知中心" sub={data.deliveries.length + ' 条记录'}>
        <FocusHint>推送设置</FocusHint>
      </Header>
      <div className="notice-summary">
        <span className="channel-icon">
          <BellRing size={21} />
        </span>
        <div>
          <h3>{target || '推送通道已关闭'}</h3>
          <p>
            {[
              p.morning && '早报 ' + p.morningAt,
              p.weekly && '周日 ' + p.weeklyAt,
              p.breaking && '普通快讯 ≤ ' + p.maxAlerts + ' 条 / 天 · 高优先级另计',
              p.quiet && '免打扰 ' + p.quietFrom + ' – ' + p.quietTo
            ]
              .filter(Boolean)
              .join('　·　') || '暂未开启任何推送计划'}
          </p>
        </div>
      </div>
      <div className="split log-title">
        <h2>推送记录</h2>
        <Segmented options={['全部', '已提交', '未成功']} value={mode} onChange={setMode} />
      </div>
      {list.length ? (
        <div className="sheet">
          {list.map((d) => (
            <div key={d.id} className="option log">
              {d.ok ? (
                <CheckCircle2 size={17} className="success" />
              ) : (
                <CircleAlert size={17} className="err" />
              )}
              <div>
                <strong>{d.title}</strong>
                <p>
                  {channelNames[d.channel]} · {d.info}
                </p>
              </div>
              <div className="spacer" />
              <small>
                {dateLabel(d.time)} {clock(d.time)}
              </small>
              {d.storyId && data.entries.find((s) => s.id === d.storyId) ? (
                <button className="link" onClick={() => read(data.entries.find((s) => s.id === d.storyId)!)}>
                  阅读
                </button>
              ) : d.archive?.length ? (
                <button className="link" onClick={() => archive(d)}>
                  查看本期
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          icon={<Bell size={30} />}
          title="这里还没有推送记录"
          desc="发送测试、快讯或简报后，可在此查看通道的接收状态。"
          action={<FocusHint>管理通道</FocusHint>}
        />
      )}
    </div>
  )
}
const sourceLabels: Record<Source['group'], string> = {
  official: '官方',
  media: '媒体',
  github: 'GitHub',
  twitter: 'X 关注',
  custom: '自定义'
}
export function Sources() {
  const { data, run, now, refresh, sync, go, page } = useDesk()
  const [term, setTerm] = usePageState('sources-query', '')
  const [tab, setTab] = usePageState('source-kind', page === 'twitter-sources' ? 'X 关注' : '全部'),
    [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false)
  const [url, setUrl] = useState(''),
    [name, setName] = useState(''),
    [lang, setLang] = useState<'zh' | 'en'>('zh'),
    [filter, setFilter] = useState(false)
  const modal = useDialogs()
  const active = data.sources.filter((s) => s.enabled),
    failed = active.filter((s) => s.error)
  const subset = data.sources.filter(
    (s) =>
      (tab === '全部' ||
        tab === sourceLabels[s.group] ||
        (tab === '异常' && s.enabled && s.error) ||
        (tab === '已停用' && !s.enabled)) &&
      (s.name + ' ' + new URL(s.url).hostname + ' ' + (s.group === 'twitter' ? s.id.slice(2) : ''))
        .toLowerCase()
        .includes(term.trim().toLowerCase())
  )
  async function add() {
    setBusy(true)
    const ok = await run(() => window.tide.source('add', { url, name, lang, filter }), '订阅已添加')
    setBusy(false)
    if (ok) {
      setAdding(false)
      setName('')
      setUrl('')
      setLang('zh')
      setFilter(false)
      setTerm('')
      setTab('自定义')
    }
  }
  function remove(s: Source) {
    modal.confirm({
      title: '移除「' + s.name + '」？',
      content: '停止从这个地址获取新内容，保留已有收藏和阅读记录。',
      okText: '移除',
      cancelText: '取消',
      onOk: () => run(() => window.tide.source('remove', { id: s.id }), '已移除')
    })
  }
  return (
    <div className="settings-page">
      <Header title="订阅源" sub={'已启用 ' + active.length + ' / ' + data.sources.length}>
        {tab === 'X 关注' ? (
          <Button className="brief-link" onClick={() => go('twitter')}>
            查看帖文
            <ChevronRight size={14} />
          </Button>
        ) : (
          <Button className="brief-link" icon={<GitBranch size={15} />} onClick={() => go('github')}>
            浏览 GitHub 项目 <ChevronRight size={14} />
          </Button>
        )}
        <Button loading={!!sync} icon={<RefreshCw size={14} />} onClick={refresh}>
          {sync ? '正在同步' : '全部刷新'}
        </Button>
        {tab === 'X 关注' ? (
          <AddTwitter />
        ) : (
          <Button
            variant="default"
            icon={<Plus size={16} />}
            disabled={!!sync}
            onClick={() => setAdding(true)}
          >
            添加订阅
          </Button>
        )}
      </Header>
      <div className="split source-tabs">
        <Segmented
          options={[
            '全部',
            ...Object.values(sourceLabels).filter((s) => s !== 'GitHub'),
            '已停用',
            { value: '异常', label: '异常' + (failed.length ? ' ' + failed.length : '') }
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="searchbox source-search">
          <Search size={15} />
          <input
            placeholder="筛选来源或域名"
            aria-label="筛选来源或域名"
            value={term}
            maxLength={100}
            onChange={(e) => setTerm(e.target.value)}
          />
          {term && (
            <button aria-label="清空来源筛选" onClick={() => setTerm('')}>
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="source-total">
        <span>{subset.length} 个来源</span>
        <span>关闭来源会同步隐藏对应新闻</span>
      </div>
      <div className="sources-grid">
        {subset.map((s) => (
          <div key={s.id} className={cx('source-card', !s.enabled && 'disabled')}>
            <div className="split">
              <SourceIcon id={s.id} name={s.name} size={31} />
              <div className="source-name-box">
                <strong title={s.name}>{s.name}</strong>
                <p title={s.url}>
                  {s.group === 'twitter' ? 'x.com/' + s.id.slice(2) : new URL(s.url).hostname}
                </p>
              </div>
              <div className="spacer" />
              {(s.group === 'custom' || (s.group === 'twitter' && !xDefaults.some((x) => x.id === s.id))) && (
                <IconBtn label={'移除 ' + s.name} onClick={() => remove(s)} disabled={!!sync}>
                  <Trash2 size={15} />
                </IconBtn>
              )}
              <Toggle
                disabled={!!sync}
                label={'订阅 ' + s.name}
                value={s.enabled}
                set={(enabled) => void run(() => window.tide.source('toggle', { id: s.id, enabled }))}
              />
            </div>
            <div className="source-stats">
              <span>
                {isForum(s.id) ? '社区' : sourceLabels[s.group]} ·{' '}
                {officialX(s.id)
                  ? '官方 · 最高优先级'
                  : isCompanyX(s.id)
                    ? '官方账号'
                    : isExpertX(s.id)
                      ? '核心人物'
                      : s.group === 'twitter'
                        ? '公开帖文'
                        : s.lang === 'zh'
                          ? '中文'
                          : '英文'}
                {s.group === 'twitter' && s.xPriority && ' · 高优先级'}
              </span>
              <div className="spacer" />
              {!s.enabled ? (
                '已停用'
              ) : s.error ? (
                <span className="err" title={s.error}>
                  <CircleAlert size={13} />
                  {s.error}
                </span>
              ) : !s.lastSuccess ? (
                sync ? (
                  '正在同步'
                ) : (
                  '等待同步'
                )
              ) : (
                <>
                  <span className="ok-dot" />
                  {ago(s.lastSuccess, now)} · {s.count ?? 0} 条
                  {s.xIndexAt
                    ? s.xPartial
                      ? ' · 索引部分可读'
                      : ' · 公开索引'
                    : s.googleNews
                      ? ' · Google 新闻'
                      : ''}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {!subset.length && (
        <Empty
          icon={tab === '异常' ? <ShieldCheck size={32} /> : <Rss size={30} />}
          title={
            term
              ? '没有匹配的来源'
              : tab === '异常'
                ? '暂无异常来源'
                : tab === '已停用'
                  ? '所有来源都已启用'
                  : '暂未添加订阅'
          }
          desc={
            term
              ? '试试其他名称或域名。'
              : tab === '异常'
                ? '同步错误会在这里显示。'
                : tab === '已停用'
                  ? '关闭的来源会显示在这里。'
                  : '支持公开的 HTTPS RSS 和 Atom 订阅地址。'
          }
        />
      )}
      <Modal
        width={475}
        open={adding}
        onCancel={() => {
          if (!busy) setAdding(false)
        }}
        mask={{ closable: !busy }}
        title="添加 RSS 订阅"
        okText="验证并添加"
        cancelText="取消"
        onOk={() => void add()}
        confirmLoading={busy}
        okButtonProps={{ disabled: !url.trim() }}
      >
        <div className="v-fields">
          <label>
            订阅地址
            <Input
              value={url}
              maxLength={2048}
              placeholder="https://…/feed.xml"
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <label>
            来源名称（可选）
            <Input
              placeholder="留空时用网站域名"
              value={name}
              maxLength={32}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="split">
            <span>默认语言</span>
            <Segmented
              value={lang}
              onChange={setLang}
              options={[
                { label: '中文', value: 'zh' },
                { label: '英文', value: 'en' }
              ]}
            />
          </div>
          <div className="split">
            <span>只保留与 AI 相关的内容</span>
            <Toggle label="只保留与 AI 相关的内容" value={filter} set={setFilter} />
          </div>
          <small>请使用公开的 RSS 或 Atom 链接。订阅地址会保存在本机，请勿输入带有私人令牌的网址。</small>
        </div>
      </Modal>
    </div>
  )
}
