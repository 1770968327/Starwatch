// Build a standalone reader from reviewed local documentation. No network, npm install or CDN.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { file, read, ensureRegular, root } from './git-local.mjs'
import { styles } from './guide-style.mjs'
import { startReader } from './guide-view.mjs'

const documents = [
  ['guide', '版本管理', 'docs/版本管理教程.md'],
  ['privacy', '隐私保护', 'docs/PRIVACY.md'],
  ['changes', '更新记录', 'CHANGELOG.md'],
  ['home', '项目介绍', 'README.md'],
  ['usage', '使用说明', 'docs/使用说明.txt'],
  ['dev', '开发指南', 'docs/开发指南.md'],
  ['github', '发布到 GitHub', 'docs/发布到GitHub.md'],
  ['art', '封面素材', 'assets/生成记录.md']
]
const localDocs = new Map(documents.map(([name, , src]) => [src, name]))
localDocs.set('LICENSE', 'home-license')
const { version, productName, productSubtitle } = JSON.parse(read('package.json'))
const approved = JSON.parse(read('docs/reviewed-images.json'))
const escapeHTML = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const sha = (bytes, encoding = 'hex') => createHash('sha256').update(bytes).digest(encoding)
function graphic(src) {
  ensureRegular(root, file(src))
  const bytes = fs.readFileSync(file(src))
  if (!/^(?:assets\/starwatch|docs\/images\/\w+)\.png$/.test(src) || sha(bytes) !== approved[src])
    throw Error('请检查文档配图。')
  return 'data:image/' + (src.endsWith('.svg') ? 'svg+xml' : 'png') + ';base64,' + bytes.toString('base64')
}

function inline(s, src) {
  let html = '',
    p = 0
  for (const m of s.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*|(!?)\[([^\]]+)\]\(([^)]+)\)/g)) {
    html += escapeHTML(s.slice(p, m.index))
    const [, code, bold, photo, label, url] = m
    if (code) html += '<code>' + escapeHTML(code) + '</code>'
    else if (bold) html += '<strong>' + escapeHTML(bold) + '</strong>'
    else if (!photo && /^https:\/\/[^\s]+$/.test(url))
      html +=
        '<a target="_blank" rel="noreferrer noopener" href="' +
        escapeHTML(url) +
        '">' +
        escapeHTML(label) +
        '</a>'
    else {
      const link = path.posix.join(path.posix.dirname(src), url)
      if (photo) html += '<img loading="lazy" alt="' + escapeHTML(label) + '" src="' + graphic(link) + '">'
      else if (localDocs.has(link))
        html += '<a href="#' + localDocs.get(link) + '">' + escapeHTML(label) + '</a>'
      else if (approved[link] && link.startsWith('docs/images/'))
        html += '<a href="#home-preview">' + escapeHTML(label) + '</a>'
      else throw Error('文档内部链接未找到对应的页面。')
    }
    p = m.index + m[0].length
  }
  return html + escapeHTML(s.slice(p))
}
const imageInfo = graphic('assets/starwatch.png')
function usageMarkdown(raw) {
  const lines = raw.trim().split(/\r?\n/).filter(Boolean)
  return [
    `# ${productName} ${productSubtitle} 使用说明`,
    lines[1],
    ...lines.slice(2).map((line) => (line.startsWith('· ') ? '- ' + line.slice(2) : '## ' + line))
  ].join('\n')
}
function render([id, title, src]) {
  ensureRegular(root, file(src))
  const body = src.endsWith('.txt') ? usageMarkdown(read(src)) : read(src).trim()
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  let n = 0,
    i = 0,
    preview = false
  const out = [
    '<article id="' + id + '" data-title="' + title + '"' + (id === 'guide' ? '' : ' hidden') + '>'
  ]
  const fmt = (s) => inline(s, src)
  const row = (line) =>
    line
      .slice(1, -1)
      .split('|')
      .map((x) => fmt(x.trim()))
  while (i < lines.length) {
    const l = lines[i++].trim()
    if (!l) continue
    if (l.startsWith('# ')) {
      out.push(
        '<div class="eyebrow">Windows 10 / 11 x64 <span>·</span> v' +
          escapeHTML(version) +
          '</div><h1>' +
          fmt(l.slice(2)) +
          '</h1>'
      )
    } else if (l.startsWith('## ')) {
      if (n) out.push('</section>')
      n++
      out.push('<section><h2 id="' + id + '-' + n + '">' + fmt(l.slice(3)) + '</h2>')
    } else if (l.startsWith('### ')) {
      out.push('<h3>' + fmt(l.slice(4)) + '</h3>')
    } else if (l.startsWith('> ')) {
      out.push('<blockquote>' + fmt(l.slice(2)) + '</blockquote>')
    } else if (l.startsWith('```')) {
      const block = []
      while (i < lines.length && lines[i].trim() !== '```') block.push(lines[i++])
      if (i >= lines.length) throw Error('代码块未闭合。')
      i++
      out.push(
        '<div class="snippet"><div class="bar"><span>PowerShell</span><button class="copy" type="button">复制命令</button></div><pre tabindex="0"><code>' +
          escapeHTML(block.join('\n')) +
          '</code></pre></div>'
      )
    } else if (l.startsWith('|')) {
      const headings = row(l)
      if (!/^\|[\s:|-]+$/.test(lines[i++])) throw Error('表格格式有误。')
      out.push(
        '<div class="table" tabindex="0"><table><thead><tr>' +
          headings.map((h) => '<th scope="col">' + h + '</th>').join('') +
          '</tr></thead><tbody>'
      )
      while (lines[i]?.startsWith('|')) {
        const cells = row(lines[i++].trim())
        if (cells.length !== headings.length) throw Error('表格列数不一致。')
        out.push(
          '<tr>' +
            cells.map((c, j) => '<td data-label="' + escapeHTML(headings[j]) + '">' + c + '</td>').join('') +
            '</tr>'
        )
      }
      out.push('</tbody></table></div>')
    } else if (/^\d+\. /.test(l) || l.startsWith('- ')) {
      const bullet = l.startsWith('- '),
        re = bullet ? /^- / : /^\d+\. /
      out.push(
        bullet ? '<ul>' : '<ol start="' + Number.parseInt(l) + '">',
        '<li>' + fmt(l.replace(re, '')) + '</li>'
      )
      while (re.test(lines[i] || '')) out.push('<li>' + fmt(lines[i++].replace(re, '')) + '</li>')
      out.push(bullet ? '</ul>' : '</ol>')
    } else if (l === '<details>') {
      out.push(id === 'home' && !preview ? '<details id="home-preview">' : '<details>')
      preview = true
    } else if (l === '</details>') out.push('</details>')
    else if (/^<summary>[^<>]+<\/summary>$/.test(l))
      out.push('<summary>' + fmt(l.slice(9, -10)) + '</summary>')
    else out.push('<p>' + fmt(l) + '</p>')
  }
  if (n) out.push('</section>')
  if (id === 'home') {
    ensureRegular(root, file('LICENSE'))
    out.push(
      '<details id="home-license"><summary>GNU GPL 第三版许可全文</summary><pre>' +
        escapeHTML(read('LICENSE')) +
        '</pre></details>'
    )
  }
  out.push('</article>')
  return out.join('\n')
}

