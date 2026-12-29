import { useEffect, useLayoutEffect, useState, useRef, type CSSProperties } from 'react'
import { Minus, Plus, RotateCcw, Type, FolderSearch, LoaderCircle } from 'lucide-react'
import { productSubtitle } from '../../package.json'
import { fontDefaults, fontSizes, validFamily, type Typography, type SizeKey } from '../shared/typography'
import { useDesk } from './common'
import { Button, Select, Popover } from './controls'
import { Slider } from './components/ui/slider'

// Keep Latin first in the stack. A CJK family usually contains its own ASCII glyphs.
const chineseSystem = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC"'
const latinSystem = '"Segoe UI Variable Text","Segoe UI",Arial'
function families(chinese: string, latin: string) {
  return [
    latin === 'system' ? latinSystem : JSON.stringify(latin),
    chinese === 'system' ? chineseSystem : JSON.stringify(chinese),
    '"Nunito","LXGW 975 Yuan SC",sans-serif'
  ].join(',')
}

export function useTypography({ chineseFont, latinFont, uiSize, newsSize, readerSize }: Typography) {
  useLayoutEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--ui', families(chineseFont, latinFont))
    root.style.setProperty('--ui-size', uiSize + 'px')
    root.style.setProperty('--storytitle', newsSize + 'px')
    root.style.setProperty('--reader-size', readerSize + 'px')
    root.dataset.round = String(chineseFont === fontDefaults.chineseFont)
    root.dataset.largeUi = String(uiSize > 15)
  }, [chineseFont, latinFont, uiSize, newsSize, readerSize])
}

type Lists = { chineseFont: string[]; latinFont: string[] }
const labels: Record<string, string> = {
  'LXGW 975 Yuan SC': '霞鹜 975 圆体',
  'Microsoft YaHei': '微软雅黑',
  'Microsoft YaHei UI': '微软雅黑 UI',
  SimSun: '宋体',
  NSimSun: '新宋体',
  SimHei: '黑体',
  KaiTi: '楷体',
  FangSong: '仿宋',
  DengXian: '等线',
  'Noto Sans CJK SC': '思源黑体 · Noto Sans SC',
  'Source Han Sans SC': '思源黑体',
  'Source Han Serif SC': '思源宋体',
  'LXGW WenKai': '霞鹜文楷',
  'PingFang SC': '苹方',
  MiSans: 'MiSans',
  system: '跟随系统'
}
const presets: Lists = {
  chineseFont: [
    'Microsoft YaHei',
    'DengXian',
    'SimSun',
    'KaiTi',
    'FangSong',
    'SimHei',
    'Source Han Sans SC',
    'Source Han Serif SC',
    'LXGW WenKai',
    'MiSans'
  ],
  latinFont: ['Segoe UI', 'Arial', 'Verdana', 'Tahoma', 'Calibri', 'Georgia', 'Times New Roman', 'Consolas']
}

// Give the first frame and any queued input priority over synchronous Windows
// font lookups. A fixed number of names can take very different times to probe.
function fontTurn() {
  return new Promise<void>((resolve) => {
    if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(), { timeout: 80 })
    else window.setTimeout(resolve, 0)
  })
}
// Compare two fallback faces to exclude missing and symbol-only fonts.
async function candidates(names: string[], signal?: AbortSignal): Promise<Lists> {
  await fontTurn()
  const ctx = document.createElement('canvas').getContext('2d')
  const result: Lists = { chineseFont: [], latinFont: [] }
  if (!ctx) return result
  const metrics = (family: string, text: string) => {
    ctx.font = '38px ' + family
    const m = ctx.measureText(text)
    return [
      m.width,
      m.actualBoundingBoxLeft,
      m.actualBoundingBoxRight,
      m.actualBoundingBoxAscent,
      m.actualBoundingBoxDescent
    ].join('/')
  }
  let start = performance.now()
  for (const name of new Set(names)) {
    if (performance.now() - start >= 4) {
      await fontTurn()
      start = performance.now()
    }
    if (signal?.aborted) break
    if (
      !validFamily(name) ||
      /^(?:Webdings|Wingdings|Symbol|Marlett|Segoe (?:MDL2|Fluent|UI (?:Symbol|Emoji)))/i.test(name)
    )
      continue
    const family = JSON.stringify(name) + ','
    if (
      metrics(family + '"LXGW 975 Yuan SC"', '速览阅读') ===
      metrics(family + '"Microsoft YaHei",serif', '速览阅读')
    ) {
      result.chineseFont.push(name)
    } else if (metrics(family + 'serif', 'AaBb 975') === metrics(family + 'monospace', 'AaBb 975')) {
      result.latinFont.push(name)
    }
  }
  return result
}
let localFonts: Lists | undefined
let commonFonts: Lists | undefined
function installedChoices(installed: { family: string }[]) {
  const aliases = new Map(Object.entries(labels).map(([name, label]) => [label, name]))
  return candidates([
    ...presets.chineseFont,
    ...presets.latinFont,
    ...installed.map(({ family }) => aliases.get(family) ?? family)
  ])
}
function choices(key: keyof Lists, selected: string, extra: Lists) {
  return [...new Set([fontDefaults[key], 'system', ...extra[key], selected])].map((value) => ({
    value,
    label: labels[value] || value
  }))
}

