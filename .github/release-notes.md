# ReadEx v{{VERSION}} 更新日志

## 新增功能

### 1. GitHub 私有仓库多机同步（Git 树 + Release Assets）
- **结构化增量同步**：文献元数据、分类/标签、笔记、批注与知识图谱自定义关系按实体拆分为独立 JSON 同步至个人私有仓库，多端并发编辑零二进制冲突，按 `updatedAt` 自动合并（支持笔记软删除跨机传播与阅读进度保新合并）。
- **PDF 原文 SHA-256 去重存储**：PDF 二进制按内容哈希去重上传至同仓库的预发布 Release（`readex-blobs`），不占用 Git 仓库体积，换机自动下载并重映射本地路径；API Key 等本地密钥严格排除。
- **开箱即用**：在「设置 → 云同步 (GitHub)」中填写私有仓库与 Fine-grained PAT 即可测试连接、一键双向同步 / 仅拉取 / 仅推送，并支持启动自动同步与定时后台同步。

### 2. 知识图谱工作台全面重构（三视图切换）
- **关系图谱（Graph）**：升级为柔和点阵画布、带年份与会议/期刊（CCF）徽章的圆角卡片节点与低透明度贝塞尔曲线；点击节点进入 1~2 跳 **Ego 聚焦模式**并在右侧抽屉查看关联原因；支持节点快捷打开阅读器、加入双论文分屏对照，以及一键流式生成选中子图的 **Related Work 提纲**（支持复制与导出 Markdown）。
- **研究脉络时间轴（Timeline）**：横轴按发表年份推进、纵轴按主题/方法路线分组泳道，直观呈现领域演进并高亮前驱与后续论文。
- **文献对比矩阵（Matrix）**：支持自由勾选多篇论文或一键导入 Ego 子图，在结构化表格中横向对比核心问题、核心方法、实验基准与局限性，支持一键 AI 深度综合对比与导出 Markdown。

### 3. 阅读与交互升级
- **应用内一键更新**：在「设置 → 版本与更新」中支持走系统/应用代理检查 GitHub Releases 最新版本，明确区分「已是最新（附远端版本与检查时间）」与「检查失败（附具体原因）」；Windows 端点击「一键下载并更新」可自动下载、静默覆盖安装并重启，macOS 端自动下载对应架构 `.dmg` 并挂载打开。
- **双论文分屏对照**：支持在阅读器或知识图谱中将两篇论文并排对照阅读，并可一键交换左右窗口。
- **AI–PDF 精准联动与交叉引用预览**：问答中的引用来源可直接定位跳转至 PDF 原文段落，阅读器内支持文献交叉引用悬浮预览。
- **全局命令面板（`Ctrl+K`）**：键盘快速检索论文、笔记、切换工作区与执行常用操作。
- **自适应推理与模型分组管理**：新增跨厂商自适应推理强度适配与更清晰的模型预设分组界面。

## 问题修复
- 修复 Buddy / 文献库 Agent 在加载 PDF 全文后发起第二轮 `context-request` 调用时漏传 `cliKind` 与 `cliPath` 的问题，解决使用 Codex 等本地 CLI 时在未安装 `agy` 的电脑上误报「未检测到本地 CLI『agy』」的故障。
- 修复云同步中粘贴完整 GitHub 仓库链接时的解析错误，以及 0-commit 新建空仓库首次初始化分支触发 404 的问题。

## 下载说明
请在下方 **Assets** 区域选择对应系统的安装包：
- **Windows**：`.exe` 安装包或 `.msi` 安装包
- **macOS**：Apple Silicon (`arm64`) / Intel (`x64`) 对应的 `.dmg`

---

# ReadEx v{{VERSION}} Changelog

## What's New

- **GitHub Private Repo Multi-Device Sync**: Conflict-free per-entity JSON sync for library metadata, notes, annotations, graph relations, and optional translation/summary caches via Git Data API, paired with SHA-256 deduplicated PDF storage in GitHub Release Assets (`readex-blobs`). Supports one-click two-way sync, startup auto-sync, and periodic background sync without ever uploading local API keys.
- **3-View Knowledge Graph Workbench**: Unified switcher for redesigned **Graph** (dot-grid canvas, rounded card nodes with year/CCF badges, bezier curves, 1–2 hop Ego Focus, quick split-compare, and streaming AI Related Work outline export), **Research Timeline** (year-by-swimlane lineage view), and **Comparison Matrix** (editable 4-dimension comparison table with AI synthesis & Markdown export).
- **In-App Update Checker**: Check GitHub Releases for new versions in Settings, preview release notes, and one-click download/launch the matching Windows or macOS installer, with silent startup checks (12-hour cooldown) and a subtle badge indicator.
- **Dual-Paper Split View**: Compare two papers side by side from the Reader or Knowledge Graph with one-click pane swap.
- **AI–PDF Source Linkage & Cross-Reference Preview**: Grounded QA source anchors jump directly to corresponding PDF passages, plus hover previews for in-paper cross-references.
- **Command Palette (`Ctrl+K`) & Adaptive Reasoning**: Keyboard-driven global command palette and unified cross-provider reasoning effort controls.

## Bug Fixes
- Fixed an issue where the second-round `context-request` call in Buddy / Library Agent omitted `cliKind` and `cliPath`, causing non-`agy` Local CLI setups (e.g., Codex CLI) to fall back to `agy` and fail.
- Fixed full repository URL parsing and empty-repository branch initialization (`404`) in GitHub Sync.
