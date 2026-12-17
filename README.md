# 巡星 Starwatch

一款面向个人的 Windows AI 行业阅读器。早上看一份简报，白天接收关注账号的更新，遇到英文长文可以在应用内逐段读中文。开发时还能按用途查找 GitHub 项目。

**v3.0.1** · Tauri 2 + Rust · Windows 10 / 11 x64 · 中文界面 · 便携版 · 支持离线英译中

[使用说明](使用说明.txt) · [版本管理教程](版本管理教程.md) · [更新记录](CHANGELOG.md) · [隐私保护](PRIVACY.md) · [开发与测试](docs/开发指南.md)

![巡星 Starwatch 今日速览，含焦点报道、热门话题和实时快讯](docs/images/overview.png)

## 第一次打开

**从 1.x 或 2.x 升级**　先按 Ctrl + Q 退出原程序。首次运行 3.0 会用 SQLite 备份接口复制旧库，校验通过后再启用。此后新旧版使用各自的数据目录，避免同时开启两套推送。换电脑或缺少旧版密钥迁移文件时，请在设置中重新填写显示为失效的凭据。

1. **已有便携版**　双击 `巡星Starwatch.exe`。使用 Windows 的 WebView2 运行时，无需安装 Node.js、Git 或配置模型密钥。只有源码时，请先按下方步骤构建。
2. **调整内容**　进入「X 关注」管理账号，或到「我的关注」添加关键词。按 `Ctrl + K` 搜索，点开新闻后按 `Esc` 返回。
3. **阅读中文**　打开英文报道，点「离线全文」或选用已配置的在线模型翻译。可切换中文、原文和双语对照，保留目录、表格与代码。
4. **开启提醒**　在「推送设置」选择桌面、企业微信群机器人或 Server酱。手机通道默认关闭，建议先发测试。双下箭头可收起至托盘，`Ctrl + Q` 完全退出。

默认每 15 分钟同步，早报为 08:30，周报为周日 20:00。提醒需要应用正在运行和网络可用。设备休眠或消息源限流时可能延迟。

## 调整阅读体验

