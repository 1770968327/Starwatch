import { TypographySettings } from './typography'
import { productName, productSubtitle } from '../../package.json'
import { FilterReview, PublisherSettings } from './quality'
import { AddTwitter } from './twitter'
import { isForum } from '../shared/channels'
import { isCompanyX, isExpertX, officialX, xDefaults } from '../shared/official'
import { motion } from 'motion/react'
import { useMarker } from './effects'
import { AiSettings } from './ai-settings'
import React, { useState, useEffect, useRef, useMemo } from 'react'
import { Popover, PopoverTrigger, PopoverContent } from './components/ui/popover'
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
  Clock3,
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
  ListTree,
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
  norm,
  type Channel,
  type Secret as Credential,
  type Source
} from '../shared/model'
import {
  Empty,
  FocusHint,
  Header,
  IconBtn,
  SourceIcon,
  cx,
  usePageState,
  useDesk,
  useReducedMotion
} from './common'

function Group({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="option-group">
      <h2 data-setting-anchor tabIndex={-1}>
        {title}
      </h2>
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
  const { prefs: p, appearance, update, notify } = useDesk()
  const [filter, setFilter] = useState('')
  const reduced = useReducedMotion()
  const blockedInput = useRef<HTMLInputElement>(null)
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
            aria-label="内容筛选"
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
            aria-label="主题"
            value={appearance.theme}
            onChange={(v) => void update({ theme: v as typeof p.theme })}
            options={[
              { label: '浅色', value: 'light', icon: <Sun size={14} /> },
              { label: '深色', value: 'dark', icon: <Moon size={14} /> },
              { label: '跟随系统', value: 'system', icon: <Monitor size={14} /> }
            ]}
          />
        </Option>
        <Option
          title="交互动效"
          desc={
            reduced && appearance.motion
              ? 'Windows 已关闭动画，速览将跟随系统减少动态效果。'
              : '控制页面切换、主题过渡和收藏粒子等效果。'
          }
        >
          <Toggle label="交互动效" value={appearance.motion} set={(motion) => void update({ motion })} />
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
            ref={blockedInput}
            aria-label="屏蔽关键词"
            value={filter}
            maxLength={40}
            placeholder="输入关键词后按回车"
            onChange={(e) => setFilter(e.target.value)}
            onPressEnter={async (e) => {
              if (e.nativeEvent.isComposing) return
              const v = filter.trim()
              if (!v) return
              if (p.blocked.some((word) => norm(word) === norm(v))) {
                notify('已屏蔽这个关键词', 'info')
                return
              }
              if (p.blocked.length >= 40) {
                notify('最多添加 40 个屏蔽词', 'info')
                return
              }
              if (await update({ blocked: [...p.blocked, v] })) setFilter('')
            }}
          />
          <div className="chips">
            {p.blocked.map((v) => (
              <button
                key={v}
                aria-label={'解除屏蔽 ' + v}
                onClick={async () => {
                  if (await update({ blocked: p.blocked.filter((w) => w !== v) }))
                    blockedInput.current?.focus({ preventScroll: true })
                }}
              >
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
        <Option
          title="优先检查重点 X 账号"
          desc="开启自动更新后，每 10 分钟单独检查官方和高优先级账号。网络故障或限流时会延后重试。"
        >
          <Toggle
            label="优先检查重点 X 账号"
            value={p.fastPriority}
            set={(fastPriority) => void update({ fastPriority })}
          />
        </Option>
        <Option
          title="直接读取 Reddit 社区"
          desc="尝试读取 LocalLLaMA 和 ClaudeAI 的公开新帖。访问失败时改用 Hacker News 收录的链接。"
        >
          <Toggle
            label="直接读取 Reddit 社区"
            value={p.redditDirect}
            set={(redditDirect) => void update({ redditDirect })}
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
    <div className="option channel" data-enabled={p.channels[c]}>
      <div className={cx('channel-icon', c)} aria-hidden>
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
          title="界面与交互动效"
          desc="同步时查看实时进度，收藏后获得操作反馈。可在「阅读与同步」中快速定位到外观设置，随时关闭动效。"
        >
          <span className="muted">{data.version}</span>
        </Option>
        <Option
          title="GitHub 搜索与本地翻译"
          desc="GitHub 仅返回部分结果时仍收录符合条件的项目。X 帖文和简报引用支持原文对照翻译。"
        >
          <span className="muted">4.0.2</span>
        </Option>
        <Option
          title="简报原文预览"
          desc="原文预览最多显示 5 行，短帖按内容收起。点击卡片可继续阅读，导出的内容保持完整。"
        >
          <time className="muted" dateTime="2026-12-20">
            2026-12-20
          </time>
        </Option>
        <Option
          title="主动搜索与采集恢复"
          desc="在我的关注里选择联网搜索词，在订阅源查看异常并重试。高优先级 X 账号可独立检查，Codex 早报新增评分依据。"
        >
          <span className="muted">4.0.0</span>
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
// Build the menu from visible headings, keeping it in sync with conditional groups.
function SettingsJump() {
  const trigger = useRef<HTMLButtonElement>(null)
  const target = useRef<HTMLElement | null>(null)
  const [sections, setSections] = useState<HTMLElement[]>([])
  const [open, setOpen] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={(show) => {
        if (show) {
          target.current = null
          const page = trigger.current?.closest('.settings-page')
          setSections(Array.from(page?.querySelectorAll<HTMLElement>('[data-setting-anchor]') || []))
        }
        setOpen(show)
      }}
    >
      <PopoverTrigger asChild>
        <button className="settings-jump" ref={trigger} aria-label="快速定位" title="快速定位">
          <ListTree size={16} />
          <span>快速定位</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="settings-jump-list"
        align="end"
        sideOffset={7}
        aria-label="跳到设置分组"
        onCloseAutoFocus={(event) => {
          const heading = target.current
          if (!heading?.isConnected) return
          event.preventDefault()
          heading.focus({ preventScroll: true })
          heading.scrollIntoView({
            block: 'start',
            behavior: document.documentElement.dataset.motion === 'yes' ? 'smooth' : 'instant'
          })
          target.current = null
        }}
      >
        {sections.map((heading) => (
          <button
            key={heading.textContent}
            onClick={() => {
              target.current = heading
              setOpen(false)
            }}
          >
            {heading.textContent}
            <ChevronRight size={14} />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
export function PreferencesScreen() {
  const { tab, go, data, animated } = useDesk()
  const marker = useMarker(tab, animated)
  const [key, setKey] = useState<Secret | null>(null)
  return (
    <div className="settings-page">
      <div className="settings-head page-title">
        <div className="heading">
          <h1>设置</h1>
        </div>
        <nav
          className="pref-tabs"
          aria-label="设置分区"
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) return
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
            const buttons = Array.from(e.currentTarget.querySelectorAll('button'))
            const current = buttons.indexOf(e.target as HTMLButtonElement)
            if (current < 0) return
            e.preventDefault()
            const next =
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? buttons.length - 1
                  : (current + buttons.length + (e.key === 'ArrowLeft' ? -1 : 1)) % buttons.length
            buttons[next].focus()
          }}
        >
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
              {id === tab && <span ref={marker.ref} aria-hidden className="pref-active" />}
            </button>
          ))}
        </nav>
        <SettingsJump key={tab} />
      </div>
      {data.lockWarning && <div className="sync-hint">无法解密原有密钥，请用当前用户重新配置。</div>}
      <motion.section
        key={tab}
        initial={animated ? { opacity: 0.72 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: animated ? 0.17 : 0 }}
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
  const articles = useMemo(() => new Map(data.entries.map((s) => [s.id, s])), [data.entries])
  const schedule = [
    p.morning && '早报 ' + p.morningAt,
    p.weekly && '周日 ' + p.weeklyAt,
    p.breaking && '普通快讯 ≤ ' + p.maxAlerts + ' 条 / 天 · 高优先级另计',
    p.quiet && '免打扰 ' + p.quietFrom + ' – ' + p.quietTo
  ].filter(Boolean)
  return (
    <div className="settings-page">
      <Header title="通知中心" sub={data.deliveries.length + ' 条记录'}>
        <FocusHint>推送设置</FocusHint>
      </Header>
      <div className="notice-summary" data-enabled={!!target}>
        <span className="channel-icon">
          <BellRing size={21} />
        </span>
        <div>
          <h3>{target || '推送通道已关闭'}</h3>
          <p className="notice-schedule">
            <Clock3 size={14} aria-hidden />
            {schedule.length
              ? schedule.map((item) => <span key={String(item)}>{item}</span>)
              : '暂未开启任何推送计划'}
          </p>
        </div>
      </div>
      <div className="split log-title">
        <h2>
          推送记录 <small role="status">{list.length} 条</small>
        </h2>
        <Segmented
          aria-label="推送状态"
          options={['全部', '已提交', '未成功']}
          value={mode}
          onChange={setMode}
        />
      </div>
      {list.length ? (
        <div className="sheet">
          {list.map((d) => {
            const article = d.storyId ? articles.get(d.storyId) : undefined
            return (
              <div key={d.id} className="option log">
                {d.ok ? (
                  <CheckCircle2 size={17} role="img" aria-label="已提交" className="success" />
                ) : (
                  <CircleAlert size={17} role="img" aria-label="未成功" className="err" />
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
                {article ? (
                  <button className="link" onClick={() => read(article)}>
                    阅读
                  </button>
                ) : d.archive?.length ? (
                  <button className="link" onClick={() => archive(d)}>
                    查看本期
                  </button>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <Empty
          icon={<Bell size={30} />}
          title={data.deliveries.length ? '暂无「' + mode + '」记录' : '这里还没有推送记录'}
          desc={
            data.deliveries.length
              ? '可以切换到「全部」查看其他推送记录。'
              : '发送测试、快讯或简报后，可在此查看通道的接收状态。'
          }
          action={
            data.deliveries.length ? (
              <Button onClick={() => setMode('全部')}>查看全部记录</Button>
            ) : (
              <FocusHint>管理通道</FocusHint>
            )
          }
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
  const { data, run, now, refresh, sync, go, page, notify } = useDesk()
  const [term, setTerm] = usePageState('sources-query', '')
  const field = useRef<HTMLInputElement>(null)
  const [retrying, setRetrying] = useState(false)
  const [tab, setTab] = usePageState('source-kind', page === 'twitter-sources' ? 'X 关注' : '全部'),
    [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false)
  const [url, setUrl] = useState(''),
    [name, setName] = useState(''),
    [lang, setLang] = useState<'zh' | 'en'>('zh'),
    [filter, setFilter] = useState(false)
  const modal = useDialogs()
  const sources = useMemo(
    () =>
      data.sources.map((s) => {
        let domain = ''
        try {
          domain = new URL(s.url).hostname
        } catch {
          domain = '地址无效'
        }
        const status = !s.enabled
          ? 'off'
          : s.error
            ? 'failed'
            : s.partial || s.xPartial
              ? 'partial'
              : s.lastSuccess
                ? 'ok'
                : 'pending'
        const haystack = norm([s.name, domain, s.group === 'twitter' ? s.id.slice(2) : ''].join(' '))
        return { source: s, domain, status, haystack } as const
      }),
    [data.sources]
  )
  const health = useMemo(() => {
    const counts = { off: 0, failed: 0, partial: 0, ok: 0, pending: 0 }
    for (const { status } of sources) counts[status]++
    return counts
  }, [sources])
  const active = sources.length - health.off
  const issues = health.failed + health.partial
  async function retry() {
    if (sync || retrying) return
    setRetrying(true)
    await run(async () => {
      const result = await window.tide.refresh('failed')
      notify(
        '已检查 ' + result.total + ' 个来源，' + result.failed + ' 个未连接或限流中',
        result.failed ? 'info' : 'success'
      )
    })
    setRetrying(false)
  }
  const needle = norm(term)
  const subset = sources.filter(
    ({ source: s, status, haystack }) =>
      (tab === '全部' ||
        tab === sourceLabels[s.group] ||
        (tab === '异常' && (status === 'failed' || status === 'partial')) ||
        (tab === '已停用' && !s.enabled)) &&
      haystack.includes(needle)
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
      <Header title="订阅源" sub={'已启用 ' + active + ' / ' + data.sources.length}>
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
      <section className="health-strip" aria-label="采集状态" aria-busy={!!sync}>
        <strong>采集状态</strong>
        <span className="health-ok health-count">正常 {health.ok}</span>
        <button
          className="health-issues"
          title={tab === '异常' ? '查看全部来源' : '只看异常来源'}
          aria-pressed={tab === '异常'}
          onClick={() => {
            setTerm('')
            setTab(tab === '异常' ? '全部' : '异常')
          }}
        >
          <span className="health-count health-partial">部分可用 {health.partial}</span>
          <span className="health-count health-failed">失败 {health.failed}</span>
        </button>
        <span className="health-count">待检查 {health.pending}</span>
        <div className="spacer" />
        <Button disabled={!!sync || !issues} onClick={() => void retry()} loading={retrying}>
          重试异常来源
        </Button>
        {!!active && (
          <div className="health-meter" aria-hidden>
            {(['ok', 'partial', 'failed', 'pending'] as const).map((key) => (
              <span key={key} className={'health-' + key} style={{ flexGrow: health[key] }} />
            ))}
          </div>
        )}
      </section>
      <div className="split source-tabs">
        <Segmented
          aria-label="来源类型"
          options={[
            '全部',
            ...Object.values(sourceLabels).filter((s) => s !== 'GitHub'),
            '已停用',
            { value: '异常', label: '异常' + (issues ? ' ' + issues : '') }
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="searchbox source-search">
          <Search size={15} />
          <input
            ref={field}
            placeholder="筛选来源或域名"
            aria-label="筛选来源或域名"
            value={term}
            maxLength={100}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) setTerm('')
            }}
            onChange={(e) => setTerm(e.target.value)}
          />
          {term && (
            <button
              aria-label="清空来源筛选"
              onClick={() => {
                setTerm('')
                field.current?.focus()
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="source-total">
        <span role="status">{subset.length} 个来源</span>
        <span>关闭来源会同步隐藏对应新闻</span>
      </div>
      <div className="sources-grid">
        {subset.map(({ source: s, domain, status }) => (
          <div key={s.id} className={cx('source-card', !s.enabled && 'disabled')} data-health={status}>
            <div className="split">
              <SourceIcon id={s.id} name={s.name} size={31} />
              <div className="source-name-box">
                <strong title={s.name}>{s.name}</strong>
                <p title={s.url}>{s.group === 'twitter' ? s.url.replace('https://', '') : domain}</p>
              </div>
              <div className="spacer" />
              {(s.group === 'custom' || (s.group === 'twitter' && !xDefaults.some((x) => x.id === s.id))) && (
                <IconBtn label={'移除 ' + s.name} onClick={() => remove(s)} disabled={!!sync}>
                  <Trash2 size={15} />
                </IconBtn>
              )}
              {s.searchTerm ? (
                <button className="link" onClick={() => go('following')}>
                  管理搜索
                </button>
              ) : (
                <Toggle
                  disabled={!!sync}
                  label={'订阅 ' + s.name}
                  value={s.enabled}
                  set={(enabled) => void run(() => window.tide.source('toggle', { id: s.id, enabled }))}
                />
              )}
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
                {s.group === 'twitter' && s.xPriority && !officialX(s.id) && (
                  <span className="source-priority">高优先级</span>
                )}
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
                  <span className="source-freshness">
                    <span className="ok-dot" />
                    {ago(s.lastSuccess, now)} · {s.count ?? 0} 条
                    {s.xIndexAt
                      ? s.xPartial
                        ? ' · 索引部分可读'
                        : ' · 公开索引'
                      : s.googleNews
                        ? ' · Google 新闻'
                        : ''}
                  </span>
                </>
              )}
            </div>
            {s.enabled &&
              (s.error ||
                s.partial ||
                (s.xPartial && !s.xIndexAt) ||
                (s.route && s.route !== '订阅源' && s.group !== 'twitter')) && (
                <div className="health-detail">
                  {s.error
                    ? '连续失败 ' +
                      (s.failures || 1) +
                      ' 次' +
                      (s.lastSuccess ? ' · 上次成功 ' + ago(s.lastSuccess, now) : '') +
                      (data.prefs.interval && s.retryAt && s.retryAt > now
                        ? ' · 约 ' + Math.ceil((s.retryAt - now) / 60000) + ' 分钟后重试'
                        : '')
                    : [s.route, s.partial || (s.xPartial && '公开索引部分可读')].filter(Boolean).join(' · ')}
                </div>
              )}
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
        title="添加公开订阅"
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
              aria-label="默认语言"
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
          <small>
            支持 RSS、Atom、Telegram 公开频道（t.me/频道名）与 Bluesky
            主页（bsky.app/profile/账号）。请填写完整 HTTPS 地址，不要附带私人令牌。
          </small>
        </div>
      </Modal>
    </div>
  )
}