function SizeField({
  field,
  value,
  preview,
  commit
}: {
  field: SizeKey
  value: number
  preview: (v: number) => void
  commit: (v: number) => void
}) {
  const { label, min, max } = fontSizes[field]
  const step = (d: number) => {
    const v = Math.max(min, Math.min(max, value + d))
    commit(v)
  }
  return (
    <div className="size-field" data-size-field={field}>
      <span>{label}</span>
      <button type="button" aria-label={'减小' + label} disabled={value <= min} onClick={() => step(-1)}>
        <Minus size={14} />
      </button>
      <Slider
        aria-label={label}
        aria-valuetext={value + ' 像素'}
        min={min}
        max={max}
        step={1}
        value={[value]}
        onValueChange={([v]) => preview(v)}
        onValueCommit={([v]) => commit(v)}
      />
      <button type="button" aria-label={'增大' + label} disabled={value >= max} onClick={() => step(1)}>
        <Plus size={14} />
      </button>
      <output aria-label={label + '大小'}>
        {value} <small>px</small>
      </output>
    </div>
  )
}

function useFontChanges() {
  const { prefs, update } = useDesk()
  const [draft, setDraft] = useState<Partial<Typography>>({})
  const latest = useRef<Partial<Record<keyof Typography, symbol>>>({})
  const preview = (values: Partial<Typography>) => {
    const change = Symbol()
    for (const key of Object.keys(values) as (keyof Typography)[]) latest.current[key] = change
    setDraft((d) => ({ ...d, ...values }))
    return change
  }
  const save = async (values: Partial<Typography>) => {
    const change = preview(values)
    if (await update(values)) return
    // Another field may have saved successfully, or the same slider moved again.
    const failed = (Object.keys(values) as (keyof Typography)[]).filter((k) => latest.current[k] === change)
    if (failed.length)
      setDraft((current) => {
        const next = { ...current }
        for (const key of failed) delete next[key]
        return next
      })
  }
  useLayoutEffect(() => {
    setDraft((current) => {
      const next = { ...current }
      let removed = false
      for (const key of Object.keys(current) as (keyof Typography)[]) {
        if (prefs[key] === current[key]) {
          delete next[key]
          removed = true
        }
      }
      return removed ? next : current
    })
  }, [prefs])
  const current = { ...prefs, ...draft }
  const field = (key: SizeKey) => (
    <SizeField
      field={key}
      value={current[key]}
      preview={(v) => preview({ [key]: v })}
      commit={(v) => void save({ [key]: v })}
    />
  )
  return { current, field, save }
}

