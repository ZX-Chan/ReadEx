# ReadEx v{{VERSION}} 更新日志

## 本版更新
- 安全与网络可靠性：Electron 渲染进程开启沙箱，主进程凭据改用 `safeStorage` 加密存储，本地 CLI 调用消除 Windows shell 拼接，统一网络代理与超时重试，补齐 GitHub 同步墓碑机制与 Release 资产 `SHA256SUMS.txt` 校验文件。
- 数据安全与核心流程修复：拆分文库删除语义且不再自动删空分类，新增批量删除确认与撤销提示；笔记支持 800ms 自动保存、删除撤销与文件夹入库同步；GitHub 单向同步与清空操作增加确认；移除设置页无效导入控件并修复自定义概览语言与模型配置判断；Buddy 变更预览新增旧值对比且删除项默认不勾选；对比矩阵切换视图保留手改与 AI 综合结果。
- 阅读器 Buddy 与 PDF 双向定位升级：支持连字符断行与 ligature 归一化、跨 span 匹配与相邻页回退、延迟文本层自动补高亮、悬停与锁定双层高亮、PDF 页顶对应条与反向回跳 Buddy 回复。
- 全工作区体验与界面统一：新增基础 UI 组件与统一字号、圆角、颜色 token，移除 `.pq-saas-scope` 补丁样式，收紧左侧导航栏字号；修复筛选菜单定位遮挡；完善弹窗键盘焦点陷阱、双论文分屏拖拽与焦点隔离、笔记论文引用直跳阅读器及中文斜杠命令、Buddy 停止生成按钮和 PDF 页码跳转与缩放快捷键。

## 下载说明
请在下方 Assets 区域下载 Windows 安装包（`.exe` 或 `.msi`），并可核对 `SHA256SUMS.txt`。

# ReadEx v{{VERSION}} Changelog

## What's New
- Security and network reliability: enabled Electron renderer sandboxing, moved main-process credential persistence to `safeStorage`, removed Windows shell interpolation from local CLI invocations, unified proxy and retry handling, added GitHub sync tombstones, and generated `SHA256SUMS.txt` checksums for release assets.
- Data safety and core workflow fixes: split library delete actions without pruning empty categories, added batch delete confirmation and undo toasts, enabled 800ms note autosave with delete undo and SQLite folder sync, added confirmations for one-way GitHub sync and token clearing, removed non-functional import settings controls, fixed custom overview language and per-feature AI configuration checks, added before/after diffs with unchecked deletes in Buddy plans, and preserved Matrix edits and synthesis across view switches.
- Upgraded Buddy and PDF bidirectional linkage: added hyphenation and ligature normalization, multi-span matching with adjacent-page fallback, lazy text-layer highlight re-application, hover and pinned highlight tiers, a PDF top correspondence bar, and reverse jumps back to Buddy replies.
- Workspace polish and design system cleanup: added shared UI primitives and unified typography, radius, and color tokens, removed `.pq-saas-scope` overrides, tightened left rail label sizing, fixed filter menu placement, added modal focus trapping, resizable split-view divider with focus isolation, direct paper links and Chinese slash aliases in Notes, a Buddy stop-generation button, and PDF page jump and zoom shortcuts.

## Downloads
Download the Windows installer (`.exe` or `.msi`) from Assets below and verify against `SHA256SUMS.txt`.