const code = '(' + startReader.toString() + ')()'
const navigation = documents
  .filter(([id]) => id !== 'art')
  .map(([id, name]) => '<a href="#' + id + '">' + name + '</a>')
  .join('')
const layout = [
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">',
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; script-src 'sha256-" +
    sha(code, 'base64') +
    '\'">',
  '<title>速览 · 版本管理教程</title><link rel="icon" href="' +
    imageInfo +
    '"><style>' +
    styles +
    '</style></head><body>',
  '<a class="skip" href="#content">跳到正文</a><header><div class="head"><a href="#guide" class="brand"><img alt="" src="' +
    imageInfo +
    '">' +
    escapeHTML(productName + ' ' + productSubtitle) +
    ' <span>本地手册</span></a>',
  '<nav aria-label="手册" id="tabs">' +
    navigation +
    '</nav><div class="actions"><button type="button" id="find">搜索 <kbd>Ctrl K</kbd></button><button type="button" id="print">打印</button></div></div></header>',
  '<div class="layout"><aside><button id="toc-btn" aria-expanded="false" aria-controls="toc" type="button">本页目录</button><nav aria-label="本页目录" id="toc"></nav><a id="top" href="#guide">↑ 返回顶部</a></aside>',
  '<main id="content" tabindex="-1">' + documents.map(render).join('\n') + '</main></div>',
  '<dialog aria-label="搜索手册"><form method="dialog"><input id="query" type="search" placeholder="查找章节、操作或命令" aria-label="查找章节、操作或命令"><button value="close" type="button" id="close">关闭</button></form><div id="results"></div></dialog>',
  '<div id="note" role="status"></div><script>' + code + '</script></body></html>'
].join('\n')
const dest = file('docs', '版本管理教程.html')
if (fs.existsSync(dest)) {
  ensureRegular(root, dest)
  if (
    !['知潮 AI', '巡星 Starwatch', '速览'].some((name) =>
      fs.readFileSync(dest, 'utf8').includes(name + ' · 版本管理教程</title>')
    )
  )
    throw Error('同名文件不属于本工具，停止写入。')
}
fs.writeFileSync(dest, layout)
console.log('已生成 docs/版本管理教程.html · 支持离线查看、搜索和打印')
