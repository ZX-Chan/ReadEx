# ReadEx v{{VERSION}}

## 本次更新

- **文件夹与章节**　文库分类、笔记文件夹和 PDF 章节支持平滑开合和方向键导航。搜索和选节可以找到折叠的内容，退出后恢复原状。移动分类会保留文库筛选，取消拖动也不会改变分类位置。
- **模型与连接**　添加命令行工具的入口改为「+ 本地 CLI」，可用工具名搜索。
- **界面动效**　切换工作区和设置时，选中标记跟着移动。Buddy、PDF 目录和笔记侧栏开合更连贯，随时可以反向操作。支持系统减少动态效果和「界面动画」开关。
- **Buddy 对话**　改写、重答之前的问题时保留后续讨论，点「回到原对话」可定位到原问。最后一轮继续在原处重试，停止或失败会恢复旧回答。
- **边读边问**　向上滚动可暂停跟随。每段对话分别记住固定位置、改到一半的问题和下一问。在智能模式下单独框选，默认只发本轮问题和附件。
- **书页版式**　在「主题画廊 → 阅读器版式」试用带编号的问答排版，随时切回原版。
- **笔记目录**　单击原位预览，↑ ↓ 连续浏览。双击、按 Enter 或点「编辑」打开编辑标签。
- **Markdown**　修复部分旧笔记直接显示格式符的问题。只改标题、标签或颜色会保留正文格式。修复切换搜索结果和后台保存时选错笔记的问题。
- **Buddy 追问**　翻页后可在当前页和上轮位置之间切换。选中缩写可查看正文里写出的全称和页码。
- **查引用**　优先核对完整 DOI，匹配有歧义时列出文库候选。

**Windows x64** 安装包提供 `.exe` 和 `.msi`，校验值见 `SHA256SUMS.txt`。

## What’s new

- **Folders and sections** · Expand collections, note folders and PDF sections with the arrow keys. Search and section selection reveal hidden matches and preserve your previous layout. Moving a collection preserves your library filter. Cancelling a drag leaves the collection in place.
- **Models & connections** · Choose **+ Local CLI** to add a command-line tool. Search settings by tool name to find it.
- **Interface motion** · Selection markers follow you across workspaces and settings. Buddy, PDF navigation and note panels can reverse direction mid-transition. Turn off **Interface animations** or use your system’s reduced motion setting for instant changes.
- **Buddy conversations** · Edit or retry an earlier turn in a new chat and jump back to the original question. Retry the latest answer in place. Stopping or failing restores the previous reply.
- **Reading with Buddy** · Scroll up to pause following a reply. Each conversation keeps its pinned position, edits and next question separate. In Auto, a standalone crop sends only the question and attachments.
- **Book layout** · Try numbered questions and replies under **Theme gallery → Reader layout**. Switch back to **Original** at any time.
- **Notes** · Click to preview a note alongside the directory. Browse with ↑ and ↓. Double-click, press Enter or choose **Edit** to open a tab.
- **Markdown** · Older notes with literal Markdown now render headings, tables and formulas. Changing a title, tag or color preserves the body. Filtering and background saves no longer switch the note being edited.
- **Buddy** · Switch between the current page and the previous turn before sending a follow-up. Select an abbreviation to see a definition and page found in the paper.
- **References** · ReadEx checks the full DOI first and lists possible library matches when a reference is ambiguous.

**Windows x64** · Download the `.exe` or `.msi` installer. Checksums are in `SHA256SUMS.txt`.
