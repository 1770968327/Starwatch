# 巡星 Starwatch

**Windows 上的个人 AI 行业阅读器** · v3.1.1 · Windows 10 / 11 x64 · Tauri 2 + Rust

早上用一份简报了解 AI 行业，白天追踪官方发布和关注的 X 账号。遇到英文长文，可以在同一个窗口离线翻译全文，按段落对照阅读。

[使用说明](docs/使用说明.txt) · [更新记录](CHANGELOG.md) · [隐私与数据](docs/PRIVACY.md) · [开发指南](docs/开发指南.md) · [版本管理](docs/版本管理教程.md) · [发布到 GitHub](docs/发布到GitHub.md)

![巡星今日速览，汇集焦点报道、热门话题和实时快讯](docs/images/overview.png)

v3.1.1 便携版约 95 MiB，完整内置离线翻译模型和中英文字体。新闻列表由 Rust 直接读取，测试方法和结果见[开发指南](docs/开发指南.md)。

## 下载与运行

1. 登录有访问权限的 GitHub 账号，打开[最新发行版](https://github.com/1770968327/Starwatch/releases/latest)，从 **Assets** 下载 `Starwatch.exe`。可同时下载 `Starwatch.sha256` 核对文件。GitHub 自动生成的 `Source code (zip)` 只包含源码。
2. 把 EXE 放在固定文件夹，双击启动。**便携版免安装**，阅读和离线翻译无需 Node.js、Rust、模型密钥或单独下载模型。如果电脑缺少 WebView2，请安装 [Microsoft WebView2 运行时](https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/)。
3. 打开「X 关注」管理账号，在「我的关注」添加关键词。需要手机提醒时，到「推送设置」配置企业微信群机器人或 Server 酱，先发送测试消息。

> v3.1.1 的 Windows 程序尚未进行代码签名。若出现[系统提示](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)，请先确认仓库和发布者可信，再按[校验步骤](docs/发布到GitHub.md)核对 SHA-256。

**换电脑**　程序与个人数据分开保存。只下载 EXE 时，收藏、订阅和设置不会从另一台电脑自动同步。需要在线摘要、手机推送或 Codex CLI 时，在新电脑上重新配置相应服务。详见[备份与隐私说明](docs/PRIVACY.md)。

**同机更新**　按 `Ctrl + Q` 完全退出，备份数据后用新版 EXE 替换原文件。首次从 1.x 或 2.x 升级到 3.x 会复制并校验旧数据库，旧库继续保留。避免同时运行两个版本，以免重复推送。

## 日常使用

| 入口 | 用法 |
| --- | --- |
| 今日速览 | 优先看关注的 X 原帖和 Codex、Gemini、DeepSeek、Claude 官方动态。相似事件合并展示，可展开查看不同报道。 |
| X 关注 | 默认关注四个官方账号、Tibo 和 Anatoli Kopadze。官方新帖优先提醒，遵守免打扰设置，首次同步不补发。 |
| 订阅源 | 管理内置来源，添加公开 RSS 或 Atom 订阅，调整相关度和推广过滤，屏蔽特定发布方。 |
| 阅读页 | 在应用窗口内查看正文和目录。用「离线全文」翻译英文文章，切换中文、原文或双语对照，保留表格和代码。 |
| GitHub 项目 | 按 UI、功能、SEO、GEO 等用途筛选项目，查看近 14 天净增至少 2,000 星的飙升项目和经典工具。 |
| 设置 | 分别调整中英文字体、界面字号、标题和正文大小。可选 Codex CLI 或兼容 API，切换模型、测试延迟、查看用量。 |

按 `Ctrl + K` 搜索，`Esc` 返回列表，`Ctrl + ,` 打开设置。点击右上角双下箭头可收起到托盘。自动同步和提醒需要程序保持运行，休眠、断网或来源限流会影响时效。

公开 X 主页可能缺帖，受登录或付费限制的文章可能只有节选。相关度、去重和推广识别可能误判。GitHub 星数按页面显示的统计日期计算，遇到「今天的星数快照尚未发布」时可先看上一期数据。

<details>
<summary>查看文章双语对照和字体设置</summary>

![同一窗口内的文章目录、英文原文和中文译文](docs/images/reading.png)

![中英文字体和三个字号的实时预览](docs/images/typography.png)

</details>

<details>
<summary>查看 GitHub 项目筛选和 Codex 用量</summary>

![GitHub 项目发现、搜索与组合筛选](docs/images/projects.png)

![按时间和模型查看 Codex 用量，使用隔离测试数据](docs/images/usage.png)

</details>

## 从源码构建

在 Windows x64 上准备 Node.js 24、npm、Git for Windows、Rust stable MSVC、Visual Studio C++ 桌面生成工具、Windows SDK 和 WebView2。首次构建需要联网。检查脚本后，在仓库根目录的 PowerShell 中依次运行。

```powershell
npm.cmd ci
npm.cmd run model:prepare
npm.cmd run fonts:prepare
npm.cmd run check
npm.cmd run test:engine
npm.cmd run pack
npm.cmd run test:ui
```

生成的便携版和 SHA-256 校验文件位于 `release/`。构建只写入本机。开发、专项测试和本地交付见[开发指南](docs/开发指南.md)。

| 目录 | 内容 |
| --- | --- |
| `src/` | React 界面、共享类型、内容筛选与排序规则 |
| `engine/` | Rust 核心引擎，负责 SQLite、同步、调度、翻译与凭据管理 |
| `src-tauri/` | Tauri 2 桌面窗口、托盘、通知和系统集成 |
| `assets/` | 界面素材、公开样例、许可文本和模型校验清单 |
| `scripts/`、`.githooks/` | 构建、测试、版本管理与提交前检查 |
| `docs/` | 使用、开发、隐私和发布文档，以及经过审核的截图 |

**维护仓库**　在可信的 Git 克隆中运行 `npm.cmd run repo:setup` 启用本地检查，再双击根目录的 `版本管理.cmd`。菜单可保存进度、检查隐私、备份历史和导出源码。发布 Windows 程序时请按[发布指南](docs/发布到GitHub.md)单独添加 Release 附件。

## 数据与许可

个人数据保存在 `%APPDATA%\Starwatch`，部分界面偏好由 WebView2 在本机保存。离线翻译在本机运行。启用在线翻译、Codex CLI 或第三方推送后，相关内容会发送给所选服务，可能产生费用。请先了解[数据去向](docs/PRIVACY.md)。

界面使用 [React](https://github.com/facebook/react)、[shadcn/ui](https://github.com/shadcn-ui/ui)、[Tailwind CSS 4](https://github.com/tailwindlabs/tailwindcss)、[Motion](https://github.com/motiondivision/motion) 和 [Lucide](https://github.com/lucide-icons/lucide)。内置[霞鹜 975 圆体](https://github.com/lxgw/975Yuan)、[Nunito](https://fontsource.org/fonts/nunito) 与 [OPUS-MT 英译中模型](https://huggingface.co/Xenova/opus-mt-en-zh)。另见[封面生成记录](assets/生成记录.md)。

项目当前为 `UNLICENSED`，尚未授予公开开源许可。第三方软件、字体、模型和媒体内容遵循各自条款。随包许可可在「设置 → 关于」中查看。
