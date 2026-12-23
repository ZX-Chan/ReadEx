<p align="center">
  <img src="./public/icon.png" width="96" alt="ReadEx">
</p>

<h1 align="center">ReadEx</h1>

<p align="center">
  中文 | <a href="./README.md">English</a>
</p>

<p align="center">
  <strong>清爽、本地优先的学术 PDF 阅读与文献工作台：支持自定义字段、CCF / CORE 等级、Markdown+LaTeX 笔记、知识图谱与 Buddy 伴读工作流。</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.1.26-275780?style=flat-square" alt="Version v0.1.26">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4b5563?style=flat-square" alt="Windows macOS Linux">
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20TS-3b5f8a?style=flat-square" alt="Electron React TypeScript">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-b91c1c?style=flat-square" alt="AGPL-3.0-only">
</p>

---

## 来源声明与开源协议

**ReadEx** 是基于 **[PaperQuay](https://github.com/WangQrkkk/PaperQuay) `v0.1.26`** 二次开发的独立分支，继续遵循 **`AGPL-3.0-only`** 协议。

- 完整保留原始 `LICENSE`（`AGPL-3.0-only`）与 `TRADEMARKS.md`。
- ReadEx 与 PaperQuay 原项目无官方隶属或背书关系。
- 已断开上游自动更新通道，防止本地定制版本被覆盖。

## 相比 PaperQuay 的主要改动

- **纯 PDF 原生工作流（隐藏 MinerU）**：阅读、概览、问答与 Buddy 全部收敛到原生 PDF.js 文本层，无需配置 MinerU 或结构块 JSON。
- **重构桌面工作台骨架**：
  - 全工作区去嵌套框、通栏 `1px` 分割线平铺布局，支持 **`顶部 | 左侧`** 导航位置自由切换。
  - **6 套完整浅/深色预设**（`默认` / `黑白` / `暖纸` / `墨绿` / `雾蓝` / `琥珀`），明暗切换支持 `startViewTransition` 柔和渐变过渡。
  - **VS Code 式设置工作台**：内嵌实时搜索、统一桌面 Toggle 开关、本机真实字体选择器、HTTP 代理配置与动画总开关。
- **文献库增强**：
  - 多选按钮式**统一筛选面板**（CCF 等级含 `CORE A*` 互补 `B*` 标记、会议、年份范围、状态、标签及自定义字段）。
  - 精确 **CCF A/B/C** 本地匹配、ACM 期刊式会议自动拆分（`PACMSE` → `FSE`/`ISSTA`、`PACMPL` → `POPL`/`PLDI`/`OOPSLA`/`ICFP`），优先走 Crossref / OpenReview / arXiv 补全收录信息。
  - **14 天周期缓存引用数**与严格标题校验后的 DOI / 外部链接直达。
  - **自定义字段（Custom Columns）**：支持 `文本 / 数字 / 单选分类 / 多选标签 / 勾选` 5 种类型，可在设置里拖拽排序、开关「加入筛选」、行内/详情栏实时编辑；相邻双列独立调宽，默认贴齐右缘无横滚动条（可开启横向滚动）。
  - 完整桌面多选（`Shift+点击`、`Ctrl/Cmd+A`、`Esc`）、整个文件夹批量导入、删除文献自动清理孤立空分类与标签。
- **文库搜索栏 `/hey` 原地唤起 Buddy**：输入 `/hey` 立即弹出可拖动悬浮窗，无需先选文献——Buddy 会自主扫描全库索引并在需要时自动提取候选 PDF 正文，支持原地定位、打开阅读与多轮追问。
- **阅读页与 Buddy 伴读升级**：
  - `适应宽度` / `适应整页` 随窗口与 Buddy 侧栏自适应缩放、可编辑缩放比例弹层、GPU 叠层缩略图抽屉、**黑夜模式 PDF 反色**开关及快捷按钮。
  - 紧凑划词翻译浮层、Codex 式可移除**引文与论文上下文芯片**、阅读视角切换（审稿人 / 复现党 / Related Work / 通俗讲解 / 符号词典）、**对比文库**（本地 TF-IDF Top 3）、**查引用**（提取参考文献 → 查本地库 → Crossref/CCF/DOI）、回答内 `p.X` 点击直跳页码、**活笔记**自动追加到同一篇主精读笔记。
  - **持久化 PDF 批注**：从 Buddy 回复一键提炼「疑惑 + 要点」挂到原文左侧细竖线/页角徽章，贴近徽章打开可拖动弹窗，默认渲染 **Markdown + KaTeX 数学公式**。
- **笔记与知识图谱**：
  - 笔记支持 `MD | 分栏 | 预览 | 富文本`、自动/手动关联文献及列表直跳图标。
  - 知识图谱按 Obsidian / Connected Papers 思路重做：支持 `文件夹 / CCF / 年份` 着色，默认冷静灰线、悬停点亮一跳关系网，基于 TF-IDF 自动生成主题相似边。
- **精简移除**：阅读热力图 UI、上游自动更新（`electron-updater`）、综述工作区、WebDAV 云备份 UI 及本地 RAG UI。

## 本地开发与打包

需要 **Node.js `>= 18`**。

```bash
npm install
npm run dev            # 启动 Vite + Electron 开发窗口
npm run build          # 类型检查与前端构建 (tsc && vite build)
npm run electron:build # 打包桌面安装包到 release/
```

Windows 打包命令：

```bash
node electron/build.cjs --win
```

*(macOS `.dmg` 需在 macOS 构建机上执行打包。)*

## 许可证

遵循 **AGPL-3.0-only**，详见 [`LICENSE`](./LICENSE) 与 [`TRADEMARKS.md`](./TRADEMARKS.md)。
