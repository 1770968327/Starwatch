const { app, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const target = path.resolve('巡星Starwatch.exe')
fs.mkdirSync(path.resolve('.cache/shortcut-profile'), { recursive: true })
app.setPath('userData', path.resolve('.cache/shortcut-profile'))
app
  .whenReady()
  .then(() => {
    if (!fs.existsSync(target)) throw Error('Create the portable EXE before the shortcut.')
    const dest = path.join(app.getPath('desktop'), '巡星 Starwatch.lnk')
    if (!fs.existsSync(dest)) {
      const ok = shell.writeShortcutLink(dest, 'create', {
        target,
        cwd: path.dirname(target),
        icon: target,
        iconIndex: 0,
        description: '巡星 Starwatch · 行业新闻与每日简报',
        appUserModelId: 'cn.tidenews.reader'
      })
      if (!ok) throw Error('Could not create desktop shortcut.')
    }
    const link = shell.readShortcutLink(dest)
    if (path.normalize(link.target) !== target)
      throw Error('An existing shortcut points elsewhere. Left untouched.')
    console.log('Verified', dest, '->', link.target)
    app.quit()
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
