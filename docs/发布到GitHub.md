# 把巡星发布到 GitHub

[项目首页](../README.md) · [版本管理](版本管理教程.md) · [隐私保护](PRIVACY.md) · [开发指南](开发指南.md)

只想在另一台电脑运行时，可直接下载[安装版](https://github.com/1770968327/Starwatch/releases/latest/download/Starwatch-Setup.exe)或[免安装版](https://github.com/1770968327/Starwatch/releases/latest/download/Starwatch.exe)，无需登录。巡星从 v3.3.3 起采用 [GPL-3.0-only](../LICENSE)，每个新版程序都应能在同一发行页下载对应版本的源码。

## 先分清三种文件

| 用途 | 位置 | 处理方式 |
| --- | --- | --- |
| 保存项目和版本历史 | Git 的 `main` 分支和指定标签 | 用 Git 推送，README 会显示在仓库首页。 |
| 给 Windows 电脑下载 | `release` 内的安装版和免安装版 | 将两个 EXE 和各自的校验文件作为 Releases 附件上传。 |
| 只分享某次提交的源码 | `本地版本\导出` 内的 ZIP | 版本菜单选 5。回车取当前提交，输入标签取旧版。ZIP 没有提交历史，不能双击运行。 |

`本地资料` 内的设计稿、原始截图、验收记录和专题网页留在本机。`本地版本\当前` 是桌面快捷方式指向的程序，`本地版本\程序` 是各版归档，`本地版本\源码` 里的 `.bundle` 含完整本地历史。不要把整个项目目录拖进 GitHub 网页或压缩上传。`.gitignore` 只约束 Git 的文件选择。

## 发布前检查

在准备发布的 Git 仓库根目录打开 PowerShell。首次克隆时先检查脚本和钩子，再运行 `npm.cmd run repo:setup` 启用本机保护。下面的检查不会上传文件。

```powershell
git status --short --branch
git remote
git log -1 --oneline
git tag --list v3.3.3
npm.cmd run release:check
```

- 确认所在分支是 `main`，需要分享的改动都已提交。检查分支历史、作者信息、截图及素材授权。核对许可证和程序内的版本源码链接。
- `release:check` 扫描工作目录、暂存区和本地分支及标签历史，核对发布目录中的四个文件、EXE 版本、SHA-256 和标签记录。自动检查无法代替人工审核。
- `v3.3.3` 安装版约 84 MiB，便携版约 95 MiB。源码和发行程序分开管理，请使用 [GitHub Releases](https://docs.github.com/zh/repositories/releasing-projects-on-github/about-releases) 分发，详见[大文件说明](https://docs.github.com/zh/repositories/working-with-files/managing-large-files/about-large-files-on-github)。
- 如果同一版本被重新打包过，校验值可能变化。可以在 `本地版本\程序\v3.3.3` 找到原归档。新版本按[版本教程](版本管理教程.md)重新编号并打标签，保留原有标签。

## 推送源码和标签

1. 巡星的仓库是 [1770968327/Starwatch](https://github.com/1770968327/Starwatch)。已有 `origin` 时核对地址后直接跳到第 3 步。发布独立分支项目时，请同步修改 `scripts/build.mjs` 中对应源码的地址。
2. 复制仓库页面提供的 HTTPS 地址。首次连接且 `git remote` 无输出时，在本机运行下面两行，按提示粘贴仓库地址。已有 `origin` 时直接用 `git remote get-url origin` 核对目标。地址里不要包含令牌。

```powershell
$repo = Read-Host "粘贴你的 GitHub 仓库 HTTPS 地址"
git remote add origin $repo
```

3. 确认仓库所有者和可见性。下面的命令会向远程发送 `main` 及其提交历史，再单独发送现有的版本标签。仅在确认要上传时执行。下一版请将标签换成对应版本号。

```powershell
git push -u origin main
git push origin refs/tags/v3.3.3
```

4. 在 GitHub 首页核对 README 和目录，再打开 Tags 核对版本。若已有其他远程历史或推送被拒绝，先检查原因，保留双方的提交。参见 [GitHub 导入本机代码指南](https://docs.github.com/zh/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)。

`main` 可以包含版本发布之后更新的说明和工具。标签保持指向当时生成 EXE 的提交。只需要原始程序时，无需再次运行 `npm.cmd run pack`。

## 给版本添加可下载的程序

1. 打开仓库的 **Releases**，选择 **Draft a new release**，选中已推送的 `v3.3.3` 标签。
2. 标题可用「巡星 Starwatch v3.3.3 · Windows x64 安装版与便携版」。从[更新记录](../CHANGELOG.md)取对应版本说明，注明需要 WebView2。
3. 将 `release` 中的四个文件复制到临时目录。安装版保留 `Starwatch-Setup.exe` 和 `Starwatch-Setup.sha256`。便携版副本改名为 `Starwatch.exe` 和 `Starwatch.sha256`，校验文件中也改为 `Starwatch.exe`，保留原哈希。上传四个副本，复核文件名、标签和可见性，再点 **Publish release**。
4. 打开已发布版本，确认 **Assets** 里有这四个文件。GitHub 另外提供的 `Source code` 压缩包只包含标签对应的源码。参见[管理 GitHub 发行版](https://docs.github.com/zh/repositories/releasing-projects-on-github/managing-releases-in-a-repository)。

## 在另一台电脑上运行

1. 进入 [Releases](https://github.com/1770968327/Starwatch/releases)，找到对应版本的 **Assets**，下载 `Starwatch-Setup.exe` 来安装，或下载 `Starwatch.exe` 直接使用。如果列表里只有源代码，先检查发布者是否添加并发布了附件。
2. 下载对应的同名 .sha256 到相同目录，在该目录打开 PowerShell。下面以安装版为例，便携版将第一行的 Starwatch-Setup 改为 Starwatch。返回 True 表示两者一致，若为 False，先核实文件和来源，暂缓运行。

```powershell
$name = 'Starwatch-Setup'
$actual = (Get-FileHash -LiteralPath ($name + '.exe') -Algorithm SHA256).Hash
$expected = ((Get-Content -LiteralPath ($name + '.sha256') -First 1) -split '\s+')[0]
$actual -eq $expected
```

3. 确认来源可信后双击安装包并按提示操作，或直接运行便携版。v3.3.3 尚未进行 Windows 代码签名，首次下载可能出现 [SmartScreen 提示](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)。SHA-256 用于核对文件内容，不能证明发布者身份。程序会在当前 Windows 账号下保存数据。如果系统缺少 WebView2，先安装 [Microsoft 提供的运行时](https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/)。
4. 另一台电脑的收藏、关注、密钥和推送设置不会随 EXE 传过来。需要时重新登录 Codex CLI、配置 API 与推送。请勿通过仓库或 Release 传送个人数据库、令牌或密钥。

## 文件组织依据

项目保留 [Tauri 的前端与桌面端目录结构](https://v2.tauri.app/start/project-structure/)，将独立 Rust 引擎放在 `engine/`。根目录 README 提供快速入口，详细资料通过相对链接放入 `docs/`。参考 [GitHub 仓库最佳做法](https://docs.github.com/zh/repositories/creating-and-managing-repositories/best-practices-for-repositories)、[README 指南](https://docs.github.com/zh/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) 及 GitHub 的 [Node](https://github.com/github/gitignore/blob/main/Node.gitignore) 和 [Rust](https://github.com/github/gitignore/blob/main/Rust.gitignore) 忽略模板。
