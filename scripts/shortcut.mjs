import { execFileSync } from 'node:child_process'
import { file } from './git-local.mjs'
import { verifyApp, version } from './versions.mjs'
await verifyApp(version(), file('.'))
const script = String.raw`
$ErrorActionPreference='Stop'
$exe=$env:STARWATCH_TARGET
$desktop=[Environment]::GetFolderPath('Desktop')
$link=Join-Path $desktop '巡星 Starwatch.lnk'
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($link)
if (Test-Path -LiteralPath $link) {
 if($shortcut.TargetPath -ne $exe){throw '已有同名快捷方式指向其他程序，原样保留'}
} else {
 $shortcut.TargetPath=$exe
 $shortcut.WorkingDirectory=Split-Path -Parent $exe
 $shortcut.IconLocation=$exe+',0'
 $shortcut.Description='巡星 Starwatch · 行业新闻与每日简报'
 $shortcut.Save()
}
`
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
  env: { ...process.env, STARWATCH_TARGET: file('巡星Starwatch.exe') },
  windowsHide: true
})
console.log('巡星 Starwatch · 桌面入口检查通过')
