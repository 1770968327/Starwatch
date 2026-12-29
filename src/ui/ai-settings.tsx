import { useEffect, useState, useRef } from 'react'
import { Button, Select, Switch, Tooltip } from './controls'
import {
  Activity,
  CheckCircle2,
  Cloud,
  HardDrive,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  SquareTerminal
} from 'lucide-react'
import { ago, clock, cloudPaused, codexPaused, type CodexInfo, type SummaryProvider } from '../shared/model'
import { useDesk, cx } from './common'
import { UsageEntry, useUsageToday } from './usage'
import { protection } from '../shared/usage'

const elapsed = (ms: number) => (ms >= 1000 ? (ms / 1000).toFixed(2) + ' 秒' : ms + ' ms')
const cliStates = {
  missing: '未检测到 CLI',
  'signed-out': '未登录',
  unsupported: '版本不支持',
  unavailable: '暂不可用'
}

function Timer({ started }: { started: number }) {
  const [duration, set] = useState(() => Math.max(0, Date.now() - started))
  useEffect(() => {
    const id = setInterval(() => set(Math.max(0, Date.now() - started)), 200)
    return () => clearInterval(id)
  }, [started])
  return (
    <span className="probe-clock" aria-live="off">
      <LoaderCircle size={13} className="spin" />
      等待回复 · {(duration / 1000).toFixed(1)} 秒
    </span>
  )
}

