// Written into the standalone HTML. No external resources, command execution or storage.
export function startReader() {
  const $ = (s) => document.querySelector(s)
  const all = (s) => Array.from(document.querySelectorAll(s))
  const tabs = all('#tabs a'),
    pages = all('article'),
    toc = $('#toc'),
    toggle = $('#toc-btn'),
    modal = $('dialog'),
    input = $('#query'),
    results = $('#results')
  let current,
    headings = [],
    last = null,
    timer
  const chunks = []
  for (const page of pages) {
    const intro = [...page.children]
      .filter((el) => !el.matches('section'))
      .map((el) => el.textContent)
      .join(' ')
    chunks.push({
      name: page.dataset.title,
      title: page.querySelector('h1').textContent,
      id: page.id,
      text: intro
    })
    for (const s of page.querySelectorAll('section')) {
      const h = s.querySelector('h2')
      chunks.push({ name: page.dataset.title, title: h.textContent, id: h.id, text: s.textContent })
    }
  }
  function closeToc() {
    toggle.setAttribute('aria-expanded', 'false')
    toc.classList.remove('open')
  }
  function highlight() {
    const limit =
      $('header').getBoundingClientRect().bottom + (getComputedStyle(toggle).display === 'none' ? 65 : 105)
    const item =
      window.scrollY + innerHeight >= document.body.scrollHeight - 6
        ? headings.at(-1)
        : headings.filter((el) => el.getBoundingClientRect().top <= limit).at(-1) || headings[0]
    if (!item || item === last) return
    for (const a of toc.children) {
      if (a.hash === '#' + item.id) a.setAttribute('aria-current', 'location')
      else a.removeAttribute('aria-current')
    }
    last = item
  }
  function navigate() {
    const target = document.getElementById(location.hash.slice(1)) || pages[0]
    const page = target.closest('article') || pages[0]
    if (page !== current) {
      for (const p of pages) p.hidden = p !== page
      for (const t of tabs) {
        const match = t.hash === '#' + page.id
        if (match) t.setAttribute('aria-current', 'page')
        else t.removeAttribute('aria-current')
        if (match) $('#tabs').scrollLeft = t.offsetLeft - $('#tabs').offsetLeft - 16
      }
      headings = [...page.querySelectorAll('h2')]
      const links = headings.map((h, i) => {
        const a = document.createElement('a')
        a.href = '#' + h.id
        const num = document.createElement('span')
        num.textContent = String(i + 1).padStart(2, '0')
        a.append(num, h.textContent)
        return a
      })
      toc.replaceChildren(...links)
      $('#top').href = '#' + page.id
      document.title = '速览 · ' + page.dataset.title + '手册'
      current = page
      last = null
    }
    if (target.id === 'home-preview') for (const d of page.querySelectorAll('details')) d.open = true
    if (target.id === 'home-license') target.open = true
    if (target === page || !page.contains(target)) window.scrollTo(0, 0)
    else target.scrollIntoView({ block: 'start' })
    highlight()
    closeToc()
  }
  function search() {
    const q = input.value.trim().toLowerCase()
    const possible = chunks.filter((x) => (x.name + x.title + x.text).toLowerCase().includes(q))
    possible.sort(
      (a, b) => Number(b.title.toLowerCase().includes(q)) - Number(a.title.toLowerCase().includes(q))
    )
    results.replaceChildren()
    if (!possible.length) results.textContent = '未找到相关章节。可以试试“备份”“标签”或“模型”。'
    for (const x of possible) {
      const a = document.createElement('a'),
        label = document.createElement('span'),
        s = document.createElement('small')
      a.href = '#' + x.id
      label.textContent = x.name
      const flat = x.text.replace(/\s+/g, ' ').trim()
      const at = q ? Math.max(0, flat.toLowerCase().indexOf(q) - 24) : 0
      s.textContent = (at ? '…' : '') + flat.slice(at, at + 74) + (flat.length > at + 74 ? '…' : '')
      a.append(label, x.title, s)
      results.append(a)
    }
    results.scrollTop = 0
  }
  function openSearch() {
    input.value = ''
    search()
    if (!modal.open) modal.showModal()
    input.focus()
  }
  function note(text) {
    clearTimeout(timer)
    $('#note').textContent = text
    timer = setTimeout(() => ($('#note').textContent = ''), 2600)
  }
  document.addEventListener('click', async (e) => {
    const link = e.target.closest('a')
    if (link?.hash && link.origin === location.origin && !e.ctrlKey && !e.metaKey) {
      closeToc()
      if (modal.open) modal.close()
      if (link.hash === '#content') {
        e.preventDefault()
        $('#content').focus()
        return
      }
      if (location.hash === link.hash) {
        e.preventDefault()
        navigate()
      }
    }
    const btn = e.target.closest('.copy')
    if (!btn) return
    const code = btn.closest('.snippet').querySelector('code')
    try {
      await navigator.clipboard.writeText(code.textContent)
      btn.textContent = '已复制'
      note('已复制命令。请先核对目录和参数，再逐条执行。')
      setTimeout(() => (btn.textContent = '复制命令'), 1900)
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      note('已选中命令，请按 Ctrl + C 复制。')
    }
  })
  $('#find').onclick = openSearch
  $('#print').onclick = () => window.print()
  $('#close').onclick = () => modal.close()
  modal.querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    results.querySelector('a')?.click()
  }
  input.oninput = search
  toggle.onclick = () => toggle.setAttribute('aria-expanded', String(toc.classList.toggle('open')))
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      openSearch()
    }
    if (e.key === 'Escape') {
      closeToc()
      if (modal.open) {
        e.preventDefault()
        modal.close()
      }
    }
    if (modal.open && e.key === 'ArrowDown') {
      e.preventDefault()
      ;(document.activeElement?.nextElementSibling?.matches('#results a')
        ? document.activeElement.nextElementSibling
        : results.querySelector('a')
      )?.focus()
    }
    if (modal.open && e.key === 'ArrowUp') {
      e.preventDefault()
      ;(document.activeElement?.previousElementSibling?.matches('#results a')
        ? document.activeElement.previousElementSibling
        : input
      ).focus()
    }
  })
  window.addEventListener('hashchange', navigate)
  window.addEventListener('scroll', highlight, { passive: true })
  window.addEventListener('resize', highlight)
  navigate()
}