按 Ctrl + 逗号打开「设置 → 阅读与同步」。第一屏可单独更换中文和英文字体，旁边显示即时预览。默认的[霞鹜 975 圆体](https://github.com/lxgw/975Yuan)与 [Nunito](https://fontsource.org/fonts/nunito) 随软件提供。点击「加载更多本机字体」后，可以在下拉框搜索 Windows 里安装的其他字体。

| 字号 | 默认 | 范围 | 影响位置 |
| --- | --- | --- | --- |
| 界面字号 | 14 px | 12–17 px | 导航、菜单和设置等 |
| 新闻标题 | 16 px | 14–22 px | 列表标题，摘要跟随缩放 |
| 文章正文 | 17 px | 14–28 px | 文章、译文、双语对照，也可在阅读页点 T 调整 |

设置自动保存在本机。用「恢复默认字体与字号」可同时重置这五项。更新前使用「较大」字号的用户会保留较大的新闻标题与正文。列表工具栏可切换紧凑视图，今日速览可独立隐藏焦点和右栏。按 Alt + 左右方向键在最近查看的页面间切换。

<details>
<summary>查看中英文字体和字号预览</summary>

![字体与字号，左右对照显示字体选择、三个滑块和实时样张](docs/images/typography.png)

</details>

## 日常功能

| 入口 | 能做什么 |
| --- | --- |
| 今日速览 | 优先查看关注的 X 原帖和 Codex、Gemini、DeepSeek、Claude 官方动态。合并相似事件，查看多个来源。 |
| X 关注 | 内置四个官方账号及 Tibo、Anatoli Kopadze。官方新帖提醒优先，遵守免打扰和去重设置。首次同步不补发。 |
| 阅读页 | 在当前应用窗口内读正文、看图、调字号、继续未完成的翻译。摘要与全文译文分开保存。 |
| 订阅与筛选 | 管理 33 个内置来源或添加公开 RSS / Atom，选择筛选强度，屏蔽不想看的发布方。 |
| GitHub 项目 | 内置 633 个项目，支持发现、潜力、近 14 天净增至少 2,000 星的飙升项目和经典工具。按 UI、功能、SEO、GEO 等用途筛选。 |
| AI 翻译与摘要 | 选择离线 CPU 翻译、Codex CLI 或兼容 API。支持模型切换、延迟测试、Codex 用量明细和每日上限。 |

<details>
<summary>查看应用内中英对照</summary>

![同一窗口内的目录、英文原文和中文译文](docs/images/reading.png)

</details>

<details>
<summary>查看 GitHub 项目库</summary>

![本机项目发现、搜索与组合筛选](docs/images/projects.png)

</details>

<details>
<summary>查看 Codex 用量概览（隔离测试数据）</summary>

![按时间和模型查看 Codex 用量](docs/images/usage.png)

</details>

公开 X 主页可能缺帖。登录、付费或动态网页可能只返回节选。重要度、去重与推广识别基于规则，可能误判。星数和时间以页面标明的统计日期为准。项目库独立于新闻推送。

## 从源码构建 Windows 便携版

在 Windows x64 上准备 **Node.js 24、npm、Git for Windows、Rust stable MSVC、Visual Studio C++ 桌面生成工具、Windows SDK 和 WebView2**。在已克隆的仓库根目录打开 PowerShell，先检查仓库内的脚本和钩子，再依次运行。首次安装依赖、下载模型和字体和打包工具需要联网。

```powershell
npm.cmd run repo:setup
npm.cmd ci
npm.cmd run model:prepare
npm.cmd run fonts:prepare
npm.cmd run check
npm.cmd run test:engine
npm.cmd run pack
npm.cmd run test:ui
```

构建结果在 `release\巡星Starwatch.exe`。`pack` 包含类型检查和构建，并关闭自动发布。只想开发调试时，在模型和字体就绪后运行 `npm.cmd start`。

- Git 中保存模型和字体的版本与 SHA-256 校验值。构建脚本从 `.cache/sw-fonts` 读取中文字体，英文字体由 npm 依赖提供。若已有模型文件，可用 `npm.cmd run model:prepare -- --from "D:\备份\translation-model"` 从本地导入，替换为实际目录。
- 单独解压源码 ZIP 时没有 Git 历史，可跳过 `repo:setup`。需要找回历史时，按[教程](版本管理教程.md)从 `.bundle` 恢复。
- 打包后核对发布文件、交付便携版、更新快捷方式和专项测试见[开发指南](docs/开发指南.md)。

## 版本和隐私

双击 `版本管理.cmd` 可查看改动、保存本地进度、检查隐私、备份 Git 历史或单独取出旧版。菜单不上传代码。版本管理工具需要 Git 和 Node.js，日常看新闻无需安装它们。

程序在 `%APPDATA%\Starwatch` 保存个人数据。源码仓库排除个人数据库、凭据、使用明细、原始截图、打包产物及模型权重。Codex CLI 调用在线模型，在线翻译和推送会向相应服务发送必要内容。详见[隐私保护与数据去向](PRIVACY.md)。

## 技术与许可

桌面端使用 [Tauri 2](https://tauri.app/)、Rust、WebView2、[React](https://github.com/facebook/react)、[shadcn/ui](https://github.com/shadcn-ui/ui)、[Tailwind CSS 4](https://github.com/tailwindlabs/tailwindcss)、[Motion](https://github.com/motiondivision/motion) 和 [Lucide](https://github.com/lucide-icons/lucide)。离线翻译使用 [OPUS-MT 英译中模型](https://huggingface.co/Xenova/opus-mt-en-zh)。另见[封面生成记录](assets/生成记录.md)。

Rust 引擎在 engine 目录独立编译，通过命令接口连接桌面端。SQLite、网络、调度、系统密钥、Codex 进程和离线翻译由 Rust 负责。原有的排行、过滤、正文提取和推送规则保留为 TypeScript，在引擎私有的 QuickJS 环境里运行。React 界面继续使用原有组件、字体和动效。正式程序无 Node.js 后台进程。

项目当前为 `UNLICENSED`，尚未授予公开开源许可。第三方软件、模型和媒体内容按各自条款使用。软件内「设置 → 关于」可查看随包提供的第三方许可。