export function AiSettings({ open }: { open: (v: 'ai') => void }) {
  const { data, prefs: p, animated, update, run, reload, now, notify } = useDesk()
  const [info, setInfo] = useState<CodexInfo>()
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  const [starting, setStarting] = useState(false)
  const scan = useRef(0)
  const configured = data.secrets.ai
  const api = data.modelCheck
  const selected: SummaryProvider = p.aiProvider === 'api' && !configured ? 'local' : p.aiProvider
  const usage = useUsageToday()
  const blocked = usage.today && protection(usage.today).reason
  const useCodex = selected === 'codex'
  const automatic = useCodex ? p.codexAutoTranslate : p.autoTranslate
  const paused = useCodex ? codexPaused(data.codexCheck) : cloudPaused(api)
  const models = info?.models ?? []
  const chosen = p.codexModel || models[0]?.id || ''
  const listed = models.some((m) => m.id === chosen)
  const ready = info?.status === 'ready'
  const testing = data.testingCodex
  const probes = data.codexProbes ?? []
  const probe = probes.find((t) => t.model === chosen)
  const login =
    info?.login === 'chatgpt' ? 'ChatGPT 已登录' : info?.login === 'api' ? 'API Key 已登录' : '已登录'
  const state = scanning || !info ? 'checking' : info.status
  const health = data.codexCheck
  async function inspect(refresh: boolean) {
    const id = ++scan.current
    setScanning(true)
    try {
      const result = await window.tide.codexInfo(refresh)
      if (id === scan.current) setInfo(result)
    } catch {
      if (id === scan.current)
        setInfo({ status: 'unavailable', models: [], message: '无法读取 Codex CLI 信息，请刷新。' })
    } finally {
      if (id === scan.current) setScanning(false)
    }
  }
  useEffect(() => {
    void inspect(false)
    return () => {
      scan.current++
    }
  }, [])
  async function save(changes: Parameters<typeof update>[0]) {
    if (saving) return
    setSaving(true)
    try {
      await update(changes)
    } finally {
      setSaving(false)
    }
  }
  async function choose(next: SummaryProvider) {
    if (next === selected) return
    if (next === 'api' && !configured) {
      open('ai')
      return
    }
    if (next === 'codex' && (!listed || !ready)) return
    await save({ aiProvider: next, ...(next === 'codex' ? { codexModel: chosen } : {}) })
  }
  function radio(key: SummaryProvider, name: string, disabled = false) {
    return (
      <input
        type="radio"
        name="summary-provider"
        aria-label={name}
        checked={selected === key}
        disabled={saving || disabled}
        onChange={() => void choose(key)}
      />
    )
  }
  async function verify() {
    if (checking) return
    setChecking(true)
    await run(async () => {
      await window.tide.checkModel()
      await reload()
    })
    setChecking(false)
  }
  async function test() {
    if (testing || starting || !ready || !listed) return
    setStarting(true)
    try {
      await run(async () => {
        const result = await window.tide.testCodex(chosen)
        if (!result) notify('已取消延迟测试', 'info')
        await reload()
      })
    } finally {
      setStarting(false)
    }
  }
  const codeNote = info?.message || (ready && !listed ? '上次选择的模型已不在列表中，请重新选择。' : '')
  return (
    <>
      <section className="option-group ai-settings">
        <h2 data-setting-anchor tabIndex={-1}>
          正文翻译与摘要
        </h2>
        <p>打开文章后点「翻译全文」，可切换中文、双语和原文。暂停后可从已保存的进度继续。</p>
        <div className="sheet provider-sheet" role="group" aria-label="翻译与摘要服务">
          <div className={cx('provider-row', useCodex && 'chosen-provider')} data-provider="codex">
            <label className="provider-label">
              {radio('codex', 'Codex CLI', !ready || !listed || scanning)}
              <span className="provider-mark terminal">
                <SquareTerminal size={20} />
              </span>
              <span className="provider-copy">
                <span className="provider-name">Codex CLI {useCodex && <small>当前</small>}</span>
                <span className="provider-desc" role="status" aria-atomic="true">
                  <span className="cli-login" data-state={state}>
                    <i aria-hidden="true" className={animated && state === 'ready' ? 'merged' : undefined} />
                    {state === 'checking'
                      ? '正在检测本机 CLI…'
                      : state === 'ready'
                        ? login
                        : cliStates[state]}
                  </span>
                  {info?.version && <span>v{info.version}</span>}
                  {ready && <span>{models.length} 个模型</span>}
                </span>
              </span>
            </label>
            <div className="provider-tools cli-tools">
              <Tooltip title="从 Codex CLI 刷新模型列表和登录状态">
                <Button
                  variant="ghost"
                  aria-label="刷新模型"
                  aria-busy={scanning}
                  disabled={!!testing || scanning || saving}
                  icon={<RefreshCw size={15} className={scanning && animated ? 'spin' : ''} />}
                  onClick={() => void inspect(true)}
                />
              </Tooltip>
              <Select
                aria-label="Codex 模型"
                className="cli-model"
                showSearch
                placeholder={scanning ? '检测中…' : '选择模型'}
                loading={scanning}
                disabled={!ready || !!testing || saving || scanning}
                value={listed ? chosen : undefined}
                onChange={(codexModel: string) => void save({ codexModel })}
                popupMatchSelectWidth={268}
                options={models.map((m) => ({ value: m.id, label: m.label }))}
                optionRender={(option) => {
                  const r = probes.find((item) => item.model === option.value)
                  return (
                    <div className="cli-option">
                      <span>{option.label}</span>
                      {r && (
                        <small className={r.status === 'ready' ? 'passed' : 'attention'}>
                          {r.status === 'ready' ? elapsed(r.elapsedMs) : '未通过'}
                        </small>
                      )}
                    </div>
                  )
                }}
              />
              {testing ? (
                <Button
                  danger
                  aria-label="取消测试"
                  onClick={() => void run(() => window.tide.cancelCodexTest())}
                >
                  取消测试
                </Button>
              ) : (
                <Button
                  variant="default"
                  aria-label="测试延迟"
                  icon={<Activity size={15} />}
                  disabled={!listed || scanning || saving || starting}
                  onClick={() => void test()}
                  title="发送一次简短请求并测量完整响应时间，会使用 Codex 额度"
                >
                  测试延迟
                </Button>
              )}
            </div>
            <div className="cli-extra" role="status" aria-live={testing ? 'off' : 'polite'}>
              {codeNote && <span className="attention">{codeNote}</span>}
              {testing ? (
                <Timer started={testing.started} />
              ) : probe && ready && listed ? (
                <span className={cx('probe-result', probe.status === 'ready' ? 'passed' : 'attention')}>
                  {probe.status === 'ready' ? (
                    <>
                      <CheckCircle2 size={13} />
                      完整响应{' '}
                      <b title={probe.elapsedMs.toLocaleString('zh-CN') + ' ms'}>
                        {elapsed(probe.elapsedMs)}
                      </b>
                    </>
                  ) : (
                    probe.message
                  )}
                  <time title={new Date(probe.time).toLocaleString('zh-CN')}>
                    {clock(probe.time)} · {ago(probe.time, now)}
                  </time>
                </span>
              ) : ready && listed ? (
                <span>
                  {useCodex
                    ? '使用已登录的 Codex CLI 翻译正文或生成摘要，模型请求需要联网。'
                    : '在本机运行 CLI，模型请求需要联网。可先测速，再点选左侧启用。'}
                </span>
              ) : null}
              {useCodex && health && health.status !== 'ready' && health.message !== probe?.message && (
                <span className="attention">{health.message}</span>
              )}
            </div>
            <UsageEntry {...usage} />
          </div>
          <div className={cx('provider-row', selected === 'api' && 'chosen-provider')} data-provider="api">
            <label className="provider-label">
              {radio('api', 'API 服务')}
              <span className="provider-mark cloud">
                <Cloud size={20} />
              </span>
              <span className="provider-copy">
                <span className="provider-name">
                  {configured ? p.aiModel : 'API 服务'}
                  {selected === 'api' && <small>当前</small>}
                </span>
                <span className="provider-desc">
                  {configured ? new URL(p.aiUrl).hostname : '兼容 Chat Completions 的 HTTPS 接口'}
                </span>
              </span>
            </label>
            <div className="provider-tools">
              {configured && (
                <Button
                  aria-label="验证连接"
                  aria-busy={checking}
                  loading={checking}
                  disabled={checking}
                  onClick={() => void verify()}
                  title="仅请求模型列表，不提交文章内容"
                >
                  验证连接
                </Button>
              )}
              <Button
                variant={configured ? 'outline' : 'default'}
                icon={<KeyRound size={14} />}
                onClick={() => open('ai')}
              >
                {configured ? '修改配置' : '配置模型'}
              </Button>
            </div>
            {configured && api && (
              <div
                className={cx('cli-extra', 'model-check', api.status === 'ready' ? 'passed' : 'attention')}
                role="status"
              >
                {api.message}{' '}
                {api.elapsedMs && api.status === 'ready' ? '模型列表耗时 ' + elapsed(api.elapsedMs) : ''}
                <time>{ago(api.time, now)}</time>
              </div>
            )}
          </div>
          <div
            className={cx('provider-row', selected === 'local' && 'chosen-provider')}
            data-provider="local"
          >
            <label className="provider-label">
              {radio('local', '本地翻译与摘录')}
              <span className="provider-mark offline">
                <HardDrive size={19} />
              </span>
              <span className="provider-copy">
                <span className="provider-name">
                  本地翻译与摘录{selected === 'local' && <small>当前</small>}
                </span>
                <span className="provider-desc">支持英文全文翻译和要点摘录，无需密钥。</span>
              </span>
            </label>
            <span className="local-ready">
              <CheckCircle2 size={15} />
              离线可用
            </span>
          </div>
        </div>
        <h2 data-setting-anchor tabIndex={-1}>
          自动处理
        </h2>
        <div className="sheet auto-sheet">
          <div className="option">
            <div>
              <strong>早报 AI 评分</strong>
              <p>
                Codex 整理早报时给入选消息打 0–10 分并说明依据。沿用早报额度保护，不额外调用。下次整理时生效。
              </p>
            </div>
            <Select
              aria-label="早报 AI 评分"
              value={p.scoreFocus}
              style={{ width: 160 }}
              options={[
                { value: 'balanced', label: '均衡关注' },
                { value: 'tools', label: '工具与开源' },
                { value: 'research', label: '研究与模型' }
              ]}
              onChange={(scoreFocus) => void update({ scoreFocus })}
            />
          </div>
          {useCodex && (
            <div className="option">
              <div>
                <strong>Codex 自动整理早报</strong>
                <p className={blocked && p.codexDaily ? 'ai-paused' : undefined}>
                  {blocked && p.codexDaily
                    ? blocked + '，自动整理已暂停。'
                    : '每天 ' +
                      p.morningAt +
                      ' 整理近 24 小时的新闻和 X 回复，最多精选 30 条。提交标题、来源、原文摘录和回复上文，消耗 Codex 额度。'}
                </p>
              </div>
              <Switch
                aria-label="Codex 自动整理早报"
                checked={p.codexDaily}
                disabled={saving}
                onChange={(codexDaily) => void save({ codexDaily })}
              />
            </div>
          )}
          <div className="option">
            <div>
              <strong>自动生成高分英文新闻摘要</strong>
              <p
                className={
                  selected !== 'local' && automatic && (paused || (useCodex && blocked))
                    ? 'ai-paused'
                    : undefined
                }
              >
                {selected === 'local'
                  ? '离线模式仅在阅读页手动生成。'
                  : useCodex && blocked && automatic
                    ? blocked + '，自动摘要已暂停。次日或调整上限后可恢复。'
                    : paused && automatic
                      ? '当前服务自动摘要已暂停，验证成功后恢复。'
                      : (useCodex ? '通过 Codex CLI' : '通过 API') +
                        ' 处理重要度不低于 73 的新增报道，每天最多 12 次。全文翻译只在点击时启动。'}
              </p>
            </div>
            <Switch
              aria-label="自动生成高分英文新闻摘要"
              checked={selected !== 'local' && automatic}
              disabled={
                saving ||
                selected === 'local' ||
                (!automatic && (paused || (useCodex && (!listed || !ready || scanning))))
              }
              onChange={(v) => void save(useCodex ? { codexAutoTranslate: v } : { autoTranslate: v })}
            />
          </div>
        </div>
      </section>
      <div className="explain ai-explain">
        <ShieldCheck size={18} />
        <p>
          延迟测试发送一条固定短消息，从启动 CLI 计时到收到完整回复，会消耗少量 Codex 额度。API
          验证只读取模型列表。两种测试均不发送新闻。在线摘要会提交标题、来源和部分正文，在线全文翻译会分批提交可读文字，可能产生费用。
        </p>
      </div>
    </>
  )
}