export function TypographySettings() {
  const { notify } = useDesk()
  const { current: p, save, field } = useFontChanges()
  const [more, setMore] = useState(localFonts)
  const [common, setCommon] = useState(commonFonts ?? presets)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (commonFonts || more) return
    const controller = new AbortController()
    const { signal } = controller
    void document.fonts
      .load('400 14px "LXGW 975 Yuan SC"', '速览阅读')
      .catch(() => {})
      .then(async () => {
        if (signal.aborted) return
        const available = await candidates([...presets.chineseFont, ...presets.latinFont], signal)
        if (signal.aborted) return
        commonFonts = available
        setCommon(available)
      })
    return () => controller.abort()
  }, [more])
  const load = async () => {
    if (busy) return
    setBusy(true)
    try {
      const query = (window as Window & { queryLocalFonts?: () => Promise<{ family: string }[]> })
        .queryLocalFonts
      if (!query) throw Error()
      const installed = await query.call(window)
      if (!installed.length) throw Error()
      localFonts = await installedChoices(installed)
      setMore(localFonts)
      notify('已加载本机字体，可在下拉框里搜索', 'success')
    } catch {
      notify('暂时无法读取本机字体，仍可使用已有选项。', 'info')
    } finally {
      setBusy(false)
    }
  }
  const changed = (Object.keys(fontDefaults) as (keyof Typography)[]).some(
    (key) => p[key] !== fontDefaults[key]
  )
  const picker = (key: keyof Lists, label: string) => (
    <div className="family-field">
      <span>{label}</span>
      <Select
        aria-label={label}
        showSearch
        className="font-picker"
        value={p[key]}
        options={choices(key, p[key], more || common)}
        onChange={(v) => void save({ [key]: v })}
        optionRender={(o) => (
          <span
            className="truncate"
            style={{
              fontFamily:
                key === 'chineseFont'
                  ? families(o.value, 'Nunito')
                  : families(fontDefaults.chineseFont, o.value)
            }}
          >
            {o.label}
          </span>
        )}
      />
    </div>
  )
  const style = {
    '--preview-ui': p.uiSize + 'px',
    '--preview-title': p.newsSize + 'px',
    '--preview-body': p.readerSize + 'px',
    fontFamily: families(p.chineseFont, p.latinFont)
  } as CSSProperties
  return (
    <section className="option-group fonts-group" aria-label="字体与字号">
      <div className="fonts-heading">
        <h2 data-setting-anchor tabIndex={-1}>
          字体与字号
        </h2>
        <Button
          size="small"
          variant="ghost"
          icon={<RotateCcw size={14} />}
          disabled={!changed}
          onClick={() => void save(fontDefaults)}
        >
          恢复默认字体与字号
        </Button>
      </div>
      <div className="sheet fonts-sheet">
        <div className="font-controls">
          {picker('chineseFont', '中文字体')}
          {picker('latinFont', '英文字体')}
          <button
            type="button"
            className="load-fonts"
            disabled={busy}
            title="仅在本机读取字体名称，不上传字体或字体列表"
            onClick={() => void load()}
          >
            {busy ? <LoaderCircle className="animate-spin" size={14} /> : <FolderSearch size={14} />}
            {busy ? '正在读取字体…' : more ? '重新读取本机字体' : '加载更多本机字体'}
          </button>
          <div className="size-controls">
            {field('uiSize')}
            {field('newsSize')}
            {field('readerSize')}
          </div>
        </div>
        <div className="type-preview" style={style}>
          <div className="preview-caption">
            <Type size={14} aria-hidden />
            实时预览
          </div>
          <div className="preview-copy">
            <div className="preview-interface">
              今日速览 <span>·</span> {productSubtitle}
            </div>
            <h3>用 Codex 开发首个 AI 应用</h3>
            <p>
              用一句话描述你想做的工具。
              <br />
              Start with a short prompt.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

export function ReaderFontMenu() {
  const [open, setOpen] = useState(false)
  const { field, save, current } = useFontChanges()
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      content={
        <div className="reader-fonts">
          {field('readerSize')}
          <button
            type="button"
            className="link"
            disabled={current.readerSize === fontDefaults.readerSize}
            onClick={() => void save({ readerSize: fontDefaults.readerSize })}
          >
            恢复默认字号
          </button>
        </div>
      }
    >
      <button type="button" className="icon-btn" aria-label="调整正文字号" title="调整正文字号">
        <Type size={17} />
      </button>
    </Popover>
  )
}
