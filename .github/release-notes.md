# ReadEx v{{VERSION}}

## 会议分级与元数据

- 按 CCF 第七版正式目录复核 677 个会议和期刊条目。修复 ACL 长文、带卷号的 NeurIPS 漏标，区分 Findings、短文及其他分轨。两个 FSE 按完整会名或登记期号分别显示。
- 会议可同时查看 CCF 和 ICORE 等级，期刊可查看挪威科研出版渠道等级。支持按等级筛选，在论文详情查看收录依据。
- 支持粘贴 ACL Anthology 论文链接。查询时核对 DOI、标题、作者、年份和卷期。多个来源有分歧时可逐项比较，冲突字段不会自动写入。

## 阅读与 Buddy

- 提问前可以预览将发送的内容，固定当前段落、选择章节或比较两处原文。滚动阅读和预览上下文不调用模型。
- 从回答跳到引文，查看原文后再返回。PDF 支持预览图表、参考文献和局部截图提问，笔记可保留原文位置。
- 文库按一次 `/`，输入 `hey` 后回车即可搜索。优化本地 Codex 与 agy 的启动及流式响应。更新中英文使用说明。

**Windows x64** 用户在 Assets 下载 `.exe` 或 `.msi` 安装包，任选一种即可。文件校验值见 `SHA256SUMS.txt`。

## What’s new

- Checked 677 venues against the official seventh CCF directory. Fixed missing grades for ACL long papers and numbered NeurIPS proceedings. Separate tracks and the two FSE conferences retain distinct identities.
- Filter by CCF, ICORE or Norwegian Register level. Add papers using ACL Anthology links. Inspect venue evidence and compare conflicting metadata before saving individual fields.
- Preview the context Buddy will receive, pin a passage, select sections or compare two excerpts. Reading and previewing context use no model calls.
- Follow citations back to the PDF and return to the answer. Preview figures and references, ask about a cropped region and keep source locations in notes.
- Press `/` once, type `hey` and press Enter to search the library. This version also improves local Codex and agy responses and updates both reading guides.

**Windows x64** · Choose either the `.exe` or `.msi` installer in Assets. Verify your download against `SHA256SUMS.txt`.
