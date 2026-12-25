# ReadEx v{{VERSION}}

ReadEx is a clean, local-first academic PDF reader and research workbench based on [PaperQuay](https://github.com/WangQrkkk/PaperQuay) `v0.1.26` (`AGPL-3.0-only`).

## Downloads

Download the native installer for your operating system from the Assets section below.

| Platform | Recommended asset |
| --- | --- |
| Windows | `.exe` installer or `.msi` package |
| macOS | `.dmg` package for Apple Silicon or Intel |
| Linux | `.AppImage`, `.deb`, or `.tar.gz` |

## What's New in v{{VERSION}}

- **3-View Knowledge Graph Workbench**: Unified top switcher for **Graph**, **Research Timeline**, and **Comparison Matrix** (full Light & Dark theme support):
  - **Graph Overhaul**: Soft dot-grid canvas, rounded card/capsule nodes with year and venue/CCF badges, low-opacity bezier edges, 1–2 hop **Ego Focus** mode with right-side relation inspector, and quick node actions to open in Reader, launch Dual-Paper Split Compare, or stream an AI-generated **Related Work** outline (with Markdown export).
  - **Research Timeline**: Horizontal publication-year axis with vertical topic/method/venue swimlanes and predecessor/successor lineage highlighting.
  - **Comparison Matrix**: Multi-paper selector (including one-click Ego subgraph import), editable 4-column structured comparison table (Problem / Method / Benchmarks / Limitations), one-click AI synthesis summary, and Markdown copy/export.
- **Dual-Paper Split View**: Open two papers side by side directly from the Reader or Knowledge Graph for direct comparison.
- **AI–PDF Source Linkage & Cross-Reference Preview**: Grounded QA citations link directly to corresponding PDF passages, paired with hover previews for in-paper cross-references.
- **Adaptive Reasoning & Provider-Grouped Model Presets**: Unified reasoning effort controls across providers (`reasoningAdapter`) and streamlined model preset management.
- **Command Palette**: Keyboard-driven global command palette for fast switching across papers, views, and workspace actions.
- **Local CLI Bug Fix**: Fixed an issue in Buddy / Library Agent where the second-round `context-request` call after loading full PDF text omitted `cliKind` and `cliPath`, causing non-`agy` Local CLI setups (such as Codex CLI) to fall back to `agy` and fail on machines without `agy` installed.

## Core Highlights

- **Pure PDF-First Workflow**: Reading, summaries, QA, and Buddy workflows run directly on native PDF.js text without requiring MinerU or structured JSON setup.
- **Redesigned Workbench**: Edge-to-edge split panes, switchable **Top / Left** navigation layout, 6 built-in Light/Dark themes with View Transition cross-fade, and VS Code-style searchable Settings.
- **Enhanced Literature Library**: Multi-select Filter panel, offline CCF A/B/C + `CORE A*` (`B*`) badges, ACM proceedings splitting, 14-day cached citation counts, validated DOI/URL links, user-defined Custom Columns, folder import, and orphan folder pruning.
- **Inline `/hey` Spotlight Buddy**: Type `/hey` in the library search bar to open a floating assistant that searches the library catalog and autonomously inspects candidate PDFs.
- **PDF Reader & Reader Buddy**: Auto-adapting `Fit Width` / `Fit Page`, interactive zoom popover, GPU overlay thumbnail drawer, Dark Mode PDF inversion, Reading Lenses, In-Library Diff, Ref Scout, clickable `p.X` jumps, unified Living Note, and persistent Markdown + KaTeX margin pin annotations.

---

# ReadEx v{{VERSION}} 中文说明

ReadEx 是基于 [PaperQuay](https://github.com/WangQrkkk/PaperQuay) `v0.1.26` 二次开发的独立分支（`AGPL-3.0-only`），面向本地优先的学术 PDF 阅读与文献工作台。

## 下载说明

请在下方 Assets 区域选择与你的操作系统对应的安装包。

| 平台 | 推荐安装包 |
| --- | --- |
| Windows | `.exe` 安装包或 `.msi` 安装包 |
| macOS | Apple Silicon 或 Intel 对应的 `.dmg` 安装包 |
| Linux | `.AppImage`、`.deb` 或 `.tar.gz` |

## v{{VERSION}} 更新内容

- **知识图谱三视图工作台全面升级**：顶部平滑切换 **关系图谱 / 研究脉络 / 对比矩阵**（全面适配浅色与深色主题）：
  - **关系图谱（Graph）视觉与交互重做**：柔和点阵画布、带年份与会议/期刊（CCF）徽章的圆角卡片/胶囊节点、低透明度贝塞尔曲线；点击节点进入 1~2 跳 **Ego 聚焦模式**并在右侧抽屉展示关联原因与详情；支持节点快捷「在阅读器打开」「加入双论文分屏对照」以及一键流式生成选中子图的 **Related Work 提纲**（支持复制/导出 `.md`）。
  - **新增研究脉络时间轴（Timeline）**：横轴按发表年份推进、纵轴按主题/方法路线分组泳道，高亮前驱与后续演进脉络并支持点击定位与打开。
  - **新增文献对比矩阵（Matrix）**：支持自由勾选库内多篇论文（可一键导入 Ego 子图），以结构化表格横向对比核心问题、核心方法、实验基准与局限性，支持一键 AI 深度对比总结与 Markdown 导出。
- **双论文分屏对照**：支持从阅读器或知识图谱直接将两篇论文并排分屏对照阅读。
- **AI–PDF 精准联动与交叉引用预览**：问答引用来源可精准定位回 PDF 原文段落，阅读器内支持文献交叉引用悬浮预览。
- **自适应推理与模型配置优化**：新增跨平台自适应推理强度适配（`reasoningAdapter`）及更清晰的模型预设分组管理。
- **全局命令面板**：支持快捷键唤起全局命令面板，快速检索论文、切换视图与执行常用操作。
- **本地 CLI 关键修复**：修复 Buddy / 文献库 Agent 在加载 PDF 全文后发起第二轮 `context-request` 调用时遗漏传递 `cliKind` 与 `cliPath` 的问题，彻底解决使用 Codex 等本地 CLI 时在未安装 `agy` 的电脑上误报「未检测到本地 CLI『agy』」的故障。

## 核心特性

- **纯 PDF 原生工作流**：阅读、概览、问答与 Buddy 全部基于原生 PDF.js 文本层运行，无需 MinerU。
- **重构工作台与主题**：去嵌套框通栏分栏、支持 **`顶部 | 左侧`** 导航切换、6 套浅/深色主题（明暗平滑渐变切换）及 VS Code 式可搜索设置窗口。
- **文献库增强**：多选筛选面板、离线 CCF A/B/C + `CORE A*`（`B*`）徽章、ACM 期刊式会议拆分、14 天缓存引用数、校验后的 DOI/外部链接、可自定义排序的扩展字段、整个文件夹批量导入及删文献自动清理空分类。
- **搜索栏 `/hey` 原地 Buddy**：输入 `/hey` 弹出可拖动悬浮窗，自主扫描全库并按需提取候选 PDF 正文，支持原地定位、打开阅读与多轮追问。
- **阅读页与伴读能力**：`适应宽度` / `适应整页` 自适应缩放、缩放比例弹层、GPU 叠层缩略图抽屉、黑夜模式 PDF 反色、阅读视角、对比文库、查引用、`p.X` 页码直跳、统一活笔记与持久化 Markdown + KaTeX 批注。
