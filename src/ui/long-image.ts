import { issueNumber, two, type Paper, originalText } from '../shared/daily'
import { dateLabel, clock, teaser } from '../shared/model'
import { productSubtitle } from '../../package.json'

const ink = '#10213e',
  blue = '#2056cb',
  muted = '#506482',
  paper = '#ffffff',
  wash = '#eff5ff'
async function image(src: string) {
  const pic = new Image()
  pic.src = src
  try {
    await pic.decode()
    return pic
  } catch {
    return
  }
}

// The same measured lines drive pagination and drawing, independent of scroll,
// expanded cards, display scale and the WebView's current theme.
export async function exportPaper(data: Paper, images: boolean, status: (v: string) => void) {
  if (!data.cards.length) throw Error('本期暂无可导出的消息')
  const [art] = await Promise.all([image('orbit.webp'), document.fonts.ready])
  const pictures = new Map<string, HTMLImageElement>()
  const queue = images ? data.cards.filter((c) => c.story.image) : []
  const total = queue.length
  let done = 0
  await Promise.all(
    Array.from({ length: Math.min(total, 5) }, async () => {
      while (queue.length) {
        const c = queue.shift()!
        try {
          const url = await window.tide.picture(c.id)
          if (url.startsWith('data:image/')) {
            const pic = await image(url)
            if (pic) pictures.set(c.id, pic)
          }
        } catch {
          /* The source name and excerpt always remain visible. */
        }
        status('配图 ' + ++done + '/' + total)
      }
    })
  )
  status('排版中')
  const surface = document.createElement('canvas')
  const pen = surface.getContext('2d', { alpha: false })
  if (!pen) throw Error('当前设备无法创建图片')
  const ctx = pen
  const family = getComputedStyle(document.body).fontFamily || 'Microsoft YaHei,sans-serif'
  const font = (size: number, weight: number) => weight + ' ' + size + 'px ' + family
  const commands: (() => void)[] = []
  const box = (x: number, y: number, w: number, h: number, fill: string, r = 0) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  function line(text: string, x: number, y: number, size: number, color: string, weight = 500, mark = '') {
    const face = font(size, weight)
    commands.push(() => {
      ctx.font = face
      ctx.textBaseline = 'top'
      if (mark) {
        const start = text.indexOf(mark)
        if (start >= 0)
          box(
            x + ctx.measureText(text.slice(0, start)).width,
            y + size * 0.61,
            ctx.measureText(mark).width,
            size * 0.5,
            '#ffe39b',
            2
          )
      }
      ctx.fillStyle = color
      ctx.fillText(text, x, y)
    })
  }
  function wrap(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    height: number,
    color: string,
    weight = 500,
    mark = ''
  ) {
    ctx.font = font(size, weight)
    const parts =
      value
        .replace(/\s+/g, ' ')
        .trim()
        .match(/[a-zA-Z0-9_.$%+/-]+|./gu) || []
    let row = '',
      px = 0
    const finish = () => {
      if (!row) return
      line(row.trimEnd(), x, y, size, color, weight, mark)
      y += height
      row = ''
      px = 0
    }
    function put(chunk: string) {
      const w = ctx.measureText(chunk).width
      if (w > width && chunk.length > 1) {
        for (const t of Array.from(chunk)) put(t)
        return
      }
      if (px + w > width && row) finish()
      if (!row && !chunk.trim()) return
      row += chunk
      px += w
    }
    for (const t of parts) put(t)
    finish()
    return y
  }
  function panel(y: number, color: string, pad: number, render: () => number) {
    const start = commands.length
    const end = render() + pad
    commands.splice(start, 0, () => box(44, y, 992, end - y, color, 26))
    return end
  }
  let y = 0
  const cover = commands.length
  line('速览  AI 早报', 62, 51, 39, paper, 720)
  line(productSubtitle + '    /    NO. ' + issueNumber(data.at), 566, 60, 26, '#d7e8ff', 740)
  y = wrap(data.focus[0].title, 62, 151, 930, 58, 82, paper, 740)
  line(
    dateLabel(data.at, true) +
      '     /     ' +
      data.cards.length +
      ' 条消息     /     ' +
      data.groups.length +
      ' 个板块',
    64,
    y + 25,
    28,
    '#deebff',
    600
  )
  const coverHeight = y + 112
  commands.splice(cover, 0, () => {
    box(0, 0, 1080, coverHeight, '#0b1938')
    if (art) {
      const zoom = Math.max(1080 / art.width, coverHeight / art.height)
      const h = zoom * art.height,
        w = zoom * art.width
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, 1080, coverHeight)
      ctx.clip()
      ctx.drawImage(art, 1080 - w, (coverHeight - h) / 2, w, h)
      const shade = ctx.createLinearGradient(0, 0, 1080, 0)
      shade.addColorStop(0, '#071731fa')
      shade.addColorStop(1, '#0a225999')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, 1080, coverHeight)
      ctx.restore()
    }
  })
  y = panel(coverHeight + 40, paper, 22, () => {
    let b = coverHeight + 84
    line('今日重点', 85, b, 39, blue, 720)
    b += 76
    for (const c of data.focus) {
      line(two(c.no), 86, b + 3, 31, blue, 750)
      b = wrap(c.title, 153, b, 825, 35, 51, ink, 680) + 14
    }
    return b
  })
  line('今日目录', 55, y + 50, 41, ink, 740)
  y += 121
  for (const g of data.groups) {
    y =
      panel(y, paper, 24, () => {
        let b = y + 36
        line(g.name, 85, b, 33, blue, 720)
        b += 60
        for (const c of g.cards) {
          line(two(c.no), 86, b + 3, 28, blue, 700)
          b = wrap(c.title, 150, b, 822, 31, 45, ink) + 6
        }
        return b
      }) + 20
  }
  for (const g of data.groups) {
    line(g.name, 54, y + 37, 41, ink, 730)
    y += 108
    for (const c of g.cards) {
      const s = c.story
      const pic = pictures.get(c.id)
      y =
        panel(y, paper, 38, () => {
          let b = y + 40
          line(two(c.no) + '    /    ' + two(data.cards.length), 86, b, 28, blue, 720)
          line(
            c.evidence + (s.xReply ? '   ·   本人回复' : '') + (c.supplement ? '   ·   本地补充' : ''),
            276,
            b,
            27,
            c.evidence === '未经证实' ? '#915400' : blue,
            600
          )
          b = wrap(c.title, 84, b + 61, 902, 43, 61, ink, 710) + 18
          b = wrap(c.body, 85, b, 900, 35, 57, '#243956', 500, c.mark) + 23
          const start = b
          const before = commands.length
          const wide = pic ? 635 : 850
          b =
            wrap(
              s.sourceName +
                (s.lang === 'en' ? '   ·   英文原文   ·   ' : '   ·   中文原文   ·   ') +
                dateLabel(s.published) +
                ' ' +
                clock(s.published),
              110,
              b + 27,
              wide,
              26,
              40,
              ink,
              690
            ) + 9
          if (s.xReply?.context)
            b =
              wrap(
                '上文' + (s.xReply.to ? ' @' + s.xReply.to : '') + '  ' + teaser(s.xReply.context, 110),
                110,
                b,
                wide,
                25,
                38,
                muted
              ) + 12
          const raw = c.original || (s.summary === c.body ? s.title : originalText(s))
          b = wrap(teaser(raw || s.title, 295), 110, b, wide, 26, 40, muted) + 8
          if (pic) {
            const factor = Math.min(192 / pic.width, 178 / pic.height)
            commands.push(() =>
              ctx.drawImage(
                pic,
                773,
                start + 30,
                Math.round(pic.width * factor),
                Math.round(pic.height * factor)
              )
            )
            b = Math.max(b, start + 208)
          }
          for (const more of c.otherReplies || []) {
            b = wrap('本人补充 · ' + teaser(more.summary, 180), 110, b + 9, 850, 25, 38, muted) + 6
          }
          for (const comment of s.xComments || []) {
            b =
              wrap(
                '社区评论 · @' + comment.handle + '  ' + teaser(comment.text, 115),
                110,
                b + 9,
                850,
                25,
                38,
                muted
              ) + 6
          }
          const h = b - start + 18
          commands.splice(before, 0, () => box(83, start, 914, h, wash, 16))
          return b + 18
        }) + 25
    }
  }
  y =
    wrap(
      data.model ? '速览    /    Codex 整理，请以原始来源为准。' : '速览    /    本地选编',
      60,
      y + 28,
      946,
      27,
      42,
      muted
    ) + 48
  // Chromium has a per-axis canvas limit. Scale the entire issue together, never crop.
  const scale = Math.min(1, 29500 / y)
  surface.width = Math.ceil(1080 * scale)
  surface.height = Math.ceil(y * scale)
  ctx.scale(scale, scale)
  box(0, 0, 1081, y + 1, '#eaf1fa')
  for (const draw of commands) draw()
  try {
    const file = await new Promise<Blob | null>((resolve) => surface.toBlob(resolve, 'image/png'))
    if (!file) throw Error('长图生成失败，请关闭配图后重试')
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(Error('读取生成的图片失败'))
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.readAsDataURL(file)
    })
  } finally {
    surface.width = surface.height = 1
  }
}
